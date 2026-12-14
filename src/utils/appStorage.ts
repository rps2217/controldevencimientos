/**
 * Fuente única de verdad para las claves de almacenamiento local.
 *
 * Los valores se mantienen idénticos a los históricos para no invalidar datos
 * ya persistidos (varios de ellos se serializan a la nube vía PropertiesService).
 * La unificación de prefijos se aplica sólo al nombre canónico en código; el
 * cambio de string en sí exigiría migración y no aporta valor operativo.
 */
import { z } from 'zod';

export const STORAGE_KEYS = {
  // Configuración de conexión con Google Sheets
  SCRIPT_URL: 'appsheet_clone_scriptUrl',
  SECURITY_TOKEN: 'appsheet_clone_securityToken',
  SPREADSHEET_ID: 'appsheet_clone_spreadsheetId',

  // Configuración de la hoja (schema, columnas, slices, backendMirror)
  SHEET_CONFIG: 'appsheet_clone_config',

  // Puerta de demostración del onboarding: abrir la app sin backend configurado
  DEMO_ENTRY: 'appsheet_clone_demoEntry',

  // Cola offline y auditoría
  OFFLINE_QUEUE: 'appsheet_clone_offline_queue',
  AUDIT_LOG: 'appsheet_audit_log',

  // Presentación / preferencias de usuario
  DARK_MODE: 'app_dark_mode',
  THEME_VARIANT: 'app_theme_variant',
  TABLE_DENSITY: 'app_table_density',
  TABLE_DENSITY_BY_VIEW: 'app_table_density_by_view',
  ZEN_MODE: 'app_zen_mode',
  COL_WIDTHS: 'appsheet_col_widths',
  HIDDEN_COLS: 'appsheet_clone_hidden_cols',
  COL_ORDERS: 'appsheet_clone_col_orders',
  DETAIL_HIDDEN_FIELDS: 'appsheet_detail_hidden_fields',
  DETAIL_DRAWER_POSITION: 'app_detail_drawer_position',
  DETAIL_DRAWER_WIDTH: 'app_detail_drawer_width',
  DETAIL_DRAWER_HEIGHT: 'app_detail_drawer_height',
  SLICES_COLLAPSED: 'appsheet_slices_collapsed',
  FILTERS_VISIBLE: 'app_filters_visible',
  FILTER_BAR_CONFIG: 'app_filter_bar_config',
  SHIFT_MISSIONS_EXPANDED: 'app_shift_missions_expanded',

  // Tareas operativas de turno y calendario
  OPERATIONAL_TASKS: 'appsheet_operational_tasks',
  OPERATIONAL_TASKS_COMPLETED: 'appsheet_operational_tasks_completed_dates',

  // Sesiones de conteo e inventario cíclico
  STOCK_COUNT_SESSIONS: 'app_stock_count_sessions_v1',
  DELETED_SESSION_IDS: 'app_deleted_session_ids_v1',
  CAMPAIGNS: 'app_inventory_campaigns_v1',
  ACTIVE_CAMPAIGN_ID: 'app_active_campaign_id_v1',
  LAST_CAMPAIGN_CLOUD_SYNC: 'app_last_campaign_cloud_sync',

  // Slices personalizados y control de visibilidad / eliminados
  CUSTOM_SLICES: 'appsheet_custom_slices',
  HIDDEN_SLICE_IDS: 'appsheet_hidden_slice_ids',
  DELETED_SLICE_IDS: 'appsheet_deleted_slice_ids',

  // Reglas de Formato Condicional (AppSheet Format Rules)
  FORMAT_RULES: 'appsheet_format_rules',

  // Varios
  DEVICE_ID: 'app_device_id',
  MODULE_STATES: 'app_module_states',
  TICKET_CONFIG: 'global_ticket_print_config',
} as const;
/** Clave dinámica de caché L1 por pestaña de Google Sheets. */
export const sheetCacheKey = (sheetTitle: string): string =>
  `appsheet_clone_cache_${sheetTitle}`;

/** Clave dinámica de ítems de demostración por vista. */
export const demoItemsKey = (view: string): string => `app_demo_items_${view}`;

/** Clave dinámica de lotes recientes por sesión de conteo. */
export const stockCountRecentLotsKey = (sessionId: string): string =>
  `stock_count_recent_lots_${sessionId}`;

/**
 * URL oficial del Web App de Google Apps Script integrada por defecto en la aplicación.
 * Puede sobrescribirse en tiempo de compilación (`VITE_APPS_SCRIPT_URL`) o en runtime
 * desde Configuración -> Entorno (`STORAGE_KEYS.SCRIPT_URL`).
 */
export const BUILTIN_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwg4ajjgx-fU2pjqY9HPqGMKI08LGtlZRabSfe0ONT1EX64yirG44FM4Oi6NTUTkeAD/exec';

export function getDefaultScriptUrl(): string {
  try {
    const envUrl =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_APPS_SCRIPT_URL;
    if (envUrl && envUrl.trim()) return envUrl.trim();
  } catch {
    // Entornos Node/tsx sin import.meta.env
  }
  return BUILTIN_APPS_SCRIPT_URL;
}

/**
 * Resuelve la URL efectiva de Google Apps Script en una única fuente de verdad:
 *  1. Si el usuario activó explícitamente el Modo Demostración (`DEMO_ENTRY`),
 *     devuelve `null` para aislar lecturas/escrituras de producción.
 *  2. Si hay una sobrescritura manual en `STORAGE_KEYS.SCRIPT_URL`, la prioriza.
 *  3. En cualquier otro caso, retorna la URL integrada (`getDefaultScriptUrl()`).
 */
export function getEffectiveScriptUrl(): string | null {
  if (hasDemoEntry()) return null;
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.SCRIPT_URL)?.trim();
    if (stored) return stored;
  } catch {
    // Storage no disponible o bloqueado: usar la URL integrada
  }
  const builtIn = getDefaultScriptUrl().trim();
  return builtIn || null;
}

/** Indica si la conexión activa utiliza la URL integrada por defecto sin sobrescritura local. */
export function isUsingBuiltInScriptUrl(): boolean {
  if (hasDemoEntry()) return false;
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.SCRIPT_URL)?.trim();
    return !stored || stored === getDefaultScriptUrl();
  } catch {
    return true;
  }
}

/**
 * Sin URL efectiva (por ejemplo cuando el usuario activó el modo demostración),
 * la app opera localmente contra los datos de ejemplo.
 */
export const isDemoMode = (): boolean => !getEffectiveScriptUrl();

/**
 * El usuario eligió explícitamente "Activar Modo Demostración".
 *
 * Aísla la sesión local sin depender de borrar una URL que ya viene integrada por
 * defecto en la aplicación, permitiendo volver a producción en un clic.
 */
export const hasDemoEntry = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEYS.DEMO_ENTRY) === '1';
  } catch {
    return false;
  }
};

export function setDemoEntry(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEYS.DEMO_ENTRY, '1');
    else localStorage.removeItem(STORAGE_KEYS.DEMO_ENTRY);
  } catch {
    // Storage no disponible o lleno: la sesión sigue, sólo se pierde la memoria de la elección.
  }
}

/**
 * Lectura validada de una clave de localStorage.
 *
 * Cierra el fallo real de los `JSON.parse` sueltos: parsear sin validar acepta
 * basura con la forma equivocada (p. ej. `{"Hoja": "texto"}` donde se espera
 * `{"Hoja": {col: ancho}}`), y el error se manifiesta después, lejos de la causa,
 * al indexar en profundidad o al reventar dentro de un `useMemo`/render.
 *
 * No se usa el `T` declarado por el llamante como fuente de verdad: el tipo se
 * *aplica* validando con el esquema. Así el dato no puede mentir sobre su forma.
 *
 * Ante dato inválido se devuelve el fallback en lugar de lanzar: un valor
 * corrupto en preferencias no debe impedir arrancar la aplicación. Quien quiera
 * saber si hubo descarte puede usar `readStorageValidated`.
 */
export function readStorage<T>(key: string, schema: z.ZodType, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Igual que `readStorage` pero informa si el dato almacenado se descartó. */
export function readStorageValidated<T>(
  key: string,
  schema: z.ZodType,
  fallback: T
): { value: T; valid: boolean } {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { value: fallback, valid: true }; // ausente != corrupto
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? { value: parsed.data as T, valid: true } : { value: fallback, valid: false };
  } catch {
    return { value: fallback, valid: false };
  }
}

// Conectores desacoplados para respaldo asíncrono en IndexedDB (evita dependencia circular)
let indexedDbWriter: ((key: string, value: unknown) => Promise<void>) | null = null;
let indexedDbReader: ((key: string) => Promise<unknown>) | null = null;

export function registerIndexedDbWriter(writer: (key: string, value: unknown) => Promise<void>): void {
  indexedDbWriter = writer;
}

export function registerIndexedDbReader(reader: (key: string) => Promise<unknown>): void {
  indexedDbReader = reader;
}

/** Escritura tolerante y unificada: escribe en localStorage y respalda asíncronamente en IndexedDB. */
export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Si localStorage está lleno o bloqueado por cuota (5MB), la escritura en IndexedDB asegura persistencia
  }

  if (indexedDbWriter) {
    indexedDbWriter(key, value).catch(() => {});
  }
}

/**
 * Lectura asíncrona unificada con respaldo en IndexedDB.
 * Si localStorage está vacío o corrupto (o superó la cuota de 5MB),
 * recupera los datos íntegros desde IndexedDB y repara la caché local.
 */
export async function readStorageWithIndexedDbFallback<T>(
  key: string,
  schema: z.ZodType,
  fallback: T
): Promise<T> {
  const localVal = readStorage<T | null>(key, schema, null as unknown as T);
  if (localVal !== null && localVal !== undefined) {
    return localVal;
  }

  if (indexedDbReader) {
    try {
      const idbVal = await indexedDbReader(key);
      if (idbVal !== null && idbVal !== undefined) {
        const parsed = schema.safeParse(idbVal);
        if (parsed.success) {
          try {
            localStorage.setItem(key, JSON.stringify(parsed.data));
          } catch {
            // Cuota de localStorage llena: los datos siguen existiendo íntegros en IndexedDB
          }
          return parsed.data as T;
        }
      }
    } catch {
      // Ignore
    }
  }

  return fallback;
}

/**
 * Lectura/escritura de valores guardados como cadena cruda (sin JSON).
 * `TABLE_DENSITY` se persiste así desde antes de la puerta validada; estos
 * accesores permiten validarlo contra un esquema sin cambiar el formato en
 * disco, que sería perder la preferencia ya elegida por el usuario.
 */
export function readRawStorage<T>(key: string, schema: z.ZodType, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = schema.safeParse(raw);
    return parsed.success ? (parsed.data as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeRawStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage no disponible o lleno: la app sigue con estado en memoria.
  }
}

// --- Esquemas de las estructuras persistidas en localStorage ---

/** Lista de cadenas (p. ej. IDs de slice ocultos). */
export const stringArraySchema = z.array(z.string());

/**
 * Lista de objetos planos (cola offline, bitacora de auditoria, items demo).
 *
 * Se valida el contenedor y que cada elemento sea objeto, no sus campos: estos
 * DTO evolucionan entre versiones y algunos los escribe la nube. Un `null`, un
 * objeto suelto o una lista de escalares donde se espera una lista de objetos es
 * lo que rompe: quien consume hace `.map`/`.filter` o lo pasa a un estado de
 * tabla, y revienta lejos de la causa.
 */
export const objectArraySchema = z.array(z.record(z.string(), z.unknown()));

/** Mapa de campos booleanos (p. ej. campos ocultos del panel de detalle). */
export const booleanMapSchema = z.record(z.string(), z.boolean());

/** Preferencias de presentación: `{ [hoja]: { [columna]: ancho } }`. */
export const preferencesObjectSchema = z.record(z.string(), z.record(z.string(), z.number()));
export type PreferencesObject = z.infer<typeof preferencesObjectSchema>;

/**
 * Caché L1 de una hoja (fallback a localStorage cuando IndexedDB no está).
 *
 * Se valida el contenedor y la forma de `rows` (lista de listas de celdas):
 * quien consume hace `rows.map` y luego indexa la fila, así que un `rows: null`
 * o una lista de escalares revienta lejos de la causa, en el arranque offline.
 * `timestamp` es opcional a propósito: entradas de versiones anteriores pueden
 * no traerlo y no por eso dejan de ser caché válido; el consumidor lo rellena.
 */
export const cachedSheetSchema = z.object({
  rows: z.array(z.array(z.unknown())),
  timestamp: z.string().optional(),
});
export type CachedSheetFallback = z.infer<typeof cachedSheetSchema>;

/** Órdenes y columnas ocultas: `{ [hoja]: [columna, ...] }`. */
export const stringArrayMapSchema = z.record(z.string(), z.array(z.string()));
export type StringArrayMap = z.infer<typeof stringArrayMapSchema>;

/**
 * Estado de vista por módulo: `{ [vista]: { ...campos } }`.
 *
 * Se valida sólo la forma del contenedor, no cada campo. Los consumidores hacen
 * `{ ...DEFAULT_MODULE_STATE, ...parsed[vista] }`, así que un campo ausente o
 * extra no rompe nada; lo que sí rompía era tener una cadena o un array donde se
 * espera un objeto (esparcir un string mete índices como si fueran campos).
 */
export const moduleStatesSchema = z.record(z.string(), z.record(z.string(), z.unknown()));

/**
 * Configuración de hoja: se valida sólo que sea un objeto plano.
 *
 * No se valida campo a campo a propósito. El esquema declarado es enorme, tiene
 * campos que evolucionan entre versiones y algunos los escribe la nube vía
 * PropertiesService; exigirlos aquí descartaría configuración válida de usuarios
 * de versiones anteriores, que es justo el daño que se quiere evitar. Lo que sí
 * revienta el arranque es un `null` o un array donde se espera un objeto (el
 * fallo real documentado fue `JSON.parse("null")`), y eso lo corta esta forma.
 */
export const sheetConfigShapeSchema = z.record(z.string(), z.unknown());

/**
 * Densidad de la tabla: se guarda como cadena cruda, no como JSON, así que se
 * valida contra los valores admitidos en vez de parsearla.
 */
export const tableDensitySchema = z.enum(['comfortable', 'compact', 'ultra']);
export type TableDensity = z.infer<typeof tableDensitySchema>;
export const tableDensityByViewSchema = z.record(z.string(), tableDensitySchema);

/**
 * Ubicación del panel de detalle maestro: lateral derecha ('right', por defecto), muelle inferior ('bottom'), ventana flotante ('floating') o fila expandible ('inline').
 */
export const detailDrawerPositionSchema = z.enum(['right', 'bottom', 'floating', 'inline']);
export type DetailDrawerPosition = z.infer<typeof detailDrawerPositionSchema>;

export const filterBarConfigSchema = z.object({
  horizonOffsets: z.array(z.number()).optional(),
  quickChipsLimit: z.number().optional(),
  quickChipColumnByView: z.record(z.string(), z.string()).optional(),
});

export const operationalTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  date: z.string(),
  category: z.enum(['AUDITORIA', 'ROTATIVO', 'PROVEEDOR', 'REVISION', 'OTRO']),
  isRecurring: z.boolean(),
  recurrenceRule: z.enum(['WEEKLY', 'MONTHLY_DATE', 'NONE']).default('NONE'),
  recurrenceDay: z.number().optional(),
  completed: z.boolean(),
  completedAt: z.string().optional(),
  assignedTo: z.string().optional(),
  createdAt: z.string(),
});
export const operationalTasksArraySchema = z.array(operationalTaskSchema);

/**
 * Migración de claves heredadas ejecutada una sola vez al arranque.
 *
 * - `appsheet_config` (obsoleta, nunca escrita por esta versión) se promueve a
 *   `appsheet_clone_config` sólo si la canónica aún no existe.
 */
export function migrateLegacyStorageKeys(): void {
  try {
    const legacyConfig = localStorage.getItem('appsheet_config');
    if (legacyConfig && !localStorage.getItem(STORAGE_KEYS.SHEET_CONFIG)) {
      localStorage.setItem(STORAGE_KEYS.SHEET_CONFIG, legacyConfig);
    }
    localStorage.removeItem('appsheet_config');
  } catch {
    // Storage no disponible (SSR / modo privado): la app sigue sin migración.
  }
}