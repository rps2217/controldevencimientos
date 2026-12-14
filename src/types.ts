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
export const VIEW_KEYS = ['main', 'events', 'products', 'policies', 'recepBultos'] as const;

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

export interface FilterBarConfig {
  /** Meses del horizonte visibles en la barra de filtros (offsets desde el mes actual). */
  horizonOffsets?: number[];
  /** Máximo de chips rápidos visibles (0 = ocultos). */
  quickChipsLimit?: number;
  /** Columna forzada para los chips rápidos, por tabla/vista. Sin entrada: detección automática. */
  quickChipColumnByView?: Record<string, string>;
}

export interface SheetConfig {
  main?: string;
  events?: string;
  products?: string;
  policies?: string;
  recepBultos?: string;
  schema?: Record<string, Record<string, ColumnSchema>>;
  customAliases?: Record<string, string[]>;
  tableBulkActions?: Record<string, TableBulkActionSetting>;
  tableGroupings?: Record<string, TableGroupingSetting>;
  tableCapabilities?: Record<string, TableCapabilitySetting>;
  slices?: TableSlice[];
  hiddenSliceIds?: string[];
  deletedSliceIds?: string[];
  ticketPrintConfig?: GlobalTicketConfig;
  backendMirror?: BackendMirrorConfig;
  enableStickyColumns?: boolean;
  /** Columnas fijas (pin) por tabla/vista: claves de columna ancladas a la izquierda. Sin entrada, mandan los defaults (SKU + Descripción). */
  stickyColumns?: Record<string, { left?: string[] }>;
  enabledModules?: Record<string, boolean>;
  formatRules?: FormatRule[];
  operationalTasks?: OperationalTask[];
  operationalTasksCompletedDates?: Record<string, boolean>;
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
 * - `conteo`: la hoja tiene SKU y cantidad, así que admite el conteo físico.
 * - `catalogo`: la hoja describe productos (SKU + descripción) sin fechas ni evento.
 *
 * No existe una capacidad `politicas`: una hoja de políticas no gatea ningún
 * comportamiento propio (el resolvedor de política consume los datos si están,
 * sea cual sea la vista). Añadirla sería una capacidad sin efecto.
 */
export type TableCapability = 'vencimiento' | 'incidencia' | 'conteo' | 'catalogo';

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

// ==========================================
// MÓDULO DE CONTEO MASIVO DE EXISTENCIAS
// ==========================================

export type StockCountMode = 'BLIND' | 'DOCUMENT';
export type StockCountStatus = 'IN_PROGRESS' | 'COMPLETED';

export interface StockCountEntry {
  id: string;                      // Identificador local de la lectura
  sku: string;                     // Código escaneado o digitado
  descripcion: string;             // De-referenciada del catálogo maestro o ingresada
  cu_vc?: string;                  // SKU_VC + YYYY + MM (ej: 2000210218569202712)
  mm?: string;                     // "01" a "12"
  yyyy?: string;                   // "2026", "2027", etc.
  fecha_vc?: string;               // "31/12/2027" (último día del mes)
  cantidad: number;                // Stock físico contado
  ubicacion?: string;              // Pasillo / Rack / Bodega (opcional)
  timestamp: string;               // Fecha/hora de la captura (ISO)
  // Campos maestros de-referenciados
  rutProveedor?: string;
  politica?: string;
  diasRetiro?: number | string;
  mundo?: string;
  pm?: string;
}

export interface StockCountSession {
  id: string;
  nombre: string;                  // Nombre identificador (ej: "Conteo Pasillo 3 - Lácteos")
  ubicacion?: string;              // Pasillo / Rack / Bodega (opcional)
  modo: StockCountMode;            // 'BLIND' o 'DOCUMENT'
  requiereVencimiento: boolean;    // Toggle MM/YYYY activable/desactivable a necesidad
  hojaOrigen: string;              // Pestaña de referencia (ej: 'main', 'products')
  estado: StockCountStatus;        // 'IN_PROGRESS' | 'COMPLETED'
  fechaInicio: string;             // ISO
  fechaCierre?: string;            // ISO
  conteos: StockCountEntry[];      // Lecturas físicas registradas
  notas?: string;
  rangoAnos?: { desde: number; hasta: number }; // Rango de años de interés para vencimiento
  snapshotTeorico?: Record<string, number>; // Snapshot congelado del teórico al iniciar/guardar sesión
  ajustesMovimiento?: Record<string, number>; // Ajustes de movimientos (ventas/entradas) durante el conteo
  // `esSegundaVuelta` sólo cambia cómo se agrega esta sesión en la matriz de campaña
  // (reemplaza en vez de sumar), así que no toca la forma de los datos ya guardados.
  esSegundaVuelta?: boolean;
  /**
   * SKUs que esta sesión cubre. Acota el universo teórico y el checklist de pendientes
   * a ese conjunto (p. ej. el conteo de un proveedor). Ausente = toda la hoja.
   */
  skuScope?: string[];
  deviceId?: string;               // Identificador único del dispositivo / terminal auditor
  lastUpdated?: string;            // Timestamp de última mutación (ISO)
  sincronizadoNube?: boolean;      // Indicador si esta versión ya fue respaldada en la nube
  deleted?: boolean;               // Indicador de borrado lógico (Tombstone para sincronización en la nube)
}
export interface StockCountReconciliationItem {
  itemKey: string;                 // CU_VC (si aplica vencimiento) o SKU
  sku: string;
  descripcion: string;
  cu_vc?: string;
  mm?: string;
  yyyy?: string;
  fecha_vc?: string;
  teorico: number;                 // Cantidad teórica según la hoja (o snapshot congelado)
  contado: number;                 // Cantidad física total contada
  diferencia: number;              // contado - (teorico + ajusteMovimiento)
  estado: 'CUADRADO' | 'FALTANTE' | 'SOBRANTE' | 'NO_CATALOGADO';
  rutProveedor?: string;
  politica?: string;
  diasRetiro?: number | string;
  mundo?: string;
  pm?: string;
  rowIndexOriginal?: number;       // Fila original en la hoja si ya existía
  ajusteMovimiento: number;        // Ajuste por stock en movimiento (ventas - recepciones durante el conteo)
  teoricoOriginal?: number;        // Cantidad teórica en tiempo real de la planilla
}

// ==========================================
// CAMPAÑA DE INVENTARIO CÍCLICO MULTISESIÓN
// ==========================================

export type CampaignStatus = 'ACTIVA' | 'PAUSADA' | 'CERRADA';
export type CampaignItemAuditStatus = 'VALIDADO_OK' | 'DISCREPANCIA' | 'NUNCA_PISTOLEADO' | 'HALLAZGO';

export interface CampaignSnapshotItem {
  sku: string;
  descripcion: string;
  proveedor?: string;
  stockTeorico: number;
  invInicial?: number;
  egreso?: number;
  ingreso?: number;
  venta?: number;
  stockMin?: number;
  stockMax?: number;
  stockCritico?: number;
  local?: string;
  mundo?: string;
  precio?: number;
  fechaCarga: string;
}

export interface CampaignSnapshotRecord {
  id: string;
  nombreArchivo: string;
  fechaCarga: string;
  totalSkus: number;
  totalStockTeorico: number;
  totalVentasRegistradas?: number;
  rolCarga?: 'INICIAL' | 'ACTUALIZACION' | 'CIERRE';
}

export interface ClosedAuditItem {
  sku: string;
  itemKey: string;
  fechaValidacion: string;
  sesionId?: string;
  ubicacion?: string;
  stockTeoricoValidado: number;
  stockFisicoValidado: number;
  diferenciaValidada: number;
  nota?: string;
}

export interface InventoryCampaign {
  id: string;
  nombre: string;                                   // Ej: "Inventario General Farmacia Local 121 - Septiembre 2026"
  local?: string;                                   // Ej: "LOCAL 121"
  fechaInicio: string;                              // ISO
  fechaActualizacion: string;                       // ISO
  fechaCierre?: string;                             // ISO
  estado: CampaignStatus;                           // 'ACTIVA' | 'PAUSADA' | 'CERRADA'
  snapshotTeoricoActual: Record<string, CampaignSnapshotItem>; // Mapeo SKU -> Item teórico más reciente
  snapshotInicialBase?: Record<string, CampaignSnapshotItem>;   // Foto inicial ERP al comenzar conteo en movimiento
  movimientosErpDetectados?: Record<string, number>;            // Delta neto entre Foto Inicial y Foto Cierre (Inicial - Cierre)
  historialSnapshots: CampaignSnapshotRecord[];     // Registro de archivos Excel subidos en distintos días
  sessionIds: string[];                             // IDs de sesiones de conteo vinculadas a esta campaña
  itemsValidadosCerrados: Record<string, ClosedAuditItem>; // SKUs ya validados/cerrados como OK
  ajustesVentaManual: Record<string, number>;       // Ajustes de ventas en caja durante el conteo
  notasCierre?: string;
}

export interface CampaignAuditRow {
  sku: string;
  descripcion: string;
  proveedor: string;
  local?: string;
  stockTeorico: number;
  stockInicialBase?: number;
  movimientoErpNeto?: number;
  explicadoPorMovimiento?: boolean;
  stockFisicoTotal: number;
  ventaRegistrada: number;
  ajusteManualVenta: number;
  stockTeoricoEfectivo: number;                     // stockTeorico - ajusteManualVenta (o + ajuste)
  diferenciaNeta: number;                           // stockFisicoTotal - stockTeoricoEfectivo
  estadoGlobal: CampaignItemAuditStatus;            // 🟢 VALIDADO_OK | 🟡 DISCREPANCIA | 🔴 NUNCA_PISTOLEADO | 🔵 HALLAZGO
  /**
   * El SKU tiene lecturas posteriores al corte del snapshot, así que su diferencia
   * puede ser venta/reposición del turno y no una pérdida. El operario debe cruzarla
   * con los movimientos antes de tratarla como faltante.
   */
  conteoPosteriorAlCorte: boolean;
  esCerrado: boolean;
  fechaCierre?: string;
  sesionesDondeAparece: Array<{
    sesionId: string;
    nombreSesion: string;
    ubicacion?: string;
    cantidad: number;
    timestamp: string;
  }>;
}

export interface CampaignConsolidationMatrix {
  campaignId: string;
  nombreCampana: string;
  fechaCalculo: string;
  /** Corte documental: el instante del snapshot y los conteos posteriores a él. */
  corte: CampaignCutoff;
  totalSkusTeoricos: number;
  porcentajeCobertura: number;                      // % de SKUs teóricos que ya tienen al menos 1 lectura física o están validados
  cuadradosCount: number;
  discrepanciasCount: number;
  nuncaPistoleadosCount: number;
  hallazgosCount: number;
  totalFisicoContado: number;
  totalTeoricoEsperado: number;
  diferenciaNetaTotal: number;
  cuadrados: CampaignAuditRow[];                    // 🟢 Pistoleados y coinciden (o marcados como cerrados)
  discrepancias: CampaignAuditRow[];                // 🟡 Pistoleados pero no coinciden
  nuncaPistoleados: CampaignAuditRow[];             // 🔴 En snapshot pero 0 lecturas en todas las sesiones
  hallazgos: CampaignAuditRow[];                    // 🔵 Pistoleados físicamente pero no en snapshot
  resumenPorUbicacion: Array<{
    ubicacion: string;
    sesionesCount: number;
    skusContados: number;
    totalUnidades: number;
  }>;
}

/**
 * Corte documental de la campaña.
 *
 * La matriz compara el físico contra el stock del snapshot, que está congelado en un
 * instante (`fechaCarga`). Todo conteo posterior a ese instante mide mercadería que
 * pudo venderse o reponerse desde el corte, así que su diferencia no es atribuible a
 * una pérdida: es movimiento. Estos SKUs se marcan para que el operario los revise
 * contra los movimientos de su turno en vez de perseguir un faltante que no existe.
 */
export interface CampaignCutoff {
  /** Instante del último snapshot del ERP (`fechaCarga`); null si aún no se cargó. */
  fechaCorte: string | null;
  /** SKUs con al menos una lectura posterior al corte. */
  skusConLecturaPosterior: string[];
  /** SKUs teóricos con stock que aún no tienen ninguna lectura, posteriores o no. */
  skusPendientesDeConteo: string[];
}

/**
 * Variantes cromáticas de la aplicación.
 *
 * Vive aquí y no en `App.tsx` porque la barra superior del dashboard ofrece el
 * selector de tema y no debe importar de su componente raíz (acoplamiento invertido).
 */
export type ThemeMode = 'light' | 'dark-gray';

export type { DashboardContextType } from './context/DashboardContext';
