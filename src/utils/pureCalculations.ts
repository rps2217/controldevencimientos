import { InventoryItem, EventCategory, EventResolutionStatus } from '../types';
import { findColumnBySemantic } from './columnAliases';
import { parseGs1Barcode } from './gs1Parser';

/**
 * Match a raw string from FRC_EVEN (e.g. 'VENC. CERC.', 'DET. PED', 'CAL. INTER', 'CANJES', 'DIF. PED')
 * into its corresponding EventCategory
 */
export function getCategoryFromEventValue(rawVal: unknown): EventCategory | null {
  if (rawVal === null || rawVal === undefined) return null;
  const raw = String(rawVal).trim();
  if (!raw || raw === '-') return null;

  const upper = raw.toUpperCase();

  // Exact mappings for historical sheet data compatibility (no fuzzy substring .includes heurísticas)
  if (upper === 'VENC. CERC.' || upper === 'VENC. CERC' || upper === 'VENCIMIENTO CERCANO' || upper === 'VENCIMIENTO_CERCANO') {
    return 'VENCIMIENTO_CERCANO';
  }
  if (upper === 'VENCIMIENTO' || upper === 'VENCIMIENTO REGULAR' || upper === 'VENCIMIENTO_REGULAR' || upper === 'VENC' || upper === 'VENC.') {
    return 'VENCIMIENTO';
  }
  if (upper === 'DET. PED' || upper === 'DET. PED.' || upper === 'DETERIORO DE PEDIDO' || upper === 'TRANSPORTE') {
    return 'TRANSPORTE';
  }
  if (upper === 'CAL. INTER' || upper === 'CAL. INTER.' || upper === 'CALIDAD INTERNA' || upper === 'CAL_INTERNA') {
    return 'CAL_INTERNA';
  }
  if (upper === 'CAL. EXT.' || upper === 'CAL. EXT' || upper === 'CALIDAD EXTERNA' || upper === 'CAL_EXTERNA') {
    return 'CAL_EXTERNA';
  }
  if (upper === 'DIF. PED' || upper === 'DIF. PED.' || upper === 'DIFERENCIA DE PEDIDO' || upper === 'DIFERENCIA') {
    return 'DIFERENCIA';
  }
  if (upper === 'SOBRANTE INVENT.' || upper === 'SOBRANTE INVENTARIO' || upper === 'AVERIA') {
    return 'AVERIA';
  }
  if (upper === 'FALTANTE INVENT.' || upper === 'FALTANTE INVENTARIO' || upper === 'DEVOLUCION') {
    return 'DEVOLUCION';
  }
  if (upper === 'CANJES' || upper === 'CANJE') {
    return 'CANJES';
  }
  if (upper === 'MERMAS' || upper === 'MERMA') {
    return 'MERMAS';
  }

  // Canonical Enum keys (case-insensitive)
  const canonicalKeys: EventCategory[] = [
    'VENCIMIENTO', 'VENCIMIENTO_CERCANO', 'TRANSPORTE', 'CAL_INTERNA',
    'CAL_EXTERNA', 'CANJES', 'DIFERENCIA', 'AVERIA', 'DEVOLUCION', 'MERMAS'
  ];
  const matchedKey = canonicalKeys.find(k => k.toUpperCase() === upper);
  if (matchedKey) return matchedKey;

  // SSOT User-defined Enum or direct string value (Heuristics eliminated)
  return raw as EventCategory;
}

/**
 * Convierte el epoch-ms de un serial de Excel/Sheets a medianoche LOCAL.
 *
 * No sirve `new Date(ms).setHours(0,0,0,0)`: el instante es UTC, y en zonas con
 * offset negativo (p. ej. Chile, UTC-3) `setHours(0)` lo retrocede al día anterior.
 * Se extraen los componentes UTC y se reconstruye con el constructor local, que es
 * el mismo criterio que usan las ramas ISO/latina de `parseAnyDate`.
 */
function serialToLocalDate(ms: number): Date | null {
  const u = new Date(ms);
  if (isNaN(u.getTime())) return null;
  const d = new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 0, 0, 0, 0);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Universal Date Parser supporting:
 * - Google Sheets / Excel serial numbers (e.g. 45321)
 * - ISO format: YYYY-MM-DD, YYYY/MM/DD, YYYY-MM-DDTHH:mm:ss
 * - Latin format: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
 * - Compact numeric: YYYYMMDD
 * - Month/Year: MM/YYYY, MM-YYYY, YYYY-MM (evaluates to last day of the month)
 * - Native Date objects or timestamps
 */
// Caché acotada de parseo: las mismas fechas se parsean cientos de veces por
// render (métricas, agrupación, celdas). Guarda timestamps y devuelve clones.
const parseAnyDateCache = new Map<string, number | null>();
const PARSE_ANY_DATE_CACHE_LIMIT = 4000;

export function parseAnyDate(dateVal: unknown): Date | null {
  if (typeof dateVal === 'string' || typeof dateVal === 'number') {
    const key = String(dateVal);
    const hit = parseAnyDateCache.get(key);
    if (hit !== undefined) return hit === null ? null : new Date(hit);
    const parsed = parseAnyDateUncached(dateVal);
    if (parseAnyDateCache.size >= PARSE_ANY_DATE_CACHE_LIMIT) parseAnyDateCache.clear();
    parseAnyDateCache.set(key, parsed ? parsed.getTime() : null);
    return parsed;
  }
  return parseAnyDateUncached(dateVal);
}

function parseAnyDateUncached(dateVal: unknown): Date | null {
  if (dateVal === null || dateVal === undefined) return null;
  if (dateVal instanceof Date) {
    if (isNaN(dateVal.getTime())) return null;
    const clean = new Date(dateVal.getTime());
    clean.setHours(0, 0, 0, 0);
    return clean;
  }
  
  // 1. Google Sheets / Excel Serial Date number check (e.g. 45321)
  if (typeof dateVal === 'number' && !isNaN(dateVal) && dateVal > 20000 && dateVal < 70000) {
    // 25569 = Days between 1899-12-30 and 1970-01-01 (Unix epoch)
    const ms = Math.round((dateVal - 25569) * 86400 * 1000);
    const d = serialToLocalDate(ms);
    if (d) return d;
  }

  const str = String(dateVal).trim();
  if (!str || str === '-' || str === 'N/A' || str === 'null' || str === 'undefined') return null;

  // Numeric string check for Excel serial
  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const num = parseFloat(str);
    if (num > 20000 && num < 70000) {
      const ms = Math.round((num - 25569) * 86400 * 1000);
      const d = serialToLocalDate(ms);
      if (d) return d;
    }
  }

  // 2. ISO format: YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (with optional time)
  const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = new Date(y, m - 1, day, 0, 0, 0, 0);
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 3. Latin format: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = new Date(y, m - 1, day, 0, 0, 0, 0);
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 4. Compact numeric date format YYYYMMDD
  const ymdCompact = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (ymdCompact) {
    const y = Number(ymdCompact[1]);
    const m = Number(ymdCompact[2]);
    const day = Number(ymdCompact[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = new Date(y, m - 1, day, 0, 0, 0, 0);
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 5. Month/Year format: MM/YYYY or MM-YYYY (evaluates to last day of that month)
  const my = str.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (my) {
    const m = Number(my[1]);
    const y = Number(my[2]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12) {
      const lastDay = new Date(y, m, 0, 0, 0, 0, 0);
      if (!isNaN(lastDay.getTime())) return lastDay;
    }
  }

  // 6. Year/Month format: YYYY-MM or YYYY/MM (evaluates to last day of that month)
  const ym = str.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (ym) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12) {
      const lastDay = new Date(y, m, 0, 0, 0, 0, 0);
      if (!isNaN(lastDay.getTime())) return lastDay;
    }
  }

  return null;
}

/**
 * Format a Date for standard HTML `<input type="date">` (YYYY-MM-DD)
 */
export function formatInputDate(dateVal: unknown): string {
  const d = parseAnyDate(dateVal);
  if (!d) return '';
  const yyyy = d.getFullYear();
  if (yyyy < 1900 || yyyy > 2100) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Format a Date or Timestamp for HTML `<input type="datetime-local">` (YYYY-MM-DDTHH:mm)
 */
export function formatInputDateTime(dateVal: unknown): string {
  if (!dateVal) return '';
  let d: Date | null = null;
  if (dateVal instanceof Date) {
    d = dateVal;
  } else {
    const str = String(dateVal).trim();
    if (!str || str === '-' || str === 'N/A' || str === 'null' || str === 'undefined') return '';
    const native = new Date(str);
    if (!isNaN(native.getTime())) {
      d = native;
    } else {
      d = parseAnyDate(str);
    }
  }
  if (!d || isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  if (yyyy < 1900 || yyyy > 2100) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Format a Date for elegant table display (DD/MM/YYYY)
 */
export function formatDisplayDate(dateVal: unknown, fallback = '-'): string {
  const d = parseAnyDate(dateVal);
  if (!d) return String(dateVal || fallback);
  const yyyy = d.getFullYear();
  if (yyyy < 1900 || yyyy > 2100) return String(dateVal || fallback);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Robust number parsing supporting thousand separators, decimal commas/periods, and spaces
 */
export function parseLocaleNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'number') return isNaN(val) ? fallback : val;

  let str = String(val).trim();
  if (!str) return fallback;

  // Detect negative format (e.g., -100, (100))
  let isNegative = false;
  if (str.startsWith('-') || (str.startsWith('(') && str.endsWith(')'))) {
    isNegative = true;
    str = str.replace(/^[(-]+|[)]+$/g, '').trim();
  }

  // Strip common unit suffixes
  str = str.replace(/(\bUN\b|\bUD\b|\bKG\b|%)/gi, '').trim();
  if (!str) return fallback;

  // Remove interior spaces (e.g., 1 250,50 -> 1250,50)
  str = str.replace(/\s+/g, '');

  // Handle European/Latin style with thousands periods and comma decimal: 1.250,50 -> 1250.50
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+(,\d+)$/.test(str)) {
    // Single comma decimal: 1250,50 -> 1250.50
    str = str.replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(str)) {
    // US style with thousands commas and dot decimal: 1,250.50 -> 1250.50
    str = str.replace(/,/g, '');
  }

  let num = parseFloat(str);
  if (isNaN(num)) return fallback;
  if (isNegative && num > 0) num = -num;
  return num;
}

/**
 * Format number with thousand separators
 */
export function formatLocaleNumber(numVal: unknown, decimals = 0): string {
  const n = typeof numVal === 'number' ? numVal : parseLocaleNumber(numVal);
  return n.toLocaleString('es-ES', { 
    minimumFractionDigits: decimals, 
    maximumFractionDigits: decimals 
  });
}

// Helper to determine the event category of any item using smart column detection
export interface CalculationColumnsContext {
  eventHeader: string | null;
  vcCol: string | null;
  retCol: string | null;
  yCol: string | null;
  mCol: string | null;
  idCol: string | null;
  polCol: string | null;
  traspasoCol: string | null;
  skuCol?: string | null;
  descCol?: string | null;
  qtyCol?: string | null;
}

export function createColumnsContext(headers: string[]): CalculationColumnsContext {
  return {
    eventHeader: findColumnBySemantic(headers, 'tipo_evento') || headers.find(h => /^frc(_|\s)?even/i.test(h.trim())) || null,
    vcCol: findColumnBySemantic(headers, 'fecha_vc') || null,
    retCol: findColumnBySemantic(headers, 'fecha_retiro') || null,
    yCol: findColumnBySemantic(headers, 'anio') || 'E',
    mCol: findColumnBySemantic(headers, 'mes') || 'D',
    idCol: findColumnBySemantic(headers, 'id') || null,
    polCol: findColumnBySemantic(headers, 'politica') || null,
    traspasoCol: findColumnBySemantic(headers, 'n_traspaso') 
      || headers.find(h => /^n(_|\s)?traspaso/i.test(h.trim()))
      || headers.find(h => /traspaso/i.test(h.trim())) 
      || null,
    skuCol: findColumnBySemantic(headers, 'sku') || null,
    descCol: findColumnBySemantic(headers, 'descripcion') || null,
    qtyCol: findColumnBySemantic(headers, 'cantidad') || null
  };
}

export function getEventCategory(item: InventoryItem, headers: string[], colContext?: CalculationColumnsContext): EventCategory {
  const eventHeader = colContext ? colContext.eventHeader : (findColumnBySemantic(headers, 'tipo_evento') || headers.find(h => /^frc(_|\s)?even/i.test(h.trim())));
  if (eventHeader && item[eventHeader] !== undefined && item[eventHeader] !== null && String(item[eventHeader]).trim() !== '') {
    const parsed = getCategoryFromEventValue(item[eventHeader]);
    if (parsed) return parsed;
  }
  
  // Detect if this row belongs to an FRC/Incidences context.
  // Distinguishes true FRC sheets/items from normal inventory sheets that include an FRC_EVEN column.
  const isFrcRow = Boolean(
    item.ID_FRC || 
    item.id_frc || 
    item.FRC_N || 
    item.frc_n ||
    item.FRC_SKU ||
    item.frc_sku ||
    headers.some(h => /^frc_(sku|descripcion|desc|estado|fecha|n\b)/i.test(h.trim()) || /^id_frc$/i.test(h.trim()))
  );

  if (isFrcRow) {
    const vcCol = colContext ? colContext.vcCol : findColumnBySemantic(headers, 'fecha_vc');
    if (vcCol && item[vcCol] !== undefined && item[vcCol] !== null && String(item[vcCol]).trim() !== '') {
      return 'VENCIMIENTO_CERCANO';
    }
    return 'DIFERENCIA';
  }

  // Check if item has FECHA_VC or MM/YYYY
  const vcCol = colContext ? colContext.vcCol : findColumnBySemantic(headers, 'fecha_vc');
  if (vcCol && item[vcCol]) return 'VENCIMIENTO';

  return 'VENCIMIENTO';
}

export function getEndOfMonthDateForYm(y: number, m: number): Date | null {
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12 || y < 1900 || y > 2100) {
    return null;
  }
  return new Date(y, m, 0);
}

export function getEndOfMonthDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0);
}

export function getExpiryDateFromYm(item: InventoryItem, headers: string[], colContext?: CalculationColumnsContext): Date | null {
  const yCol = (colContext ? colContext.yCol : findColumnBySemantic(headers, 'anio')) || 'E';
  const mCol = (colContext ? colContext.mCol : findColumnBySemantic(headers, 'mes')) || 'D';
  
  const year = item[yCol];
  const month = item[mCol];
  
  if (year !== undefined && year !== null && month !== undefined && month !== null) {
    const y = parseInt(String(year));
    const m = parseInt(String(month));
    const d = getEndOfMonthDateForYm(y, m);
    if (d) return d;
  }

  // Check if item has CU_VC (e.g., 2000210218569202712 -> ends with YYYYMM: 2027 + 12)
  const idCol = colContext ? colContext.idCol : findColumnBySemantic(headers, 'id');
  const cuVal = idCol && item[idCol] ? String(item[idCol]).trim() : '';
  if (cuVal && cuVal.length >= 6) {
    const match = cuVal.match(/(\d{4})(0[1-9]|1[0-2])$/);
    if (match) {
      const y = parseInt(match[1]);
      const m = parseInt(match[2]);
      const d = getEndOfMonthDateForYm(y, m);
      if (d) return d;
    }
  }
  
  return null; 
}

export type ItemStatusCode = 'EXPIRED' | 'RETIRE_NOW' | 'UPCOMING' | 'DRAINAGE_PM' | 'NORMAL';
export type ItemActionType = 'CANJE_PROVEEDOR' | 'MERMA_DIRECTA' | 'VENTA_DRENAJE' | 'SIN_ACCION';

export type PolicyActionKind = 'CANJE' | 'MERMA' | 'UNKNOWN';
export type WithdrawalCalculationMode = 'exact_days' | 'end_of_month' | 'calendar_months';

/**
 * Classifies a policy description into CANJE, MERMA, or UNKNOWN using phrase and
 * word-boundary patterns so words like "baja rotación" never falsely trigger merma.
 */
export function classifyPolicyAction(policyText: unknown): PolicyActionKind {
  const raw = String(policyText ?? '').trim();
  if (!raw) return 'UNKNOWN';

  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized === 'no' || normalized === 'false' || normalized === '-' || normalized === '0' || normalized === 'n/a') {
    return 'MERMA';
  }

  // 1. Explicit negative / direct write-off phrases MUST be checked before "canje"
  if (
    /\b(sin|no)\s+(hay\s+)?(canje|retorno|politica|devolucion|garantia)\b/.test(normalized) ||
    /\b(merma(\s+directa)?|destruccion|baja\s+directa|perdida(\s+total|\s+directa)?|no\s+retornable|sin\s+reclamo)\b/.test(normalized) ||
    /^baja$/.test(normalized)
  ) {
    return 'MERMA';
  }

  // 2. Explicit exchange / return / warranty agreements or positive day windows
  if (
    /\b(canje|devol\w*|retorno|garantia|reclamo|1x1|nota\s+de\s+credito)\b/.test(normalized) ||
    /\b[1-9]\d{0,2}\s*(d|dias?)\b/.test(normalized) ||
    /^[1-9]\d{0,2}$/.test(normalized)
  ) {
    return 'CANJE';
  }

  return 'UNKNOWN';
}

/**
 * Intelligent Action Detector according to Product Policy (Canje Proveedor vs. Merma Directa vs. Drenaje)
 */
export function detectPolicyActionType(
  item: InventoryItem,
  headers: string[],
  statusCode: ItemStatusCode,
  colContext?: CalculationColumnsContext
): ItemActionType {
  if (statusCode === 'NORMAL') return 'SIN_ACCION';
  if (statusCode === 'DRAINAGE_PM') return 'VENTA_DRENAJE';

  // Find the exact policy column from headers
  const polCol = colContext ? colContext.polCol : findColumnBySemantic(headers, 'politica');
  let polStr = polCol && item[polCol] !== undefined && item[polCol] !== null ? String(item[polCol]).trim() : '';

  if (!polStr) {
    // Check known item fields without confusing with category/family
    polStr = String(item.POLITICA || item.politica || item.POLITICA_CANJE || item.TIPO_POLITICA || item.REGLA_CANJE || '').trim();
  }

  const classified = classifyPolicyAction(polStr);
  if (classified === 'CANJE') return 'CANJE_PROVEEDOR';
  return 'MERMA_DIRECTA';
}

// Date reference cache (refreshed every minute or day for O(1) timestamp calculations)
let cachedDateBucket = 0;
let cachedTodayTime = 0;
let cachedRealTodayYear = 0;
let cachedRealTodayMonth = 0;

function getCachedDateInfo() {
  const now = Date.now();
  // Refresh cache if older than 1 minute (60,000ms)
  if (now - cachedDateBucket > 60000) {
    cachedDateBucket = now;
    const realToday = new Date(now);
    cachedRealTodayYear = realToday.getFullYear();
    cachedRealTodayMonth = realToday.getMonth();
    
    realToday.setHours(0, 0, 0, 0);
    cachedTodayTime = realToday.getTime();
  }
  return {
    todayTime: cachedTodayTime,
    realTodayYear: cachedRealTodayYear,
    realTodayMonth: cachedRealTodayMonth
  };
}

export function computeItemRawStatus(item: InventoryItem, headers: string[], colContext?: CalculationColumnsContext): {
  code: ItemStatusCode;
  actionType: ItemActionType;
  daysToRetire: number | null;
  daysToExpiry: number | null;
  expiryMonthOffset: number | null;
} {
  const retCol = colContext ? colContext.retCol : findColumnBySemantic(headers, 'fecha_retiro');
  const vcCol = colContext ? colContext.vcCol : findColumnBySemantic(headers, 'fecha_vc');
  
  const { todayTime, realTodayYear, realTodayMonth } = getCachedDateInfo();

  let daysToRetire: number | null = null;
  let daysToExpiry: number | null = null;
  let expiryMonthOffset: number | null = null;

  if (retCol && item[retCol]) {
    const dRet = parseAnyDate(item[retCol]);
    if (dRet) {
      daysToRetire = Math.ceil((dRet.getTime() - todayTime) / 86400000);
    }
  }

  let dVc = null;
  if (vcCol && item[vcCol]) {
    dVc = parseAnyDate(item[vcCol]);
  } else {
    dVc = getExpiryDateFromYm(item, headers, colContext);
  }

  if (dVc) {
    daysToExpiry = Math.ceil((dVc.getTime() - todayTime) / 86400000);
    expiryMonthOffset = (dVc.getFullYear() - realTodayYear) * 12 + dVc.getMonth() - realTodayMonth;
    
    if (!daysToRetire && daysToExpiry !== null) {
      const dRet = new Date(dVc);
      dRet.setDate(dRet.getDate() - 30);
      daysToRetire = Math.ceil((dRet.getTime() - todayTime) / 86400000);
    }
  }

  let code: ItemStatusCode = 'NORMAL';

  if (daysToExpiry !== null && daysToExpiry <= 0) {
    code = 'EXPIRED';
  } else if (daysToRetire !== null && daysToRetire <= 0) {
    code = 'RETIRE_NOW';
  } else if (daysToRetire !== null && daysToRetire <= 30) {
    code = 'UPCOMING';
  } else if (daysToRetire !== null && daysToRetire <= 90) {
    code = 'DRAINAGE_PM';
  }

  const actionType = detectPolicyActionType(item, headers, code, colContext);

  return { code, actionType, daysToRetire, daysToExpiry, expiryMonthOffset };
}

export function getItemResolutionStatus(item: InventoryItem, headers: string[], colContext?: CalculationColumnsContext): EventResolutionStatus {
  const traspasoCol = colContext ? colContext.traspasoCol : (
    findColumnBySemantic(headers, 'n_traspaso') 
    || headers.find(h => /^n(_|\s)?traspaso/i.test(h.trim()))
    || headers.find(h => /traspaso/i.test(h.trim()))
  );

  const val = traspasoCol 
    ? item[traspasoCol] 
    : (item.N_TRASPASO || item.n_traspaso || item['N_TRASPASO'] || item['N° TRASPASO'] || item['NRO_TRASPASO'] || item['NUM_TRASPASO']);
  
  if (val !== undefined && val !== null) {
    const str = String(val).trim();
    if (
      str !== '' && 
      str !== '-' && 
      str !== '0' && 
      !/^(sin\s+traspaso|sin\s+asignar|pendiente|n\/?a|s\/n|ninguno|null|undefined)$/i.test(str)
    ) {
      return {
        isResolved: true,
        status: 'REALIZADO',
        label: 'Realizado',
        traspasoNumber: str,
        traspasoColumn: traspasoCol || undefined
      };
    }
  }

  return {
    isResolved: false,
    status: 'PENDIENTE',
    label: 'Pendiente',
    traspasoNumber: '',
    traspasoColumn: traspasoCol || undefined
  };
}

export function getEventReason(item: InventoryItem, headers: string[]): string {
  const obsCol = findColumnBySemantic(headers, 'observacion') || headers.find(h => /observaci|motivo|detalle|causa|razon/i.test(h.trim()));
  if (obsCol && item[obsCol]) {
    return String(item[obsCol]).trim();
  }
  return '-';
}

/**
 * Acumulador de metricas de una pasada sobre el inventario. Vive aqui (puro, sin
 * dependencias de UI) porque lo comparten el Web Worker y el fallback sincronico:
 * una sola implementacion en vez de dos copias del mismo bloque de ramificacion.
 */
export interface MetricsResult {
  eventMetrics: {
    total: number; vencimientos: number; transporte: number; diferencia: number;
    calInterna: number; calExterna: number; canjes: number; averia: number;
    devolucion: number; vencimientoCercano: number; drainagePm: number;
    upcoming: number; retireNow: number;
  };
  pmMetrics: {
    total: number; drainage: number; upcoming: number; retireNow: number;
    enRegla: number; canjeProveedor: number; mermaDirecta: number;
  };
  eventResolutionMetrics: { total: number; pending: number; completed: number };
}

export function createMetricsAccumulator(total: number) {
  const eventMetrics: MetricsResult['eventMetrics'] = {
    total, vencimientos: 0, transporte: 0, diferencia: 0, calInterna: 0, calExterna: 0,
    canjes: 0, averia: 0, devolucion: 0, vencimientoCercano: 0, drainagePm: 0,
    upcoming: 0, retireNow: 0,
  };
  let canjeProveedor = 0;
  let mermaDirecta = 0;
  let pending = 0;
  let completed = 0;

  return {
    eventMetrics,
    addEventCategory(cat: EventCategory, statusCode: ItemStatusCode, actionType: ItemActionType) {
      if (cat === 'TRANSPORTE') eventMetrics.transporte++;
      else if (cat === 'DIFERENCIA') eventMetrics.diferencia++;
      else if (cat === 'CAL_INTERNA') eventMetrics.calInterna++;
      else if (cat === 'CAL_EXTERNA') eventMetrics.calExterna++;
      else if (cat === 'CANJES') eventMetrics.canjes++;
      else if (cat === 'AVERIA') eventMetrics.averia++;
      else if (cat === 'DEVOLUCION') eventMetrics.devolucion++;
      // `VENC. CERC.` es un evento FRC (mercadería recibida con poca vida útil), no una
      // categoría de vencimiento: cuenta como incidencia y por eso NO suma a
      // `vencimientos`. Así el radar de vencimientos y el registro FRC son una
      // partición estricta del inventario y sus conteos no pueden divergir.
      else if (cat === 'VENCIMIENTO_CERCANO') eventMetrics.vencimientoCercano++;
      else {
        eventMetrics.vencimientos++;
        if (statusCode === 'DRAINAGE_PM') eventMetrics.drainagePm++;
        else if (statusCode === 'UPCOMING') eventMetrics.upcoming++;
        else if (statusCode === 'RETIRE_NOW' || statusCode === 'EXPIRED') eventMetrics.retireNow++;

        if (actionType === 'CANJE_PROVEEDOR') canjeProveedor++;
        else if (actionType === 'MERMA_DIRECTA') mermaDirecta++;
      }
    },
    addResolution(isResolved: boolean) { if (isResolved) completed++; else pending++; },
    finish(): MetricsResult {
      const { vencimientos, drainagePm, upcoming, retireNow } = eventMetrics;
      return {
        eventMetrics,
        pmMetrics: {
          total: vencimientos,
          drainage: drainagePm,
          upcoming,
          retireNow,
          enRegla: Math.max(0, vencimientos - drainagePm - upcoming - retireNow),
          canjeProveedor,
          mermaDirecta,
        },
        eventResolutionMetrics: { total, pending, completed },
      };
    },
  };
}

/**
 * Calculates the preventive withdrawal date from an expiry date and lead-time days.
 * - `exact_days` (default): subtracts exact calendar days (preserves 15d, 45d, 60d, 90d precision).
 * - `end_of_month`: snaps to the last day of the month N months prior (Math.round(days / 30)).
 * - `calendar_months`: subtracts whole calendar months, clamping safely to the target month's last day.
 */
export function calculateWithdrawalDate(
  dVc: Date,
  diasRetiro: number,
  mode: WithdrawalCalculationMode = 'exact_days'
): Date {
  const base = new Date(dVc.getFullYear(), dVc.getMonth(), dVc.getDate(), 0, 0, 0, 0);
  const safeDays = Number.isFinite(diasRetiro) ? Math.max(0, Math.round(diasRetiro)) : 0;
  if (safeDays === 0) return base;

  if (mode === 'end_of_month') {
    const monthsToSubtract = Math.round(safeDays / 30);
    return new Date(base.getFullYear(), base.getMonth() - monthsToSubtract + 1, 0, 0, 0, 0, 0);
  }

  if (mode === 'calendar_months') {
    const monthsToSubtract = Math.round(safeDays / 30);
    const targetYear = base.getFullYear();
    const targetMonth = base.getMonth() - monthsToSubtract;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return new Date(targetYear, targetMonth, Math.min(base.getDate(), maxDay), 0, 0, 0, 0);
  }

  // Default: exact calendar days subtraction
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() - safeDays, 0, 0, 0, 0);
}

/**
 * Clean and format phone numbers, ensuring they have the +56 prefix (Chile)
 */
export function formatPhoneNumber(phone: unknown): string {
  const rawPhone = String(phone || '').trim().replace(/[^\d+]/g, '');
  if (!rawPhone) return '';
  // If it already has an international prefix with '+'
  if (rawPhone.startsWith('+')) {
    return rawPhone;
  }
  // If starts with 56 and is 11 digits (Chile country code without +)
  if (rawPhone.startsWith('56') && rawPhone.length >= 10) {
    return '+' + rawPhone;
  }
  // Default Chilean prefix
  return '+56' + rawPhone;
}

/**
 * Map a spreadsheet row (positional array) into a keyed object using the header row.
 * Headers are normalized to strings and missing cells become empty strings.
 */
export function rowToObject(headers: ReadonlyArray<unknown>, row: ReadonlyArray<unknown>): Record<string, string> {
  const obj: Record<string, string> = {};
  headers.forEach((header, i) => {
    const cell = row[i];
    obj[String(header)] = cell === null || cell === undefined ? '' : String(cell);
  });
  return obj;
}

/** Extract a human-readable message from an unknown thrown value. */
export function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export interface GroupAggregates {
  totalQuantity: number;
  hasQuantity: boolean;
  formattedQuantity: string;
  earliestDate: Date | null;
  formattedEarliestDate: string;
  criticalCount: number;
  totalCount: number;
}

export function computeGroupAggregates(
  items: ReadonlyArray<InventoryItem>,
  headers: ReadonlyArray<string>,
  customAliases?: Record<string, string[]>
): GroupAggregates {
  let totalQuantity = 0;
  let hasQuantity = false;
  let earliestDate: Date | null = null;
  let criticalCount = 0;

  const headersArr = headers as string[];
  const qtyCol = findColumnBySemantic(headersArr, 'cantidad', customAliases);
  const dateCol = findColumnBySemantic(headersArr, 'fecha_vc', customAliases) || findColumnBySemantic(headersArr, 'fecha_retiro', customAliases);

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  for (const item of items) {
    if (qtyCol && item[qtyCol] !== undefined && item[qtyCol] !== null && String(item[qtyCol]).trim() !== '') {
      const num = parseLocaleNumber(item[qtyCol]);
      if (!isNaN(num)) {
        totalQuantity += num;
        hasQuantity = true;
      }
    }

    if (dateCol && item[dateCol]) {
      const dt = parseAnyDate(item[dateCol]);
      if (dt && !isNaN(dt.getTime())) {
        if (!earliestDate || dt.getTime() < earliestDate.getTime()) {
          earliestDate = dt;
        }
        const diffDays = Math.ceil((dt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays <= 30) {
          criticalCount++;
        }
      }
    }
  }

  const formattedQuantity = hasQuantity ? formatLocaleNumber(totalQuantity) : '';
  const formattedEarliestDate = earliestDate
    ? `${String(earliestDate.getDate()).padStart(2, '0')}/${String(earliestDate.getMonth() + 1).padStart(2, '0')}/${earliestDate.getFullYear()}`
    : '';

  return {
    totalQuantity,
    hasQuantity,
    formattedQuantity,
    earliestDate,
    formattedEarliestDate,
    criticalCount,
    totalCount: items.length
  };
}

/**
 * --------------------------------------------------------------------------
 * UNIFIED FILTER DOMAIN PREDICATES (SSOT - Single Source of Truth)
 * Consumed by inventoryWorker.ts, useInventoryFiltering.ts, and sliceRegistry.ts
 * --------------------------------------------------------------------------
 */

/**
 * Partición estricta de dominios:
 * - Vencimientos sólo admite VENCIMIENTO puro.
 * - Incidencias (FRC) admite todo lo demás (incluido VENCIMIENTO_CERCANO, TRANSPORTE, DIFERENCIA, etc.).
 */
export function isExpiryDomainItem(eventCategory: string | null | undefined): boolean {
  if (!eventCategory) return true;
  const upper = String(eventCategory).trim().toUpperCase();
  return upper === 'VENCIMIENTO' || upper === 'VENCIMIENTO REGULAR' || upper === 'VENCIMIENTO_REGULAR' || upper === 'VENC.' || upper === 'VENC';
}

export function isIncidenceDomainItem(eventCategory: string | null | undefined): boolean {
  return !isExpiryDomainItem(eventCategory);
}

export interface PmRadarMatchCriteria {
  statusCode?: string;
  code?: string;
  actionType?: string;
  isOrphan?: boolean;
}

/**
 * Predicado de coincidencia para el Radar PM y estados de vencimiento
 */
export function matchesPmRadarFilter(
  criteria: PmRadarMatchCriteria,
  pmRadarFilter: Set<string> | ReadonlyArray<string>
): boolean {
  const filterSet = pmRadarFilter instanceof Set ? pmRadarFilter : new Set(pmRadarFilter);
  if (filterSet.size === 0) return true;

  const code = criteria.statusCode || criteria.code;
  const { actionType, isOrphan } = criteria;

  if (filterSet.has('retire_now') && (code === 'RETIRE_NOW' || code === 'EXPIRED')) return true;
  if (filterSet.has('drainage') && code === 'DRAINAGE_PM') return true;
  if (filterSet.has('upcoming') && code === 'UPCOMING') return true;
  if (filterSet.has('en_regla') && code === 'NORMAL') return true;
  if (filterSet.has('canje_proveedor') && actionType === 'CANJE_PROVEEDOR') return true;
  if (filterSet.has('merma_directa') && actionType === 'MERMA_DIRECTA') return true;
  if (filterSet.has('orphan_catalog') && !!isOrphan) return true;

  return false;
}

/**
 * Predicado de coincidencia para la resolución de eventos (pendiente/completado o folio de traspaso)
 */
export function matchesEventResolutionFilter(
  isResolved: boolean,
  traspasoVal: unknown,
  eventResFilter: Set<string> | ReadonlyArray<string>
): boolean {
  const filterSet = eventResFilter instanceof Set ? eventResFilter : new Set(eventResFilter);
  if (filterSet.size === 0) return true;

  const status = isResolved ? 'completed' : 'pending';
  const traspasoStr = traspasoVal !== undefined && traspasoVal !== null ? String(traspasoVal).trim() : '';

  return filterSet.has(status) || (traspasoStr !== '' && filterSet.has(traspasoStr));
}

/**
 * Predicado para filtro dinámico de meses por rango u offset puntual
 */
export function matchesMonthOffsetFilter(
  expiryMonthOffset: number | null | undefined,
  dynamicMonthRange?: { startOffset: number; endOffset: number } | null,
  dynamicMonthFilter?: ReadonlyArray<number> | null
): boolean {
  if (dynamicMonthRange) {
    if (expiryMonthOffset === null || expiryMonthOffset === undefined) return false;
    return expiryMonthOffset >= dynamicMonthRange.startOffset && expiryMonthOffset <= dynamicMonthRange.endOffset;
  }
  if (dynamicMonthFilter && dynamicMonthFilter.length > 0) {
    if (expiryMonthOffset === null || expiryMonthOffset === undefined) return false;
    return dynamicMonthFilter.includes(expiryMonthOffset);
  }
  return true;
}

/**
 * Predicado para filtros por columnas específicas
 */
export function matchesColumnFilters(
  row: Record<string, unknown>,
  activeColFilterEntries: ReadonlyArray<[string, Set<string> | ReadonlyArray<string>]>
): boolean {
  if (activeColFilterEntries.length === 0) return true;

  for (let j = 0; j < activeColFilterEntries.length; j++) {
    const [colName, valContainer] = activeColFilterEntries[j];
    const valSet = valContainer instanceof Set ? valContainer : new Set(valContainer);
    if (valSet.size === 0) continue;

    let rawVal = row[colName];
    if (rawVal === undefined) {
      const colLower = colName.toLowerCase().trim();
      const matchedKey = Object.keys(row).find(
        (k) => k.toLowerCase().trim() === colLower
      );
      if (matchedKey) {
        rawVal = row[matchedKey];
      }
    }
    const valStr =
      rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== ''
        ? String(rawVal).trim()
        : '(Vacío)';
    if (!valSet.has(valStr)) {
      return false;
    }
  }
  return true;
}

const GS1_FAST_GUARD = /^(?:\](?:d2|c1|e0|q3)|\((?:01|17|10|21)\)|01\d{14}|17\d{6})/i;
let _lastSearchTerm = '';
let _lastSearchCandidates: string[] = [];

/**
 * Resuelve un término de búsqueda en sus candidatos comparables en minúsculas.
 * Si el texto corresponde a una lectura GS1 DataMatrix / GS1-128, extrae GTIN-14/EAN-13
 * (o el lote si no hay GTIN) para ubicar el registro aunque el código no esté literal en la celda.
 */
export function resolveSearchCandidates(searchTermLower: string): string[] {
  if (!searchTermLower) return [];
  if (searchTermLower === _lastSearchTerm) return _lastSearchCandidates;

  let candidates: string[] = [searchTermLower];
  const looksLikeGs1 =
    searchTermLower.length > 8 &&
    (searchTermLower.charCodeAt(0) === 29 || GS1_FAST_GUARD.test(searchTermLower));
  if (looksLikeGs1) {
    const parsed = parseGs1Barcode(searchTermLower);
    if (parsed.isGs1) {
      const normalized = parsed.lookupCandidates
        .map(c => c.toLowerCase().trim())
        .filter(Boolean);
      if (normalized.length > 0) {
        candidates = Array.from(new Set(normalized));
      } else if (parsed.lot) {
        candidates = [parsed.lot.toLowerCase().trim()];
      }
    }
  }

  _lastSearchTerm = searchTermLower;
  _lastSearchCandidates = candidates;
  return candidates;
}

function includesAnyCandidate(rawVal: unknown, candidates: string[]): boolean {
  if (rawVal === undefined || rawVal === null) return false;
  const text = String(rawVal).toLowerCase();
  for (let i = 0; i < candidates.length; i++) {
    if (text.includes(candidates[i])) return true;
  }
  return false;
}

/**
 * Predicado para búsqueda de texto libre sobre columnas designadas (con soporte GS1 DataMatrix / GS1-128)
 */
export function matchesSearchTerm(
  row: Record<string, unknown>,
  searchableHeaders: ReadonlyArray<string>,
  searchTermLower: string
): boolean {
  if (!searchTermLower) return true;

  const candidates = resolveSearchCandidates(searchTermLower);

  // 1. Check specified searchable headers (with case-insensitive header matching)
  for (let s = 0; s < searchableHeaders.length; s++) {
    const colName = searchableHeaders[s];
    let sVal = row[colName];
    if (sVal === undefined) {
      const colLower = colName.toLowerCase().trim();
      const matchedKey = Object.keys(row).find(k => k.toLowerCase().trim() === colLower);
      if (matchedKey) sVal = row[matchedKey];
    }
    if (includesAnyCandidate(sVal, candidates)) {
      return true;
    }
  }

  // 2. Direct SKU & code column fallback (prevents exclusion if schema excludes or renames SKU header)
  const rowKeys = Object.keys(row);
  for (let k = 0; k < rowKeys.length; k++) {
    const key = rowKeys[k];
    if (key.startsWith('_')) continue;
    if (/sku|c[oó]digo|codigo|item|art[ií]culo|ean|barcode/i.test(key)) {
      if (includesAnyCandidate(row[key], candidates)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Extractor semántico robusto de campos de un ítem de inventario o fila de sheet
 */
export function extractItemFields(item: Record<string, unknown>, customAliases?: Record<string, string[]>) {
  const keys = Object.keys(item);
  const skuCol = findColumnBySemantic(keys, 'sku', customAliases) || keys.find(k => /sku|codigo|cod|item/i.test(k));
  const descCol = findColumnBySemantic(keys, 'descripcion', customAliases) || keys.find(k => /desc|producto|articulo|nombre|detalle/i.test(k));
  const loteCol = findColumnBySemantic(keys, 'lote', customAliases) || keys.find(k => /lote|batch|partida/i.test(k));
  const qtyCol = findColumnBySemantic(keys, 'cantidad', customAliases) || keys.find(k => /cant|stock|unidades|cantidad/i.test(k));
  const fechaCol = findColumnBySemantic(keys, 'fecha_vc', customAliases) || keys.find(k => /fecha|venc|vto|cad|exp/i.test(k));
  const bodCol = findColumnBySemantic(keys, 'frc_bod', customAliases) || keys.find(k => /bodega|sucursal|local|almacen/i.test(k));

  const skuVal = (skuCol && item[skuCol]) ? item[skuCol] : (item.SKU || item.sku || item['CÓDIGO'] || item['CODIGO'] || '-');
  const descVal = (descCol && item[descCol]) ? item[descCol] : (item.DESCRIPCION || item.descripcion || item.PRODUCTO || item['DESCRIPCIÓN'] || 'Sin descripción');
  const loteVal = (loteCol && item[loteCol]) ? item[loteCol] : (item.LOTE || item.lote || '');
  const qtyVal = (qtyCol && item[qtyCol] !== undefined) ? item[qtyCol] : (item.CANTIDAD || item.cantidad || item['CANTIDAD'] || '0');
  const fechaVal = (fechaCol && item[fechaCol]) ? item[fechaCol] : (item.FECHA_VC || item.fecha_vc || item['FECHA VTO'] || `${item.MES || ''}/${item.ANIO || ''}` || '-');
  const bodVal = (bodCol && item[bodCol]) ? item[bodCol] : (item.BODEGA || item.bodega || item.SUCURSAL || '-');

  const sku: string = skuVal !== undefined && skuVal !== null && String(skuVal).trim() !== '' ? String(skuVal).trim() : '-';
  const desc: string = descVal !== undefined && descVal !== null && String(descVal).trim() !== '' ? String(descVal).trim() : 'Sin descripción';
  const lote: string = loteVal !== undefined && loteVal !== null ? String(loteVal).trim() : '';
  const qty: unknown = qtyVal;
  const fecha: string = fechaVal !== undefined && fechaVal !== null && String(fechaVal).trim() !== '' ? String(fechaVal).trim() : '-';
  const bodega: string = bodVal !== undefined && bodVal !== null && String(bodVal).trim() !== '' ? String(bodVal).trim() : '-';

  return { sku, desc, lote, qty, fecha, bodega };
}

