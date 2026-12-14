/**
 * Resolución de política comercial, días de retiro y fecha de retiro preventivo,
 * más el índice de políticas de canje por proveedor.
 */
import { findColumnBySemantic } from './columnAliases';
import { parseAnyDate, calculateWithdrawalDate, formatDisplayDate, formatInputDate, getEndOfMonthDateForYm } from './dateCalculations';
import { SheetRecord } from '../types';
import { normalizeCleanText, normalizeRut } from './textNormalization';
import { findMasterProduct } from './masterCatalogResolver';

export interface MasterPoliciesIndex {
  rutMap: Map<string, SheetRecord>;
  exactNameMap: Map<string, SheetRecord>;
  exactFamilyMap: Map<string, SheetRecord>;
  exactPolicyMap: Map<string, SheetRecord>;
  policyEntries: SheetRecord[];
  findMatch: (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    prodDesc?: unknown,
    rawItemPolicy?: unknown
  ) => SheetRecord | null;
}

/**
 * Normalizes a RUT string by removing dots, hyphens, and whitespace, in uppercase.
 * e.g. "76.123.456-7" -> "761234567"
 */

export interface ResolvedItemPolicyInfo {
  policy: string;
  diasRetiro: number;
  fechaRetiroDate: Date | null;
  fechaRetiroDisplay: string;
  fechaRetiroIso: string;
  source: 'policy_module' | 'product_catalog' | 'item_form' | 'default';
  sourceDescription: string;
  matchedPolicyEntry?: SheetRecord | null;
  matchedProductEntry?: SheetRecord | null;
  providerName?: string;
  providerRut?: string;
  expiryDateStr?: string;
}

/**
 * UNIFIED SOURCE OF TRUTH for resolving Item Policy, Withdrawal Days, and Withdrawal Date.
 * Reusable across the Virtual Column (fecha_retiro_calc), ItemFormModal (manual entry & editing),
 * and background calculations.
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
      policy: 'Canje Estándar (30 días)',
      diasRetiro: 30,
      fechaRetiroDate: null,
      fechaRetiroDisplay: '-',
      fechaRetiroIso: '',
      source: 'default',
      sourceDescription: 'Valor predeterminado estándar (30 días)'
    };
  }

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

  const rutCol = headers.find(h => /rut.*prov|prov.*rut|^rut$/i.test(h));
  const rawItemRut = rutCol ? itemOrFormData[rutCol] : (itemOrFormData.RUT || itemOrFormData['RUT PROVEEDOR']);

  // 2. Find Master Product via O(1) indexed catalog
  let matchedProduct: SheetRecord | null = null;
  if (cleanSku && products && products.length > 0) {
    matchedProduct = findMasterProduct(cleanSku, products, customAliases) ?? null;
  }

  // Extract metadata from master product or item
  const prodDesc = matchedProduct 
    ? (matchedProduct['DESCRIPCION'] || matchedProduct['DESCRIPCIÓN'] || matchedProduct['NOMBRE'] || matchedProduct['B'])
    : (itemOrFormData.DESCRIPCION || '');
    
  const prodProv = matchedProduct
    ? (matchedProduct['PROVEEDOR'] || matchedProduct['LABORATORIO'] || matchedProduct['FABRICANTE'] || matchedProduct['NOMBRE PROVEEDOR'] || matchedProduct['F'])
    : rawItemProv;

  const prodRut = matchedProduct
    ? (matchedProduct['RUT PROVEEDOR'] || matchedProduct['RUT_PROVEEDOR'] || matchedProduct['RUT'] || matchedProduct['F'])
    : rawItemRut;

  const prodCategory = matchedProduct
    ? (matchedProduct['FAMILIA'] || matchedProduct['CATEGORIA'] || matchedProduct['MUNDO'] || matchedProduct['RUBRO'])
    : '';

  const prodPolicy = matchedProduct
    ? (matchedProduct['POLITICA'] || matchedProduct['POLITICA_CANJE'] || matchedProduct['CANJE SOLO POR VENCIMIENTO DIAS'] || matchedProduct['CANJE SOLO'] || matchedProduct['CANJE'])
    : '';

  const prodDays = matchedProduct
    ? (matchedProduct['RETIRO (DÍAS)'] || matchedProduct['RETIRO DÍAS'] || matchedProduct['DIAS_RETIRO'] || matchedProduct['DIAS_RETIRO_VC'] || matchedProduct['DIAS DE ANTICIPACION'])
    : null;

  // 3. Match row in policies table (Politicas_Canje) via O(1) indexed cache
  let matchedPolicyEntry: SheetRecord | null = null;
  if (policies && policies.length > 0) {
    const policiesIndex = getMasterPoliciesIndex(policies);
    matchedPolicyEntry = policiesIndex.findMatch(prodRut, prodProv, prodCategory, prodDesc, rawItemPolicy);
  }

  // 4. Resolve Withdrawal Days
  let resolvedDays: number | null = null;
  let daysSource: 'item_form' | 'policy_module' | 'product_catalog' | 'default' = 'default';
  let sourceDesc = '';

  // 4a. If item/form has explicit days entered by user (excluding parsed dates)
  if (rawItemDays !== undefined && rawItemDays !== null && String(rawItemDays).trim() !== '') {
    const isDateStr = parseAnyDate(rawItemDays) !== null;
    if (!isDateStr) {
      const parsed = parseInt(String(rawItemDays), 10);
      if (!isNaN(parsed) && parsed > 0 && parsed <= 365) {
        resolvedDays = parsed;
        daysSource = 'item_form';
        sourceDesc = 'Ingresado directamente en formulario';
      }
    }
  }

  // 4b. If matched from policies table
  if (resolvedDays === null && matchedPolicyEntry) {
    const daysKeys = Object.keys(matchedPolicyEntry).filter(k => 
      /retiro.*d[ií]as|d[ií]as.*retiro|dias_retiro|dias_anticipacion|^dias$|^d[ií]as$|^h$/i.test(k)
    );
    for (const k of daysKeys) {
      const val = parseInt(String(matchedPolicyEntry[k]), 10);
      if (!isNaN(val) && val > 0) {
        resolvedDays = val;
        break;
      }
    }
    // If not found in key names, scan all values of policy entry for days
    if (resolvedDays === null) {
      for (const val of Object.values(matchedPolicyEntry)) {
        const num = parseInt(String(val), 10);
        if (!isNaN(num) && num >= 5 && num <= 365) {
          resolvedDays = num;
          break;
        }
      }
    }
    if (resolvedDays !== null) {
      daysSource = 'policy_module';
      const provInfo = matchedPolicyEntry['PROVEEDOR'] || matchedPolicyEntry['FAMILIA'] || prodProv || 'Módulo Políticas de Canje';
      sourceDesc = `Políticas de Canje (${provInfo})`;
    }
  }

  // 4c. If found in master product
  if (resolvedDays === null && prodDays) {
    const parsed = parseInt(String(prodDays), 10);
    if (!isNaN(parsed) && parsed > 0) {
      resolvedDays = parsed;
      daysSource = 'product_catalog';
      sourceDesc = 'Catálogo Maestro de Productos';
    }
  }

  // 4d. Fallback: Parse digits from policy text if available (e.g. "Canje 15 días" -> 15)
  if (resolvedDays === null) {
    const testText = rawItemPolicy || (matchedPolicyEntry && (matchedPolicyEntry['POLITICA'] || matchedPolicyEntry['ACCION'])) || prodPolicy || '';
    const matchDigits = String(testText).match(/\b(\d{1,3})\b/);
    if (matchDigits) {
      const num = parseInt(matchDigits[1], 10);
      if (!isNaN(num) && num > 0 && num <= 365) {
        resolvedDays = num;
        daysSource = matchedPolicyEntry ? 'policy_module' : 'item_form';
        sourceDesc = 'Deducido de descripción de política';
      }
    }
  }

  // 4e. Default standard days: 30 days (consistent with virtual column)
  if (resolvedDays === null) {
    resolvedDays = 30;
    daysSource = 'default';
    sourceDesc = 'Regla estándar (30 días de anticipación)';
  }

  // 5. Resolve Policy Name
  let resolvedPolicy = '';
  if (matchedPolicyEntry) {
    const matchedKeys = Object.keys(matchedPolicyEntry);
    
    // Check semantic politica column or common policy/action text columns
    const polKey = findColumnBySemantic(matchedKeys, 'politica', customAliases) ||
                   matchedKeys.find(k => /pol[ií]tica|acc[ió]n|accion|canje|condici[oó]n|regla|nombre|descripci[oó]n|descripcion/i.test(k));
                   
    const polName = polKey ? matchedPolicyEntry[polKey] : undefined;
    if (polName) {
      resolvedPolicy = String(polName).trim();
    } else {
      // Fallback: search for first non-numeric, non-RUT string that isn't the provider or family
      const provColName = findColumnBySemantic(matchedKeys, 'proveedor', customAliases) || 
                          matchedKeys.find(k => /proveedor|lab|fabricante/i.test(k));
      const famColName = findColumnBySemantic(matchedKeys, 'categoria', customAliases) || 
                         matchedKeys.find(k => /familia|categor/i.test(k));
      const rutColName = matchedKeys.find(k => /rut/i.test(k));
      
      for (const k of matchedKeys) {
        if (k === provColName || k === famColName || k === rutColName || /_row|index/i.test(k)) continue;
        const val = String(matchedPolicyEntry[k]).trim();
        // If it's a non-numeric text string of reasonable length, use it as policy description
        if (val && isNaN(Number(val)) && val.length > 3 && !parseAnyDate(val)) {
          resolvedPolicy = val;
          break;
        }
      }
    }
    
    // If we still don't have resolvedPolicy but have a FAMILIA, construct a nice policy name
    if (!resolvedPolicy) {
      const famColName = findColumnBySemantic(matchedKeys, 'categoria', customAliases) || 
                         matchedKeys.find(k => /familia|categor/i.test(k));
      const pFam = famColName ? matchedPolicyEntry[famColName] : (matchedPolicyEntry['FAMILIA'] || matchedPolicyEntry['CATEGORIA']);
      if (pFam) {
        resolvedPolicy = `${pFam} (${resolvedDays}d)`;
      }
    }
  } else if (rawItemPolicy && String(rawItemPolicy).trim() !== '') {
    resolvedPolicy = String(rawItemPolicy).trim();
  } else if (prodPolicy) {
    resolvedPolicy = String(prodPolicy).trim();
  }

  if (!resolvedPolicy) {
    resolvedPolicy = `Canje Estándar (${resolvedDays} días)`;
  }

  // 5.5 Detect if the resolved policy is a "no-canje" (merma directa) policy.
  // If it is, force retirement days to 0, because there is no canje/withdrawal window!
  const polStrLower = resolvedPolicy.toLowerCase();
  const isNoCanjePolicy = 
    polStrLower.includes('sin canje') || 
    polStrLower.includes('no canje') || 
    polStrLower.includes('sin politica') ||
    polStrLower.includes('sin retorno') ||
    polStrLower.includes('merma') || 
    polStrLower.includes('destruc') ||
    polStrLower.includes('perdida') ||
    polStrLower.includes('baja') ||
    polStrLower === 'no' ||
    polStrLower === 'false' ||
    polStrLower === '-' ||
    polStrLower === '0';

  if (isNoCanjePolicy) {
    resolvedDays = 0;
    daysSource = matchedPolicyEntry ? 'policy_module' : (prodPolicy ? 'product_catalog' : 'default');
    sourceDesc = `Política de retiro inmediato / baja directa (0 días de canje)`;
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

  // If no rawVc or invalid, check MM and YYYY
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
    fechaRetiroDate = calculateWithdrawalDate(effectiveVcDate, resolvedDays);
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
    matchedPolicyEntry,
    matchedProductEntry: matchedProduct,
    providerName: prodProv ? String(prodProv).trim() : undefined,
    providerRut: prodRut ? String(prodRut).trim() : undefined,
    expiryDateStr: effectiveVcStr
  };
}

/**
 * Builds a high-performance O(1) indexed catalog for lightning-fast PDA barcode scanning.
 * Pre-computes summaries and hash indexes so scans don't perform O(N) array traversals or regexes.
 */

let cachedPolicies: SheetRecord[] | null = null;
let cachedPoliciesIndex: MasterPoliciesIndex | null = null;

export function getMasterPoliciesIndex(policies: SheetRecord[]): MasterPoliciesIndex {
  if (!policies || policies.length === 0) {
    return {
      rutMap: new Map(),
      exactNameMap: new Map(),
      exactFamilyMap: new Map(),
      exactPolicyMap: new Map(),
      policyEntries: [],
      findMatch: () => null
    };
  }

  if (cachedPoliciesIndex && cachedPolicies === policies) {
    return cachedPoliciesIndex;
  }

  const rutMap = new Map<string, SheetRecord>();
  const exactNameMap = new Map<string, SheetRecord>();
  const exactFamilyMap = new Map<string, SheetRecord>();
  const exactPolicyMap = new Map<string, SheetRecord>();
  const policyEntries: SheetRecord[] = [];

  for (let i = 0; i < policies.length; i++) {
    const p = policies[i];
    if (!p) continue;
    policyEntries.push(p);

    const pRut = p['RUT'] || p['RUT PROVEEDOR'] || p['RUT_PROVEEDOR'] || p['A'];
    if (pRut) {
      const cleanRut = normalizeRut(pRut);
      if (cleanRut && !rutMap.has(cleanRut)) {
        rutMap.set(cleanRut, p);
      }
    }

    const pName = p['PROVEEDOR'] || p['NOMBRE'] || p['RAZON SOCIAL'] || p['LABORATORIO'] || p['NOMBRE PROVEEDOR'] || p['B'];
    if (pName) {
      const normName = normalizeCleanText(pName);
      if (normName && !exactNameMap.has(normName)) {
        exactNameMap.set(normName, p);
      }
    }

    const pFam = p['FAMILIA'] || p['CATEGORIA'] || p['RUBRO'] || p['MUNDO'];
    if (pFam) {
      const normFam = normalizeCleanText(pFam);
      if (normFam && !exactFamilyMap.has(normFam)) {
        exactFamilyMap.set(normFam, p);
      }
    }

    const pPol = p['POLITICA'] || p['ACCION'] || p['CANJE'] || p['NOMBRE'];
    if (pPol) {
      const normPol = normalizeCleanText(pPol);
      if (normPol && !exactPolicyMap.has(normPol)) {
        exactPolicyMap.set(normPol, p);
      }
    }
  }

  const findMatch = (
    prodRut?: unknown,
    prodProv?: unknown,
    prodCategory?: unknown,
    prodDesc?: unknown,
    rawItemPolicy?: unknown
  ): SheetRecord | null => {
    // Priority 3a: Match by Provider RUT (O(1))
    const cleanProdRut = normalizeRut(prodRut);
    if (cleanProdRut) {
      const byRut = rutMap.get(cleanProdRut);
      if (byRut) return byRut;
    }

    // Priority 3b: Match by Provider Name (O(1) exact, fallback substring)
    if (prodProv) {
      const normProv = normalizeCleanText(prodProv);
      if (normProv) {
        const byExactName = exactNameMap.get(normProv);
        if (byExactName) return byExactName;

        for (let i = 0; i < policyEntries.length; i++) {
          const p = policyEntries[i];
          const pName = p['PROVEEDOR'] || p['NOMBRE'] || p['RAZON SOCIAL'] || p['LABORATORIO'] || p['NOMBRE PROVEEDOR'] || p['B'];
          if (pName) {
            const normPName = normalizeCleanText(pName);
            if (normPName && (normProv.includes(normPName) || normPName.includes(normProv))) {
              return p;
            }
          }
        }
      }
    }

    // Priority 3c: Match by Family / Category (O(1) exact, fallback candidate includes)
    if (prodCategory) {
      const normCat = normalizeCleanText(prodCategory);
      if (normCat) {
        const byCat = exactFamilyMap.get(normCat);
        if (byCat) return byCat;
      }
    }

    const candidates = [prodCategory, prodProv, prodDesc, rawItemPolicy].filter(Boolean).map(s => normalizeCleanText(s));
    if (candidates.length > 0) {
      for (let i = 0; i < policyEntries.length; i++) {
        const p = policyEntries[i];
        const pFam = p['FAMILIA'] || p['CATEGORIA'] || p['RUBRO'] || p['MUNDO'];
        if (pFam) {
          const normFam = normalizeCleanText(pFam);
          if (normFam && candidates.some(cand => cand.includes(normFam) || normFam.includes(cand))) {
            return p;
          }
        }
      }
    }

    // Priority 3d: Match by explicit item policy text (O(1) exact, fallback substring)
    if (rawItemPolicy) {
      const normItemPol = normalizeCleanText(rawItemPolicy);
      if (normItemPol) {
        const byPol = exactPolicyMap.get(normItemPol);
        if (byPol) return byPol;

        for (let i = 0; i < policyEntries.length; i++) {
          const p = policyEntries[i];
          const pPol = p['POLITICA'] || p['ACCION'] || p['CANJE'] || p['NOMBRE'];
          if (pPol) {
            const normPPol = normalizeCleanText(pPol);
            if (normPPol && (normItemPol.includes(normPPol) || normPPol.includes(normItemPol))) {
              return p;
            }
          }
        }
      }
    }

    return null;
  };

  cachedPolicies = policies;
  cachedPoliciesIndex = {
    rutMap,
    exactNameMap,
    exactFamilyMap,
    exactPolicyMap,
    policyEntries,
    findMatch
  };

  return cachedPoliciesIndex;
}

/**
 * Extracts a normalized, semantic summary of a master product row
 */
