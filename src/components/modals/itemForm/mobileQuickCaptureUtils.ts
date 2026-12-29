import { InventoryItem, SheetConfig, SheetRecord } from '../../../types';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { parseAnyDate, formatInputDate, getEndOfMonthDateForYm } from '../../../utils/dateCalculations';
import { parseGs1Barcode, formatGs1Summary } from '../../../utils/gs1Parser';
import { findMasterProduct, dereferenceMasterProduct } from '../../../utils/referenceResolver';
import { evaluateAppSheetFormula } from '../../../utils/appSheetFormulaEngine';

export interface QuickMonthOption {
  code: string;
  num: number;
  name: string;
}

export const QUICK_MONTH_OPTIONS: QuickMonthOption[] = [
  { code: '01', num: 1, name: 'Enero' },
  { code: '02', num: 2, name: 'Febrero' },
  { code: '03', num: 3, name: 'Marzo' },
  { code: '04', num: 4, name: 'Abril' },
  { code: '05', num: 5, name: 'Mayo' },
  { code: '06', num: 6, name: 'Junio' },
  { code: '07', num: 7, name: 'Julio' },
  { code: '08', num: 8, name: 'Agosto' },
  { code: '09', num: 9, name: 'Septiembre' },
  { code: '10', num: 10, name: 'Octubre' },
  { code: '11', num: 11, name: 'Noviembre' },
  { code: '12', num: 12, name: 'Diciembre' },
];

export const QUICK_YEAR_OPTIONS = ['2027', '2028'] as const;

export interface MobileCaptureColumns {
  skuCol: string;
  mmCol?: string;
  yyyyCol?: string;
  fechaVcCol?: string;
  cuVcCol?: string;
  cantCol?: string;
  descCol?: string;
  loteCol?: string;
  polCol?: string;
  diasCol?: string;
  retiroCol?: string;
}

export function resolveMobileCaptureColumns(
  headers: string[],
  customAliases?: Record<string, string[]>
): MobileCaptureColumns {
  const skuCol =
    findColumnBySemantic(headers, 'sku', customAliases) ||
    headers.find(h => /sku|c[oó]digo/i.test(h)) ||
    'SKU';

  const mmCol =
    findColumnBySemantic(headers, 'mes', customAliases) ||
    headers.find(h => /^(mes|mm)$/i.test(h.trim()));

  const yyyyCol =
    findColumnBySemantic(headers, 'anio', customAliases) ||
    headers.find(h => /^(a[nñ]o|yyyy|year)$/i.test(h.trim()));

  const fechaVcCol =
    findColumnBySemantic(headers, 'fecha_vc', customAliases) ||
    headers.find(h => /vencimiento|caducidad|expiraci[oó]n|fecha_vc|^f_vc$/i.test(h));

  const cuVcCol = headers.find(
    h => /^cu(_|\s)?(vc|calculado)?$/i.test(h.trim()) || /^codigo(_|\s)?unico$/i.test(h.trim())
  );

  const cantCol =
    findColumnBySemantic(headers, 'cantidad', customAliases) ||
    headers.find(h => /^(cant|cantidad|stock|unidades)$/i.test(h.trim()));

  const descCol =
    findColumnBySemantic(headers, 'descripcion', customAliases) ||
    headers.find(h => /descripci[oó]n|nombre|producto/i.test(h));

  const loteCol =
    findColumnBySemantic(headers, 'lote', customAliases) ||
    headers.find(h => /^lote(\b|_)/i.test(h.trim()));

  const polCol =
    findColumnBySemantic(headers, 'politica', customAliases) ||
    headers.find(h => /pol[ií]tica|regla/i.test(h));

  const diasCol =
    findColumnBySemantic(headers, 'dias_retiro', customAliases) ||
    findColumnBySemantic(headers, 'dias_anticipacion', customAliases) ||
    headers.find(h => /dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i.test(h));

  const retiroCol =
    findColumnBySemantic(headers, 'fecha_retiro', customAliases) ||
    headers.find(h => /retiro|canje_retiro|fecha_canje/i.test(h) && !/dias|d[ií]as|cant/i.test(h));

  return {
    skuCol,
    mmCol,
    yyyyCol,
    fechaVcCol,
    cuVcCol,
    cantCol,
    descCol,
    loteCol,
    polCol,
    diasCol,
    retiroCol,
  };
}

export function extractMonthYearFromFormData(
  formData: Record<string, string>,
  headers: string[],
  customAliases?: Record<string, string[]>
): { mm: string; yyyy: string } {
  const cols = resolveMobileCaptureColumns(headers, customAliases);
  const rawM = cols.mmCol ? String(formData[cols.mmCol] || '').trim() : '';
  const rawY = cols.yyyyCol ? String(formData[cols.yyyyCol] || '').trim() : '';

  let mm = '';
  let yyyy = '';

  if (rawM && /^\d{1,2}$/.test(rawM)) {
    const numM = parseInt(rawM, 10);
    if (numM >= 1 && numM <= 12) mm = String(numM).padStart(2, '0');
  }

  if (rawY && /^\d{4}$/.test(rawY)) {
    yyyy = rawY;
  }

  if ((!mm || !yyyy) && cols.fechaVcCol && formData[cols.fechaVcCol]) {
    const parsed = parseAnyDate(formData[cols.fechaVcCol]);
    if (parsed) {
      if (!mm) mm = String(parsed.getMonth() + 1).padStart(2, '0');
      if (!yyyy) yyyy = String(parsed.getFullYear());
    }
  }

  return { mm, yyyy };
}

export function buildExpiryMonthYearUpdates(params: {
  mm: string;
  yyyy: string;
  headers: string[];
  customAliases?: Record<string, string[]>;
}): Record<string, string> {
  const { mm, yyyy, headers, customAliases } = params;
  const cols = resolveMobileCaptureColumns(headers, customAliases);
  const updates: Record<string, string> = {};

  if (cols.mmCol) {
    updates[cols.mmCol] = mm;
  }
  if (cols.yyyyCol) {
    updates[cols.yyyyCol] = yyyy;
  }

  const mNum = parseInt(mm, 10);
  const yNum = parseInt(yyyy, 10);

  if (
    cols.fechaVcCol &&
    !isNaN(mNum) &&
    !isNaN(yNum) &&
    mNum >= 1 &&
    mNum <= 12 &&
    yNum >= 2000 &&
    yNum <= 2100
  ) {
    const eom = getEndOfMonthDateForYm(yNum, mNum);
    if (eom) {
      updates[cols.fechaVcCol] = formatInputDate(eom);
    }
  } else if (cols.fechaVcCol && (!mm || !yyyy)) {
    updates[cols.fechaVcCol] = '';
  }

  return updates;
}

export interface QuickCodeResolution {
  sku: string;
  mm?: string;
  yyyy?: string;
  gs1Summary?: string;
  matchedProduct: SheetRecord | null;
  updates: Record<string, string>;
}

export function resolveScannedOrTypedSku(params: {
  rawCode: string;
  products: SheetRecord[];
  headers: string[];
  customAliases?: Record<string, string[]>;
}): QuickCodeResolution {
  const { rawCode, products, headers, customAliases } = params;
  const cleanedRaw = String(rawCode || '').trim();
  const cols = resolveMobileCaptureColumns(headers, customAliases);
  const updates: Record<string, string> = {};

  if (!cleanedRaw) {
    updates[cols.skuCol] = '';
    return {
      sku: '',
      matchedProduct: null,
      updates,
    };
  }

  const parsed = parseGs1Barcode(cleanedRaw);
  let matchedProd: SheetRecord | null = null;
  for (const candidate of parsed.lookupCandidates) {
    matchedProd = findMasterProduct(candidate, products, customAliases);
    if (matchedProd) break;
  }

  const resolvedSku = parsed.isGs1
    ? (parsed.ean13Candidate || parsed.gtin14 || cleanedRaw)
    : cleanedRaw;

  updates[cols.skuCol] = resolvedSku;

  if (matchedProd) {
    const deref = dereferenceMasterProduct(matchedProd, headers, customAliases);
    Object.assign(updates, deref);
    if (!updates[cols.skuCol]) {
      updates[cols.skuCol] = resolvedSku;
    }
  }

  let mm: string | undefined;
  let yyyy: string | undefined;
  if (parsed.isGs1 && parsed.mm && parsed.yyyy) {
    mm = parsed.mm;
    yyyy = parsed.yyyy;
    Object.assign(
      updates,
      buildExpiryMonthYearUpdates({ mm, yyyy, headers, customAliases })
    );
  }

  if (parsed.isGs1 && cols.loteCol && parsed.lot) {
    updates[cols.loteCol] = parsed.lot;
  }

  return {
    sku: updates[cols.skuCol] || resolvedSku,
    mm,
    yyyy,
    gs1Summary: parsed.isGs1 ? formatGs1Summary(parsed) : undefined,
    matchedProduct: matchedProd,
    updates,
  };
}

export interface QuickCaptureResetContext {
  sheetConfig?: SheetConfig;
  activeSheetTitle?: string;
  products?: SheetRecord[];
  policies?: SheetRecord[];
}

export function buildBlankQuickCaptureReset(
  headers: string[],
  customAliases?: Record<string, string[]>,
  context?: QuickCaptureResetContext
): Record<string, string> {
  const cols = resolveMobileCaptureColumns(headers, customAliases);
  const updates: Record<string, string> = {};
  const tableSchema =
    context?.activeSheetTitle && context?.sheetConfig?.schema
      ? context.sheetConfig.schema[context.activeSheetTitle] || {}
      : {};
  const now = new Date();
  const localISO = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  headers.forEach(h => {
    const colSchema = tableSchema[h];
    if (colSchema?.initialValue && colSchema.initialValue.trim()) {
      const initRes = evaluateAppSheetFormula(colSchema.initialValue, {
        row: updates,
        headers,
        products: context?.products || [],
        policies: context?.policies || [],
      });
      updates[h] = initRes.stringValue || colSchema.initialValue;
    } else if (
      colSchema?.type === 'datetime' ||
      /timestamp|created_at|fecha_creaci[oó]n|fecha_registro|fecha_ingreso/i.test(h)
    ) {
      updates[h] = localISO;
    } else {
      updates[h] = '';
    }
  });

  const idVcCol = headers.find(h => /^ID_VC$/i.test(h.trim()));
  if (idVcCol) {
    updates[idVcCol] = `VC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  }

  const eventCol = headers.find(h => /tipo.*evento|evento|tipo.*registro|incidencia|categor[ií]a/i.test(h));
  if (eventCol) {
    updates[eventCol] = 'VENCIMIENTO';
  }

  if (cols.cantCol && !String(updates[cols.cantCol] || '').trim()) {
    updates[cols.cantCol] = '1';
  }

  if (cols.cuVcCol) updates[cols.cuVcCol] = '';
  if (cols.polCol && !String(updates[cols.polCol] || '').trim()) updates[cols.polCol] = '';
  if (cols.diasCol && !String(updates[cols.diasCol] || '').trim()) updates[cols.diasCol] = '';
  if (cols.retiroCol && !String(updates[cols.retiroCol] || '').trim()) updates[cols.retiroCol] = '';
  updates['FECHA_RETIRO_CALC'] = '-';

  return updates;
}

export function resolveLiveSessionItem(
  sessionEntryItem: InventoryItem,
  existingItems: InventoryItem[]
): InventoryItem {
  if (!existingItems || existingItems.length === 0) return sessionEntryItem;

  if (sessionEntryItem._entityKey && !sessionEntryItem._isSyntheticKey) {
    const byKey = existingItems.find(it => it._entityKey === sessionEntryItem._entityKey);
    if (byKey) return byKey;
  }

  if (sessionEntryItem._rowIndex !== undefined) {
    const byRow = existingItems.find(it => it._rowIndex === sessionEntryItem._rowIndex);
    if (byRow) return byRow;
  }

  return sessionEntryItem;
}

export interface ExistingCuVcIndex {
  cuOnly: Set<string>;
  cuByLot: Set<string>;
  hasLotColumn: boolean;
}

/**
 * Indexa CU_VC y CU_VC::LOTE existentes en una sola pasada resolviendo cabeceras una vez.
 * Permite verificar duplicados en O(1) ante cada pulsación de tecla o selección de mes/año.
 */
export function buildExistingCuVcIndex(
  existingItems: InventoryItem[],
  headers: string[],
  customAliases?: Record<string, string[]>
): ExistingCuVcIndex {
  const cuOnly = new Set<string>();
  const cuByLot = new Set<string>();

  if (!existingItems || existingItems.length === 0) {
    return { cuOnly, cuByLot, hasLotColumn: false };
  }

  const cols = resolveMobileCaptureColumns(headers, customAliases);
  const hasLotColumn = Boolean(cols.loteCol);

  for (let i = 0; i < existingItems.length; i++) {
    const item = existingItems[i];
    if (!item) continue;

    let skuVal = cols.skuCol && item[cols.skuCol] !== undefined ? String(item[cols.skuCol]).trim() : String(item.SKU || item.sku || '');
    skuVal = skuVal.replace(/\s+/g, '');

    let mmVal = '';
    let yyyyVal = '';

    if (cols.mmCol && item[cols.mmCol] !== undefined) {
      const m = String(item[cols.mmCol]).trim();
      if (/^\d{1,2}$/.test(m)) mmVal = m.padStart(2, '0');
    }
    if (cols.yyyyCol && item[cols.yyyyCol] !== undefined) {
      const y = String(item[cols.yyyyCol]).trim();
      if (/^\d{4}$/.test(y)) yyyyVal = y;
    }

    if ((!mmVal || !yyyyVal) && cols.fechaVcCol && item[cols.fechaVcCol]) {
      const parsed = parseAnyDate(item[cols.fechaVcCol]);
      if (parsed) {
        if (!mmVal) mmVal = String(parsed.getMonth() + 1).padStart(2, '0');
        if (!yyyyVal) yyyyVal = String(parsed.getFullYear());
      }
    }

    let cu = '';
    if (skuVal && /^\d{4}$/.test(yyyyVal) && /^(0[1-9]|1[0-2])$/.test(mmVal)) {
      cu = `${skuVal}${yyyyVal}${mmVal}`;
    } else if (cols.cuVcCol && item[cols.cuVcCol]) {
      cu = String(item[cols.cuVcCol]).trim();
    } else if (item.CU_VC) {
      cu = String(item.CU_VC).trim();
    }

    if (!cu) continue;

    const lotVal = cols.loteCol && item[cols.loteCol] !== undefined
      ? String(item[cols.loteCol]).trim().toUpperCase()
      : String(item.LOTE || item.lote || '').trim().toUpperCase();

    if (lotVal) {
      cuByLot.add(`${cu}::${lotVal}`);
    } else {
      cuOnly.add(cu);
    }
  }

  return { cuOnly, cuByLot, hasLotColumn };
}

export function hasCuVcInIndex(
  index: ExistingCuVcIndex,
  cuVc: string,
  lot?: string
): boolean {
  if (!cuVc) return false;
  const normalizedLot = (lot || '').trim().toUpperCase();
  if (normalizedLot) {
    return index.cuByLot.has(`${cuVc}::${normalizedLot}`) || index.cuOnly.has(cuVc);
  }
  if (index.cuOnly.has(cuVc)) return true;
  if (index.cuByLot.size === 0) return false;
  const prefix = `${cuVc}::`;
  for (const key of index.cuByLot) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

