import type { OperationalTask } from './types/calendar';

export interface SheetProperties {
  sheetId: number;
  title: string;
  hidden?: boolean;
  gridProperties?: {
    rowCount: number;
    columnCount: number;
  };
}

export interface SheetMetadata {
  spreadsheetId?: string;
  title?: string;
  sheets: {
    sheetId?: number;
    title?: string;
    properties: SheetProperties;
  }[];
}

export type SpreadsheetMetadata = SheetMetadata;

/**
 * Vistas/hojas canónicas gestionadas por la app (y títulos personalizados).
 * `VIEW_KEYS` es la lista runtime de las canónicas; `ViewKey` se deriva de ella
 * para que no puedan desincronizarse. `activeView` sigue siendo `string` a
 * propósito: admite títulos de hojas no mapeadas ("otras pestañas"), que no son
 * claves canónicas.
 */
export const VIEW_KEYS = ['main', 'events', 'products', 'policies'] as const;

export type ViewKey = (typeof VIEW_KEYS)[number];

export interface TableBulkActionSetting {
  enabled?: string[];
  disabled?: string[];
}

export interface TableGroupingSetting {
  groupByColumn?: string;
  groupByDirection?: 'asc' | 'desc';
}

/**
 * Corrección manual de las capacidades detectadas por columnas. Mismo tri-estado que
 * `TableBulkActionSetting`: vacío = automático (manda la detección por columnas).
 */
export interface TableCapabilitySetting {
  enabled?: TableCapability[];
  disabled?: TableCapability[];
}

export interface BackendMirrorConfig {
  enabled: boolean;
  endpointUrl: string;
  apiKey?: string;
  syncMode: 'dual_write' | 'mirror_first' | 'backup_only';
  conflictStrategy: 'last_write_wins' | 'server_wins' | 'client_wins';
  lastSyncTimestamp?: string;
  autoSyncIntervalSec?: number;
}

export interface TableFormConfig {
  hiddenFields?: string[];
  fieldOrder?: string[];
}

export interface SheetConfig {
  main?: string;
  events?: string;
  products?: string;
  policies?: string;
  schema?: Record<string, Record<string, ColumnSchema>>;
  customAliases?: Record<string, string[]>;
  tableBulkActions?: Record<string, TableBulkActionSetting>;
  tableGroupings?: Record<string, TableGroupingSetting>;
  tableCapabilities?: Record<string, TableCapabilitySetting>;
  formConfigs?: Record<string, TableFormConfig>;
  slices?: TableSlice[];
  hiddenSliceIds?: string[];
  deletedSliceIds?: string[];
  ticketPrintConfig?: GlobalTicketConfig;
  backendMirror?: BackendMirrorConfig;
  enableStickyColumns?: boolean;
  enabledModules?: Record<string, boolean>;
  formatRules?: FormatRule[];
  operationalTasks?: OperationalTask[];
  operationalTasksCompletedDates?: Record<string, boolean>;
  userVisualPreferences?: {
    columnOrders?: Record<string, string[]>;
    hiddenColumns?: Record<string, string[]>;
    densityByView?: Record<string, string>;
    areFiltersVisible?: boolean;
    enableStickyColumns?: boolean;
  };
  updatedAt?: string;
}

export type ColumnType = 
  | 'text' 
  | 'longtext' 
  | 'number' 
  | 'price' 
  | 'percentage' 
  | 'yes_no' 
  | 'color' 
  | 'date' 
  | 'datetime' 
  | 'enum' 
  | 'enumlist' 
  | 'ref' 
  | 'calculated' 
  | 'virtual';

export interface VirtualColumnDataContext {
  products?: SheetRecord[];
  policies?: SheetRecord[];
  events?: SheetRecord[];
}

export type ColumnBehavior = 'none' | 'auto_id' | 'calc_fecha_vc' | 'calc_retiro' | 'sku_lookup';

export type EventCategory = 
  | 'VENCIMIENTO' 
  | 'VENCIMIENTO_CERCANO' 
  | 'TRANSPORTE' 
  | 'DIFERENCIA' 
  | 'CAL_INTERNA'
  | 'CAL_EXTERNA'
  | 'AVERIA' 
  | 'DEVOLUCION' 
  | 'CANJES'
  | 'MERMAS';

export interface EventTypeDefinition {
  id: EventCategory;
  rawCode: string;
  name: string;
  shortLabel: string;
  description: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  cardBorder: string;
  cardBg: string;
  iconBg: string;
  isVencimiento?: boolean;
}

export interface ColumnSchema {
  visible: boolean;
  searchable: boolean;
  type: ColumnType;
  behavior: ColumnBehavior;
  options?: string; // Comma-separated options for enum and enumlist
  isKey?: boolean; // Primary key for table relation
  isLabel?: boolean; // Main display label when referenced
  label?: string; // Custom display label
  required?: boolean; // Whether input is required
  refTable?: string; // Target sheet name when type is 'ref'
  refKeyCol?: string; // Target key column
  refLabelCol?: string; // Target label column
  refTargetTable?: string; // Alias for refTable
  refTargetColumn?: string; // Alias for refKeyCol
  showIfRule?: string; // Conditional visibility expression (e.g., "FRC_EVEN = 'TRANSPORTE'")
  validIfRule?: string; // Custom validation expression (e.g., "CANTIDAD > 0")
  validIfMessage?: string; // Custom validation error message
  formula?: string; // App formula expression (e.g. "=[SKU] & [YYYY] & [MM]" or "[RUT_PROVEEDOR].[POLITICA]")
  initialValue?: string; // Initial value expression or default
  isEditable?: boolean; // Whether input can be manually edited (defaults to false when formula is present)
  editable?: boolean; // Alias for isEditable
  description?: string; // AppSheet column description / tooltip documentation
  scannable?: boolean; // Whether input can be scanned via barcode / QR camera
  isVirtual?: boolean; // Whether this is an AppSheet virtual calculated column (in-memory computed)
}

export type ResolutionStatus = 'PENDIENTE' | 'REALIZADO';

export interface EventResolutionStatus {
  isResolved: boolean;
  status: ResolutionStatus;
  label: string;
  traspasoNumber: string;
  traspasoColumn?: string;
}

export interface InventoryItem {
  _rowIndex: number; // Row number in the sheet for update/delete operations
  _entityKey?: string; // Stable business primary key or composite identity
  _entityKeyCol?: string; // Column name that holds the primary key
  _isSyntheticKey?: boolean; // Whether the key was auto-generated or derived from business fields
  _isOrphan?: boolean; // Whether item has a SKU missing from the master product catalog
  [key: string]: any; // Dynamic columns based on the sheet's headers
}

/**
 * Fila de hoja ya convertida a objeto por encabezado (ver `rowToObject`).
 * Los valores que vienen de la hoja son siempre cadenas; los metadatos `_` que
 * se inyectan en runtime (p. ej. `_rowIndex`) son numéricos.
 * Es el tipo de las filas de catálogo (`products`) y de políticas (`policies`).
 */
export type SheetRecord = Record<string, string | number | undefined>;


export interface TicketColumnConfig {
  show: boolean;
  size: number;
  bold: boolean;
}

export interface TicketGeneralSettings {
  title?: string;
  paperWidth?: '80mm' | '58mm';
  orientation?: 'portrait' | 'landscape'; // 'portrait' (Vertical - Predeterminado) | 'landscape' (Horizontal)
  showDateTime?: boolean;
  showTotalCount?: boolean;
  footerText?: string;
  includeSkuBarcode?: boolean;
  barcodeHeightMm?: number;
  showBarcodeTextInReport?: boolean;
  cutMarginMm?: number; // Margen de corte final (0mm = corte al ras / ahorro máximo, 2mm = recomendado, 5mm = holgado)
  /**
   * Rollo cargado en la impresora de etiquetas (id de `ROLLOS` en
   * `labelMediaProfile.ts`). Define el tamaño real del papel; la impresora no lo
   * reporta, así que el operario debe declararlo.
   */
  labelRollId?: string;
  /**
   * Modo de etiqueta Marklife P15: si es true, imprime ÚNICAMENTE el código de barras
   * ocupando toda la altura de la etiqueta para lectura instantánea sin fallos con pistola láser.
   * Si es false, es responsivo a la selección de columnas del ticket.
   */
  marklifeBarcodeOnly?: boolean;
  /**
   * Si es true, imprime el número de SKU legible al pie del código de barras en la etiqueta.
   */
  marklifeShowSkuText?: boolean;
}

export interface ViewTicketSettings {
  columns: Record<string, TicketColumnConfig>;
  general?: TicketGeneralSettings;
}

/**
 * Forma garantizada de `normalizeTicketConfig` y `getDefaultViewTicketSettings`:
 * ambas resuelven siempre un `general` (a partir de los defaults o de la config
 * guardada), así que los consumidores no necesitan un respaldo que nunca se usa.
 */
export interface NormalizedTicketSettings {
  columns: Record<string, TicketColumnConfig>;
  general: TicketGeneralSettings;
}

export type ViewTicketConfig = Record<string, TicketColumnConfig> | ViewTicketSettings;
export type GlobalTicketConfig = Record<string, ViewTicketConfig>;

export type SortDirection = 'asc' | 'desc' | null;

export interface SortConfig {
  column: string | null;
  direction: SortDirection;
}

export type SliceColor = 'blue' | 'rose' | 'amber' | 'emerald' | 'purple' | 'indigo' | 'slate';

export interface DynamicMonthRange {
  startOffset: number; // Offset respecto al mes actual (0 = mes en curso, +1 = próximo mes, +2 = en 2 meses...)
  endOffset: number;   // Offset final inclusive (ej. +4 = hasta 4 meses adelante)
}

export interface SliceFilterConfig {
  searchTerm?: string;
  quickChip?: string | null;
  eventFilter?: string[];
  pmRadarFilter?: string[];
  eventResolutionFilter?: string[];
  frcBodFilter?: string[];
  columnFilters?: Record<string, string[]>;
  dynamicMonthFilter?: number[];
  dynamicMonthRange?: DynamicMonthRange | null;
  orphanCatalogOnly?: boolean;
}

export interface TableSlice {
  id: string;
  name: string;
  description?: string;
  tableKey: string; // 'main' | 'events' | 'products' | 'policies' or custom sheet title
  /**
   * Capacidad de dominio que exige la hoja para que este slice tenga sentido.
   * Los slices nativos la declaran; los personalizados no la usan. Permite que una
   * hoja distinta de las canónicas (p. ej. otra bodega) reciba los slices de
   * vencimiento si trae las columnas, y que una hoja sin ellas no los reciba.
   */
  requiredCapability?: TableCapability;
  icon?: string; // Lucide icon identifier
  color?: SliceColor;
  isBuiltIn?: boolean;
  filterConfig: SliceFilterConfig;
  sortConfig?: SortConfig;
  groupByColumn?: string;
  groupByDirection?: 'asc' | 'desc';
  visibleColumns?: string[];
}

/**
 * Capacidades de dominio detectables por columnas (ver `detectTableCapabilities`).
 * - `vencimiento`: la hoja puede calcular fechas de vencimiento/retiro.
 * - `incidencia`: la hoja registra eventos (transporte, mermas, diferencias...).
 * - `catalogo`: la hoja describe productos (SKU + descripción) sin fechas ni evento.
 *
 * No existe una capacidad `politicas`: una hoja de políticas no gatea ningún
 * comportamiento propio (el resolvedor de política consume los datos si están,
 * sea cual sea la vista). Añadirla sería una capacidad sin efecto.
 */
export type TableCapability = 'vencimiento' | 'incidencia' | 'catalogo';

// ==========================================
// FORMAT RULES DECLARATIVAS (ESTILO APPSHEET)
// ==========================================

export type FormatRuleOperator = 
  | 'equals' 
  | 'not_equals' 
  | 'contains' 
  | 'not_contains' 
  | 'greater_than' 
  | 'greater_equal' 
  | 'less_than' 
  | 'less_equal' 
  | 'is_empty' 
  | 'is_not_empty';

export interface FormatRuleCondition {
  /** Columna de la tabla o alias semántico ('DIAS_PARA_VENCER', 'ESTADO', 'CANTIDAD', 'POLITICA', etc.) */
  column: string;
  operator: FormatRuleOperator;
  value: string;
}

export interface FormatRule {
  id: string;
  name: string;
  enabled: boolean;
  /** '*' para todas las tablas o clave de tabla específica ('main', 'events', 'products', 'policies') */
  tableKey?: string;
  /** Lista de columnas a estilizar, o ['_row'] para resaltar la fila completa */
  columns: string[];
  condition: FormatRuleCondition;
  textColor?: string;
  backgroundColor?: string;
  bold?: boolean;
  italic?: boolean;
  /** Identificador de icono Lucide (Flame, AlertTriangle, Truck, Ban, Clock, CheckCircle, ShieldAlert, Tag, Sparkles) */
  icon?: string;
  badge?: boolean;
  priority?: number;
}

// ==========================================
// REGISTROS RELACIONADOS / PARENT-CHILD
// ==========================================

export type RelatedEntityType = 'proveedor' | 'sku' | 'bodega' | 'chofer' | 'categoria';

export interface RelatedEntitySummary {
  entityType: RelatedEntityType;
  entityValue: string;
  batches: InventoryItem[];
  incidents: InventoryItem[];
  catalogProducts: SheetRecord[];
  policies: SheetRecord[];
  kpis: {
    totalUnits: number;
    totalBatches: number;
    totalIncidents: number;
    criticalBatchesCount: number;
    pendingIncidentsCount: number;
  };
}

/**
 * Variantes cromáticas de la aplicación.
 *
 * Vive aquí y no en `App.tsx` porque la barra superior del dashboard ofrece el
 * selector de tema y no debe importar de su componente raíz (acoplamiento invertido).
 */
export type ThemeMode = 'light' | 'dark-slate' | 'dark-gray' | 'dark-sage' | 'dark-amber';

export interface FilterBarConfig {
  horizonOffsets?: number[];
  quickChipsLimit?: number;
  quickChipColumnByView?: Record<string, string>;
}

export type { DashboardContextType } from './context/DashboardContext';
