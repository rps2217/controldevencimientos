import { SheetConfig, TableSlice, SortConfig, DynamicMonthRange } from '../types';

/**
 * Helpers para almacenamiento persistente en Modo Demostración / Offline
 */
import { demoItemsKey, isDemoMode, readStorage, writeStorage, objectArraySchema } from '../utils/appStorage';
export const getStoredDemoItems = <T>(view: string, defaultItems: T[]): T[] => {
  // Sin validar, un objeto suelto o un null persistido se devolvia como lista de
  // items y reventaba al hacer .map/.filter o al alimentar el estado de la tabla.
  return readStorage<T[]>(demoItemsKey(view), objectArraySchema, defaultItems);
};

export const saveStoredDemoItems = (view: string, items: readonly unknown[]) => {
  if (!isDemoMode()) return;
  writeStorage(demoItemsKey(view), items);
};

/**
 * Fusiona de forma no destructiva la configuración local con la configuración de la nube
 */
export function mergeCloudConfigs(local: SheetConfig, remote: SheetConfig): SheetConfig {
  if (!local && !remote) return {};
  if (!local) return remote;
  if (!remote) return local;

  const localTime = local?.updatedAt ? new Date(local.updatedAt).getTime() : 0;
  const remoteTime = remote?.updatedAt ? new Date(remote.updatedAt).getTime() : 0;

  const isRemoteNewer = remoteTime >= localTime;
  const primary = isRemoteNewer ? remote : local;
  const secondary = isRemoteNewer ? local : remote;

  // Merge Deleted Slice IDs (Union of both devices)
  const mergedDeletedIds = Array.from(
    new Set([
      ...(secondary.deletedSliceIds || []),
      ...(primary.deletedSliceIds || [])
    ])
  );
  const deletedSet = new Set(mergedDeletedIds);

  // Non-destructive Merge for Custom Slices (excluding deleted ones)
  const primarySlices = primary.slices || [];
  const secondarySlices = secondary.slices || [];
  const sliceMap = new Map<string, TableSlice>();

  secondarySlices.forEach(s => {
    if (s && s.id && !deletedSet.has(s.id)) sliceMap.set(s.id, s);
  });
  primarySlices.forEach(s => {
    if (s && s.id && !deletedSet.has(s.id)) sliceMap.set(s.id, s);
  });

  // Merge Hidden Slice IDs (Union, excluding deleted ones)
  const mergedHiddenIds = Array.from(
    new Set([
      ...(secondary.hiddenSliceIds || []),
      ...(primary.hiddenSliceIds || [])
    ])
  ).filter(id => !deletedSet.has(id));

  // Non-destructive Deep Merge for Schema per table
  const allTables = new Set([
    ...Object.keys(secondary.schema || {}),
    ...Object.keys(primary.schema || {})
  ]);
  const mergedSchema: Record<string, Record<string, any>> = {};
  allTables.forEach(tableName => {
    mergedSchema[tableName] = {
      ...(secondary.schema?.[tableName] || {}),
      ...(primary.schema?.[tableName] || {})
    };
  });

  // Non-destructive Merge for Bulk Actions
  const mergedBulk = {
    ...(secondary.tableBulkActions || {}),
    ...(primary.tableBulkActions || {})
  };

  // Non-destructive Merge for Per-Table Capabilities
  const mergedTableCapabilities = (secondary.tableCapabilities || primary.tableCapabilities)
    ? {
        ...(secondary.tableCapabilities || {}),
        ...(primary.tableCapabilities || {})
      }
    : undefined;

  // Non-destructive Merge for Per-Table Form Layouts
  const mergedFormConfigs = (secondary.formConfigs || primary.formConfigs)
    ? {
        ...(secondary.formConfigs || {}),
        ...(primary.formConfigs || {})
      }
    : undefined;

  // Non-destructive Merge for Operational Shift Tasks & Daily Completion Map
  const taskMap = new Map<string, NonNullable<SheetConfig['operationalTasks']>[number]>();
  (secondary.operationalTasks || []).forEach(t => {
    if (t && t.id) taskMap.set(t.id, t);
  });
  (primary.operationalTasks || []).forEach(t => {
    if (t && t.id) taskMap.set(t.id, t);
  });
  const mergedTasks = taskMap.size > 0 ? Array.from(taskMap.values()) : undefined;

  const mergedCompletedDates = (secondary.operationalTasksCompletedDates || primary.operationalTasksCompletedDates)
    ? {
        ...(secondary.operationalTasksCompletedDates || {}),
        ...(primary.operationalTasksCompletedDates || {})
      }
    : undefined;

  const mergedVisualPrefs = (primary.userVisualPreferences || secondary.userVisualPreferences)
    ? {
        ...(secondary.userVisualPreferences || {}),
        ...(primary.userVisualPreferences || {})
      }
    : undefined;

  const merged: SheetConfig = {
    ...secondary,
    ...primary,
    slices: Array.from(sliceMap.values()),
    hiddenSliceIds: mergedHiddenIds,
    deletedSliceIds: mergedDeletedIds,
    schema: mergedSchema,
    tableBulkActions: mergedBulk,
    ...(mergedTableCapabilities ? { tableCapabilities: mergedTableCapabilities } : {}),
    ...(mergedFormConfigs ? { formConfigs: mergedFormConfigs } : {}),
    ...(mergedTasks ? { operationalTasks: mergedTasks } : {}),
    ...(mergedCompletedDates ? { operationalTasksCompletedDates: mergedCompletedDates } : {}),
    ...(mergedVisualPrefs ? { userVisualPreferences: mergedVisualPrefs } : {}),
    updatedAt: new Date(Math.max(localTime, remoteTime, Date.now())).toISOString()
  };

  // La nube guarda la config sin `apiKey` (se redacta al escribirla en la hoja
  // compartida). Si el remoto gana el merge, hay que conservar la clave local:
  // de lo contrario se perderia en silencio y el espejo dejaria de autenticarse.
  const apiKeyLocal = local.backendMirror?.apiKey;
  if (apiKeyLocal && merged.backendMirror && !merged.backendMirror.apiKey) {
    merged.backendMirror = { ...merged.backendMirror, apiKey: apiKeyLocal };
  }
  return merged;
}

/**
 * Devuelve la config sin secretos, apta para persistirse en la hoja compartida
 * `_CONFIG_APP`. La `apiKey` del backend espejo se queda en localStorage y en
 * Script Properties (privados); en la hoja la leeria cualquiera con acceso.
 */
export function redactSecretsForCloudSheet(config: SheetConfig): SheetConfig {
  if (!config.backendMirror?.apiKey) return config;
  const { apiKey: _redactada, ...mirrorSinClave } = config.backendMirror;
  return { ...config, backendMirror: mirrorSinClave };
}

export interface ModuleViewState {
  activeSliceId: string | null;
  searchTerm: string;
  activeQuickChip: string | null;
  sortConfig: SortConfig;
  eventFilter: string[];
  frcBodFilter: string[];
  eventResolutionFilter: string[];
  pmRadarFilter: string[];
  columnFilters: Record<string, string[]>;
  dynamicMonthFilter: number[];
  dynamicMonthRange: DynamicMonthRange | null;
  groupByColumn: string;
  groupByDirection: 'asc' | 'desc';
}

export const DEFAULT_MODULE_STATE: ModuleViewState = {
  activeSliceId: null,
  searchTerm: '',
  activeQuickChip: null,
  sortConfig: { column: null, direction: null },
  eventFilter: [],
  frcBodFilter: [],
  eventResolutionFilter: [],
  pmRadarFilter: [],
  columnFilters: {},
  dynamicMonthFilter: [],
  dynamicMonthRange: null,
  groupByColumn: 'none',
  groupByDirection: 'asc',
};
