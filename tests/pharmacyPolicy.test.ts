/**
 * Suite de pruebas doradas para la lógica crítica de farmacia (Fase 1):
 * 1. Validación y formateo de RUT chileno (Módulo 11).
 * 2. Cálculo exacto de FECHA_RETIRO (exact_days, end_of_month, calendar_months, bisiesto, 0 días).
 * 3. Clasificación segura de política (CANJE vs MERMA sin falsos positivos como "rotación baja").
 * 4. Jerarquía estricta de resolución de políticas, modos explícitos, alertas y ausencia de política.
 * 5. Conservación de lotes distintos (LOTE) dentro del mismo mes en CU_VC.
 * 6. Auditoría pura de integridad de datos de farmacia (proveedores, RUT, duplicados, huérfanos).
 * 7. Separación de índices de políticas por RUT, proveedor y familia en el motor de fórmulas.
 */

import { isValidChileanRut, formatChileanRut } from '../src/utils/textNormalization';
import {
  calculateWithdrawalDate,
  classifyPolicyAction,
  detectPolicyActionType,
  resolveSearchCandidates,
  matchesSearchTerm
} from '../src/utils/pureCalculations';
import {
  getMasterPoliciesIndex,
  resolveItemPolicyAndRetiro
} from '../src/utils/policyResolver';
import { STANDARD_VIRTUAL_PRESETS } from '../src/utils/virtualColumnsEvaluator';
import { evaluateAppSheetFormula } from '../src/utils/appSheetFormulaEngine';
import {
  ensureCacheForBackend,
  syncMemoryCacheFromItems,
  getMemoryCachedSheet,
  invalidateMemoryCachedSheet
} from '../src/features/inventory/hooks/sheetMemoryCache';
import {
  extractCuVcFromRow,
  findExistingItemByCuVc,
  consolidateBatchByCuVc
} from '../src/utils/cuVcConsolidator';
import { validatePharmacyDataHealth } from '../src/utils/pharmacyDataHealth';
import { buildFormulaIndexes } from '../src/utils/formula/formulaTypes';
import { parseGs1Barcode, formatGs1Summary } from '../src/utils/gs1Parser';
import {
  buildLocalRelationalSnapshot,
  simulatePolicyChange,
  buildFefoWithdrawalQueue,
  detectPolicyDivergences,
  computeSupplierExposure
} from '../src/utils/localRelationalStore';
import {
  ALL_APP_MODULES,
  groupModulesByTier,
  isModuleEnabled
} from '../src/utils/modulesRegistry';
import type { InventoryItem, SheetRecord } from '../src/types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ FALLÓ: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function toIso(d: Date | null): string {
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function runTests() {
  console.log('\n========================================');
  console.log('PRUEBAS DORADAS: Dominio Farmacia (Fase 1)');
  console.log('========================================');

  // --- 1. RUT Chileno ---
  console.log('\n--- 1. Validación y formateo de RUT chileno ---');
  assert(isValidChileanRut('76.086.428-5') === true, 'RUT válido con puntos y guión');
  assert(isValidChileanRut('76086428-5') === true, 'RUT válido sin puntos');
  assert(isValidChileanRut('760864285') === true, 'RUT válido continuo');
  assert(isValidChileanRut('11111111-1') === true, 'RUT 11111111-1 válido');
  assert(isValidChileanRut('76.086.428-9') === false, 'RUT con dígito verificador incorrecto falla');
  assert(isValidChileanRut('123') === false, 'RUT demasiado corto falla');
  assert(isValidChileanRut('') === false, 'RUT vacío falla');
  assert(isValidChileanRut('10000013-K') === true, 'RUT con DV K válido (mayúscula)');
  assert(isValidChileanRut('10000013-k') === true, 'RUT con DV k válido (minúscula)');
  assert(formatChileanRut('760864285') === '76.086.428-5', 'formatChileanRut formatea correctamente');

  // --- 2. calculateWithdrawalDate ---
  console.log('\n--- 2. Cálculo exacto de fecha de retiro ---');
  const dJune30 = new Date(2026, 5, 30); // 2026-06-30
  assert(
    toIso(calculateWithdrawalDate(dJune30, 15, 'exact_days')) === '2026-06-15',
    'exact_days: 15 días antes de 2026-06-30 es 2026-06-15 (sin redondeo a 30)'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 45, 'exact_days')) === '2026-05-16',
    'exact_days: 45 días antes de 2026-06-30 es 2026-05-16 (sin redondeo a 60)'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 60)) === '2026-05-01',
    'modo por defecto es exact_days (60 días antes de 2026-06-30)'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 90, 'exact_days')) === '2026-04-01',
    'exact_days: 90 días antes de 2026-06-30 es 2026-04-01'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 0, 'exact_days')) === '2026-06-30',
    'exact_days: 0 días devuelve la misma fecha de vencimiento'
  );
  const dLeap = new Date(2024, 2, 1); // 2024-03-01 (año bisiesto)
  assert(
    toIso(calculateWithdrawalDate(dLeap, 1, 'exact_days')) === '2024-02-29',
    'exact_days: respeta 29 de febrero en año bisiesto'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 45, 'end_of_month')) === '2026-04-30',
    'end_of_month: retrocede 2 meses calendario y cierra en fin de mes'
  );
  assert(
    toIso(calculateWithdrawalDate(dJune30, 60, 'calendar_months')) === '2026-04-30',
    'calendar_months: retrocede 2 meses calendario completos'
  );

  // --- 3. Clasificación segura de políticas ---
  console.log('\n--- 3. Clasificación segura de acción de política ---');
  assert(
    classifyPolicyAction('Rotación baja - Canje 60 días') === 'CANJE',
    '"Rotación baja - Canje 60 días" clasifica como CANJE (no falso MERMA)'
  );
  assert(
    classifyPolicyAction('Sin canje') === 'MERMA',
    '"Sin canje" clasifica como MERMA'
  );
  assert(
    classifyPolicyAction('Merma directa') === 'MERMA',
    '"Merma directa" clasifica como MERMA'
  );
  assert(
    classifyPolicyAction('No') === 'MERMA',
    '"No" clasifica como MERMA'
  );
  assert(
    classifyPolicyAction('Destrucción obligatoria') === 'MERMA',
    '"Destrucción obligatoria" clasifica como MERMA'
  );
  assert(
    classifyPolicyAction('Devolución laboratorio 90d') === 'CANJE',
    '"Devolución laboratorio 90d" clasifica como CANJE'
  );
  assert(
    classifyPolicyAction('') === 'UNKNOWN',
    'Texto vacío clasifica como UNKNOWN'
  );
  assert(
    detectPolicyActionType({ _rowIndex: 2, POLITICA: 'Rotación baja - Canje 60 días' }, ['POLITICA'], 'EXPIRED') === 'CANJE_PROVEEDOR',
    'detectPolicyActionType respeta clasificación segura CANJE_PROVEEDOR'
  );

  // --- 4. Jerarquía de resolución de políticas ---
  console.log('\n--- 4. Jerarquía y trazabilidad de policyResolver ---');
  const policies: SheetRecord[] = [
    {
      SKU: 'SKU-OVERRIDE',
      RUT_PROVEEDOR: '76.086.428-5',
      PROVEEDOR: 'LAB ALFA',
      FAMILIA: 'OTC',
      POLITICA: 'Sin canje - Merma directa',
      DIAS_RETIRO: 0
    },
    {
      RUT_PROVEEDOR: '76.086.428-5',
      PROVEEDOR: 'LAB ALFA',
      FAMILIA: 'DERMO',
      POLITICA: 'Canje Dermo 120 días',
      DIAS_RETIRO: 120
    },
    {
      RUT_PROVEEDOR: '76.086.428-5',
      PROVEEDOR: 'LAB ALFA',
      POLITICA: 'Canje General 60 días',
      DIAS_RETIRO: 60
    },
    {
      PROVEEDOR: 'FARMALAB',
      POLITICA: 'Canje 45 días',
      DIAS_RETIRO: 45,
      MODO_CALCULO: 'exact_days'
    },
    {
      FAMILIA: 'SUPLEMENTOS',
      POLITICA: 'Canje Suplementos 90 días',
      DIAS_RETIRO: 90
    }
  ];

  const products: SheetRecord[] = [
    { SKU: 'SKU-OVERRIDE', DESCRIPCION: 'Producto especial', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', FAMILIA: 'OTC' },
    { SKU: 'SKU-DERMO', DESCRIPCION: 'Crema solar', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', FAMILIA: 'DERMO' },
    { SKU: 'SKU-GEN', DESCRIPCION: 'Ibuprofeno 400', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', FAMILIA: 'ANALGESICOS' },
    { SKU: 'SKU-NOM', DESCRIPCION: 'Jarabe tos', PROVEEDOR: 'FARMALAB', FAMILIA: 'RESPIRATORIO' },
    { SKU: 'SKU-FAM', DESCRIPCION: 'Omega 3', PROVEEDOR: 'PROV DESCONOCIDO', FAMILIA: 'SUPLEMENTOS' },
    { SKU: 'SKU-NO-POL', DESCRIPCION: 'Producto con LAB ALFA en descripción pero otro prov', PROVEEDOR: 'OTRO LAB', FAMILIA: 'VARIOS' },
    { SKU: 'SKU-BAD-RUT', DESCRIPCION: 'Test RUT malo', RUT_PROVEEDOR: '12.345.678-9', PROVEEDOR: 'LAB MALO', FAMILIA: 'VARIOS' }
  ];

  const headers = ['SKU', 'DESCRIPCION', 'FECHA_VC', 'CANTIDAD', 'POLITICA', 'DIAS_RETIRO', 'FECHA_RETIRO', 'LOTE'];
  const idx = getMasterPoliciesIndex([
    ...policies,
    { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', POLITICA: 'Duplicado 30 días', DIAS_RETIRO: 30 }
  ]);
  assert(idx.duplicateRutCount >= 1, 'Detecta múltiples reglas generales bajo el mismo RUT en el índice');

  const rOverride = resolveItemPolicyAndRetiro({ SKU: 'SKU-OVERRIDE', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rOverride.matchLevel === 'sku_override', 'SKU override tiene mayor prioridad');
  assert(rOverride.diasRetiro === 0 && rOverride.actionType === 'MERMA', 'SKU override aplica 0 días y acción MERMA');

  const rRutFam = resolveItemPolicyAndRetiro({ SKU: 'SKU-DERMO', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rRutFam.matchLevel === 'provider_family', 'RUT + Familia gana sobre RUT general');
  assert(rRutFam.diasRetiro === 120, 'RUT + Familia aplica 120 días');

  const rRut = resolveItemPolicyAndRetiro({ SKU: 'SKU-GEN', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rRut.matchLevel === 'provider_rut' && rRut.diasRetiro === 60, 'RUT general resuelve 60 días');

  const rName = resolveItemPolicyAndRetiro({ SKU: 'SKU-NOM', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rName.matchLevel === 'provider_name' && rName.diasRetiro === 45 && rName.fechaRetiroIso === '2026-05-16', 'Nombre exacto + exact_days calcula 2026-05-16');

  const rFam = resolveItemPolicyAndRetiro({ SKU: 'SKU-FAM', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rFam.matchLevel === 'family' && rFam.diasRetiro === 90, 'Familia exacta resuelve 90 días');

  const rNoMatch = resolveItemPolicyAndRetiro({ SKU: 'SKU-NO-POL', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rNoMatch.hasExplicitPolicy === false && rNoMatch.actionType === 'SIN_POLITICA', 'No hace match inseguro por descripción del producto');
  assert(rNoMatch.warnings.length > 0, 'Emite advertencia explícita cuando no hay política');

  const rBadRut = resolveItemPolicyAndRetiro({ SKU: 'SKU-BAD-RUT', FECHA_VC: '2026-06-30' }, headers, products, policies);
  assert(rBadRut.warnings.some(w => /RUT/i.test(w)), 'Advierte cuando el RUT del proveedor es inválido');

  const rDiverge = resolveItemPolicyAndRetiro({ SKU: 'SKU-GEN', FECHA_VC: '2026-06-30', DIAS_RETIRO: '30' }, headers, products, policies);
  assert(rDiverge.warnings.some(w => /difiere/i.test(w)), 'Advierte cuando días manuales difieren de la política');

  // --- 5. Lotes distintos dentro del mismo mes (CU_VC) ---
  console.log('\n--- 5. Conservación de lotes distintos en CU_VC ---');
  const lotA = extractCuVcFromRow({ SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-A' }, headers);
  const lotB = extractCuVcFromRow({ SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-B' }, headers);
  assert(lotA.cuVc === lotB.cuVc, 'Mismo SKU+YYYY+MM comparte base cuVc');
  assert(lotA.lotKey !== lotB.lotKey, 'Lotes distintos producen lotKey distintos');

  const existing: InventoryItem[] = [
    { _rowIndex: 2, SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-A', CANTIDAD: '5', CU_VC: lotA.cuVc }
  ];
  assert(
    findExistingItemByCuVc({ SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-B', CANTIDAD: '3' }, existing, headers).exists === false,
    'findExistingItemByCuVc NO fusiona cuando ambos registros tienen lotes distintos'
  );
  assert(
    findExistingItemByCuVc({ SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-A', CANTIDAD: '2' }, existing, headers).exists === true,
    'findExistingItemByCuVc SÍ encuentra coincidencia para el mismo lote'
  );

  const consolidated = consolidateBatchByCuVc(
    [
      { SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-A', CANTIDAD: '5' },
      { SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-B', CANTIDAD: '3' },
      { SKU: '1001', FECHA_VC: '2026-06-30', LOTE: 'L-A', CANTIDAD: '2' }
    ],
    headers
  );
  assert(consolidated.consolidatedRows.length === 2, 'consolidateBatchByCuVc mantiene 2 filas separadas (L-A y L-B)');
  const rowA = consolidated.consolidatedRows.find(r => r.LOTE === 'L-A');
  const rowB = consolidated.consolidatedRows.find(r => r.LOTE === 'L-B');
  assert(String(rowA?.CANTIDAD) === '7' && String(rowB?.CANTIDAD) === '3', 'consolidateBatchByCuVc suma solo dentro del mismo lote');

  // --- 6. Auditoría de integridad de datos de farmacia ---
  console.log('\n--- 6. Auditoría de integridad de datos de farmacia ---');
  const health = validatePharmacyDataHealth({
    products: [
      { SKU: 'P1', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB UNO' },
      { SKU: 'P2', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LABORATORIO UNO SPA' },
      { SKU: 'P3', RUT_PROVEEDOR: '12.345.678-9', PROVEEDOR: 'LAB INVALIDO' }
    ],
    policies: [
      { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB UNO', POLITICA: 'Canje 60d', DIAS_RETIRO: 60 },
      { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB UNO', POLITICA: 'Canje 90d', DIAS_RETIRO: 90 }
    ],
    items: [
      { _rowIndex: 2, SKU: 'P1', FECHA_VC: '2026-06-30', LOTE: 'A1' },
      { _rowIndex: 3, SKU: 'P1', FECHA_VC: '2026-06-30', LOTE: 'A2' },
      { _rowIndex: 4, SKU: 'NO-EXISTE', FECHA_VC: '2026-06-30' }
    ],
    headers
  });

  assert(health.stats.invalidRutCount >= 1, 'Detecta RUT inválido en auditoría');
  assert(health.stats.duplicatePolicyRuts >= 1, 'Detecta RUT duplicado en políticas');
  assert(health.stats.suppliersWithoutPolicy >= 1, 'Detecta proveedor sin política');
  assert(health.stats.orphanSkuCount >= 1, 'Detecta SKU huérfano en inventario');
  assert(health.issues.some(i => i.code === 'CONFLICTING_SUPPLIER_NAME'), 'Detecta nombres distintos para el mismo RUT');
  assert(health.issues.some(i => i.code === 'DUPLICATE_LOT_IN_MONTH'), 'Detecta múltiples lotes en el mismo mes');

  // --- 7. Índices separados en motor de fórmulas ---
  console.log('\n--- 7. Separación de índices en formulaTypes ---');
  const fIndexes = buildFormulaIndexes({
    products: [],
    policies: [
      { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'FARMACORP', FAMILIA: 'DERMO', DIAS_RETIRO: 90 }
    ]
  });
  assert(Boolean(fIndexes.policiesByRut?.has('76.086.4285')), 'policiesByRut indexa el RUT normalizado');
  assert(Boolean(fIndexes.policiesByProvider?.has('farmacorp')), 'policiesByProvider indexa el proveedor');
  assert(Boolean(fIndexes.policiesByFamily?.has('dermo')), 'policiesByFamily indexa la familia');
  assert(!fIndexes.policiesByProvider?.has('dermo'), 'policiesByProvider no se contamina con familia');

  // --- 8. Parser farmacéutico GS1 DataMatrix ---
  console.log('\n--- 8. Parser farmacéutico GS1 DataMatrix ---');
  const gs1Paren = parseGs1Barcode('(01)07801234567890(17)270630(10)LOT99');
  assert(gs1Paren.isGs1 === true, 'Detecta GS1 en formato con paréntesis');
  assert(gs1Paren.ean13Candidate === '7801234567890', 'Extrae EAN-13 desde GTIN-14');
  assert(gs1Paren.expiryIso === '2027-06-30' && gs1Paren.expiryDisplay === '30/06/2027', 'Extrae fecha de vencimiento YYMMDD');
  assert(gs1Paren.lot === 'LOT99', 'Extrae lote en mayúsculas');
  assert(formatGs1Summary(gs1Paren).includes('7801234567890'), 'formatGs1Summary incluye EAN');

  const gs1Raw = parseGs1Barcode(']d201078099998888771728020010ABC12\u001D21SER555');
  assert(gs1Raw.isGs1 === true, 'Detecta GS1 crudo con prefijo ]d2 y separador FNC1');
  assert(gs1Raw.expiryIso === '2028-02-29', 'Aplica regla GS1 DD=00 a fin de mes bisiesto (2028-02-29)');
  assert(gs1Raw.lot === 'ABC12' && gs1Raw.serial === 'SER555', 'Separa correctamente lote y número de serie');

  const plainEan = parseGs1Barcode('7801234567890');
  assert(plainEan.isGs1 === false && plainEan.lookupCandidates[0] === '7801234567890', 'EAN-13 normal pasa sin alteración');

  // --- 9. Motor relacional local: simulador y cola FEFO ---
  console.log('\n--- 9. Motor relacional local (Simulador & Cola FEFO) ---');
  const snapshot = buildLocalRelationalSnapshot({
    products: [
      { SKU: 'M1', DESCRIPCION: 'Med A', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', FAMILIA: 'OTC' },
      { SKU: 'M2', DESCRIPCION: 'Med B', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', FAMILIA: 'OTC' },
      { SKU: 'M3', DESCRIPCION: 'Med C', RUT_PROVEEDOR: '11.111.111-1', PROVEEDOR: 'LAB BETA', FAMILIA: 'DERMO' }
    ],
    policies: [
      { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ALFA', POLITICA: 'Canje 60 días', DIAS_RETIRO: 60 },
      { RUT_PROVEEDOR: '11.111.111-1', PROVEEDOR: 'LAB BETA', POLITICA: 'Sin canje', DIAS_RETIRO: 0 }
    ],
    items: [
      { _rowIndex: 2, SKU: 'M1', FECHA_VC: '2026-07-15', CANTIDAD: '10', LOTE: 'L1' },
      { _rowIndex: 3, SKU: 'M2', FECHA_VC: '2026-08-30', CANTIDAD: '5', LOTE: 'L2' },
      { _rowIndex: 4, SKU: 'M3', FECHA_VC: '2026-05-05', CANTIDAD: '4', LOTE: 'L3' }
    ],
    headers
  });

  const simRef = new Date(2026, 4, 1); // 2026-05-01
  const sim = simulatePolicyChange(
    snapshot,
    { targetRut: '76.086.428-5', newDiasRetiro: 90, newCalculationMode: 'exact_days' },
    simRef
  );
  assert(sim.affectedRows === 2 && sim.affectedUnits === 15, 'Simulador afecta solo los 2 registros / 15 u. del proveedor');
  assert(sim.averageDeltaDays === -30 && sim.movedEarlierCount === 2, 'Subir de 60d a 90d adelanta el retiro en -30 días');
  assert(sim.newlyUrgentCount === 1, 'Detecta exactamente 1 registro que pasa a tramo urgente (M1: 2026-05-16 → 2026-04-16)');

  const fefo = buildFefoWithdrawalQueue(snapshot, simRef);
  assert(fefo.entries.length === 3, 'Cola FEFO incluye todos los registros');
  assert(fefo.entries[0].sku === 'M3' && fefo.entries[1].sku === 'M1', 'Cola FEFO ordena por fecha de retiro (M3 2026-05-05 antes que M1 2026-05-16)');
  assert(fefo.entries[0].recommendedAction === 'MERMA_DIRECTA', 'M3 (Sin canje, +4d) recomienda MERMA_DIRECTA');
  assert(fefo.entries[1].recommendedAction === 'VENTA_DRENAJE', 'M1 (Canje, +15d) recomienda VENTA_DRENAJE');

  // 10. Búsqueda principal con lectura GS1 DataMatrix / GS1-128
  const gs1SearchParen = '(01)07801234567890(17)270630(10)lotabc'.toLowerCase();
  const gs1Candidates = resolveSearchCandidates(gs1SearchParen);
  assert(gs1Candidates.includes('7801234567890') && gs1Candidates.includes('07801234567890'), 'resolveSearchCandidates extrae EAN-13 y GTIN-14 de GS1');
  assert(resolveSearchCandidates('paracetamol').length === 1 && resolveSearchCandidates('paracetamol')[0] === 'paracetamol', 'Búsqueda normal mantiene el término sin cambios');
  const gs1Row = { SKU: '7801234567890', DESCRIPCION: 'Paracetamol 500mg', LOTE: 'LOTABC' };
  assert(matchesSearchTerm(gs1Row, ['DESCRIPCION'], gs1SearchParen), 'matchesSearchTerm ubica fila por EAN-13 al pegar/escanear GS1');
  assert(matchesSearchTerm(gs1Row, ['DESCRIPCION'], '01078012345678901727063010lotabc'), 'matchesSearchTerm soporta GS1 plano sin paréntesis');
  assert(!matchesSearchTerm({ SKU: '9999999999999', DESCRIPCION: 'Otro', LOTE: 'XYZ' }, ['DESCRIPCION'], gs1SearchParen), 'matchesSearchTerm no genera falsos positivos con otro SKU');

  // 11. Fase A: FECHA_RETIRO_CALC exacto, customAliases en policyResolver y sheetMemoryCache
  const calcPreset = STANDARD_VIRTUAL_PRESETS.FECHA_RETIRO_CALC;
  const formulaRes = evaluateAppSheetFormula(calcPreset.formula || '', {
    row: { FECHA_VC: '2026-06-30', DIAS_RETIRO: '45' },
    headers: ['FECHA_VC', 'DIAS_RETIRO']
  });
  assert(
    formulaRes.success && formulaRes.stringValue === '2026-05-16',
    `FECHA_RETIRO_CALC calcula días exactos (esperado 2026-05-16, obtenido ${formulaRes.stringValue})`
  );

  const customAliases = {
    rut_proveedor: ['COD_TRIBUTARIO'],
    proveedor: ['LAB_ORIGEN'],
    politica: ['ACUERDO_LAB'],
    categoria: ['LINEA_FARMA']
  };
  const aliasedPolicies = [
    { COD_TRIBUTARIO: '76.086.428-5', LAB_ORIGEN: 'LAB CUSTOM', ACUERDO_LAB: 'Canje 45 días', DIAS_RETIRO: '45' }
  ];
  const noAliasIdx = getMasterPoliciesIndex(aliasedPolicies);
  const withAliasIdx = getMasterPoliciesIndex(aliasedPolicies, customAliases);
  assert(
    noAliasIdx.findMatchWithReason('76.086.428-5', 'LAB CUSTOM').record === null,
    'Sin customAliases no resuelve columnas personalizadas no estándar'
  );
  assert(
    withAliasIdx.findMatchWithReason('76.086.428-5', 'LAB CUSTOM').matchLevel === 'provider_rut',
    'Con customAliases sí invalida caché e indexa por RUT personalizado'
  );

  ensureCacheForBackend('test-backend-a');
  syncMemoryCacheFromItems('Politicas_Canje', ['RUT', 'POLITICA'], [{ _rowIndex: 2, RUT: '76.086.428-5', POLITICA: 'Canje 60 días' }]);
  const cachedMem = getMemoryCachedSheet('Politicas_Canje');
  assert(
    Boolean(cachedMem && cachedMem.rows.length === 2 && cachedMem.rows[1][1] === 'Canje 60 días'),
    'syncMemoryCacheFromItems actualiza la caché en memoria de forma inmediata'
  );
  invalidateMemoryCachedSheet('Politicas_Canje');
  assert(getMemoryCachedSheet('Politicas_Canje') === undefined, 'invalidateMemoryCachedSheet limpia la hoja indicada');
  syncMemoryCacheFromItems('Catalogo_Productos', ['SKU'], [{ _rowIndex: 2, SKU: 'S1' }]);
  ensureCacheForBackend('test-backend-b');
  assert(getMemoryCachedSheet('Catalogo_Productos') === undefined, 'ensureCacheForBackend descarta caché al cambiar backend');

  // 12. Fase B: Detección de divergencias, exposición unificada de proveedores y customAliases en store relacional
  const divHeaders = ['SKU', 'DESCRIPCION', 'FECHA_VC', 'FECHA_RETIRO', 'DIAS_RETIRO', 'POLITICA', 'PROVEEDOR', 'CANTIDAD', 'FRC_EVEN'];
  const divProducts: SheetRecord[] = [
    { SKU: 'D1', DESCRIPCION: 'Med Div 1', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ACTUALIZADO', FAMILIA: 'OTC' },
    { SKU: 'D2', DESCRIPCION: 'Med Div 2', RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ACTUALIZADO', FAMILIA: 'OTC' }
  ];
  const divPolicies: SheetRecord[] = [
    { RUT_PROVEEDOR: '76.086.428-5', PROVEEDOR: 'LAB ACTUALIZADO', POLITICA: 'Canje 90 días', DIAS_RETIRO: '90' }
  ];
  const divItems: InventoryItem[] = [
    {
      _rowIndex: 2,
      SKU: 'D1',
      DESCRIPCION: 'Med Div 1',
      FECHA_VC: '2026-08-30',
      FECHA_RETIRO: '01/07/2026', // desactualizado (60d en vez de 90d = 01/06/2026)
      DIAS_RETIRO: '60',
      POLITICA: 'Canje 60 días',
      PROVEEDOR: 'LAB ANTIGUO',
      CANTIDAD: '12',
      FRC_EVEN: 'VENCIMIENTO'
    },
    {
      _rowIndex: 3,
      SKU: 'D2',
      DESCRIPCION: 'Med Div 2',
      FECHA_VC: '2026-08-30',
      FECHA_RETIRO: '2026-06-01', // ya alineado con 90 días en formato ISO
      DIAS_RETIRO: '90',
      POLITICA: 'Canje 90 días',
      PROVEEDOR: 'LAB ACTUALIZADO',
      CANTIDAD: '4',
      FRC_EVEN: 'VENCIMIENTO'
    },
    {
      _rowIndex: 4,
      SKU: 'D1',
      DESCRIPCION: 'Med Div 1',
      FECHA_VC: '2026-08-30',
      FECHA_RETIRO: '15/08/2026',
      DIAS_RETIRO: '15',
      POLITICA: 'Recepción corta',
      PROVEEDOR: 'LAB ANTIGUO',
      CANTIDAD: '3',
      FRC_EVEN: 'VENC. CERC.' // Incidencia FRC: jamás debe marcarse como divergencia de vencimiento
    }
  ];

  const divSnapshot = buildLocalRelationalSnapshot({
    products: divProducts,
    policies: divPolicies,
    items: divItems,
    headers: divHeaders
  });
  const divergences = detectPolicyDivergences(divSnapshot);
  assert(divergences.length === 1 && divergences[0].rowIndex === 2, 'detectPolicyDivergences detecta solo la fila #2 desactualizada e ignora FRC (#4)');
  assert(
    divergences[0].patchedValues.FECHA_RETIRO === '01/06/2026' &&
      divergences[0].patchedValues.DIAS_RETIRO === '90' &&
      divergences[0].patchedValues.POLITICA === 'Canje 90 días' &&
      divergences[0].patchedValues.PROVEEDOR === 'LAB ACTUALIZADO',
    'detectPolicyDivergences calcula patchedValues con la política vigente (90d -> 01/06/2026)'
  );

  // Tras aplicar el patch, no deben quedar divergencias
  const syncedItems = divItems.map(it =>
    it._rowIndex === 2 ? { ...it, ...divergences[0].patchedValues } : it
  );
  const syncedSnapshot = buildLocalRelationalSnapshot({
    products: divProducts,
    policies: divPolicies,
    items: syncedItems,
    headers: divHeaders
  });
  assert(detectPolicyDivergences(syncedSnapshot).length === 0, 'Cero divergencias tras aplicar el parche de sincronización');

  const exposure = computeSupplierExposure(divSnapshot, divergences, new Date(2026, 5, 1)); // 2026-06-01
  assert(
    exposure.length === 1 &&
      exposure[0].skuCount === 2 &&
      exposure[0].totalUnits === 16 && // 12 + 4 (excluye la incidencia FRC de 3 u.)
      exposure[0].divergentCount === 1,
    `computeSupplierExposure consolida SKUs, unidades y divergencias del proveedor (obtenido skuCount=${exposure[0]?.skuCount}, totalUnits=${exposure[0]?.totalUnits})`
  );

  const aliasHealth = validatePharmacyDataHealth({
    products: [{ COD_ITEM: 'A1', COD_TRIBUTARIO: '76.086.428-5', LAB_ORIGEN: 'LAB ALIAS' }],
    policies: [{ COD_TRIBUTARIO: '76.086.428-5', LAB_ORIGEN: 'LAB ALIAS', ACUERDO_LAB: 'Canje 30 días', DIAS_RETIRO: '30' }],
    items: [{ _rowIndex: 2, COD_ITEM: 'A1', FECHA_VC: '2026-08-30', FRC_EVEN: 'VENCIMIENTO' }],
    headers: ['COD_ITEM', 'FECHA_VC', 'FRC_EVEN'],
    customAliases: {
      sku: ['COD_ITEM'],
      rut_proveedor: ['COD_TRIBUTARIO'],
      proveedor: ['LAB_ORIGEN'],
      politica: ['ACUERDO_LAB']
    }
  });
  assert(
    aliasHealth.stats.suppliersWithoutPolicy === 0 && aliasHealth.stats.itemsWithoutPolicy === 0 && aliasHealth.stats.orphanSkuCount === 0,
    'validatePharmacyDataHealth respeta customAliases en productos, políticas e inventario'
  );

  console.log('\n--- 13. Organización por niveles del registro de módulos (Fase C) ---');
  const groups = groupModulesByTier();
  assert(
    groups.length === 3 &&
      groups[0].tier === 'core' &&
      groups[1].tier === 'operational' &&
      groups[2].tier === 'advanced',
    'groupModulesByTier clasifica los módulos en 3 niveles ordenados (core, operational, advanced)'
  );
  const groupedIds = groups.flatMap(g => g.modules.map(m => m.id));
  assert(
    groupedIds.length === ALL_APP_MODULES.length &&
      new Set(groupedIds).size === ALL_APP_MODULES.length &&
      groups[0].modules.some(m => m.id === 'main') &&
      groups[0].modules.some(m => m.id === 'products') &&
      groups[0].modules.some(m => m.id === 'policies'),
    'Todos los módulos pertenecen exactamente a un nivel y el núcleo incluye main/products/policies'
  );
  assert(
    isModuleEnabled('main', { main: false }) === true &&
      isModuleEnabled('recepBultos', { recepBultos: false }) === false,
    'isModuleEnabled protege el módulo principal y permite ocultar módulos opcionales'
  );

  console.log(`\nResultado: ${passed} pasaron, ${failed} fallaron.`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
