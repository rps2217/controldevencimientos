/**
 * Resolución de política comercial, días de retiro y fecha de retiro preventivo,
 * más el índice jerárquico de políticas de canje (SKU -> RUT+Familia -> RUT ->
 * Proveedor+Familia -> Proveedor -> Familia -> Política explícita).
 */
import { findColumnBySemantic } from './columnAliases';
import {
  parseAnyDate,
  calculateWithdrawalDate,
  formatDisplayDate,
  formatInputDate,
  getEndOfMonthDateForYm
} from './dateCalculations';
import {
  classifyPolicyAction,
  type WithdrawalCalculationMode
} from './pureCalculations';
import { SheetRecord } from '../types';
import { normalizeCleanText, normalizeRut, isValidChileanRut } from './textNormalization';
import { findMasterProduct } from './masterCatalogResolver';

export type PolicyMatchLevel =
  | 'sku_override'
  | 'provider_family'
  | 'provider_rut'
  | 'provider_name'
  | 'family'
  | 'policy_text'
  | 'product_catalog'
  | 'item_form'
  | 'none';

export interface PolicyMatchResult {
  record: SheetRecord | null;
  matchLevel: PolicyMatchLevel;
  ambiguous?: boolean;
}

export interface MasterPoliciesIndex {
  skuMap: Map<string, SheetRecord>;
  rutFamilyMap: Map<string, SheetRecord>;
  nameFamilyMap: Map<string, SheetRecord>;
  rutMap: Map<string, SheetRecord>;
  exactNameMap: Map<string, SheetRecord>;
  exactFamilyMap: Map<string, SheetRecord>;
  exactPolicyMap: Map<string, SheetRecord>;
  duplicateRutCount: number;
  policyEntries: SheetRecord[];
  findMatch: (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    prodDesc?: unknown,
    rawItemPolicy?: unknown,
    prodSku?: unknown
  ) => SheetRecord | null;
  findMatchWithReason: (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    rawItemPolicy?: unknown,
    prodSku?: unknown
  ) => PolicyMatchResult;
}

export interface ResolvedItemPolicyInfo {
  policy: string;
  diasRetiro: number;
  fechaRetiroDate: Date | null;
  fechaRetiroDisplay: string;
  fechaRetiroIso: string;
  source: 'policy_module' | 'product_catalog' | 'item_form' | 'default';
  sourceDescription: string;
  matchLevel: PolicyMatchLevel;
  hasExplicitPolicy: boolean;
  actionType: 'CANJE' | 'MERMA' | 'SIN_POLITICA';
  calculationMode: WithdrawalCalculationMode;
  warnings: string[];
  matchedPolicyEntry?: SheetRecord | null;
  matchedProductEntry?: SheetRecord | null;
  providerName?: string;
  providerRut?: string;
  expiryDateStr?: string;
}

function parseCalculationMode(rawMode: unknown): WithdrawalCalculationMode {
  const norm = normalizeCleanText(rawMode);
  if (!norm) return 'exact_days';
  if (/fin\s*de\s*mes|end\s*of\s*month|eomonth|ultimo\s*dia/.test(norm)) return 'end_of_month';
  if (/mes(es)?\s*calendario|calendar\s*month|mes\s*exacto/.test(norm)) return 'calendar_months';
  return 'exact_days';
}

function getPolicyRowField(entry: SheetRecord, pattern: RegExp, explicitKeys: string[] = []): unknown {
  for (const key of explicitKeys) {
    if (entry[key] !== undefined && entry[key] !== null && String(entry[key]).trim() !== '') {
      return entry[key];
    }
  }
  for (const k of Object.keys(entry)) {
    if (pattern.test(k) && entry[k] !== undefined && entry[k] !== null && String(entry[k]).trim() !== '') {
      return entry[k];
    }
  }
  return undefined;
}

function tokenMatchIncludes(haystack: string, needle: string): boolean {
  if (!haystack || !needle || needle.length < 4 || haystack.length < 4) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(haystack);
}

/**
 * UNIFIED SOURCE OF TRUTH for resolving Item Policy, Withdrawal Days, and Withdrawal Date.
 * Eliminates unsafe free-text heuristics and exposes match level + warnings for auditing.
 */
export function resolveItemPolicyAndRetiro(
  itemOrFormData: SheetRecord,
  headers: string[] = [],
  products: SheetRecord[] = [],
  policies: SheetRecord[] = [],
  customAliases?: Record<string, string[]>
): ResolvedItemPolicyInfo {
  if (!itemOrFormData) {
    return {
      policy: 'Sin política asignada',
      diasRetiro: 30,
      fechaRetiroDate: null,
      fechaRetiroDisplay: '-',
      fechaRetiroIso: '',
      source: 'default',
      sourceDescription: 'Sin datos para evaluar política',
      matchLevel: 'none',
      hasExplicitPolicy: false,
      actionType: 'SIN_POLITICA',
      calculationMode: 'exact_days',
      warnings: ['No se encontraron datos del registro para resolver política.']
    };
  }

  const warnings: string[] = [];

  // 1. Identify key columns in headers or item
  const skuCol = findColumnBySemantic(headers, 'sku', customAliases) ||
    headers.find(h => /sku|código|codigo/i.test(h)) || 'SKU';
  const skuVal = itemOrFormData[skuCol] || itemOrFormData.SKU || itemOrFormData.sku || itemOrFormData['COD PRODUCTO'] || itemOrFormData['Código'];
  const cleanSku = skuVal ? String(skuVal).trim() : '';

  const fechaVcCol = findColumnBySemantic(headers, 'fecha_vc', customAliases) ||
    headers.find(h => /vencimiento|caducidad|expiración|fecha_vc/i.test(h));
  const rawVc = (fechaVcCol ? itemOrFormData[fechaVcCol] : null) ||
    itemOrFormData.FECHA_VENCIMIENTO ||
    itemOrFormData.FECHA_VC ||
    itemOrFormData.fecha_vc ||
    itemOrFormData.VENCIMIENTO;

  const mmCol = findColumnBySemantic(headers, 'mes', customAliases) || headers.find(h => /^(mes|mm)$/i.test(h.trim()));
  const yyyyCol = findColumnBySemantic(headers, 'anio', customAliases) || headers.find(h => /^(a[nñ]o|yyyy|year)$/i.test(h.trim()));
  const rawMm = mmCol ? itemOrFormData[mmCol] : (itemOrFormData.MM || itemOrFormData.mes);
  const rawYyyy = yyyyCol ? itemOrFormData[yyyyCol] : (itemOrFormData.YYYY || itemOrFormData.anio);

  const diasRetiroCol = findColumnBySemantic(headers, 'dias_retiro', customAliases) ||
    findColumnBySemantic(headers, 'dias_anticipacion', customAliases) ||
    headers.find(h => /dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i.test(h));
  const rawItemDays = diasRetiroCol ? itemOrFormData[diasRetiroCol] : (itemOrFormData.DIAS_RETIRO || itemOrFormData.dias_retiro);

  const policyCol = findColumnBySemantic(headers, 'politica', customAliases) ||
    headers.find(h => /política|politica|regla/i.test(h));
  const rawItemPolicy = policyCol ? itemOrFormData[policyCol] : (itemOrFormData.POLITICA || itemOrFormData.politica);

  const provCol = findColumnBySemantic(headers, 'proveedor', customAliases) ||
    headers.find(h => /proveedor|lab|fabricante/i.test(h));
  const rawItemProv = provCol ? itemOrFormData[provCol] : (itemOrFormData.PROVEEDOR || itemOrFormData.proveedor);

  const rutCol = findColumnBySemantic(headers, 'rut_proveedor', customAliases) ||
    headers.find(h => /rut.*prov|prov.*rut|^rut$/i.test(h));
  const rawItemRut = rutCol ? itemOrFormData[rutCol] : (itemOrFormData.RUT || itemOrFormData['RUT PROVEEDOR']);

  const catCol = findColumnBySemantic(headers, 'categoria', customAliases) ||
    headers.find(h => /familia|categor[ií]a|rubro|mundo/i.test(h));
  const rawItemCat = catCol ? itemOrFormData[catCol] : (itemOrFormData.FAMILIA || itemOrFormData.CATEGORIA);

  // 2. Find Master Product via O(1) indexed catalog
  let matchedProduct: SheetRecord | null = null;
  if (cleanSku && products && products.length > 0) {
    matchedProduct = findMasterProduct(cleanSku, products, customAliases) ?? null;
    if (!matchedProduct) {
      warnings.push(`SKU "${cleanSku}" no existe en el Catálogo Maestro.`);
    }
  }

  const prodKeys = matchedProduct ? Object.keys(matchedProduct) : [];
  const prodProvCol = matchedProduct ? findColumnBySemantic(prodKeys, 'proveedor', customAliases) : undefined;
  const prodRutCol = matchedProduct ? findColumnBySemantic(prodKeys, 'rut_proveedor', customAliases) : undefined;
  const prodCatCol = matchedProduct ? findColumnBySemantic(prodKeys, 'categoria', customAliases) : undefined;
  const prodPolCol = matchedProduct ? findColumnBySemantic(prodKeys, 'politica', customAliases) : undefined;
  const prodDaysCol = matchedProduct
    ? (findColumnBySemantic(prodKeys, 'dias_retiro', customAliases) || findColumnBySemantic(prodKeys, 'dias_anticipacion', customAliases))
    : undefined;

  const prodProv = matchedProduct
    ? ((prodProvCol && matchedProduct[prodProvCol]) || matchedProduct['PROVEEDOR'] || matchedProduct['LABORATORIO'] || matchedProduct['FABRICANTE'] || matchedProduct['NOMBRE PROVEEDOR'] || matchedProduct['F'] || rawItemProv)
    : rawItemProv;

  const prodRut = matchedProduct
    ? ((prodRutCol && matchedProduct[prodRutCol]) || matchedProduct['RUT PROVEEDOR'] || matchedProduct['RUT_PROVEEDOR'] || matchedProduct['RUT'] || rawItemRut)
    : rawItemRut;

  if (prodRut && String(prodRut).trim() !== '' && !isValidChileanRut(prodRut)) {
    warnings.push(`RUT de proveedor inválido (${String(prodRut).trim()}).`);
  }

  const prodCategory = matchedProduct
    ? ((prodCatCol && matchedProduct[prodCatCol]) || matchedProduct['FAMILIA'] || matchedProduct['CATEGORIA'] || matchedProduct['MUNDO'] || matchedProduct['RUBRO'] || rawItemCat)
    : rawItemCat;

  const prodPolicy = matchedProduct
    ? ((prodPolCol && matchedProduct[prodPolCol]) || matchedProduct['POLITICA'] || matchedProduct['POLITICA_CANJE'] || matchedProduct['CANJE SOLO POR VENCIMIENTO DIAS'] || matchedProduct['CANJE SOLO'] || matchedProduct['CANJE'])
    : '';

  const prodDays = matchedProduct
    ? ((prodDaysCol && matchedProduct[prodDaysCol] !== '') ? matchedProduct[prodDaysCol] : (matchedProduct['RETIRO (DÍAS)'] || matchedProduct['RETIRO DÍAS'] || matchedProduct['DIAS_RETIRO'] || matchedProduct['DIAS_RETIRO_VC'] || matchedProduct['DIAS DE ANTICIPACION']))
    : null;

  const prodCalcMode = matchedProduct
    ? getPolicyRowField(matchedProduct, /modo(_|\s)?c[aá]lculo|calc(_|\s)?mode|regla(_|\s)?fecha/i, ['MODO_CALCULO', 'CALC_MODE'])
    : undefined;

  // 3. Match row in policies table (Politicas_Canje) using strict hierarchy
  let matchedPolicyEntry: SheetRecord | null = null;
  let matchLevel: PolicyMatchLevel = 'none';
  if (policies && policies.length > 0) {
    const policiesIndex = getMasterPoliciesIndex(policies, customAliases);
    const matchRes = policiesIndex.findMatchWithReason(prodRut, prodProv, prodCategory, rawItemPolicy, cleanSku);
    matchedPolicyEntry = matchRes.record;
    matchLevel = matchRes.matchLevel;
    if (matchRes.ambiguous) {
      warnings.push('Coincidencia parcial de proveedor en Políticas: revisa el RUT para evitar ambigüedades.');
    }
  }

  // Extract explicit calculation mode from policy -> product -> default ('exact_days')
  const policyCalcMode = matchedPolicyEntry
    ? getPolicyRowField(matchedPolicyEntry, /modo(_|\s)?c[aá]lculo|calc(_|\s)?mode|regla(_|\s)?fecha/i, ['MODO_CALCULO', 'CALC_MODE'])
    : undefined;
  const calculationMode = parseCalculationMode(policyCalcMode ?? prodCalcMode);

  // 4. Resolve Policy Text & Action Kind (explicit before calculating days)
  let resolvedPolicy = '';
  if (matchedPolicyEntry) {
    const matchedKeys = Object.keys(matchedPolicyEntry);
    const polKey = findColumnBySemantic(matchedKeys, 'politica', customAliases) ||
      matchedKeys.find(k => /pol[ií]tica|acci[oó]n|accion|canje|condici[oó]n|regla/i.test(k));

    const polName = polKey ? matchedPolicyEntry[polKey] : undefined;
    if (polName && String(polName).trim() !== '') {
      resolvedPolicy = String(polName).trim();
    } else {
      const famColName = findColumnBySemantic(matchedKeys, 'categoria', customAliases) ||
        matchedKeys.find(k => /familia|categor/i.test(k));
      const pFam = famColName ? matchedPolicyEntry[famColName] : (matchedPolicyEntry['FAMILIA'] || matchedPolicyEntry['CATEGORIA']);
      if (pFam) {
        resolvedPolicy = `Política ${String(pFam).trim()}`;
      }
    }
  } else if (rawItemPolicy && String(rawItemPolicy).trim() !== '' && String(rawItemPolicy).trim() !== 'Sin política asignada') {
    resolvedPolicy = String(rawItemPolicy).trim();
  } else if (prodPolicy && String(prodPolicy).trim() !== '') {
    resolvedPolicy = String(prodPolicy).trim();
  }

  const classifiedPolicy = classifyPolicyAction(resolvedPolicy);

  // 5. Resolve Withdrawal Days (no blind scanning of arbitrary row columns!)
  let resolvedDays: number | null = null;
  let daysSource: 'item_form' | 'policy_module' | 'product_catalog' | 'default' = 'default';
  let sourceDesc = '';

  const matchLevelLabels: Record<PolicyMatchLevel, string> = {
    sku_override: 'excepción por SKU',
    provider_family: 'RUT/Proveedor + Familia',
    provider_rut: 'RUT exacto',
    provider_name: 'nombre de proveedor',
    family: 'familia/categoría',
    policy_text: 'nombre de política',
    product_catalog: 'Catálogo Maestro',
    item_form: 'formulario',
    none: 'sin coincidencia'
  };

  // 5a. Explicit manual override in form/item
  if (rawItemDays !== undefined && rawItemDays !== null && String(rawItemDays).trim() !== '') {
    const isDateStr = parseAnyDate(rawItemDays) !== null;
    if (!isDateStr) {
      const parsed = parseInt(String(rawItemDays), 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 365) {
        resolvedDays = parsed;
        daysSource = 'item_form';
        if (matchLevel === 'none') matchLevel = 'item_form';
        sourceDesc = 'Valor ingresado manualmente en el registro';
      }
    }
  }

  // 5b. Matched policy table row (only explicit days columns!)
  let policyTableDays: number | null = null;
  if (matchedPolicyEntry) {
    const daysKeys = Object.keys(matchedPolicyEntry).filter(k =>
      /retiro.*d[ií]as|d[ií]as.*retiro|dias_retiro|dias_anticipacion|plazo.*d[ií]as|^dias$|^d[ií]as$/i.test(k)
    );
    for (const k of daysKeys) {
      const rawVal = matchedPolicyEntry[k];
      if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') continue;
      const val = parseInt(String(rawVal), 10);
      if (!isNaN(val) && val >= 0 && val <= 365) {
        policyTableDays = val;
        break;
      }
    }

    if (resolvedDays !== null && policyTableDays !== null && resolvedDays !== policyTableDays) {
      warnings.push(`Días manuales (${resolvedDays}d) difieren de la política vigente (${policyTableDays}d).`);
    }

    if (resolvedDays === null && policyTableDays !== null) {
      resolvedDays = policyTableDays;
      daysSource = 'policy_module';
      const provInfo = matchedPolicyEntry['PROVEEDOR'] || matchedPolicyEntry['FAMILIA'] || prodProv || 'Políticas de Canje';
      sourceDesc = `Política por ${matchLevelLabels[matchLevel]} (${String(provInfo).trim()})`;
    }
  }

  // 5c. Master product catalog days
  if (resolvedDays === null && prodDays !== null && prodDays !== undefined && String(prodDays).trim() !== '') {
    const parsed = parseInt(String(prodDays), 10);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 365) {
      resolvedDays = parsed;
      daysSource = 'product_catalog';
      if (matchLevel === 'none') matchLevel = 'product_catalog';
      sourceDesc = 'Catálogo Maestro de Productos';
    }
  }

  // 5d. Parse explicit days pattern ONLY when accompanied by "d" / "días" (e.g. "Canje 45 días" -> 45)
  if (resolvedDays === null && classifiedPolicy === 'CANJE') {
    const testText = String(resolvedPolicy || '');
    const matchDigits = testText.match(/\b([1-9]\d{0,2})\s*(?:d|d[ií]as?)\b/i);
    if (matchDigits) {
      const num = parseInt(matchDigits[1], 10);
      if (!isNaN(num) && num > 0 && num <= 365) {
        resolvedDays = num;
        daysSource = matchedPolicyEntry ? 'policy_module' : (prodPolicy ? 'product_catalog' : 'item_form');
        if (matchLevel === 'none') matchLevel = prodPolicy ? 'product_catalog' : 'item_form';
        sourceDesc = 'Deducido de plazo explícito en la política';
      }
    }
  }

  // 5e. Explicit MERMA policy forces 0 withdrawal window days
  let hasExplicitPolicy = Boolean(matchedPolicyEntry || (prodPolicy && String(prodPolicy).trim() !== '') || (rawItemPolicy && String(rawItemPolicy).trim() !== '' && String(rawItemPolicy).trim() !== 'Sin política asignada'));
  let actionType: 'CANJE' | 'MERMA' | 'SIN_POLITICA' = 'SIN_POLITICA';

  if (classifiedPolicy === 'MERMA') {
    resolvedDays = 0;
    actionType = 'MERMA';
    hasExplicitPolicy = true;
    daysSource = matchedPolicyEntry ? 'policy_module' : (prodPolicy ? 'product_catalog' : 'item_form');
    sourceDesc = 'Política sin canje / merma directa (0 días)';
    if (!resolvedPolicy) resolvedPolicy = 'Sin canje (Merma directa)';
  } else if (hasExplicitPolicy) {
    actionType = 'CANJE';
    if (resolvedDays === null) {
      resolvedDays = 30;
      warnings.push('Política encontrada sin columna de días válida: se usa vista previa de 30 días.');
    }
    if (!sourceDesc) {
      sourceDesc = matchedPolicyEntry
        ? `Política por ${matchLevelLabels[matchLevel]}`
        : (prodPolicy ? 'Catálogo Maestro de Productos' : 'Política indicada en el registro');
    }
    if (!resolvedPolicy) {
      resolvedPolicy = `Canje (${resolvedDays} días)`;
    }
  } else if (resolvedDays !== null) {
    actionType = resolvedDays === 0 ? 'MERMA' : 'CANJE';
    hasExplicitPolicy = true;
    if (!resolvedPolicy) {
      resolvedPolicy = resolvedDays === 0 ? 'Sin canje (0 días)' : `Canje (${resolvedDays} días)`;
    }
  } else {
    // Truly unconfigured: DO NOT disguise as a confirmed "Canje Estándar (30 días)" agreement
    resolvedDays = 30;
    daysSource = 'default';
    matchLevel = 'none';
    actionType = 'SIN_POLITICA';
    hasExplicitPolicy = false;
    resolvedPolicy = 'Sin política asignada';
    sourceDesc = 'Sin política configurada (referencia preventiva: 30d)';
    warnings.push('Este producto no tiene política de retiro asignada. Configura el laboratorio en Políticas de Canje.');
  }

  // 6. Resolve Expiry Date and calculate Withdrawal Date
  let effectiveVcDate: Date | null = null;
  let effectiveVcStr = '';

  if (rawVc) {
    effectiveVcDate = parseAnyDate(rawVc);
    if (effectiveVcDate) {
      effectiveVcStr = String(rawVc);
    }
  }

  if (!effectiveVcDate && rawMm && rawYyyy) {
    const m = parseInt(String(rawMm), 10);
    const y = parseInt(String(rawYyyy), 10);
    const lastDayOfMonth = m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? getEndOfMonthDateForYm(y, m) : null;
    if (lastDayOfMonth) {
      effectiveVcDate = lastDayOfMonth;
      effectiveVcStr = `${y}-${String(m).padStart(2, '0')}-${String(effectiveVcDate.getDate()).padStart(2, '0')}`;
    }
  }

  let fechaRetiroDate: Date | null = null;
  let fechaRetiroDisplay = '-';
  let fechaRetiroIso = '';

  if (effectiveVcDate && !isNaN(effectiveVcDate.getTime())) {
    fechaRetiroDate = calculateWithdrawalDate(effectiveVcDate, resolvedDays, calculationMode);
    fechaRetiroDisplay = formatDisplayDate(fechaRetiroDate);
    fechaRetiroIso = formatInputDate(fechaRetiroDate);
  }

  return {
    policy: resolvedPolicy,
    diasRetiro: resolvedDays,
    fechaRetiroDate,
    fechaRetiroDisplay,
    fechaRetiroIso,
    source: daysSource,
    sourceDescription: sourceDesc,
    matchLevel,
    hasExplicitPolicy,
    actionType,
    calculationMode,
    warnings,
    matchedPolicyEntry,
    matchedProductEntry: matchedProduct,
    providerName: prodProv ? String(prodProv).trim() : undefined,
    providerRut: prodRut ? String(prodRut).trim() : undefined,
    expiryDateStr: effectiveVcStr
  };
}

let cachedPolicies: SheetRecord[] | null = null;
let cachedAliasesRef: Record<string, string[]> | undefined = undefined;
let cachedAliasesSig = '';
let cachedPoliciesIndex: MasterPoliciesIndex | null = null;
const aliasesSigCache = new WeakMap<Record<string, string[]>, string>();

function getAliasesSignature(customAliases?: Record<string, string[]>): string {
  if (!customAliases) return '';
  let sig = aliasesSigCache.get(customAliases);
  if (sig === undefined) {
    sig = JSON.stringify(customAliases);
    aliasesSigCache.set(customAliases, sig);
  }
  return sig;
}

function readAliasedPolicyField(
  p: SheetRecord,
  keys: string[],
  semantic: 'sku' | 'rut_proveedor' | 'proveedor' | 'categoria' | 'politica',
  fallbackKeys: string[],
  customAliases?: Record<string, string[]>
): unknown {
  if (customAliases) {
    const semCol = findColumnBySemantic(keys, semantic, customAliases);
    if (semCol && p[semCol] !== undefined && p[semCol] !== null && String(p[semCol]).trim() !== '') {
      return p[semCol];
    }
  }
  for (let i = 0; i < fallbackKeys.length; i++) {
    const val = p[fallbackKeys[i]];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

/**
 * Builds a high-performance hierarchical O(1) index for pharmacy policies:
 * 1. SKU override
 * 2. Provider RUT + Family / Category
 * 3. Provider RUT (exact)
 * 4. Provider Name + Family / Category
 * 5. Provider Name (exact, then safe token-boundary fallback for length >= 4)
 * 6. Family / Category (exact)
 * 7. Policy text (exact)
 */
export function getMasterPoliciesIndex(
  policies: SheetRecord[],
  customAliases?: Record<string, string[]>
): MasterPoliciesIndex {
  if (!policies || policies.length === 0) {
    return {
      skuMap: new Map(),
      rutFamilyMap: new Map(),
      nameFamilyMap: new Map(),
      rutMap: new Map(),
      exactNameMap: new Map(),
      exactFamilyMap: new Map(),
      exactPolicyMap: new Map(),
      duplicateRutCount: 0,
      policyEntries: [],
      findMatch: () => null,
      findMatchWithReason: () => ({ record: null, matchLevel: 'none' })
    };
  }

  if (cachedPoliciesIndex && cachedPolicies === policies && cachedAliasesRef === customAliases) {
    return cachedPoliciesIndex;
  }

  const aliasesSig = getAliasesSignature(customAliases);
  if (cachedPoliciesIndex && cachedPolicies === policies && cachedAliasesSig === aliasesSig) {
    cachedAliasesRef = customAliases;
    return cachedPoliciesIndex;
  }

  const skuMap = new Map<string, SheetRecord>();
  const rutFamilyMap = new Map<string, SheetRecord>();
  const nameFamilyMap = new Map<string, SheetRecord>();
  const rutMap = new Map<string, SheetRecord>();
  const exactNameMap = new Map<string, SheetRecord>();
  const exactFamilyMap = new Map<string, SheetRecord>();
  const exactPolicyMap = new Map<string, SheetRecord>();
  const policyEntries: SheetRecord[] = [];
  let duplicateRutCount = 0;

  for (let i = 0; i < policies.length; i++) {
    const p = policies[i];
    if (!p) continue;
    policyEntries.push(p);

    const pKeys = Object.keys(p);
    const pSku = readAliasedPolicyField(p, pKeys, 'sku', ['SKU', 'sku', 'COD PRODUCTO', 'CODIGO_PRODUCTO'], customAliases);
    const pRut = readAliasedPolicyField(p, pKeys, 'rut_proveedor', ['RUT', 'RUT PROVEEDOR', 'RUT_PROVEEDOR'], customAliases);
    const pName = readAliasedPolicyField(p, pKeys, 'proveedor', ['PROVEEDOR', 'NOMBRE PROVEEDOR', 'RAZON SOCIAL', 'LABORATORIO', 'NOMBRE'], customAliases);
    const pFam = readAliasedPolicyField(p, pKeys, 'categoria', ['FAMILIA', 'CATEGORIA', 'RUBRO', 'MUNDO'], customAliases);
    const pPol = readAliasedPolicyField(p, pKeys, 'politica', ['POLITICA', 'ACCION', 'CANJE'], customAliases);

    const cleanSku = pSku ? String(pSku).trim().toLowerCase() : '';
    const cleanRut = normalizeRut(pRut);
    const normName = normalizeCleanText(pName);
    const normFam = normalizeCleanText(pFam);
    const normPol = normalizeCleanText(pPol);

    if (cleanSku && !skuMap.has(cleanSku)) {
      skuMap.set(cleanSku, p);
    }

    if (cleanRut && normFam) {
      const rfKey = `${cleanRut}::${normFam}`;
      if (!rutFamilyMap.has(rfKey)) rutFamilyMap.set(rfKey, p);
    }

    if (normName && normFam) {
      const nfKey = `${normName}::${normFam}`;
      if (!nameFamilyMap.has(nfKey)) nameFamilyMap.set(nfKey, p);
    }

    if (cleanRut && !normFam && !cleanSku) {
      if (rutMap.has(cleanRut)) {
        duplicateRutCount++;
      } else {
        rutMap.set(cleanRut, p);
      }
    }

    if (normName && !normFam && !cleanSku && !exactNameMap.has(normName)) {
      exactNameMap.set(normName, p);
    }

    if (normFam && !cleanRut && !normName && !cleanSku && !exactFamilyMap.has(normFam)) {
      exactFamilyMap.set(normFam, p);
    }

    if (normPol && !cleanRut && !normName && !normFam && !cleanSku && !exactPolicyMap.has(normPol)) {
      exactPolicyMap.set(normPol, p);
    } else if (normPol && !exactPolicyMap.has(normPol) && !cleanSku) {
      exactPolicyMap.set(normPol, p);
    }
  }

  const findMatchWithReason = (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    rawItemPolicy?: unknown,
    prodSku?: unknown
  ): PolicyMatchResult => {
    const cleanSku = prodSku ? String(prodSku).trim().toLowerCase() : '';
    const cleanProdRut = normalizeRut(prodRut);
    const normProv = normalizeCleanText(prodProv);
    const normCat = normalizeCleanText(prodCategory);

    // 1. SKU-specific override (highest priority)
    if (cleanSku) {
      const bySku = skuMap.get(cleanSku);
      if (bySku) return { record: bySku, matchLevel: 'sku_override' };
    }

    // 2. Provider RUT + Family/Category
    if (cleanProdRut && normCat) {
      const byRutFam = rutFamilyMap.get(`${cleanProdRut}::${normCat}`);
      if (byRutFam) return { record: byRutFam, matchLevel: 'provider_family' };
    }

    // 3. Exact Provider RUT
    if (cleanProdRut) {
      const byRut = rutMap.get(cleanProdRut);
      if (byRut) return { record: byRut, matchLevel: 'provider_rut' };
    }

    // 4. Provider Name + Family/Category
    if (normProv && normCat) {
      const byNameFam = nameFamilyMap.get(`${normProv}::${normCat}`);
      if (byNameFam) return { record: byNameFam, matchLevel: 'provider_family' };
    }

    // 5. Provider Name (exact first, then safe word-boundary match for >= 4 chars on general provider policies)
    if (normProv) {
      const byExactName = exactNameMap.get(normProv);
      if (byExactName) return { record: byExactName, matchLevel: 'provider_name' };

      const candidates: SheetRecord[] = [];
      for (let i = 0; i < policyEntries.length; i++) {
        const p = policyEntries[i];
        const pKeys = Object.keys(p);
        const pSku = readAliasedPolicyField(p, pKeys, 'sku', ['SKU', 'sku'], customAliases)
          || getPolicyRowField(p, /^sku$|^codigo(_?articulo)?$/i, ['SKU', 'sku']);
        const pFam = readAliasedPolicyField(p, pKeys, 'categoria', ['FAMILIA', 'CATEGORIA', 'RUBRO'], customAliases)
          || getPolicyRowField(p, /familia|categoria|rubro|seccion/i, ['FAMILIA', 'CATEGORIA', 'RUBRO']);
        if (pSku || pFam) continue;
        const pName = readAliasedPolicyField(p, pKeys, 'proveedor', ['PROVEEDOR', 'NOMBRE PROVEEDOR', 'RAZON SOCIAL', 'LABORATORIO', 'NOMBRE'], customAliases);
        const normPName = normalizeCleanText(pName);
        if (tokenMatchIncludes(normProv, normPName) || tokenMatchIncludes(normPName, normProv)) {
          candidates.push(p);
        }
      }
      if (candidates.length === 1) {
        return { record: candidates[0], matchLevel: 'provider_name', ambiguous: true };
      }
      if (candidates.length > 1) {
        return { record: candidates[0], matchLevel: 'provider_name', ambiguous: true };
      }
    }

    // 6. Family / Category (exact match only — never scan product description!)
    if (normCat) {
      const byCat = exactFamilyMap.get(normCat);
      if (byCat) return { record: byCat, matchLevel: 'family' };
    }

    // 7. Explicit item policy text (exact match only)
    if (rawItemPolicy) {
      const normItemPol = normalizeCleanText(rawItemPolicy);
      if (normItemPol) {
        const byPol = exactPolicyMap.get(normItemPol);
        if (byPol) return { record: byPol, matchLevel: 'policy_text' };
      }
    }

    return { record: null, matchLevel: 'none' };
  };

  const findMatch = (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    _prodDesc?: unknown,
    rawItemPolicy?: unknown,
    prodSku?: unknown
  ): SheetRecord | null => {
    return findMatchWithReason(prodRut, prodProv, prodCategory, rawItemPolicy, prodSku).record;
  };

  cachedPolicies = policies;
  cachedAliasesRef = customAliases;
  cachedAliasesSig = aliasesSig;
  cachedPoliciesIndex = {
    skuMap,
    rutFamilyMap,
    nameFamilyMap,
    rutMap,
    exactNameMap,
    exactFamilyMap,
    exactPolicyMap,
    duplicateRutCount,
    policyEntries,
    findMatch,
    findMatchWithReason
  };

  return cachedPoliciesIndex;
}
