/**
 * Motor relacional local en memoria sobre Google Sheets + IndexedDB (cero servicios externos).
 * Unifica en un solo snapshot indexado O(1):
 * - Productos (`productsBySku`)
 * - Proveedores virtuales (`suppliersByRut`, `suppliersByName`)
 * - Políticas de canje (`policiesIndex`)
 * - Inventario de vencimientos (`items`)
 *
 * Sobre este snapshot ofrece dos capacidades de Fase 3:
 * 1. Simulador de impacto ante cambios de política (`simulatePolicyChange`).
 * 2. Cola FEFO priorizada de retiro y rotación (`buildFefoWithdrawalQueue`).
 */
import type { InventoryItem, SheetRecord } from '../types';
import { findColumnBySemantic } from './columnAliases';
import {
  calculateWithdrawalDate,
  formatDisplayDate,
  formatInputDate,
  getEventCategory,
  isExpiryDomainItem,
  parseAnyDate,
  parseLocaleNumber,
  type WithdrawalCalculationMode
} from './pureCalculations';
import {
  getMasterPoliciesIndex,
  resolveItemPolicyAndRetiro,
  type MasterPoliciesIndex,
  type ResolvedItemPolicyInfo
} from './policyResolver';
import {
  validatePharmacyDataHealth,
  type SupplierEntity
} from './pharmacyDataHealth';
import { formatChileanRut, normalizeCleanText, normalizeRut } from './textNormalization';

export interface LocalRelationalItemEntry {
  item: InventoryItem;
  sku: string;
  description: string;
  lot: string;
  qty: number;
  providerName: string;
  providerRut: string;
  family: string;
  expiryDate: Date | null;
  expiryDisplay: string;
  resolvedPolicy: ResolvedItemPolicyInfo;
}

export interface LocalRelationalSnapshot {
  headers: string[];
  products: SheetRecord[];
  policies: SheetRecord[];
  items: InventoryItem[];
  customAliases?: Record<string, string[]>;
  productsBySku: Map<string, SheetRecord>;
  suppliers: SupplierEntity[];
  suppliersByRut: Map<string, SupplierEntity>;
  policiesIndex: MasterPoliciesIndex;
  resolvedItems: LocalRelationalItemEntry[];
  builtAt: number;
}

export type PolicyDivergenceReason =
  | 'fecha_retiro'
  | 'politica'
  | 'dias_retiro'
  | 'proveedor'
  | 'rut_proveedor';

export interface PolicyDivergenceItem {
  rowIndex: number;
  entityKey?: string;
  entityKeyCol?: string;
  sku: string;
  description: string;
  lot: string;
  qty: number;
  expiryDisplay: string;
  storedRetiro: string;
  resolvedRetiro: string;
  storedPolicy: string;
  resolvedPolicy: string;
  storedDays: string;
  resolvedDays: number;
  storedProvider: string;
  resolvedProvider: string;
  reasons: PolicyDivergenceReason[];
  patchedValues: Record<string, string>;
}

export interface SupplierExposureSummary extends SupplierEntity {
  supplierKey: string;
  skuCount: number;
  lotCount: number;
  totalUnits: number;
  urgentCount: number;
  urgentUnits: number;
  upcomingCount: number;
  divergentCount: number;
  policySummaries: string[];
}

export interface PolicySimulationInput {
  targetRut?: string;
  targetProvider?: string;
  targetFamily?: string;
  targetSku?: string;
  newDiasRetiro: number;
  newActionType?: 'CANJE' | 'MERMA';
  newCalculationMode?: WithdrawalCalculationMode;
}

export interface PolicySimulationSample {
  sku: string;
  description: string;
  lot: string;
  qty: number;
  expiryDisplay: string;
  previousRetiroDisplay: string;
  nextRetiroDisplay: string;
  deltaDays: number;
  previousBucket: FefoBucket;
  nextBucket: FefoBucket;
}

export interface PolicySimulationResult {
  affectedRows: number;
  affectedUnits: number;
  affectedSkus: number;
  movedEarlierCount: number;
  movedLaterCount: number;
  newlyUrgentCount: number;
  averageDeltaDays: number;
  samples: PolicySimulationSample[];
}

export type FefoBucket = 'EXPIRED' | 'RETIRE_7D' | 'UPCOMING_30D' | 'DRAINAGE_60D' | 'OK' | 'NO_DATE';

export type FefoRecommendedAction =
  | 'MERMA_DIRECTA'
  | 'CANJE_PROVEEDOR'
  | 'VENTA_DRENAJE'
  | 'REVISAR_SIN_POLITICA'
  | 'MANTENER_GONDOLA';

export interface FefoQueueEntry {
  sku: string;
  description: string;
  lot: string;
  qty: number;
  providerName: string;
  providerRut: string;
  family: string;
  expiryDisplay: string;
  retiroDisplay: string;
  daysToRetiro: number | null;
  daysToExpiry: number | null;
  bucket: FefoBucket;
  recommendedAction: FefoRecommendedAction;
  hasExplicitPolicy: boolean;
  warningsCount: number;
}

export interface FefoQueueResult {
  referenceDateIso: string;
  entries: FefoQueueEntry[];
  counts: Record<FefoBucket, number>;
  unitsByBucket: Record<FefoBucket, number>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function stripTime(d: Date): Date {
  const c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setHours(0, 0, 0, 0);
  return c;
}

function diffDays(target: Date, base: Date): number {
  return Math.round((stripTime(target).getTime() - stripTime(base).getTime()) / MS_PER_DAY);
}

function classifyFefoBucket(retiroDate: Date | null, expiryDate: Date | null, refDate: Date): FefoBucket {
  if (expiryDate && diffDays(expiryDate, refDate) < 0) return 'EXPIRED';
  const anchor = retiroDate || expiryDate;
  if (!anchor) return 'NO_DATE';
  const days = diffDays(anchor, refDate);
  if (days < 0) return 'EXPIRED';
  if (days <= 7) return 'RETIRE_7D';
  if (days <= 30) return 'UPCOMING_30D';
  if (days <= 60) return 'DRAINAGE_60D';
  return 'OK';
}

function pickRecommendedAction(
  bucket: FefoBucket,
  actionType: ResolvedItemPolicyInfo['actionType']
): FefoRecommendedAction {
  if (actionType === 'SIN_POLITICA' && bucket !== 'OK') return 'REVISAR_SIN_POLITICA';
  if (bucket === 'EXPIRED' || bucket === 'RETIRE_7D') {
    if (actionType === 'MERMA') return 'MERMA_DIRECTA';
    return 'CANJE_PROVEEDOR';
  }
  if (bucket === 'UPCOMING_30D' || bucket === 'DRAINAGE_60D') {
    return 'VENTA_DRENAJE';
  }
  return 'MANTENER_GONDOLA';
}

function pickRowField(row: SheetRecord, semanticCol: string | null | undefined, fallbacks: string[]): string {
  if (semanticCol && row[semanticCol] !== undefined && row[semanticCol] !== null) {
    const val = String(row[semanticCol]).trim();
    if (val) return val;
  }
  for (const key of fallbacks) {
    const val = row[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

/**
 * Construye el snapshot relacional local en una sola pasada O(N) para consultas instantáneas.
 */
export function buildLocalRelationalSnapshot(params: {
  products?: SheetRecord[];
  policies?: SheetRecord[];
  items?: InventoryItem[];
  headers?: string[];
  customAliases?: Record<string, string[]>;
}): LocalRelationalSnapshot {
  const { products = [], policies = [], items = [], customAliases } = params;
  const headers = params.headers && params.headers.length > 0
    ? params.headers
    : (items[0] ? Object.keys(items[0]).filter(k => !k.startsWith('_')) : []);

  const prodKeys = products[0] ? Object.keys(products[0]).filter(k => !k.startsWith('_')) : [];
  const prodSkuCol = prodKeys.length > 0 ? findColumnBySemantic(prodKeys, 'sku', customAliases) : undefined;
  const prodDescCol = prodKeys.length > 0 ? findColumnBySemantic(prodKeys, 'descripcion', customAliases) : undefined;
  const prodFamCol = prodKeys.length > 0 ? findColumnBySemantic(prodKeys, 'categoria', customAliases) : undefined;
  const prodProvCol = prodKeys.length > 0 ? findColumnBySemantic(prodKeys, 'proveedor', customAliases) : undefined;
  const prodRutCol = prodKeys.length > 0 ? findColumnBySemantic(prodKeys, 'rut_proveedor', customAliases) : undefined;

  const productsBySku = new Map<string, SheetRecord>();
  for (const prod of products) {
    const sku = pickRowField(prod, prodSkuCol, ['SKU', 'sku', 'CODIGO', 'codigo', 'COD_ARTICULO']).toLowerCase();
    if (sku && !productsBySku.has(sku)) {
      productsBySku.set(sku, prod);
    }
  }

  const policiesIndex = getMasterPoliciesIndex(policies, customAliases);
  const health = validatePharmacyDataHealth({ products, policies, items: [], headers, customAliases });
  const suppliersByRut = new Map<string, SupplierEntity>();
  for (const s of health.suppliers) {
    if (s.rut) suppliersByRut.set(s.rut, s);
  }

  const skuCol = findColumnBySemantic(headers, 'sku', customAliases);
  const descCol = findColumnBySemantic(headers, 'descripcion', customAliases);
  const lotCol = findColumnBySemantic(headers, 'lote', customAliases);
  const qtyCol = findColumnBySemantic(headers, 'cantidad', customAliases);
  const famCol = findColumnBySemantic(headers, 'categoria', customAliases);
  const vcCol = findColumnBySemantic(headers, 'fecha_vc', customAliases);

  const resolvedItems: LocalRelationalItemEntry[] = items.map(item => {
    const sku = pickRowField(item, skuCol, ['SKU', 'sku', 'CODIGO']);
    const prod = sku ? productsBySku.get(sku.toLowerCase()) : undefined;
    const description = pickRowField(item, descCol, ['DESCRIPCION', 'descripcion', 'PRODUCTO'])
      || (prod ? pickRowField(prod, prodDescCol, ['DESCRIPCION', 'NOMBRE', 'PRODUCTO']) : '');
    const lot = pickRowField(item, lotCol, ['LOTE', 'lote']).toUpperCase();
    const rawQty = pickRowField(item, qtyCol, ['CANTIDAD', 'cantidad', 'STOCK', 'UNIDADES']);
    const qty = rawQty ? Math.max(0, parseLocaleNumber(rawQty)) : 0;
    const family = pickRowField(item, famCol, ['FAMILIA', 'CATEGORIA', 'RUBRO'])
      || (prod ? pickRowField(prod, prodFamCol, ['FAMILIA', 'CATEGORIA', 'RUBRO', 'DEPARTAMENTO']) : '');

    const resolvedPolicy = resolveItemPolicyAndRetiro(item, headers, products, policies, customAliases);

    let expiryDate: Date | null = null;
    if (resolvedPolicy.expiryDateStr) {
      expiryDate = parseAnyDate(resolvedPolicy.expiryDateStr);
    }
    if (!expiryDate) {
      const rawVc = pickRowField(item, vcCol, ['FECHA_VC', 'fecha_vc', 'VENCIMIENTO']);
      expiryDate = rawVc ? parseAnyDate(rawVc) : null;
    }

    return {
      item,
      sku,
      description,
      lot,
      qty,
      providerName: resolvedPolicy.providerName || (prod ? pickRowField(prod, prodProvCol, ['PROVEEDOR', 'LABORATORIO']) : ''),
      providerRut: resolvedPolicy.providerRut || (prod ? pickRowField(prod, prodRutCol, ['RUT_PROVEEDOR', 'RUT PROVEEDOR', 'RUT']) : ''),
      family,
      expiryDate,
      expiryDisplay: expiryDate ? formatDisplayDate(expiryDate) : '-',
      resolvedPolicy
    };
  });

  return {
    headers,
    products,
    policies,
    items,
    customAliases,
    productsBySku,
    suppliers: health.suppliers,
    suppliersByRut,
    policiesIndex,
    resolvedItems,
    builtAt: Date.now()
  };
}

/**
 * Detecta qué filas de Vencimientos quedaron desactualizadas respecto de las
 * tablas maestras actuales (`Catalogo_Productos` y `Politicas_Canje`).
 * Excluye filas de incidencias (FRC) y registros sin fecha o sin política explícita vigente.
 */
export function detectPolicyDivergences(
  snapshot: LocalRelationalSnapshot,
  customAliasesOverride?: Record<string, string[]>
): PolicyDivergenceItem[] {
  const { headers, products, policies, resolvedItems } = snapshot;
  const customAliases = customAliasesOverride ?? snapshot.customAliases;
  if (headers.length === 0 || (products.length === 0 && policies.length === 0)) {
    return [];
  }

  const retCol = findColumnBySemantic(headers, 'fecha_retiro', customAliases);
  const polCol = findColumnBySemantic(headers, 'politica', customAliases);
  const diasCol =
    findColumnBySemantic(headers, 'dias_retiro', customAliases) ||
    findColumnBySemantic(headers, 'dias_anticipacion', customAliases);
  const provCol = findColumnBySemantic(headers, 'proveedor', customAliases);
  const rutCol = findColumnBySemantic(headers, 'rut_proveedor', customAliases);

  const divergences: PolicyDivergenceItem[] = [];

  for (const entry of resolvedItems) {
    const rowIndex = typeof entry.item._rowIndex === 'number' ? entry.item._rowIndex : -1;
    if (rowIndex < 2) continue;

    // Partición estricta: nunca tocar filas de incidencias (FRC / VENC. CERC.)
    const cat = getEventCategory(entry.item, headers);
    if (!isExpiryDomainItem(cat)) continue;
    if (!entry.expiryDate) continue;

    // Despojar la copia obsoleta almacenada en la fila para resolver contra la verdad maestra
    const strippedItem: InventoryItem = { ...entry.item };
    for (const k of [polCol, diasCol, retCol, 'POLITICA', 'politica', 'DIAS_RETIRO', 'dias_retiro', 'FECHA_RETIRO', 'fecha_retiro']) {
      if (k && Object.prototype.hasOwnProperty.call(strippedItem, k)) {
        delete strippedItem[k];
      }
    }

    const masterResolved = resolveItemPolicyAndRetiro(
      strippedItem,
      headers,
      products,
      policies,
      customAliases
    );

    if (!masterResolved.hasExplicitPolicy || !masterResolved.fechaRetiroDate) continue;

    const reasons: PolicyDivergenceReason[] = [];
    const patchedValues: Record<string, string> = {};

    const storedRetiroRaw = retCol ? String(entry.item[retCol] ?? '').trim() : '';
    const storedRetiroDate = storedRetiroRaw ? parseAnyDate(storedRetiroRaw) : null;
    const storedRetiroIso = storedRetiroDate ? formatInputDate(storedRetiroDate) : '';
    if (retCol && storedRetiroIso !== masterResolved.fechaRetiroIso) {
      reasons.push('fecha_retiro');
      patchedValues[retCol] = /^\d{4}-\d{2}-\d{2}$/.test(storedRetiroRaw)
        ? masterResolved.fechaRetiroIso
        : masterResolved.fechaRetiroDisplay;
    }

    const storedPolicyRaw = polCol ? String(entry.item[polCol] ?? '').trim() : '';
    if (polCol && masterResolved.policy && normalizeCleanText(storedPolicyRaw) !== normalizeCleanText(masterResolved.policy)) {
      reasons.push('politica');
      patchedValues[polCol] = masterResolved.policy;
    }

    const storedDaysRaw = diasCol ? String(entry.item[diasCol] ?? '').trim() : '';
    if (diasCol) {
      const parsedStoredDays = storedDaysRaw !== '' ? parseInt(storedDaysRaw, 10) : NaN;
      if (isNaN(parsedStoredDays) || parsedStoredDays !== masterResolved.diasRetiro) {
        reasons.push('dias_retiro');
        patchedValues[diasCol] = String(masterResolved.diasRetiro);
      }
    }

    const storedProviderRaw = provCol ? String(entry.item[provCol] ?? '').trim() : '';
    if (
      provCol &&
      masterResolved.matchedProductEntry &&
      masterResolved.providerName &&
      normalizeCleanText(storedProviderRaw) !== normalizeCleanText(masterResolved.providerName)
    ) {
      reasons.push('proveedor');
      patchedValues[provCol] = masterResolved.providerName;
    }

    const storedRutRaw = rutCol ? String(entry.item[rutCol] ?? '').trim() : '';
    if (
      rutCol &&
      masterResolved.matchedProductEntry &&
      masterResolved.providerRut &&
      normalizeRut(storedRutRaw) !== normalizeRut(masterResolved.providerRut)
    ) {
      reasons.push('rut_proveedor');
      patchedValues[rutCol] = formatChileanRut(masterResolved.providerRut) || masterResolved.providerRut;
    }

    if (reasons.length > 0 && Object.keys(patchedValues).length > 0) {
      divergences.push({
        rowIndex,
        entityKey: typeof entry.item._entityKey === 'string' ? entry.item._entityKey : undefined,
        entityKeyCol: typeof entry.item._entityKeyCol === 'string' ? entry.item._entityKeyCol : undefined,
        sku: entry.sku || '-',
        description: entry.description || 'Sin descripción',
        lot: entry.lot || '-',
        qty: entry.qty,
        expiryDisplay: entry.expiryDisplay,
        storedRetiro: storedRetiroDate ? formatDisplayDate(storedRetiroDate) : (storedRetiroRaw || '-'),
        resolvedRetiro: masterResolved.fechaRetiroDisplay,
        storedPolicy: storedPolicyRaw || '-',
        resolvedPolicy: masterResolved.policy,
        storedDays: storedDaysRaw || '-',
        resolvedDays: masterResolved.diasRetiro,
        storedProvider: storedProviderRaw || '-',
        resolvedProvider: masterResolved.providerName || '-',
        reasons,
        patchedValues
      });
    }
  }

  return divergences;
}

/**
 * Unifica cada proveedor (RUT + nombres alternativos + estado M11) con su
 * exposición real en inventario de vencimientos y sus reglas de canje activas.
 */
export function computeSupplierExposure(
  snapshot: LocalRelationalSnapshot,
  divergences: PolicyDivergenceItem[] = [],
  referenceDate: Date = new Date()
): SupplierExposureSummary[] {
  const ref = stripTime(referenceDate);
  const customAliases = snapshot.customAliases;
  const polKeys = snapshot.policies[0] ? Object.keys(snapshot.policies[0]).filter(k => !k.startsWith('_')) : [];
  const pRutCol = polKeys.length > 0 ? findColumnBySemantic(polKeys, 'rut_proveedor', customAliases) : undefined;
  const pNameCol = polKeys.length > 0 ? findColumnBySemantic(polKeys, 'proveedor', customAliases) : undefined;
  const pPolCol = polKeys.length > 0 ? findColumnBySemantic(polKeys, 'politica', customAliases) : undefined;
  const pDaysCol = polKeys.length > 0
    ? (findColumnBySemantic(polKeys, 'dias_retiro', customAliases) || findColumnBySemantic(polKeys, 'dias_anticipacion', customAliases))
    : undefined;

  const divergentRowsSet = new Set(divergences.map(d => d.rowIndex));
  const policiesBySupplierKey = new Map<string, Set<string>>();

  for (const p of snapshot.policies) {
    const rawRut = pickRowField(p, pRutCol, ['RUT', 'RUT PROVEEDOR', 'RUT_PROVEEDOR']);
    const rawName = pickRowField(p, pNameCol, ['PROVEEDOR', 'NOMBRE PROVEEDOR', 'RAZON SOCIAL', 'LABORATORIO', 'NOMBRE']);
    const cleanRut = normalizeRut(rawRut);
    const normName = normalizeCleanText(rawName);
    const key = cleanRut || (normName ? `NAME::${normName}` : '');
    if (!key) continue;

    const polText = pickRowField(p, pPolCol, ['POLITICA', 'ACCION', 'CANJE', 'CONDICION']);
    const daysText = pickRowField(p, pDaysCol, ['RETIRO (DÍAS)', 'RETIRO DÍAS', 'DIAS_RETIRO', 'DIAS_RETIRO_VC', 'DIAS']);
    const label = polText
      ? (daysText && !polText.includes(daysText) ? `${polText} (${daysText}d)` : polText)
      : (daysText ? `Retiro ${daysText}d` : 'Regla configurada');

    const bucket = policiesBySupplierKey.get(key) || new Set<string>();
    bucket.add(label);
    policiesBySupplierKey.set(key, bucket);
  }

  const exposureMap = new Map<string, {
    skus: Set<string>;
    lotCount: number;
    totalUnits: number;
    urgentCount: number;
    urgentUnits: number;
    upcomingCount: number;
    divergentCount: number;
  }>();

  for (const entry of snapshot.resolvedItems) {
    const cat = getEventCategory(entry.item, snapshot.headers);
    if (!isExpiryDomainItem(cat)) continue;

    const cleanRut = normalizeRut(entry.providerRut);
    const normName = normalizeCleanText(entry.providerName);
    const key = cleanRut || (normName ? `NAME::${normName}` : '');
    if (!key) continue;

    let acc = exposureMap.get(key);
    if (!acc) {
      acc = { skus: new Set(), lotCount: 0, totalUnits: 0, urgentCount: 0, urgentUnits: 0, upcomingCount: 0, divergentCount: 0 };
      exposureMap.set(key, acc);
    }

    acc.lotCount++;
    acc.totalUnits += entry.qty;
    if (entry.sku) acc.skus.add(entry.sku.toLowerCase());

    const bucket = classifyFefoBucket(entry.resolvedPolicy.fechaRetiroDate, entry.expiryDate, ref);
    if (bucket === 'EXPIRED' || bucket === 'RETIRE_7D') {
      acc.urgentCount++;
      acc.urgentUnits += entry.qty;
    } else if (bucket === 'UPCOMING_30D' || bucket === 'DRAINAGE_60D') {
      acc.upcomingCount++;
    }

    if (typeof entry.item._rowIndex === 'number' && divergentRowsSet.has(entry.item._rowIndex)) {
      acc.divergentCount++;
    }
  }

  return snapshot.suppliers
    .map((sup) => {
      const supplierKey = sup.rut || `NAME::${normalizeCleanText(sup.name)}`;
      const exp = exposureMap.get(supplierKey) || exposureMap.get(`NAME::${normalizeCleanText(sup.name)}`);
      const polLabels = policiesBySupplierKey.get(supplierKey) || policiesBySupplierKey.get(`NAME::${normalizeCleanText(sup.name)}`);
      return {
        ...sup,
        supplierKey,
        skuCount: exp ? exp.skus.size : sup.productCount,
        lotCount: exp?.lotCount ?? 0,
        totalUnits: exp?.totalUnits ?? 0,
        urgentCount: exp?.urgentCount ?? 0,
        urgentUnits: exp?.urgentUnits ?? 0,
        upcomingCount: exp?.upcomingCount ?? 0,
        divergentCount: exp?.divergentCount ?? 0,
        policySummaries: polLabels ? Array.from(polLabels) : []
      };
    })
    .sort((a, b) => {
      const aAlert = (!a.hasPolicy ? 1 : 0) + (a.rut && !a.rutValid ? 1 : 0) + (a.divergentCount > 0 ? 1 : 0);
      const bAlert = (!b.hasPolicy ? 1 : 0) + (b.rut && !b.rutValid ? 1 : 0) + (b.divergentCount > 0 ? 1 : 0);
      if (aAlert !== bAlert) return bAlert - aAlert;
      if (a.urgentUnits !== b.urgentUnits) return b.urgentUnits - a.urgentUnits;
      return b.totalUnits - a.totalUnits;
    });
}

/**
 * Simula en seco el impacto de modificar los días o el modo de cálculo de una política
 * antes de editar la hoja `Politicas_Canje` en Google Sheets.
 */
export function simulatePolicyChange(
  snapshot: LocalRelationalSnapshot,
  input: PolicySimulationInput,
  referenceDate: Date = new Date()
): PolicySimulationResult {
  const ref = stripTime(referenceDate);
  const normTargetRut = normalizeRut(input.targetRut);
  const normTargetProvider = normalizeCleanText(input.targetProvider);
  const normTargetFamily = normalizeCleanText(input.targetFamily);
  const normTargetSku = input.targetSku ? input.targetSku.trim().toLowerCase() : '';
  const hasFilter = Boolean(normTargetRut || normTargetProvider || normTargetFamily || normTargetSku);

  let affectedRows = 0;
  let affectedUnits = 0;
  let movedEarlierCount = 0;
  let movedLaterCount = 0;
  let newlyUrgentCount = 0;
  let totalDeltaDays = 0;
  let comparedDatesCount = 0;

  const affectedSkuSet = new Set<string>();
  const samples: PolicySimulationSample[] = [];

  for (const entry of snapshot.resolvedItems) {
    if (!hasFilter) continue;

    if (normTargetSku && entry.sku.toLowerCase() !== normTargetSku) continue;
    if (normTargetRut && normalizeRut(entry.providerRut) !== normTargetRut) continue;
    if (normTargetProvider && normalizeCleanText(entry.providerName) !== normTargetProvider) continue;
    if (normTargetFamily && normalizeCleanText(entry.family) !== normTargetFamily) continue;

    affectedRows++;
    affectedUnits += entry.qty;
    if (entry.sku) affectedSkuSet.add(entry.sku.toLowerCase());

    const prevRetiro = entry.resolvedPolicy.fechaRetiroDate;
    const prevBucket = classifyFefoBucket(prevRetiro, entry.expiryDate, ref);
    const nextMode = input.newCalculationMode || entry.resolvedPolicy.calculationMode || 'exact_days';
    const nextRetiro = entry.expiryDate
      ? calculateWithdrawalDate(entry.expiryDate, Math.max(0, input.newDiasRetiro), nextMode)
      : null;
    const nextBucket = classifyFefoBucket(nextRetiro, entry.expiryDate, ref);

    let deltaDays = 0;
    if (prevRetiro && nextRetiro) {
      deltaDays = diffDays(nextRetiro, prevRetiro);
      totalDeltaDays += deltaDays;
      comparedDatesCount++;
      if (deltaDays < 0) movedEarlierCount++;
      else if (deltaDays > 0) movedLaterCount++;
    }

    const wasUrgent = prevBucket === 'EXPIRED' || prevBucket === 'RETIRE_7D';
    const isNowUrgent = nextBucket === 'EXPIRED' || nextBucket === 'RETIRE_7D';
    if (!wasUrgent && isNowUrgent) {
      newlyUrgentCount++;
    }

    if (samples.length < 15 && (deltaDays !== 0 || prevBucket !== nextBucket || input.newActionType)) {
      samples.push({
        sku: entry.sku || '-',
        description: entry.description || 'Sin descripción',
        lot: entry.lot || '-',
        qty: entry.qty,
        expiryDisplay: entry.expiryDisplay,
        previousRetiroDisplay: prevRetiro ? formatDisplayDate(prevRetiro) : '-',
        nextRetiroDisplay: nextRetiro ? formatDisplayDate(nextRetiro) : '-',
        deltaDays,
        previousBucket: prevBucket,
        nextBucket
      });
    }
  }

  return {
    affectedRows,
    affectedUnits,
    affectedSkus: affectedSkuSet.size,
    movedEarlierCount,
    movedLaterCount,
    newlyUrgentCount,
    averageDeltaDays: comparedDatesCount > 0 ? Math.round((totalDeltaDays / comparedDatesCount) * 10) / 10 : 0,
    samples
  };
}

/**
 * Construye la cola operativa FEFO (First-Expired, First-Out) priorizada por fecha de retiro
 * y luego por fecha de vencimiento real, recomendando la acción exacta por lote.
 */
export function buildFefoWithdrawalQueue(
  snapshot: LocalRelationalSnapshot,
  referenceDate: Date = new Date()
): FefoQueueResult {
  const ref = stripTime(referenceDate);
  const referenceDateIso = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;

  const counts: Record<FefoBucket, number> = {
    EXPIRED: 0,
    RETIRE_7D: 0,
    UPCOMING_30D: 0,
    DRAINAGE_60D: 0,
    OK: 0,
    NO_DATE: 0
  };
  const unitsByBucket: Record<FefoBucket, number> = {
    EXPIRED: 0,
    RETIRE_7D: 0,
    UPCOMING_30D: 0,
    DRAINAGE_60D: 0,
    OK: 0,
    NO_DATE: 0
  };

  const entries: (FefoQueueEntry & { _sortRetiro: number; _sortExpiry: number })[] = snapshot.resolvedItems.map(entry => {
    const retiroDate = entry.resolvedPolicy.fechaRetiroDate;
    const expiryDate = entry.expiryDate;
    const bucket = classifyFefoBucket(retiroDate, expiryDate, ref);
    counts[bucket]++;
    unitsByBucket[bucket] += entry.qty;

    return {
      sku: entry.sku || '-',
      description: entry.description || 'Sin descripción',
      lot: entry.lot || '-',
      qty: entry.qty,
      providerName: entry.providerName || '-',
      providerRut: entry.providerRut || '',
      family: entry.family || '-',
      expiryDisplay: entry.expiryDisplay,
      retiroDisplay: retiroDate ? formatDisplayDate(retiroDate) : '-',
      daysToRetiro: retiroDate ? diffDays(retiroDate, ref) : null,
      daysToExpiry: expiryDate ? diffDays(expiryDate, ref) : null,
      bucket,
      recommendedAction: pickRecommendedAction(bucket, entry.resolvedPolicy.actionType),
      hasExplicitPolicy: entry.resolvedPolicy.hasExplicitPolicy,
      warningsCount: entry.resolvedPolicy.warnings.length,
      _sortRetiro: retiroDate ? stripTime(retiroDate).getTime() : Number.MAX_SAFE_INTEGER,
      _sortExpiry: expiryDate ? stripTime(expiryDate).getTime() : Number.MAX_SAFE_INTEGER
    };
  });

  entries.sort((a, b) => {
    if (a._sortRetiro !== b._sortRetiro) return a._sortRetiro - b._sortRetiro;
    if (a._sortExpiry !== b._sortExpiry) return a._sortExpiry - b._sortExpiry;
    return a.lot.localeCompare(b.lot);
  });

  return {
    referenceDateIso,
    entries: entries.map(({ _sortRetiro: _r, _sortExpiry: _e, ...rest }) => rest),
    counts,
    unitsByBucket
  };
}
