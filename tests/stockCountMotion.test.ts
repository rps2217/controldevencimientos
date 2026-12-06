/**
 * Pruebas unitarias de Stock en Movimiento, desbloqueo BLIND al cerrar y seguridad de respaldo Apps Script.
 */

import { reconcileStockCountSession } from '../src/utils/stockCountUtils';
import {
  createNewCampaign,
  importPharmacySnapshotToCampaign,
  computeCampaignConsolidationMatrix,
  validateShiftMovementsInCampaign
} from '../src/utils/campaignUtils';
import { APPS_SCRIPT_TEMPLATE } from '../src/lib/appsScriptTemplate';
import { saveAuditRowsToDedicatedSheet } from '../src/lib/sheetsAuditLog';
import { StockCountSession, InventoryItem, CampaignSnapshotItem } from '../src/types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ FALLÓ: ${name}`);
  }
}

async function runTests() {
  console.log('\n========================================');
  console.log('PRUEBAS: Stock en Movimiento & Blind & Audit');
  console.log('========================================');

  // 1. BLIND IN_PROGRESS vs COMPLETED + campaignSnapshot fallback
  const HEADERS = ['SKU_VC', 'PRODUCTO_VC', 'CANTIDAD'];
  const sheetItems: InventoryItem[] = [{ _rowIndex: 2, SKU_VC: '780100', PRODUCTO_VC: 'Paracetamol', CANTIDAD: '40' }];
  const snapshot: Record<string, CampaignSnapshotItem> = {
    '780100': {
      sku: '780100',
      descripcion: 'Paracetamol 500mg',
      proveedor: 'Lab Chile',
      stockTeorico: 25,
      fechaCarga: '2026-12-06T10:00:00.000Z'
    }
  };

  const blindInProgress: StockCountSession = {
    id: 's-blind-1',
    nombre: 'Mueble A',
    modo: 'BLIND',
    requiereVencimiento: false,
    hojaOrigen: 'main',
    estado: 'IN_PROGRESS',
    fechaInicio: '2026-12-06T10:00:00.000Z',
    conteos: [{ id: 'c1', sku: '780100', descripcion: 'Paracetamol', cantidad: 25, timestamp: '2026-12-06T10:05:00.000Z' }]
  };

  const resBlindOpen = reconcileStockCountSession(blindInProgress, sheetItems, HEADERS, [], snapshot);
  assert(resBlindOpen[0]?.teorico === 0, 'BLIND IN_PROGRESS oculta teórico ERP incluso si existe snapshot');
  assert(resBlindOpen[0]?.contado === 25, 'BLIND IN_PROGRESS conserva el conteo físico');

  const blindCompleted: StockCountSession = {
    ...blindInProgress,
    id: 's-blind-2',
    estado: 'COMPLETED',
    fechaCierre: '2026-12-06T10:30:00.000Z'
  };

  const resBlindClosedSnap = reconcileStockCountSession({ ...blindCompleted }, sheetItems, HEADERS, [], snapshot);
  assert(resBlindClosedSnap[0]?.teorico === 25, 'BLIND COMPLETED desbloquea teórico desde campaignSnapshot');
  assert(resBlindClosedSnap[0]?.diferencia === 0 && resBlindClosedSnap[0]?.estado === 'CUADRADO', 'BLIND COMPLETED cuadra contra campaignSnapshot');

  const resBlindClosedSheet = reconcileStockCountSession({ ...blindCompleted }, sheetItems, HEADERS, []);
  assert(resBlindClosedSheet[0]?.teorico === 40, 'BLIND COMPLETED recurre a sheetItems cuando no hay campaignSnapshot');

  // 2. Stock en Movimiento: Foto Inicial + Foto Cierre + validateShiftMovementsInCampaign
  let camp = createNewCampaign('Campaña Turno Abierto', 'Local 101');

  const snapInitRes = importPharmacySnapshotToCampaign(
    camp,
    [
      { SKU: 'SKU-VENTA', Descripción: 'Producto Con Venta', Proveedor: 'Lab A', Stock: 10 },
      { SKU: 'SKU-FIJO', Descripción: 'Producto Estable', Proveedor: 'Lab A', Stock: 20 },
      { SKU: 'SKU-PERDIDA', Descripción: 'Producto Con Merma', Proveedor: 'Lab B', Stock: 15 }
    ],
    ['SKU', 'Descripción', 'Proveedor', 'Stock'],
    'ERP_Inicial.xlsx',
    'INICIAL'
  );
  camp = snapInitRes.updatedCampaign;
  assert(camp.snapshotInicialBase?.['SKU-VENTA']?.stockTeorico === 10, 'Foto INICIAL guarda snapshotInicialBase');
  assert(camp.historialSnapshots[0]?.rolCarga === 'INICIAL', 'Historial registra rol INICIAL');

  // Operario pistolea SKU-VENTA = 8 (antes de venderse 3 unidades: inicial 10, cierre 7 => 8 cae en [7, 10])
  // Operario pistolea SKU-PERDIDA = 9 (inicial 15, cierre 15 => diferencia real -6, NO explicada)
  const sessMotion: StockCountSession = {
    id: 's-motion',
    nombre: 'Góndola 1',
    modo: 'BLIND',
    requiereVencimiento: false,
    hojaOrigen: 'main',
    estado: 'COMPLETED',
    fechaInicio: '2026-12-06T11:00:00.000Z',
    conteos: [
      { id: 'm1', sku: 'SKU-VENTA', descripcion: 'Producto Con Venta', cantidad: 8, timestamp: '2026-12-06T11:10:00.000Z' },
      { id: 'm2', sku: 'SKU-FIJO', descripcion: 'Producto Estable', cantidad: 20, timestamp: '2026-12-06T11:12:00.000Z' },
      { id: 'm3', sku: 'SKU-PERDIDA', descripcion: 'Producto Con Merma', cantidad: 9, timestamp: '2026-12-06T11:15:00.000Z' }
    ]
  };

  const snapCloseRes = importPharmacySnapshotToCampaign(
    camp,
    [
      { SKU: 'SKU-VENTA', Descripción: 'Producto Con Venta', Proveedor: 'Lab A', Stock: 7 },
      { SKU: 'SKU-FIJO', Descripción: 'Producto Estable', Proveedor: 'Lab A', Stock: 20 },
      { SKU: 'SKU-PERDIDA', Descripción: 'Producto Con Merma', Proveedor: 'Lab B', Stock: 15 }
    ],
    ['SKU', 'Descripción', 'Proveedor', 'Stock'],
    'ERP_Cierre.xlsx',
    'CIERRE'
  );
  camp = snapCloseRes.updatedCampaign;
  assert(camp.movimientosErpDetectados?.['SKU-VENTA'] === 3, 'Foto CIERRE calcula movimiento neto ERP (10 - 7 = 3)');

  const matrixBefore = computeCampaignConsolidationMatrix(camp, [sessMotion]);
  const ventaRow = matrixBefore.discrepancias.find(r => r.sku === 'SKU-VENTA');
  const perdidaRow = matrixBefore.discrepancias.find(r => r.sku === 'SKU-PERDIDA');
  assert(ventaRow?.explicadoPorMovimiento === true, 'Discrepancia dentro de [Cierre=7, Inicial=10] se marca explicadoPorMovimiento=true');
  assert(perdidaRow?.explicadoPorMovimiento === false, 'Discrepancia fuera de rango de movimiento no se marca como explicada');

  const validated = validateShiftMovementsInCampaign(camp, matrixBefore.discrepancias);
  assert(validated.validatedCount === 1, 'validateShiftMovementsInCampaign valida exactamente 1 SKU explicado por movimiento');
  const matrixAfter = computeCampaignConsolidationMatrix(validated.updatedCampaign, [sessMotion]);
  assert(matrixAfter.discrepancias.some(r => r.sku === 'SKU-PERDIDA'), 'La merma real permanece en discrepancias');
  assert(matrixAfter.cuadrados.some(r => r.sku === 'SKU-VENTA' && r.esCerrado), 'SKU explicado por movimiento pasa a Cuadrados / Validados');

  // 3. Seguridad Apps Script: setValues ANTES de clearContent en setSheetData
  const setSheetDataIdx = APPS_SCRIPT_TEMPLATE.indexOf("action === 'setSheetData'");
  const block = APPS_SCRIPT_TEMPLATE.slice(setSheetDataIdx, setSheetDataIdx + 2200);
  const setValuesIdx = block.indexOf('.setValues(normalizedData)');
  const clearContentIdx = block.indexOf('.clearContent()');
  assert(setValuesIdx > 0 && clearContentIdx > setValuesIdx, 'APPS_SCRIPT_TEMPLATE escribe setValues(normalizedData) ANTES de clearContent() en setSheetData');

  // 4. Error explícito si el respaldo en _AUDITORIA_INVENTARIO falla por completo (sin falso success: true)
  const originalFetch = globalThis.fetch;
  const localStorageStub: Record<string, string> = {
    appsheet_clone_scriptUrl: 'https://mock-apps-script.example.invalid/exec',
    appsheet_clone_securityToken: ''
  };
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => localStorageStub[k] ?? null,
    setItem: (k: string, v: string) => { localStorageStub[k] = v; },
    removeItem: (k: string) => { delete localStorageStub[k]; },
    clear: () => { Object.keys(localStorageStub).forEach(k => delete localStorageStub[k]); },
    key: (i: number) => Object.keys(localStorageStub)[i] ?? null,
    get length() { return Object.keys(localStorageStub).length; }
  };
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Permiso denegado en Script' }), { status: 200 });

  let auditThrewOnJsonError = false;
  try {
    await saveAuditRowsToDedicatedSheet('_AUDITORIA_INVENTARIO', [
      { ID_AUDITORIA: 'a1', CAMPANA: 'Test', SKU: '780100', ESTADO_AUDITORIA: 'CUADRADO_OK', STOCK_FISICO: 10, STOCK_TEORICO: 10 }
    ]);
  } catch (err) {
    auditThrewOnJsonError = err instanceof Error && /No se pudo guardar|Permiso denegado/i.test(err.message);
  }

  // Fallback loop failure: getSheetData succeeds with header row, setSheetData fails, appendRow fails
  let callCount = 0;
  globalThis.fetch = async () => {
    callCount++;
    if (callCount === 1) {
      return new Response(JSON.stringify({ values: [['ID_AUDITORIA', 'CAMPANA', 'SKU', 'ESTADO_AUDITORIA', 'STOCK_FISICO', 'STOCK_TEORICO']] }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'Fallo escritura fila' }), { status: 200 });
  };
  let auditThrewOnLoopFail = false;
  try {
    await saveAuditRowsToDedicatedSheet('_AUDITORIA_INVENTARIO', [
      { ID_AUDITORIA: 'a1', CAMPANA: 'Test', SKU: '780100', ESTADO_AUDITORIA: 'CUADRADO_OK', STOCK_FISICO: 10, STOCK_TEORICO: 10 }
    ]);
  } catch (err) {
    auditThrewOnLoopFail = err instanceof Error && /No se pudo guardar en "_AUDITORIA_INVENTARIO"/i.test(err.message);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert(auditThrewOnJsonError && auditThrewOnLoopFail, 'saveAuditRowsToDedicatedSheet lanza error explícito cuando Apps Script falla (no devuelve éxito falso)');

  console.log(`\nResultado: ${passed} pasaron, ${failed} fallaron.`);
  if (failed > 0) process.exit(1);
}

void runTests();
