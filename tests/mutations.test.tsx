/**
 * Pruebas unitarias de `useInventoryMutations`:
 * - Guardado optimista no bloqueante (creación, derivación de clave, onEnqueued, keepOpen)
 * - Consolidación inteligente por CU_VC (suma de cantidades sin NaN y update al _rowIndex existente)
 * - Prioridad atómica de `formDataOverride` frente a `formData` desactualizado
 * - Bloqueo de guardado ante errores de validación
 * - Eliminación optimista: desplazamiento de `_rowIndex` solo en filas posteriores
 * - Eliminación no bloqueante: cancelación de `append` pendiente en cola offline
 * - Eliminación no bloqueante: encolado de `delete` cuando no hay `append` pendiente
 * - Cancelación limpia si el usuario rechaza confirmación
 */
import React from 'react';
import { act } from 'react';
import { mount, setupDom, teardownDom } from './harness';
import { useInventoryMutations } from '../src/features/inventory/hooks/useInventoryMutations';
import { indexedDbService } from '../src/db/indexedDbService';
import { InventoryItem, SheetConfig } from '../src/types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: unknown): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ FALLIDA: ${label}`);
    if (detail !== undefined) {
      console.error('      detalle:', typeof detail === 'object' ? JSON.stringify(detail) : detail);
    }
  }
}

const HEADERS = ['CU_VC', 'SKU_VC', 'CANTIDAD', 'YYYY', 'MM', 'FECHA_VC'];
const ACTIVE_SHEET = { sheetId: 101, title: 'VENCIMIENTOS', index: 0 };
const SHEET_CONFIG: SheetConfig = {
  schema: {},
};

const fakeEvent = { preventDefault() {} } as unknown as React.FormEvent;

interface HookHarness {
  hook: ReturnType<typeof useInventoryMutations>;
  items: () => InventoryItem[];
  mainItems: () => InventoryItem[];
  errors: () => Record<string, string>;
  closedCount: () => number;
  enqueued: () => Record<string, unknown>[];
  removedIds: () => string[];
  toasts: () => string[];
  setFormData: (data: Record<string, string>) => void;
  setEditingItem: (item: InventoryItem | null) => void;
}

async function createMutationHarness(options: {
  initialItems: InventoryItem[];
  formData?: Record<string, string>;
  validate?: (data?: Record<string, string>) => Record<string, string>;
  confirmResult?: boolean;
}): Promise<{ get: () => HookHarness; unmount: () => Promise<void> }> {
  let latestItems = [...options.initialItems];
  let latestMain = [...options.initialItems];
  let latestErrors: Record<string, string> = {};
  let latestHook!: ReturnType<typeof useInventoryMutations>;
  let closed = 0;
  let formData = options.formData ?? {};
  let editingItem: InventoryItem | null = null;
  const enqueuedList: Record<string, unknown>[] = [];
  const removedList: string[] = [];
  const toastList: string[] = [];

  const setItems: React.Dispatch<React.SetStateAction<InventoryItem[]>> = (updater) => {
    latestItems = typeof updater === 'function' ? updater(latestItems) : updater;
  };
  const setAllMainItems: React.Dispatch<React.SetStateAction<InventoryItem[]>> = (updater) => {
    latestMain = typeof updater === 'function' ? updater(latestMain) : updater;
  };

  function Probe() {
    latestHook = useInventoryMutations({
      activeSheet: ACTIVE_SHEET,
      activeView: 'main',
      tableCapabilities: new Set(['vencimiento']),
      sheetConfig: SHEET_CONFIG,
      headers: HEADERS,
      items: latestItems,
      allMainItems: latestMain,
      products: [],
      policies: [],
      editingItem,
      formData,
      validateForm: options.validate ?? (() => ({})),
      setFormErrors: (errs) => { latestErrors = errs; },
      handleCloseModal: () => { closed++; },
      setItems,
      setAllMainItems,
      setProducts: () => {},
      setPolicies: () => {},
      enqueueMutation: async (mut) => {
        const record = { ...mut, id: mut.id || `mut_${enqueuedList.length + 1}`, status: 'pending', attempts: 0 };
        enqueuedList.push(record);
        return record;
      },
      removeMutation: async (id) => {
        removedList.push(id);
      },
      fetchData: async () => {},
      showToast: (msg) => { toastList.push(msg); },
      confirm: async () => options.confirmResult ?? true,
      selectedEventCategory: 'VENCIMIENTO',
    });
    return null;
  }

  const mounted = await mount(<Probe />);

  return {
    get: () => ({
      hook: latestHook,
      items: () => latestItems,
      mainItems: () => latestMain,
      errors: () => latestErrors,
      closedCount: () => closed,
      enqueued: () => enqueuedList,
      removedIds: () => removedList,
      toasts: () => toastList,
      setFormData: (d) => { formData = d; },
      setEditingItem: (it) => { editingItem = it; },
    }),
    unmount: mounted.unmount,
  };
}

async function run(): Promise<void> {
  console.log('\n========================================');
  console.log('PRUEBAS: Mutaciones de Inventario');
  console.log('========================================');

  // Asegurar DOM/localStorage y modo nube (no demo) para probar cola offline
  setupDom();
  window.localStorage.clear();
  window.localStorage.setItem('appsheet_demo_mode', 'false');
  await indexedDbService.clearOfflineQueue();

  // --- 1. Guardado optimista no bloqueante ---
  console.log('\n--- 1. Guardado optimista (append + keepOpen + onEnqueued) ---');
  {
    const h = await createMutationHarness({
      initialItems: [
        { _rowIndex: 2, CU_VC: '111202701', SKU_VC: '111', CANTIDAD: '3', YYYY: '2027', MM: '01', FECHA_VC: '31/01/2027' },
      ],
      formData: {
        CU_VC: '222202706',
        SKU_VC: '222',
        CANTIDAD: '5',
        YYYY: '2027',
        MM: '06',
        FECHA_VC: '30/06/2027',
      },
    });
    let notifiedId = '';
    await act(async () => {
      await h.get().hook.handleSave(fakeEvent, {
        nonBlocking: true,
        keepOpen: true,
        onEnqueued: (id) => { notifiedId = id; },
      });
    });

    const state = h.get();
    assert(state.items().length === 2, 'crea la nueva fila de forma optimista');
    assert(state.mainItems().length === 2, 'sincroniza allMainItems en vista main');
    assert(state.items()[1]._rowIndex === 3, 'asigna siguiente _rowIndex disponible (3)', state.items()[1]._rowIndex);
    assert(state.items()[1]._entityKey === '222202706', 'deriva _entityKey desde CU_VC', state.items()[1]._entityKey);
    assert(state.enqueued().length === 1 && state.enqueued()[0].type === 'append', 'encola mutación append', state.enqueued());
    assert(Boolean(notifiedId), 'invoca onEnqueued con el id de mutación', notifiedId);
    assert(state.closedCount() === 0, 'respeta keepOpen: true sin cerrar el modal');
    await h.unmount();
  }

  // --- 2. Consolidación inteligente por CU_VC ---
  console.log('\n--- 2. Consolidación por CU_VC (suma de cantidades) ---');
  {
    const h = await createMutationHarness({
      initialItems: [
        { _rowIndex: 2, CU_VC: '111202701', SKU_VC: '111', CANTIDAD: '4', YYYY: '2027', MM: '01', FECHA_VC: '31/01/2027' },
        { _rowIndex: 5, CU_VC: '999202712', SKU_VC: '999', CANTIDAD: '10', YYYY: '2027', MM: '12', FECHA_VC: '31/12/2027' },
      ],
      formData: {
        CU_VC: '111202701',
        SKU_VC: '111',
        CANTIDAD: '6',
        YYYY: '2027',
        MM: '01',
        FECHA_VC: '31/01/2027',
      },
    });
    await act(async () => {
      await h.get().hook.handleSave(fakeEvent, { nonBlocking: true });
    });
    const state = h.get();
    assert(state.items().length === 2, 'no duplica fila al coincidir CU_VC');
    const consolidated = state.items().find(i => i.CU_VC === '111202701');
    assert(String(consolidated?.CANTIDAD) === '10', 'suma cantidad existente + nueva (4 + 6 = 10)', consolidated?.CANTIDAD);
    assert(state.enqueued()[0]?.type === 'update', 'encola update en lugar de append', state.enqueued()[0]);
    assert(state.enqueued()[0]?.rowIndex === 2, 'update apunta al _rowIndex existente (2)', state.enqueued()[0]?.rowIndex);
    assert(state.closedCount() === 1, 'cierra modal cuando keepOpen no está activo');
    await h.unmount();
  }

  // --- 3. formDataOverride atómico ---
  console.log('\n--- 3. Prioridad atómica de formDataOverride ---');
  {
    const h = await createMutationHarness({
      initialItems: [],
      formData: { CU_VC: 'STALE', SKU_VC: '333', CANTIDAD: '1', YYYY: '2026', MM: '01', FECHA_VC: '31/01/2026' },
    });
    await act(async () => {
      await h.get().hook.handleSave(fakeEvent, {
        nonBlocking: true,
        formDataOverride: {
          CU_VC: '333202809',
          YYYY: '2028',
          MM: '09',
          FECHA_VC: '30/09/2028',
        },
      });
    });
    const state = h.get();
    assert(state.items()[0]?.CU_VC === '333202809', 'usa CU_VC del formDataOverride y no el valor stale', state.items()[0]?.CU_VC);
    assert(state.items()[0]?._entityKey === '333202809', '_entityKey refleja el override atómico', state.items()[0]?._entityKey);
    await h.unmount();
  }

  // --- 4. Bloqueo por validación ---
  console.log('\n--- 4. Bloqueo por errores de validación ---');
  {
    const h = await createMutationHarness({
      initialItems: [],
      formData: { SKU_VC: '' },
      validate: () => ({ SKU_VC: 'SKU requerido' }),
    });
    let saved: InventoryItem | null = null;
    await act(async () => {
      saved = await h.get().hook.handleSave(fakeEvent, { nonBlocking: true });
    });
    const state = h.get();
    assert(saved === null, 'retorna null cuando hay errores de validación');
    assert(state.errors().SKU_VC === 'SKU requerido', 'expone los errores vía setFormErrors');
    assert(state.items().length === 0, 'no modifica items si la validación falla');
    assert(state.enqueued().length === 0, 'no encola mutaciones si la validación falla');
    await h.unmount();
  }

  // --- 5. handleDelete: desplazamiento + cancelación de append pendiente ---
  console.log('\n--- 5. Eliminación optimista y cancelación de append pendiente ---');
  {
    await indexedDbService.clearOfflineQueue();
    const pendingAppend = await indexedDbService.enqueueMutation({
      type: 'append',
      sheetTitle: 'VENCIMIENTOS',
      entityKey: 'DEL202705',
      entityKeyCol: 'CU_VC',
      keyValue: 'DEL202705',
      keyColumn: 'CU_VC',
      headers: HEADERS,
      values: ['DEL202705', 'DEL', '2', '2027', '05', '31/05/2027'],
    });
    const rowBefore: InventoryItem = { _rowIndex: 2, CU_VC: 'KEEP1', SKU_VC: 'K1', CANTIDAD: '1', YYYY: '2027', MM: '01', FECHA_VC: '31/01/2027' };
    const rowToDelete: InventoryItem = { _rowIndex: 3, CU_VC: 'DEL202705', SKU_VC: 'DEL', CANTIDAD: '2', YYYY: '2027', MM: '05', FECHA_VC: '31/05/2027' };
    const rowAfter: InventoryItem = { _rowIndex: 4, CU_VC: 'KEEP2', SKU_VC: 'K2', CANTIDAD: '1', YYYY: '2027', MM: '08', FECHA_VC: '31/08/2027' };

    const h = await createMutationHarness({
      initialItems: [rowBefore, rowToDelete, rowAfter],
    });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await h.get().hook.handleDelete(rowToDelete, { nonBlocking: true });
    });
    const state = h.get();
    assert(Boolean(ok), 'retorna true al eliminar');
    assert(state.items().length === 2, 'remueve únicamente la fila eliminada');
    assert(state.items()[0]._rowIndex === 2, 'no altera _rowIndex de filas anteriores (2)');
    assert(state.items()[1]._rowIndex === 3, 'desplaza _rowIndex de filas posteriores (4 -> 3)', state.items()[1]._rowIndex);
    assert(state.removedIds().includes(pendingAppend.id), 'cancela el append pendiente en cola sin viajar a red', state.removedIds());
    assert(state.enqueued().length === 0, 'no encola delete cuando canceló el append pendiente', state.enqueued());
    await h.unmount();
  }

  // --- 6. handleDelete: encola delete cuando no existe append pendiente ---
  console.log('\n--- 6. Eliminación no bloqueante sin append pendiente ---');
  {
    await indexedDbService.clearOfflineQueue();
    const rowToDelete: InventoryItem = { _rowIndex: 3, CU_VC: 'CLOUD202709', SKU_VC: 'CLD', CANTIDAD: '1', YYYY: '2027', MM: '09', FECHA_VC: '30/09/2027' };
    const h = await createMutationHarness({ initialItems: [rowToDelete] });
    await act(async () => {
      await h.get().hook.handleDelete(rowToDelete, { nonBlocking: true });
    });
    const state = h.get();
    assert(state.items().length === 0, 'elimina optimista de memoria');
    assert(state.enqueued().length === 1 && state.enqueued()[0].type === 'delete', 'encola mutación delete', state.enqueued());
    assert(state.enqueued()[0].entityKey === 'CLOUD202709', 'incluye entityKey en la mutación delete');
    await h.unmount();
  }

  // --- 7. handleDelete: usuario cancela confirmación ---
  console.log('\n--- 7. Cancelación de eliminación por el usuario ---');
  {
    const row: InventoryItem = { _rowIndex: 2, CU_VC: 'SAFE202701', SKU_VC: 'SAFE', CANTIDAD: '5', YYYY: '2027', MM: '01', FECHA_VC: '31/01/2027' };
    const h = await createMutationHarness({ initialItems: [row], confirmResult: false });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await h.get().hook.handleDelete(row, { nonBlocking: true });
    });
    const state = h.get();
    assert(ok === false, 'retorna false cuando se cancela la confirmación');
    assert(state.items().length === 1, 'conserva el registro intacto');
    assert(state.enqueued().length === 0, 'no encola delete al cancelar');
    await h.unmount();
  }

  teardownDom();
  console.log(`\nResultado mutaciones: ${passed} pasadas, ${failed} fallidas`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Error fatal en tests/mutations.test.tsx:', err);
  teardownDom();
  process.exit(1);
});
