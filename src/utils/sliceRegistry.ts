import { TableSlice, InventoryItem, TableCapability, TableCapabilitySetting, SheetConfig } from '../types';
import { getEventCategory, getItemResolutionStatus } from './dateCalculations';
import { findColumnBySemantic, KnownFieldSemantic } from './columnAliases';
import { 
  isExpiryDomainItem, 
  isIncidenceDomainItem, 
  matchesPmRadarFilter, 
  matchesEventResolutionFilter, 
  matchesColumnFilters, 
  matchesSearchTerm,
  createColumnsContext,
  computeItemRawStatus,
  CalculationColumnsContext
} from './pureCalculations';

import { STORAGE_KEYS, readStorage, stringArraySchema, objectArraySchema } from '../utils/appStorage';
import { indexedDbService } from '../db/indexedDbService';

/**
 * Deduce las capacidades de dominio de una hoja a partir de sus encabezados.
 *
 * Misma idea que las bulk actions: manda la columna, no el nombre de la pestaña. Es
 * lo que permite que una hoja no canónica (otra bodega, otra sucursal) reciba los
 * slices de vencimiento si trae las columnas, y que una hoja de Clientes no reciba
 * ninguno.
 *
 * La precedencia vencimiento > incidencia es deliberada: `getEventCategory` asume
 * VENCIMIENTO por defecto, así que una hoja con fecha de vencimiento se trata como
 * tabla de vencimientos aunque además tenga columna de evento (es el caso de la
 * pestaña `main`, que trae FRC_EVEN). Sin esa precedencia, `main` heredaría los
 * slices de incidencias y cambiaría el comportamiento actual.
 */
export function detectTableCapabilities(
  headers: string[],
  customAliases?: Record<string, string[]>
): Set<TableCapability> {
  if (!Array.isArray(headers) || headers.length === 0) return new Set();
  const has = (semantic: KnownFieldSemantic) =>
    findColumnBySemantic(headers, semantic, customAliases) !== undefined;

  const caps = new Set<TableCapability>();

  // El conteo físico necesita identificar el SKU y cuantificar existencias: sin
  // ambas columnas el terminal no tiene nada que reconciliar.
  if (has('sku') && has('cantidad')) caps.add('conteo');

  // La precedencia vencimiento > incidencia es deliberada: `getEventCategory` asume
  // VENCIMIENTO por defecto, así que una hoja con fecha de vencimiento se trata como
  // tabla de vencimientos aunque además tenga columna de evento (es el caso de la
  // pestaña `main`, que trae FRC_EVEN).
  if (has('fecha_vc') || has('fecha_retiro') || (has('mes') && has('anio'))) caps.add('vencimiento');
  else if (has('tipo_evento')) caps.add('incidencia');
  else if (has('sku') && has('descripcion')) caps.add('catalogo');

  return caps;
}

/**
 * Detalle diagnóstico de qué encabezados de columna dispararon cada capacidad detectada.
 * Permite a `TableCapabilitiesPanel` explicar exactamente el porqué de la detección.
 */
export function getCapabilityDetectionDetails(
  headers: string[],
  customAliases?: Record<string, string[]>
): { detected: Set<TableCapability>; reasons: Record<TableCapability, string[]> } {
  const reasons: Record<TableCapability, string[]> = {
    vencimiento: [],
    incidencia: [],
    conteo: [],
    catalogo: []
  };
  if (!Array.isArray(headers) || headers.length === 0) {
    return { detected: new Set(), reasons };
  }
  const find = (semantic: KnownFieldSemantic) =>
    findColumnBySemantic(headers, semantic, customAliases);

  const skuCol = find('sku');
  const descCol = find('descripcion');
  const qtyCol = find('cantidad');
  const vcCol = find('fecha_vc');
  const retCol = find('fecha_retiro');
  const mesCol = find('mes');
  const anioCol = find('anio');
  const eventCol = find('tipo_evento');

  const detected = new Set<TableCapability>();

  if (skuCol && qtyCol) {
    detected.add('conteo');
    reasons.conteo.push(skuCol, qtyCol);
  }

  if (vcCol || retCol || (mesCol && anioCol)) {
    detected.add('vencimiento');
    if (vcCol) reasons.vencimiento.push(vcCol);
    if (retCol && retCol !== vcCol) reasons.vencimiento.push(retCol);
    if (!vcCol && !retCol && mesCol && anioCol) reasons.vencimiento.push(mesCol, anioCol);
  } else if (eventCol) {
    detected.add('incidencia');
    reasons.incidencia.push(eventCol);
  } else if (skuCol && descCol) {
    detected.add('catalogo');
    reasons.catalogo.push(skuCol, descCol);
  }

  // Informativo: aunque no gane precedencia, registrar columnas presentes en otros dominios
  if (!detected.has('incidencia') && eventCol) reasons.incidencia.push(eventCol);
  if (!detected.has('catalogo') && skuCol && descCol) reasons.catalogo.push(skuCol, descCol);

  return { detected, reasons };
}

/**
 * Obtiene el override manual de capacidades para una tabla, respetando compatibilidad
 * entre clave de vista (`activeView`: 'main'/'events'/...) y título de pestaña (`activeSheetTitle`).
 */
export function getTableCapabilitySetting(
  sheetConfig: SheetConfig | undefined,
  activeView: string,
  activeSheetTitle?: string
): TableCapabilitySetting | undefined {
  const map = sheetConfig?.tableCapabilities;
  if (!map) return undefined;
  if (activeView && map[activeView]) return map[activeView];
  if (activeSheetTitle && map[activeSheetTitle]) return map[activeSheetTitle];

  const lowerView = activeView?.trim().toLowerCase();
  const lowerTitle = activeSheetTitle?.trim().toLowerCase();
  for (const [k, val] of Object.entries(map)) {
    const lk = k.trim().toLowerCase();
    if ((lowerView && lk === lowerView) || (lowerTitle && lk === lowerTitle)) {
      return val;
    }
  }
  return undefined;
}

/**
 * Capacidades efectivas = detección por columnas + corrección manual del usuario.
 *
 * El automático es el valor por defecto (Ponytail: sin UI obligatoria, una hoja nueva
 * funciona sola). El override existe solo para el caso ambiguo que la detección no puede
 * resolver.
 */
export function resolveTableCapabilities(
  headers: string[],
  customAliases?: Record<string, string[]>,
  override?: TableCapabilitySetting,
  tableKey?: string
): Set<TableCapability> {
  if (!Array.isArray(headers) || headers.length === 0) return new Set();
  const caps = detectTableCapabilities(headers, customAliases);
  if (tableKey === 'events') {
    caps.add('incidencia');
    if (!override?.enabled?.includes('vencimiento')) {
      caps.delete('vencimiento');
    }
  }
  if (tableKey === 'main') {
    caps.add('vencimiento');
  }
  override?.enabled?.forEach(c => caps.add(c));
  override?.disabled?.forEach(c => caps.delete(c));
  return caps;
}

/** Todas las capacidades de dominio, con su etiqueta y explicación para la UI. */
export const ALL_TABLE_CAPABILITIES: { id: TableCapability; label: string; description: string }[] = [
  { id: 'vencimiento', label: 'Vencimientos y Retiro', description: 'Fechas de vencimiento, retiro preventivo, políticas comerciales y radar PM.' },
  { id: 'incidencia', label: 'Eventos e Incidencias', description: 'Registro FRC: transporte, diferencias, mermas, averías y calidad.' },
  { id: 'conteo', label: 'Conteo Físico y Cuadratura', description: 'Terminal de pistoleo y cuadratura. Requiere columna de SKU y de cantidad.' },
  { id: 'catalogo', label: 'Catálogo de Productos', description: 'Maestro de productos (SKU y descripción) sin fechas ni eventos. Alimenta la de-referenciación.' }
];

/**
 * Estado del override para la UI de 3 estados: 'auto' | 'enabled' | 'disabled'.
 */
export function getCapabilityOverrideStatus(
  capability: TableCapability,
  tableKey: string,
  sheetConfig?: SheetConfig,
  activeSheetTitle?: string
): 'auto' | 'enabled' | 'disabled' {
  const setting = getTableCapabilitySetting(sheetConfig, tableKey, activeSheetTitle);
  if (setting?.disabled?.includes(capability)) return 'disabled';
  if (setting?.enabled?.includes(capability)) return 'enabled';
  return 'auto';
}

/** Aplica una corrección manual de capacidad para una tabla, de forma inmutable. */
export function setTableCapabilityOverride(
  currentConfig: SheetConfig,
  tableKey: string,
  capability: TableCapability,
  override: 'auto' | 'enabled' | 'disabled'
): SheetConfig {
  const all = currentConfig.tableCapabilities || {};
  const setting = all[tableKey] || { enabled: [], disabled: [] };

  const enabled = (setting.enabled || []).filter(c => c !== capability);
  const disabled = (setting.disabled || []).filter(c => c !== capability);

  if (override === 'enabled') enabled.push(capability);
  else if (override === 'disabled') disabled.push(capability);

  return {
    ...currentConfig,
    tableCapabilities: {
      ...all,
      [tableKey]: { enabled, disabled }
    }
  };
}

/** Devuelve una tabla a detección automática pura, sin correcciones. */
export function resetTableCapabilitiesToAuto(
  currentConfig: SheetConfig,
  tableKey: string
): SheetConfig {
  const all = { ...(currentConfig.tableCapabilities || {}) };
  delete all[tableKey];
  return { ...currentConfig, tableCapabilities: all };
}

/** Un slice personalizado no declara capacidad: nunca se restringe. */
function sliceFitsCapabilities(slice: TableSlice, caps: Set<TableCapability>): boolean {
  if (!slice.requiredCapability) return true;
  return caps.has(slice.requiredCapability);
}

export const BUILT_IN_SLICES: TableSlice[] = [
  // 1. Radar de Vencimientos (main)
  {
    id: 'builtin_main_retire_now',
    name: 'Retiro Inmediato',
    description: 'Lotes vencidos o que requieren retiro urgente hoy según política',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'AlertTriangle',
    color: 'rose',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['retire_now']
    }
  },
  {
    id: 'builtin_main_canje_proveedor',
    name: 'Canje Proveedor',
    description: 'Lotes vencidos o próximos con política de cambio/devolución acordada',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'ArrowLeftRight',
    color: 'indigo',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['canje_proveedor']
    }
  },
  {
    id: 'builtin_main_merma_directa',
    name: 'Merma Directa',
    description: 'Lotes vencidos o sin política de canje que pasan a baja directa',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'Trash2',
    color: 'rose',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['merma_directa']
    }
  },
  {
    id: 'builtin_main_drainage_pm',
    name: 'Radar PM (Drenaje)',
    description: 'Lotes en ventana de acción comercial para jefatura de Producto',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'Flame',
    color: 'amber',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['drainage']
    }
  },
  {
    id: 'builtin_main_upcoming',
    name: 'Próximos a Vencer',
    description: 'Lotes dentro del margen de 30 días previos a la fecha de retiro',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'Clock',
    color: 'indigo',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['upcoming']
    }
  },
  {
    id: 'builtin_main_en_regla',
    name: 'Inventario en Regla',
    description: 'Lotes con vigencia óptima y sin riesgo de retiro inmediato',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'CheckCircle2',
    color: 'emerald',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['en_regla']
    }
  },
  {
    id: 'builtin_main_orphan_sku',
    name: 'Sin Ficha Maestra',
    description: 'Lotes o ítems cuyo SKU no existe en el Catálogo Maestro de Productos',
    tableKey: 'main',
    requiredCapability: 'vencimiento',
    icon: 'AlertTriangle',
    color: 'amber',
    isBuiltIn: true,
    filterConfig: {
      pmRadarFilter: ['orphan_catalog'],
      orphanCatalogOnly: true
    }
  },

  // 2. Registro de Incidencias & FRC (events)
  {
    id: 'builtin_events_pendientes',
    name: 'Traspasos Pendientes',
    description: 'Incidencias registradas que aún no cuentan con folio TR generado',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'Clock',
    color: 'amber',
    isBuiltIn: true,
    filterConfig: {
      eventResolutionFilter: ['pending']
    }
  },
  {
    id: 'builtin_events_transporte',
    name: 'Transporte & Chofer',
    description: 'Averías, daños en estiba o novedades durante traslado',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'Truck',
    color: 'blue',
    isBuiltIn: true,
    filterConfig: {
      eventFilter: ['TRANSPORTE']
    }
  },
  {
    id: 'builtin_events_diferencias',
    name: 'Diferencias Stock',
    description: 'Faltantes y sobrantes de recepción contra factura física',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'Scale',
    color: 'purple',
    isBuiltIn: true,
    filterConfig: {
      eventFilter: ['DIFERENCIA']
    }
  },
  {
    id: 'builtin_events_averias',
    name: 'Sobrantes Inventario',
    description: 'Sobrantes de stock físico detectados en auditorías o conteos',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'PlusCircle',
    color: 'emerald',
    isBuiltIn: true,
    filterConfig: {
      eventFilter: ['AVERIA']
    }
  },
  {
    id: 'builtin_events_canjes',
    name: 'Faltantes Inventario',
    description: 'Faltantes de stock físico o pérdidas no justificadas',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'MinusCircle',
    color: 'rose',
    isBuiltIn: true,
    filterConfig: {
      eventFilter: ['DEVOLUCION']
    }
  },
  {
    id: 'builtin_events_realizados',
    name: 'Regularizados',
    description: 'Incidencias con folio TR concluido o regularizadas en sistema',
    tableKey: 'events',
    requiredCapability: 'incidencia',
    icon: 'CheckCircle2',
    color: 'emerald',
    isBuiltIn: true,
    filterConfig: {
      eventResolutionFilter: ['completed']
    }
  }
];


let inMemorySlicesCache: TableSlice[] | null = null;

export function loadCustomSlices(): TableSlice[] {
  if (inMemorySlicesCache && inMemorySlicesCache.length > 0) {
    return inMemorySlicesCache;
  }
  const loaded = readStorage<TableSlice[]>(STORAGE_KEYS.CUSTOM_SLICES, objectArraySchema, []);
  if (loaded && loaded.length > 0) {
    inMemorySlicesCache = loaded;
  }
  return loaded;
}

export async function loadCustomSlicesAsync(): Promise<TableSlice[]> {
  try {
    const idbSlices = await indexedDbService.getSetting<TableSlice[]>(STORAGE_KEYS.CUSTOM_SLICES, []);
    if (Array.isArray(idbSlices) && idbSlices.length > 0) {
      inMemorySlicesCache = idbSlices;
      try {
        localStorage.setItem(STORAGE_KEYS.CUSTOM_SLICES, JSON.stringify(idbSlices));
      } catch {
        // Cuota excedida: se mantiene seguro en IndexedDB
      }
      return idbSlices;
    }
  } catch (err) {
    console.warn('Error loading custom slices from IndexedDB:', err);
  }
  return loadCustomSlices();
}

export function saveCustomSlices(slices: TableSlice[]): void {
  inMemorySlicesCache = slices;
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_SLICES, JSON.stringify(slices));
  } catch (err) {
    console.warn('Error saving custom slices to localStorage:', err);
  }
  indexedDbService.saveSetting(STORAGE_KEYS.CUSTOM_SLICES, slices).catch((err) => {
    console.warn('Error saving custom slices to IndexedDB:', err);
  });
}

export function loadHiddenSliceIds(sheetConfigHidden?: string[]): string[] {
  try {
    // Si el dato guardado no es un array de cadenas (p. ej. un string suelto),
    // `[...localHidden]` lo desparramaba en caracteres sueltos como IDs ocultos.
    const localHidden = readStorage<string[]>(
      STORAGE_KEYS.HIDDEN_SLICE_IDS,
      stringArraySchema,
      []
    );
    const configHidden = Array.isArray(sheetConfigHidden) ? sheetConfigHidden : [];
    // Combine unique hidden IDs
    const combined = Array.from(new Set([...localHidden, ...configHidden]));
    return combined;
  } catch (err) {
    console.warn('Error loading hidden slice IDs:', err);
    return Array.isArray(sheetConfigHidden) ? sheetConfigHidden : [];
  }
}

export function saveHiddenSliceIds(hiddenIds: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.HIDDEN_SLICE_IDS, JSON.stringify(hiddenIds));
  } catch (err) {
    console.warn('Error saving hidden slice IDs to localStorage:', err);
  }
  indexedDbService.saveSetting(STORAGE_KEYS.HIDDEN_SLICE_IDS, hiddenIds).catch((err) => {
    console.warn('Error saving hidden slice IDs to IndexedDB:', err);
  });
}

export function loadDeletedSliceIds(sheetConfigDeleted?: string[]): string[] {
  try {
    const localDeleted = readStorage<string[]>(
      STORAGE_KEYS.DELETED_SLICE_IDS,
      stringArraySchema,
      []
    );
    const configDeleted = Array.isArray(sheetConfigDeleted) ? sheetConfigDeleted : [];
    return Array.from(new Set([...localDeleted, ...configDeleted]));
  } catch (err) {
    console.warn('Error loading deleted slice IDs:', err);
    return Array.isArray(sheetConfigDeleted) ? sheetConfigDeleted : [];
  }
}

export function saveDeletedSliceIds(deletedIds: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.DELETED_SLICE_IDS, JSON.stringify(deletedIds));
  } catch (err) {
    console.warn('Error saving deleted slice IDs to localStorage:', err);
  }
  indexedDbService.saveSetting(STORAGE_KEYS.DELETED_SLICE_IDS, deletedIds).catch((err) => {
    console.warn('Error saving deleted slice IDs to IndexedDB:', err);
  });
}

export function getSlicesForTable(
  tableKey: string,
  customSlices: TableSlice[] = [],
  sheetConfigSlices?: TableSlice[],
  headers: string[] = [],
  customAliases?: Record<string, string[]>,
  capabilityOverride?: TableCapabilitySetting,
  deletedSliceIds: string[] = []
): TableSlice[] {
  const caps = resolveTableCapabilities(headers, customAliases, capabilityOverride, tableKey);
  const deletedSet = new Set(deletedSliceIds);

  // Los nativos entran por capacidad, no por nombre de pestana: asi una hoja no
  // canonica recibe lo que sus columnas permiten, y ninguna recibe lo que no.
  const builtIns = BUILT_IN_SLICES
    .filter(s => sliceFitsCapabilities(s, caps))
    .filter(s => !deletedSet.has(s.id));
  
  // Merge custom slices from localStorage and sheetConfig, avoiding duplicates by id
  const customMap = new Map<string, TableSlice>();
  
  if (Array.isArray(sheetConfigSlices)) {
    sheetConfigSlices.forEach(s => {
      if (s.tableKey === tableKey && !deletedSet.has(s.id)) customMap.set(s.id, s);
    });
  }

  customSlices.forEach(s => {
    if (s.tableKey === tableKey && !deletedSet.has(s.id)) customMap.set(s.id, s);
  });

  return [...builtIns, ...Array.from(customMap.values())];
}

export function getDeletedSlicesForTable(
  tableKey: string,
  customSlices: TableSlice[] = [],
  sheetConfigSlices?: TableSlice[],
  deletedSliceIds: string[] = [],
  headers: string[] = [],
  customAliases?: Record<string, string[]>,
  capabilityOverride?: TableCapabilitySetting
): TableSlice[] {
  if (!deletedSliceIds || deletedSliceIds.length === 0) return [];
  const deletedSet = new Set(deletedSliceIds);
  const caps = resolveTableCapabilities(headers, customAliases, capabilityOverride, tableKey);

  // Built-in slices that match table capability and are deleted
  const deletedBuiltIns = BUILT_IN_SLICES
    .filter(s => sliceFitsCapabilities(s, caps))
    .filter(s => deletedSet.has(s.id));

  // Custom slices that are deleted
  const customMap = new Map<string, TableSlice>();
  if (Array.isArray(sheetConfigSlices)) {
    sheetConfigSlices.forEach(s => {
      if (s.tableKey === tableKey && deletedSet.has(s.id)) customMap.set(s.id, s);
    });
  }
  customSlices.forEach(s => {
    if (s.tableKey === tableKey && deletedSet.has(s.id)) customMap.set(s.id, s);
  });

  return [...deletedBuiltIns, ...Array.from(customMap.values())];
}

export function getVisibleSlicesForTable(
  tableKey: string,
  customSlices: TableSlice[] = [],
  sheetConfigSlices?: TableSlice[],
  hiddenSliceIds: string[] = [],
  headers: string[] = [],
  customAliases?: Record<string, string[]>,
  capabilityOverride?: TableCapabilitySetting,
  deletedSliceIds: string[] = []
): TableSlice[] {
  const allSlices = getSlicesForTable(tableKey, customSlices, sheetConfigSlices, headers, customAliases, capabilityOverride, deletedSliceIds);
  if (!hiddenSliceIds || hiddenSliceIds.length === 0) return allSlices;
  const hiddenSet = new Set(hiddenSliceIds);
  return allSlices.filter(slice => !hiddenSet.has(slice.id));
}

/**
 * Caché por fila reutilizada entre slices durante `computeSliceCounts` para evitar
 * recalcular categoría, estado de vencimiento, resolución y columnas semánticas N×S veces.
 */
interface SliceEvalCache {
  traspasoCol: string | null;
  itemCategory?: ReturnType<typeof getEventCategory>;
  rawStatus?: ReturnType<typeof computeItemRawStatus>;
  isResolved?: boolean;
}

/**
 * Fast item evaluator: returns true if the given item matches all active filter criteria of a slice.
 */
export function itemMatchesSlice(
  item: InventoryItem,
  slice: TableSlice,
  headers: string[],
  frcBodCol?: string | null,
  colContext?: CalculationColumnsContext,
  rowCache?: SliceEvalCache
): boolean {
  if (!slice || !item) return false;
  const filterConfig = slice.filterConfig || {};

  // Los slices nativos ya entran filtrados por capacidad de la hoja, así que aquí
  // sólo se afina por ítem. Se decide por capacidad (no por nombre de pestaña) para
  // que una hoja no canónica reciba el mismo trato que la canónica equivalente.
  //
  // `VENC. CERC.` es un evento FRC (mercadería recibida con poca vida útil), no una
  // categoría de vencimiento: pertenece al dominio de incidencia. Por eso el radar de
  // vencimientos sólo admite VENCIMIENTO puro y el registro FRC admite todo lo demás.
  const needsCategory =
    slice.requiredCapability === 'vencimiento' ||
    slice.requiredCapability === 'incidencia' ||
    Boolean(filterConfig.eventFilter && filterConfig.eventFilter.length > 0);
  const itemCategory = needsCategory
    ? (rowCache && rowCache.itemCategory !== undefined
        ? rowCache.itemCategory
        : (() => {
            const cat = getEventCategory(item, headers, colContext);
            if (rowCache) rowCache.itemCategory = cat;
            return cat;
          })())
    : null;

  if (slice.requiredCapability === 'vencimiento') {
    if (!isExpiryDomainItem(itemCategory)) {
      return false;
    }
  } else if (slice.requiredCapability === 'incidencia') {
    if (!isIncidenceDomainItem(itemCategory)) {
      return false;
    }
  }

  // 1. Search term match
  if (filterConfig.searchTerm && filterConfig.searchTerm.trim() !== '') {
    const term = filterConfig.searchTerm.trim().toLowerCase();
    if (!matchesSearchTerm(item, headers, term)) {
      return false;
    }
  }

  // 2. Quick Chip match
  if (filterConfig.quickChip && filterConfig.quickChip.trim() !== '') {
    const chip = filterConfig.quickChip.trim().toLowerCase();
    if (!matchesSearchTerm(item, headers, chip)) {
      return false;
    }
  }

  // 3. PM Radar Status match
  if (filterConfig.pmRadarFilter && filterConfig.pmRadarFilter.length > 0) {
    let st: ReturnType<typeof computeItemRawStatus>;
    if (rowCache && rowCache.rawStatus !== undefined) {
      st = rowCache.rawStatus;
    } else {
      st = computeItemRawStatus(item, headers, colContext);
      if (rowCache) rowCache.rawStatus = st;
    }
    if (!matchesPmRadarFilter({ ...st, isOrphan: item._isOrphan }, filterConfig.pmRadarFilter)) {
      return false;
    }
  }

  // Orphan catalog flag match
  if (filterConfig.orphanCatalogOnly && !item._isOrphan) {
    return false;
  }

  // 4. Event Category match
  if (filterConfig.eventFilter && filterConfig.eventFilter.length > 0) {
    const cat = itemCategory;
    if (!cat || !filterConfig.eventFilter.includes(cat)) {
      return false;
    }
  }

  // 5. Event Resolution / Traspaso Status match
  if (filterConfig.eventResolutionFilter && filterConfig.eventResolutionFilter.length > 0) {
    let isResolved: boolean;
    if (rowCache && rowCache.isResolved !== undefined) {
      isResolved = rowCache.isResolved;
    } else {
      isResolved = getItemResolutionStatus(item, headers, colContext).isResolved;
      if (rowCache) rowCache.isResolved = isResolved;
    }
    const traspasoCol = rowCache ? rowCache.traspasoCol : findColumnBySemantic(headers, 'n_traspaso');
    const traspasoVal = traspasoCol ? item[traspasoCol] : undefined;
    if (!matchesEventResolutionFilter(isResolved, traspasoVal, filterConfig.eventResolutionFilter)) {
      return false;
    }
  }

  // 6. Bodega / FRC Bod filter match
  if (filterConfig.frcBodFilter && filterConfig.frcBodFilter.length > 0 && frcBodCol) {
    const val = item[frcBodCol];
    const valStr = val !== undefined && val !== null ? String(val).trim() : '';
    if (!filterConfig.frcBodFilter.includes(valStr)) {
      return false;
    }
  }

  // 7. Column filters match
  if (filterConfig.columnFilters && Object.keys(filterConfig.columnFilters).length > 0) {
    const activeColEntries = Object.entries(filterConfig.columnFilters) as [string, string[]][];
    if (!matchesColumnFilters(item, activeColEntries)) {
      return false;
    }
  }

  return true;
}

/**
 * Computes the item count for each slice in a single pass over the dataset.
 */
export function computeSliceCounts(
  items: InventoryItem[],
  slices: TableSlice[],
  headers: string[],
  frcBodCol?: string | null
): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!Array.isArray(slices) || !Array.isArray(items)) return counts;

  for (let s = 0; s < slices.length; s++) {
    if (slices[s] && slices[s].id) {
      counts[slices[s].id] = 0;
    }
  }

  const itemsLen = items.length;
  const slicesLen = slices.length;
  const colContext = createColumnsContext(headers);
  const traspasoCol = findColumnBySemantic(headers, 'n_traspaso') ?? null;
  const rowCache: SliceEvalCache = { traspasoCol };

  for (let i = 0; i < itemsLen; i++) {
    const item = items[i];
    if (!item) continue;
    rowCache.itemCategory = undefined;
    rowCache.rawStatus = undefined;
    rowCache.isResolved = undefined;
    for (let s = 0; s < slicesLen; s++) {
      const slice = slices[s];
      if (slice && slice.id && itemMatchesSlice(item, slice, headers, frcBodCol, colContext, rowCache)) {
        counts[slice.id] = (counts[slice.id] || 0) + 1;
      }
    }
  }

  return counts;
}

export const SLICE_COLOR_CLASSES: Record<string, {
  bg: string;
  text: string;
  border: string;
  badgeBg: string;
  badgeText: string;
  ring: string;
  activeBg: string;
  activeText: string;
}> = {
  rose: {
    bg: 'bg-rose-50 dark:bg-rose-950/40',
    text: 'text-rose-700 dark:text-rose-300',
    border: 'border-rose-200 dark:border-rose-800',
    badgeBg: 'bg-rose-100 dark:bg-rose-900/60',
    badgeText: 'text-rose-800 dark:text-rose-200',
    ring: 'ring-rose-500/20 border-rose-500',
    activeBg: 'bg-rose-600',
    activeText: 'text-white'
  },
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-950/40',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-200 dark:border-amber-800',
    badgeBg: 'bg-amber-100 dark:bg-amber-900/60',
    badgeText: 'text-amber-800 dark:text-amber-200',
    ring: 'ring-amber-500/20 border-amber-500',
    activeBg: 'bg-amber-600',
    activeText: 'text-white'
  },
  blue: {
    bg: 'bg-blue-50 dark:bg-blue-950/40',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-800',
    badgeBg: 'bg-blue-100 dark:bg-blue-900/60',
    badgeText: 'text-blue-800 dark:text-blue-200',
    ring: 'ring-blue-500/20 border-blue-500',
    activeBg: 'bg-blue-600',
    activeText: 'text-white'
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-200 dark:border-emerald-800',
    badgeBg: 'bg-emerald-100 dark:bg-emerald-900/60',
    badgeText: 'text-emerald-800 dark:text-emerald-200',
    ring: 'ring-emerald-500/20 border-emerald-500',
    activeBg: 'bg-emerald-600',
    activeText: 'text-white'
  },
  purple: {
    bg: 'bg-purple-50 dark:bg-purple-950/40',
    text: 'text-purple-700 dark:text-purple-300',
    border: 'border-purple-200 dark:border-purple-800',
    badgeBg: 'bg-purple-100 dark:bg-purple-900/60',
    badgeText: 'text-purple-800 dark:text-purple-200',
    ring: 'ring-purple-500/20 border-purple-500',
    activeBg: 'bg-purple-600',
    activeText: 'text-white'
  },
  indigo: {
    bg: 'bg-indigo-50 dark:bg-indigo-950/40',
    text: 'text-indigo-700 dark:text-indigo-300',
    border: 'border-indigo-200 dark:border-indigo-800',
    badgeBg: 'bg-indigo-100 dark:bg-indigo-900/60',
    badgeText: 'text-indigo-800 dark:text-indigo-200',
    ring: 'ring-indigo-500/20 border-indigo-500',
    activeBg: 'bg-indigo-600',
    activeText: 'text-white'
  },
  slate: {
    bg: 'bg-slate-50 dark:bg-slate-800/80',
    text: 'text-slate-700 dark:text-slate-300',
    border: 'border-slate-200 dark:border-slate-700',
    badgeBg: 'bg-slate-100 dark:bg-slate-700',
    badgeText: 'text-slate-700 dark:text-slate-300',
    ring: 'ring-slate-400/20 border-slate-500',
    activeBg: 'bg-slate-800 dark:bg-slate-200',
    activeText: 'text-white dark:text-slate-900'
  }
};
