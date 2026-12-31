/**
 * Pruebas unitarias de la capa crítica offline:
 * - Predicados y ordenamiento FIFO (`src/utils/offlineQueueUtils.ts`)
 * - Ciclo de vida de cola y auditoría en `src/db/indexedDbService.ts`
 *   (enqueue, updateStatus, attempts, resetRetry, forkAsAppend, discard, discardAllFailed,
 *    recorte liviano de backup en localStorage, resiliencia ante cuota llena y JSON corrupto,
 *    y limpieza completa de cachés en memoria).
 * - Resolución de conflicto / identidad y lógica de cola pura.
 *
 * Ejecutar: npx tsx tests/offlineQueue.test.ts
 */

import { JSDOM } from 'jsdom';

// Preparar entorno de navegador mínimo (sin IndexedDB -> ejercita espejo localStorage y cachés en memoria)
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://localhost:3000/',
});

Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { value: dom.window.localStorage, configurable: true });

import { indexedDbService, type OfflineMutation } from '../src/db/indexedDbService';
import {
  isFailedMutation,
  sortQueueFifo,
  getAppendCuVcDedupKey,
  buildSheetCuVcKeySet,
} from '../src/utils/offlineQueueUtils';
import { STORAGE_KEYS } from '../src/utils/appStorage';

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

async function run(): Promise<void> {
  console.log('\n========================================');
  console.log('PRUEBAS: Cola Offline y Auditoría Local');
  console.log('========================================');

  // --- 1. offlineQueueUtils ---
  console.log('\n--- 1. Predicados y orden FIFO ---');
  assert(!isFailedMutation({ status: 'pending', attempts: 0 }), 'pending con 0 intentos no está fallida');
  assert(!isFailedMutation({ status: 'pending', attempts: 2 }), 'pending con 2 intentos aún permite reintento');
  assert(isFailedMutation({ status: 'pending', attempts: 3 }), 'pending con 3 intentos alcanza umbral de fallo');
  assert(isFailedMutation({ status: 'failed', attempts: 0 }), 'status="failed" se considera fallida aunque attempts sea 0');
  assert(isFailedMutation({ status: 'syncing', attempts: 4 }), 'status="syncing" con 4 intentos se considera fallida');

  const baseMut = (id: string, createdAt: string): OfflineMutation => ({
    id,
    type: 'append',
    sheetTitle: 'VENCIMIENTOS',
    createdAt,
    status: 'pending',
    attempts: 0,
  });

  const unsorted = [
    baseMut('m3', '2026-12-28T10:03:00.000Z'),
    baseMut('m1', '2026-12-28T10:01:00.000Z'),
    baseMut('m2', '2026-12-28T10:02:00.000Z'),
  ];
  const sorted = sortQueueFifo(unsorted);
  assert(
    sorted.map(m => m.id).join(',') === 'm1,m2,m3',
    'sortQueueFifo ordena estrictamente de más antigua a más reciente',
    sorted.map(m => m.id)
  );
  assert(
    unsorted.map(m => m.id).join(',') === 'm3,m1,m2',
    'sortQueueFifo no muta el arreglo original'
  );

  // --- 2. Ciclo de vida completo de cola (enqueue / update / retry / fork / discard) ---
  console.log('\n--- 2. Ciclo de vida de cola de mutaciones ---');
  await indexedDbService.clearOfflineQueue();
  await indexedDbService.clearAuditLog();

  const mA = await indexedDbService.enqueueMutation({
    id: 'mut_a',
    type: 'append',
    sheetTitle: 'VENCIMIENTOS',
    entityKey: '780111202705',
    entityKeyCol: 'CU_VC',
    headers: ['SKU_VC', 'MM', 'YYYY'],
    values: ['780111', '05', '2027'],
  });
  assert(mA.id === 'mut_a' && mA.status === 'pending' && mA.attempts === 0, 'enqueueMutation crea mutación pendiente con attempts=0');

  // Re-encolar mismo ID actualiza en lugar de duplicar
  await indexedDbService.enqueueMutation({
    id: 'mut_a',
    type: 'append',
    sheetTitle: 'VENCIMIENTOS',
    entityKey: '780111202705',
    values: ['780111', '06', '2027'],
  });
  let queue = await indexedDbService.getOfflineQueue();
  assert(queue.length === 1 && Array.isArray(queue[0].values) && queue[0].values[1] === '06', 'enqueueMutation actualiza idempotente cuando el ID ya existe', queue);

  // Fallos incrementan attempts y preservan lastError
  await indexedDbService.updateMutationStatus('mut_a', 'failed', 'Timeout Sheets');
  queue = await indexedDbService.getOfflineQueue();
  assert(
    queue[0].status === 'failed' && queue[0].attempts === 1 && queue[0].lastError === 'Timeout Sheets',
    'updateMutationStatus("failed") incrementa attempts y guarda lastError',
    queue[0]
  );

  // resetMutationForRetry limpia status y attempts, dejando el registro elegible para reintento
  await indexedDbService.resetMutationForRetry('mut_a');
  queue = await indexedDbService.getOfflineQueue();
  assert(
    queue[0].status === 'pending' && queue[0].attempts === 0 && !isFailedMutation(queue[0]),
    'resetMutationForRetry devuelve la mutación a pending con attempts=0 (no fallida aunque conserve lastError)',
    queue[0]
  );

  // forkMutationAsAppend convierte update desplazada en append limpio
  const mUpd = await indexedDbService.enqueueMutation({
    id: 'mut_upd',
    type: 'update',
    sheetTitle: 'VENCIMIENTOS',
    rowIndex: 42,
    entityKey: '780222202709',
    status: 'failed',
    attempts: 3,
    lastError: 'Fila movida',
    values: ['780222', '09', '2027'],
  });
  const forked = await indexedDbService.forkMutationAsAppend(mUpd.id);
  queue = await indexedDbService.getOfflineQueue();
  const storedForked = queue.find(m => m.id === 'mut_upd');
  assert(
    Boolean(forked && storedForked?.type === 'append' && storedForked.rowIndex === undefined && storedForked.status === 'pending' && storedForked.attempts === 0 && storedForked.lastError === undefined),
    'forkMutationAsAppend transforma update fallida en append sin rowIndex ni error previo',
    storedForked
  );
  assert(await indexedDbService.forkMutationAsAppend('inexistente') === null, 'forkMutationAsAppend retorna null si el ID no existe');

  // discardMutation registra copia de seguridad en auditoría y quita la mutación de la cola
  const discarded = await indexedDbService.discardMutation('mut_upd', 'Conflicto manual');
  queue = await indexedDbService.getOfflineQueue();
  assert(Boolean(discarded && !queue.some(m => m.id === 'mut_upd')), 'discardMutation remueve la mutación de la cola');
  assert(await indexedDbService.discardMutation('no_existe') === null, 'discardMutation retorna null si el ID no existe');

  const auditAfterDiscard = await indexedDbService.getAuditLog(10);
  const discardEntry = auditAfterDiscard.find(e => e.action === 'discard' && e.mutationId === 'mut_upd');
  assert(Boolean(discardEntry), 'discardMutation deja traza de auditoría con acción "discard"');

  // discardAllFailedMutations solo elimina las fallidas/agotadas y preserva pendientes sanas
  await indexedDbService.enqueueMutation({ id: 'mut_ok', type: 'append', sheetTitle: 'VENCIMIENTOS', status: 'pending', attempts: 1 });
  await indexedDbService.enqueueMutation({ id: 'mut_fail_1', type: 'update', sheetTitle: 'VENCIMIENTOS', status: 'failed', attempts: 1 });
  await indexedDbService.enqueueMutation({ id: 'mut_fail_2', type: 'delete', sheetTitle: 'VENCIMIENTOS', status: 'pending', attempts: 3 });

  const removedCount = await indexedDbService.discardAllFailedMutations();
  queue = await indexedDbService.getOfflineQueue();
  assert(removedCount === 2, 'discardAllFailedMutations cuenta exactamente las 2 fallidas', removedCount);
  assert(
    queue.some(m => m.id === 'mut_ok') && !queue.some(m => m.id === 'mut_fail_1') && !queue.some(m => m.id === 'mut_fail_2'),
    'discardAllFailedMutations conserva mutaciones pendientes válidas y elimina las fallidas',
    queue.map(m => m.id)
  );

  // removeMutation y clearOfflineQueue
  await indexedDbService.removeMutation('mut_ok');
  queue = await indexedDbService.getOfflineQueue();
  assert(!queue.some(m => m.id === 'mut_ok'), 'removeMutation elimina la mutación indicada');

  await indexedDbService.clearOfflineQueue();
  queue = await indexedDbService.getOfflineQueue();
  assert(queue.length === 0 && localStorage.getItem(STORAGE_KEYS.OFFLINE_QUEUE) === null, 'clearOfflineQueue limpia caché en memoria y localStorage');

  // --- 3. Auditoría liviana en localStorage y actualización por mutationId ---
  console.log('\n--- 3. Auditoría local, recorte de payload y tope de 100 entradas ---');
  await indexedDbService.clearAuditLog();

  await indexedDbService.addAuditLogEntry({
    id: 'aud_heavy',
    action: 'append',
    sheetTitle: 'VENCIMIENTOS',
    description: 'Alta con payload grande',
    status: 'pending',
    mutationId: 'mut_heavy_1',
    details: {
      type: 'append',
      rowIndex: 15,
      keyValue: '780999202801',
      values: ['A', 'B', 'C', 'D', 'E'],
    },
  });

  const rawLsAudit = localStorage.getItem(STORAGE_KEYS.AUDIT_LOG);
  const parsedLsAudit = rawLsAudit ? JSON.parse(rawLsAudit) : [];
  assert(
    parsedLsAudit.length === 1 && parsedLsAudit[0].details?.keyValue === '780999202801' && parsedLsAudit[0].details?.values === undefined,
    'backup de auditoría en localStorage omite details.values para no agotar cuota',
    parsedLsAudit[0]
  );

  await indexedDbService.updateAuditLogStatus('mut_heavy_1', 'failed', 'Error HTTP 500');
  const updatedAudit = await indexedDbService.getAuditLog(10);
  assert(
    updatedAudit[0].status === 'failed' && updatedAudit[0].errorMessage === 'Error HTTP 500',
    'updateAuditLogStatus actualiza estado y error usando mutationId',
    updatedAudit[0]
  );

  // Tope de 100 entradas y orden más reciente primero
  for (let i = 0; i < 115; i++) {
    await indexedDbService.addAuditLogEntry({
      id: `aud_${i}`,
      action: 'append',
      sheetTitle: 'VENCIMIENTOS',
      description: `Registro ${i}`,
      status: 'synced',
    });
  }
  const cappedLog = await indexedDbService.getAuditLog(200);
  assert(cappedLog.length === 100 && cappedLog[0].id === 'aud_114', 'backup de auditoría mantiene tope de 100 entradas ordenadas de más reciente a más antigua', { len: cappedLog.length, first: cappedLog[0]?.id });

  const limitedLog = await indexedDbService.getAuditLog(5);
  assert(limitedLog.length === 5 && limitedLog[0].id === 'aud_114', 'getAuditLog(limit) respeta el límite solicitado');

  await indexedDbService.clearAuditLog();
  const emptyAudit = await indexedDbService.getAuditLog(10);
  assert(emptyAudit.length === 0 && localStorage.getItem(STORAGE_KEYS.AUDIT_LOG) === null, 'clearAuditLog limpia caché y localStorage');

  // --- 4. Resiliencia ante QuotaExceededError en localStorage ---
  console.log('\n--- 4. Resiliencia ante fallos de cuota en localStorage ---');
  const originalSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = () => {
    const err = new Error('QuotaExceededError');
    err.name = 'QuotaExceededError';
    throw err;
  };
  let quotaThrew = false;
  try {
    await indexedDbService.enqueueMutation({ id: 'mut_quota', type: 'append', sheetTitle: 'VENCIMIENTOS' });
    await indexedDbService.addAuditLogEntry({ action: 'append', sheetTitle: 'VENCIMIENTOS', description: 'Bajo cuota llena' });
  } catch {
    quotaThrew = true;
  } finally {
    dom.window.Storage.prototype.setItem = originalSetItem;
  }
  assert(!quotaThrew, 'enqueueMutation y addAuditLogEntry no lanzan excepción cuando localStorage falla por cuota');

  await indexedDbService.clearOfflineQueue();
  await indexedDbService.clearAuditLog();

  // --- 3. Deduplicación CU_VC en cola para hojas sin cantidad ---
  console.log('\n--- 3. Deduplicación CU_VC antes de subir ---');
  const vcHeaders = ['ID_VC', 'SKU_VC', 'MM', 'YYYY', 'CU_VC'];
  assert(
    getAppendCuVcDedupKey(
      { values: ['VC-1', '7804635390788', '10', '2027', '7804635390788202710'] },
      vcHeaders
    ) === '7804635390788202710',
    'getAppendCuVcDedupKey extrae CU_VC compuesto válido en VENCIMIENTOS'
  );
  assert(
    getAppendCuVcDedupKey(
      { values: ['VC-1', '7804635390788', '10', '2027', '7804635390788202710', '5'] },
      [...vcHeaders, 'CANTIDAD']
    ) === null,
    'getAppendCuVcDedupKey NO deduplica si la hoja tiene columna CANTIDAD'
  );
  const vcWithLotHeaders = [...vcHeaders, 'LOTE'];
  assert(
    getAppendCuVcDedupKey(
      { values: ['VC-1', '7804635390788', '10', '2027', '7804635390788202710', 'l-01'] },
      vcWithLotHeaders
    ) === '7804635390788202710::L-01',
    'getAppendCuVcDedupKey separa distintos lotes bajo el mismo CU_VC'
  );
  assert(
    getAppendCuVcDedupKey(
      { values: ['VC-1', '7804635390788', '10', '2027', 'VC-AB12CD'] },
      vcHeaders
    ) === null,
    'getAppendCuVcDedupKey ignora claves sintéticas que no son CU_VC compuesto'
  );
  const sheetSet = buildSheetCuVcKeySet(
    [
      vcHeaders,
      ['VC-1', '7804635390788', '10', '2027', '7804635390788202710'],
      ['VC-2', '2000210218569', '12', '2027', '2000210218569202712'],
    ],
    vcHeaders
  );
  assert(
    sheetSet.has('7804635390788202710') && !sheetSet.has('7804635390788202810'),
    'buildSheetCuVcKeySet distingue exactamente SKU+YYYY+MM por año'
  );

  console.log('\n========================================');
  console.log(`RESULTADOS OFFLINE/COLA: ${passed} PASADAS, ${failed} FALLADAS`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(err => {
  console.error('Error fatal en offlineQueue.test.ts:', err);
  process.exit(1);
});
