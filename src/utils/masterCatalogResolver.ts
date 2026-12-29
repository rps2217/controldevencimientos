/**
 * Catálogo maestro de productos: índice O(1) para pistoleo, búsqueda tolerante,
 * resumen semántico y de-referenciación hacia una fila destino.
 */
import { findColumnBySemantic, KnownFieldSemantic } from './columnAliases';
import { SheetRecord } from '../types';

export interface MasterProductSummary {
  sku: string;
  name: string;
  provider: string;
  category: string;
  raw: SheetRecord | null;
}

export interface MasterCatalogIndex {
  exactMap: Map<string, SheetRecord>;
  alphaMap: Map<string, SheetRecord>;
  summaryMap: Map<string, MasterProductSummary>;
  summaries: MasterProductSummary[];
  getBySku: (sku: string) => MasterProductSummary | null;
  getRawBySku: (sku: string) => SheetRecord | null;
  search: (query: string, limit?: number) => MasterProductSummary[];
}


export function buildMasterCatalogIndex(
  products: SheetRecord[],
  customAliases?: Record<string, string[]>
): MasterCatalogIndex {
  const exactMap = new Map<string, SheetRecord>();
  const alphaMap = new Map<string, SheetRecord>();
  const summaryMap = new Map<string, MasterProductSummary>();
  const summaries: MasterProductSummary[] = [];

  if (!products || products.length === 0) {
    return {
      exactMap,
      alphaMap,
      summaryMap,
      summaries,
      getBySku: () => null,
      getRawBySku: () => null,
      search: () => []
    };
  }

  // Scan up to 20 product rows to accumulate all unique keys, ensuring resilience against empty or dirty first rows
  const keysSet = new Set<string>();
  for (let i = 0; i < Math.min(products.length, 20); i++) {
    if (products[i]) {
      Object.keys(products[i]).forEach(k => keysSet.add(k));
    }
  }
  const keys = Array.from(keysSet);
  const skuCol = findColumnBySemantic(keys, 'sku', customAliases) || keys.find(k => /sku|código|codigo/i.test(k));

  for (let i = 0; i < products.length; i++) {
    const prod = products[i];
    if (!prod) continue;

    const summary = getMasterProductSummary(prod, customAliases);
    summaries.push(summary);

    const rawSku = skuCol ? prod[skuCol] : (prod.SKU || prod.sku);
    const skuStr = String(rawSku !== undefined && rawSku !== null ? rawSku : summary.sku).trim();

    if (skuStr) {
      const lower = skuStr.toLowerCase();
      exactMap.set(lower, prod);
      exactMap.set(skuStr, prod);
      summaryMap.set(lower, summary);
      summaryMap.set(skuStr, summary);

      const alpha = lower.replace(/[^a-z0-9]/g, '');
      if (alpha && !alphaMap.has(alpha)) {
        alphaMap.set(alpha, prod);
      }
      const numOnly = alpha.replace(/[^0-9]/g, '');
      if (numOnly && !alphaMap.has(numOnly)) {
        alphaMap.set(numOnly, prod);
      }

      // Also index alternate SKU variations if present
      const altSku = prod['COD PRODUCTO'] || prod['Código'] || prod['Código Producto'] || prod['C'];
      if (altSku) {
        const altStr = String(altSku).trim();
        if (altStr && altStr !== skuStr) {
          const altLower = altStr.toLowerCase();
          if (!exactMap.has(altLower)) exactMap.set(altLower, prod);
          if (!exactMap.has(altStr)) exactMap.set(altStr, prod);
          const altAlpha = altLower.replace(/[^a-z0-9]/g, '');
          if (altAlpha && !alphaMap.has(altAlpha)) alphaMap.set(altAlpha, prod);
        }
      }
    }

    // Also index by any barcode / EAN columns if present
    for (const k of Object.keys(prod)) {
      if (/barcode|ean|c[oó]d(_|\s)?barra/i.test(k) && prod[k]) {
        const barcodeVal = String(prod[k]).trim().toLowerCase();
        if (barcodeVal) {
          if (!exactMap.has(barcodeVal)) exactMap.set(barcodeVal, prod);
          if (!summaryMap.has(barcodeVal)) summaryMap.set(barcodeVal, summary);
          const bAlpha = barcodeVal.replace(/[^a-z0-9]/g, '');
          if (bAlpha && !alphaMap.has(bAlpha)) alphaMap.set(bAlpha, prod);
          const bNoZero = bAlpha.replace(/^0+/, '');
          if (bNoZero.length >= 4 && !alphaMap.has(bNoZero)) alphaMap.set(bNoZero, prod);
        }
      }
    }

    if (skuStr) {
      const noZero = skuStr.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^0+/, '');
      if (noZero.length >= 4 && !alphaMap.has(noZero)) {
        alphaMap.set(noZero, prod);
      }
    }
  }

  const getRawBySku = (sku: string): SheetRecord | null => {
    if (!sku) return null;
    const clean = String(sku).trim().toLowerCase();
    if (!clean) return null;

    // 1. Direct O(1) hash map lookup
    const direct = exactMap.get(clean);
    if (direct) return direct;

    // 2. Alphanumeric match O(1)
    const alpha = clean.replace(/[^a-z0-9]/g, '');
    if (alpha) {
      const alphaMatch = alphaMap.get(alpha);
      if (alphaMatch) return alphaMatch;

      // 3. Fallback sin ceros a la izquierda (GTIN-14 <-> EAN-13 o códigos con padding)
      const noZero = alpha.replace(/^0+/, '');
      if (noZero.length >= 4 && noZero !== alpha) {
        const noZeroMatch = alphaMap.get(noZero);
        if (noZeroMatch) return noZeroMatch;
      }
    }

    return null;
  };

  const getBySku = (sku: string): MasterProductSummary | null => {
    if (!sku) return null;
    const clean = String(sku).trim().toLowerCase();
    if (!clean) return null;

    const direct = summaryMap.get(clean);
    if (direct) return direct;

    const raw = getRawBySku(sku);
    if (raw) {
      return getMasterProductSummary(raw, customAliases);
    }
    return null;
  };

  const search = (query: string, limit: number = 8): MasterProductSummary[] => {
    const q = (query || '').trim().toLowerCase();
    if (!q) return summaries.slice(0, limit);

    const tokens = q.split(/\s+/).filter(Boolean);

    const results: MasterProductSummary[] = [];
    for (let i = 0; i < summaries.length; i++) {
      const s = summaries[i];
      const skuL = s.sku.toLowerCase();
      const nameL = s.name.toLowerCase();
      const provL = s.provider.toLowerCase();
      const catL = s.category.toLowerCase();

      const matchesAll = tokens.every(t => 
        skuL.includes(t) || nameL.includes(t) || provL.includes(t) || catL.includes(t)
      );

      if (matchesAll) {
        results.push(s);
        if (results.length >= limit) break;
      }
    }
    return results;
  };

  return {
    exactMap,
    alphaMap,
    summaryMap,
    summaries,
    getBySku,
    getRawBySku,
    search
  };
}

let cachedIndexProducts: SheetRecord[] | null = null;
let cachedIndexAliases: Record<string, string[]> | undefined = undefined;
let cachedIndexResult: MasterCatalogIndex | null = null;

export function getMasterCatalogIndex(
  products: SheetRecord[],
  customAliases?: Record<string, string[]>
): MasterCatalogIndex {
  if (!products || products.length === 0) {
    return buildMasterCatalogIndex([], customAliases);
  }

  if (
    cachedIndexResult &&
    cachedIndexProducts === products &&
    cachedIndexAliases === customAliases
  ) {
    return cachedIndexResult;
  }

  cachedIndexProducts = products;
  cachedIndexAliases = customAliases;
  cachedIndexResult = buildMasterCatalogIndex(products, customAliases);
  return cachedIndexResult;
}


export function getMasterProductSummary(
  product: SheetRecord, 
  customAliases?: Record<string, string[]>
): MasterProductSummary {
  if (!product) {
    return { sku: '', name: '', provider: '', category: '', raw: null };
  }

  const keys = Object.keys(product);
  const skuCol = findColumnBySemantic(keys, 'sku', customAliases) || keys.find(k => /sku|código|codigo/i.test(k));
  const descCol = findColumnBySemantic(keys, 'descripcion', customAliases) || keys.find(k => /desc|descriptor|nombre|name|producto|glosa/i.test(k));
  const provCol = findColumnBySemantic(keys, 'proveedor', customAliases) || keys.find(k => /prov|laboratorio|marca/i.test(k));
  const catCol = findColumnBySemantic(keys, 'categoria', customAliases) || keys.find(k => /categor|familia|rubro/i.test(k));

  let resolvedName = descCol && product[descCol] !== undefined ? String(product[descCol]).trim() : String(product.DESCRIPCION ?? product.DESCRIPTOR ?? '').trim();
  if (!resolvedName) {
    const fallbackKey = keys.find(
      k => /desc|descriptor|nombre|glosa|denominaci[oó]n|detalle/i.test(k) && product[k] !== undefined && String(product[k]).trim() !== ''
    );
    if (fallbackKey) {
      resolvedName = String(product[fallbackKey]).trim();
    }
  }

  return {
    sku: skuCol && product[skuCol] !== undefined ? String(product[skuCol]).trim() : String(product.SKU ?? ''),
    name: resolvedName,
    provider: provCol && product[provCol] !== undefined ? String(product[provCol]).trim() : String(product.PROVEEDOR ?? ''),
    category: catCol && product[catCol] !== undefined ? String(product[catCol]).trim() : String(product.CATEGORIA ?? product.FAMILIA ?? ''),
    raw: product
  };
}

/**
 * Tolerant lookup of a master product row by SKU
 */
export function findMasterProduct(
  sku: string, 
  products: SheetRecord[], 
  customAliases?: Record<string, string[]>
): SheetRecord | null {
  if (!sku || !products || products.length === 0) return null;
  const index = getMasterCatalogIndex(products, customAliases);
  return index.getRawBySku(sku);
}

/**
 * Searches the master catalog by SKU, product description, or provider
 */
export function searchMasterProducts(
  query: string, 
  products: SheetRecord[], 
  limit: number = 8,
  customAliases?: Record<string, string[]>
): MasterProductSummary[] {
  if (!products || products.length === 0) return [];
  const index = getMasterCatalogIndex(products, customAliases);
  return index.search(query, limit);
}

/**
 * De-references fields from a master product to the target sheet's column names
 * Maps:
 * - Master Description -> Target Description column
 * - Master Provider -> Target Provider column
 * - Master Category -> Target Category column
 * - Master Policy -> Target Policy column
 */
export function dereferenceMasterProduct(
  masterProduct: SheetRecord, 
  targetHeaders: string[], 
  customAliases?: Record<string, string[]>
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!masterProduct || !targetHeaders || targetHeaders.length === 0) return result;

  const masterKeys = Object.keys(masterProduct);

  const getMasterVal = (semantic: KnownFieldSemantic, fallbackRegex: RegExp) => {
    let masterCol = findColumnBySemantic(masterKeys, semantic, customAliases);
    
    // Safety checks: do not match provider columns for policy, or date columns for days
    if (semantic === 'politica' && masterCol && /proveedor|lab|fabricante|rut/i.test(masterCol)) {
      masterCol = undefined;
    }
    if ((semantic === 'dias_retiro' || semantic === 'dias_anticipacion') && masterCol && /fecha|vencimiento|vto/i.test(masterCol)) {
      masterCol = undefined;
    }

    if (masterCol && masterProduct[masterCol] !== undefined && masterProduct[masterCol] !== '') {
      return masterProduct[masterCol];
    }
    
    let fallbackCol = masterKeys.find(k => fallbackRegex.test(k));
    if (semantic === 'politica' && fallbackCol && /proveedor|lab|fabricante|rut/i.test(fallbackCol)) {
      fallbackCol = undefined;
    }
    if ((semantic === 'dias_retiro' || semantic === 'dias_anticipacion') && fallbackCol && /fecha|vencimiento|vto/i.test(fallbackCol)) {
      fallbackCol = undefined;
    }

    if (fallbackCol && masterProduct[fallbackCol] !== undefined && masterProduct[fallbackCol] !== '') {
      return masterProduct[fallbackCol];
    }
    return undefined;
  };

  for (const targetHeader of targetHeaders) {
    const cleanHeader = String(targetHeader || '').trim();
    let val: string | number | undefined = undefined;

    if (/sku|código|codigo/i.test(cleanHeader)) {
      val = getMasterVal('sku', /sku|código|codigo/i);
    } else if (/desc|nombre|name|producto/i.test(cleanHeader)) {
      val = getMasterVal('descripcion', /desc|nombre|name|producto/i);
    } else if (/proveedor|lab|fabricante|rut_prov/i.test(cleanHeader)) {
      val = getMasterVal('proveedor', /proveedor|lab|fabricante|rut_prov/i);
    } else if (/política|politica|regla/i.test(cleanHeader)) {
      val = getMasterVal('politica', /canje(_|\s)?solo(_|\s)?por(_|\s)?vencimiento(s)?(_|\s)?dia(s)?/i) ||
            getMasterVal('politica', /canje(_|\s)?solo/i) ||
            getMasterVal('politica', /pol[ií]tica|politica|regla/i);
    } else if (/dias(_|\s)?retiro|dias(_|\s)?ant|dias/i.test(cleanHeader)) {
      val = getMasterVal('dias_retiro', /retiro(_|\s)?\((_|\s)?d[ií]as(_|\s)?\)/i) ||
            getMasterVal('dias_retiro', /retiro(_|\s)?d[ií]as/i) ||
            getMasterVal('dias_retiro', /dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i) ||
            getMasterVal('dias_anticipacion', /dias(_|\s)?anticipacion|anticipacion/i);
    } else if (/mundo|zona|division|segmento/i.test(cleanHeader)) {
      val = getMasterVal('mundo', /mundo|zona|division|segmento|area/i);
    } else if (/pm|product_manager|responsable|comprador|gestor/i.test(cleanHeader)) {
      val = getMasterVal('pm', /pm|product_manager|responsable|comprador|gestor/i);
    } else if (/categor|familia|rubro/i.test(cleanHeader)) {
      val = getMasterVal('categoria', /categor|familia|rubro|linea/i);
    } else {
      for (const sem of ['sku', 'descripcion', 'proveedor', 'politica', 'dias_retiro', 'dias_anticipacion', 'mundo', 'pm', 'categoria'] as KnownFieldSemantic[]) {
        const matchedTargetCol = findColumnBySemantic([targetHeader], sem, customAliases);
        if (matchedTargetCol) {
          val = getMasterVal(sem, new RegExp(sem, 'i'));
          if (val !== undefined) break;
        }
      }

      if (val === undefined) {
        const exactMatchKey = masterKeys.find(k => k.trim().toLowerCase() === cleanHeader.toLowerCase());
        if (exactMatchKey && masterProduct[exactMatchKey] !== undefined && masterProduct[exactMatchKey] !== '') {
          val = masterProduct[exactMatchKey];
        }
      }
    }

    if (val !== undefined && val !== null && String(val).trim() !== '') {
      result[targetHeader] = String(val);
    }
  }

  return result;
}

/**
 * Automatically calculates and auto-completes dependent fields for manual product entries:
 * - POLITICA (from master catalog or policy defaults)
 * - PM (Product Manager / Responsable from master catalog)
 * - DIAS_RETIRO_VC (Lead time days from master catalog or policies table)
 * - FECHA_RETIRO (Calculated as FECHA_VC - DIAS_RETIRO_VC days)
 * - FECHA_VC (Calculated from MM & YYYY last day of month)
 * - CU_VC (Unique Expiry Code = SKU + YYYY + MM)
 */
