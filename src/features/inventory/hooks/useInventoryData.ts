import React, { useState, useCallback, useRef, useEffect } from 'react';
import { getSpreadsheetMetadata, getAllSheetsData, getScriptPropertiesConfig, loadCloudConfig } from '../../../lib/sheets';
import type { SheetMatrix, SheetRow } from '../../../lib/sheets';
import { InventoryItem, SpreadsheetMetadata, SheetProperties, SheetConfig, SheetRecord } from '../../../types';
import { rowToObject, getErrorMessage } from '../../../utils/pureCalculations';
import { resolveItemIdentity } from '../../../utils/entityIdentityResolver';
import { indexedDbService } from '../../../db/indexedDbService';
import {
  SAMPLE_HEADERS,
  SAMPLE_ITEMS,
  SAMPLE_EVENTS_HEADERS,
  SAMPLE_EVENTS_ITEMS,
  SAMPLE_PRODUCTS,
  SAMPLE_POLICIES
} from '../../../data/sampleInventory';
import { STORAGE_KEYS, writeStorage, getEffectiveScriptUrl, isDemoMode } from '../../../utils/appStorage';
import { getStoredDemoItems, mergeCloudConfigs } from '../../../utils/dashboardConfigUtils';
import type { ConfigStorageMode } from '../../../hooks/useCloudConfigSync';
import { resolveExpectedTargetSheet, resolveViewSheetTitles, planSheetsToFetch } from './inventoryViewSheets';
import type { ToastType } from '../../../components/common/ToastContainer';

export type FetchDataFn = (
  currentConfig?: SheetConfig,
  currentView?: string,
  forceRefresh?: boolean
) => Promise<void>;

/**
 * Latencia entre cambios de módulo:
 * - memorySheetCache: filas ya descargadas en esta sesión; al volver a una
 *   vista se renderizan al instante (sin esperar IndexedDB) y luego se
 *   revalida en segundo plano.
 * - sessionMetaCache: metadata + config de nube se piden una vez por sesión
 *   (TTL 5 min); en cambios siguientes se va directo a los datos.
 */
interface MemorySheetEntry { rows: SheetMatrix; ts: number }
const memorySheetCache = new Map<string, MemorySheetEntry>();
const prefetchInflight = new Set<string>();
let sessionMetaCache: { meta: SpreadsheetMetadata; titles: string[]; at: number } | null = null;
const SESSION_META_TTL_MS = 5 * 60_000;
const RELATIONAL_FRESH_MS = 60_000;

/**
 * Las cachés se indexan por título de hoja, que NO identifica un backend: dos
 * planillas pueden tener la misma pestaña. Al cambiar la URL del script (u otro
 * destino), se descartan para no reutilizar metadata ni filas de la hoja anterior.
 */
let cacheBackendId: string | null = null;
function ensureCacheForBackend(backendId: string): void {
  if (cacheBackendId === backendId) return;
  cacheBackendId = backendId;
  memorySheetCache.clear();
  sessionMetaCache = null;
}

function schemaKeysFor(config: SheetConfig, sheetTitle: string): string[] {
  return Object.entries(config.schema?.[sheetTitle] || {})
    .filter(([_, conf]) => Boolean(conf.isKey))
    .map(([colName]) => colName);
}

function parseSheetRows(rows: SheetMatrix, sheetTitle: string, schemaKeys: string[]): InventoryItem[] {
  if (!rows || rows.length === 0) return [];
  const h = rows[0].map(String);
  return rows.slice(1).map((row, idx) => {
    const item: InventoryItem = { ...rowToObject(h, row), _rowIndex: idx + 2 };
    const identity = resolveItemIdentity(item, h, sheetTitle, schemaKeys);
    item._entityKey = identity.keyValue;
    item._entityKeyCol = identity.keyColumn || undefined;
    item._isSyntheticKey = identity.isSynthetic;
    return item;
  });
}

interface UseInventoryDataParams {
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  activeView: string;
  showToast: (message: string, type?: ToastType, title?: string, duration?: number) => string;
  setIsOffline: React.Dispatch<React.SetStateAction<boolean>>;
  setLastCachedAt: React.Dispatch<React.SetStateAction<string | null>>;
  setHasCloudConfigSheet: React.Dispatch<React.SetStateAction<boolean>>;
  setCloudConfigSheetName: React.Dispatch<React.SetStateAction<string>>;
  setConfigStorageMode: React.Dispatch<React.SetStateAction<ConfigStorageMode>>;
}

/**
 * Datos de la hoja activa, catalogos relacionales y el ciclo de carga
 * (stale-while-revalidate) del dashboard.
 *
 * Recibe por parametro los setters que ya viven en otros hooks (estado offline y
 * de configuracion en la nube) porque `fetchData` los escribe: son suyos por
 * dominio, y duplicarlos aqui romperia la unica fuente de verdad. El componente
 * asigna `fetchData` a un ref (ver `useOfflineSync`) para que la sincronizacion
 * diferida pueda recargar sin crear una dependencia circular entre hooks.
 */
export function useInventoryData({
  sheetConfig,
  setSheetConfig,
  activeView,
  showToast: _showToast,
  setIsOffline,
  setLastCachedAt,
  setHasCloudConfigSheet,
  setCloudConfigSheetName,
  setConfigStorageMode
}: UseInventoryDataParams) {

  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [activeSheet, setActiveSheet] = useState<SheetProperties | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [allMainItems, setAllMainItems] = useState<InventoryItem[]>([]);
  const [products, setProducts] = useState<SheetRecord[]>([]);
  const [policies, setPolicies] = useState<SheetRecord[]>([]);
  const [isRelationalActive, setIsRelationalActive] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isBackgroundSyncing, setIsBackgroundSyncing] = useState<boolean>(false);
  // Vista a la que pertenecen `items`/`headers` ya renderizados. El modo demo/offline
  // no debe conservar datos de la vista anterior al cambiar de hoja (ver el catch).
  const renderedViewRef = useRef<string | null>(null);
  const activeViewRef = useRef(activeView);
  const requestIdRef = useRef(0);
  const configCheckedRef = useRef(false);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  const fetchData = useCallback(async (currentConfig = sheetConfig, currentView = activeView, forceRefresh = false) => {
    const requestId = ++requestIdRef.current;
    const isStale = () => requestId !== requestIdRef.current || activeViewRef.current !== currentView;

    let hasRenderedCache = false;
    // Hoja objetivo de la vista, resuelta ANTES del try para poder usarla tambien en el
    // catch: alli decide si los datos ya renderizados pertenecen a la vista actual o son
    // residuo de la anterior (ver el guard de conservacion de cache en modo demo/offline).
    const expectedTargetSheet = resolveExpectedTargetSheet(currentConfig, currentView);
    try {
      const scriptUrl = getEffectiveScriptUrl();
      ensureCacheForBackend(scriptUrl ?? '');

      if (!scriptUrl) {
        // MODO DEMO: cargar datos de muestra locales y salir temprano.
        // No lanzar error para evitar bucle de reintentos del useEffect.
        renderedViewRef.current = currentView;
        setAllMainItems(getStoredDemoItems('main', SAMPLE_ITEMS));
        const defaultProds = SAMPLE_PRODUCTS.map((p, i) => ({ _rowIndex: i + 2, ...p }));
        setProducts(getStoredDemoItems('products', defaultProds));
        const defaultPols = SAMPLE_POLICIES.map((p, i) => ({ _rowIndex: i + 2, ...p }));
        setPolicies(getStoredDemoItems('policies', defaultPols));
        setMetadata({
          sheets: [
            { properties: { sheetId: 1, title: 'Vencimientos_Inventario', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
            { properties: { sheetId: 2, title: 'FRC', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
            { properties: { sheetId: 3, title: 'Catalogo_Productos', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
            { properties: { sheetId: 4, title: 'Politicas_Canje', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
            { properties: { sheetId: 5, title: currentConfig.recepBultos || 'RECEP_BULTOS', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } }
          ]
        });
        setActiveSheet({ sheetId: 1, title: 'Vencimientos_Inventario', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(SAMPLE_HEADERS);
        setItems(getStoredDemoItems('main', SAMPLE_ITEMS));
        setIsRelationalActive(true);
        setError('Modo Demostración activo: Estás usando datos locales de ejemplo.');
        setLoading(false);
        setIsBackgroundSyncing(false);
        return;
      }

      setError(null);

      // =========================================================================
      // FASE 1: STALE-WHILE-REVALIDATE (Renderizado Instantáneo desde IndexedDB - 0ms)
      // =========================================================================

      if (!forceRefresh) {
        try {
          const prodTitle = currentConfig.products || 'Catalogo_Productos';
          const polTitle = currentConfig.policies || 'Politicas_Canje';
          const memTarget = memorySheetCache.get(expectedTargetSheet);
          const [cachedTarget, cachedProds, cachedPols] = await Promise.all([
            memTarget ? Promise.resolve(null) : indexedDbService.getCachedSheet(expectedTargetSheet),
            indexedDbService.getCachedSheet(prodTitle),
            indexedDbService.getCachedSheet(polTitle),
          ]);
          if (isStale()) return;
          const targetRows = memTarget?.rows ?? cachedTarget?.rows;
          if (targetRows && targetRows.length > 0) {
            const h = targetRows[0].map(String);
            setHeaders(h);
            const parsed = parseSheetRows(targetRows, expectedTargetSheet, schemaKeysFor(currentConfig, expectedTargetSheet));
            if (isStale()) return;
            memorySheetCache.set(expectedTargetSheet, { rows: targetRows, ts: memTarget?.ts ?? Date.now() });
            renderedViewRef.current = currentView;
            setItems(parsed);
            if (currentView === 'main') setAllMainItems(parsed);
            setLastCachedAt(memTarget ? new Date(memTarget.ts).toISOString() : (cachedTarget?.timestamp ?? null));
            hasRenderedCache = true;
            setLoading(false);
          }
          if (cachedProds && cachedProds.rows && cachedProds.rows.length > 1) {
            const ph = cachedProds.rows[0];
            if (!isStale()) {
              setProducts(cachedProds.rows.slice(1).map(r => rowToObject(ph, r)));
              setIsRelationalActive(true);
            }
          }
          if (cachedPols && cachedPols.rows && cachedPols.rows.length > 1) {
            const polH = cachedPols.rows[0];
            if (!isStale()) {
              setPolicies(cachedPols.rows.slice(1).map(r => rowToObject(polH, r)));
              setIsRelationalActive(true);
            }
          }
        } catch (cacheErr) {
          console.warn('[Cache] Error al leer cache inicial IndexedDB:', cacheErr);
        }
      }

      if (!hasRenderedCache) {
        setLoading(true);
      }
      setIsBackgroundSyncing(true);

      // =========================================================================
      // FASE 2: REVALIDACIÓN CON GOOGLE SHEETS (Batch Fetching en 1 Solo Viaje)
      // =========================================================================
      const reuseSessionMeta =
        !forceRefresh &&
        sessionMetaCache !== null &&
        Date.now() - sessionMetaCache.at < SESSION_META_TTL_MS &&
        configCheckedRef.current;
      if (isStale()) return;
      const meta = reuseSessionMeta ? sessionMetaCache!.meta : await getSpreadsheetMetadata(forceRefresh);
      if (isStale()) return;
      if (!reuseSessionMeta) setMetadata(meta);
      const allSheets = reuseSessionMeta ? sessionMetaCache!.titles : meta.sheets.map(s => s.properties.title);
      
      let configChanged = false;
      if (!reuseSessionMeta) {
      // 1. Opción 2: Script Properties (PropertiesService)
      let foundRemoteConfig = false;
      let remoteConfigToMerge: SheetConfig | null = null;
      try {
        const propConfig = await getScriptPropertiesConfig(forceRefresh);
        if (propConfig && (propConfig.schema || propConfig.main || propConfig.slices)) {
          remoteConfigToMerge = propConfig;
          setConfigStorageMode('properties');
          foundRemoteConfig = true;
        }
      } catch (e) {
        console.warn('PropertiesService config check:', e);
      }

      // 2. Si no está en Script Properties, verificar pestaña técnica _CONFIG_APP
      const configSheet = allSheets.find((t: string) => /^_CONFIG(_APP)?$|^_APP_CONFIG$/i.test(t.trim()));
      if (configSheet) {
        setHasCloudConfigSheet(true);
        setCloudConfigSheetName(configSheet);
        if (!foundRemoteConfig) {
          try {
            const cloudConf = await loadCloudConfig(configSheet);
            if (cloudConf && (cloudConf.schema || cloudConf.main || cloudConf.slices)) {
              remoteConfigToMerge = cloudConf;
              setConfigStorageMode('sheet');
              foundRemoteConfig = true;
            }
          } catch (e) {
            console.warn('Error loading cloud config from sheet:', e);
          }
        }
      } else {
        setHasCloudConfigSheet(false);
        if (!foundRemoteConfig) {
          setConfigStorageMode('local');
        }
      }

      if (remoteConfigToMerge) {
        currentConfig = mergeCloudConfigs(currentConfig, remoteConfigToMerge);
        configChanged = true;
      }
      sessionMetaCache = { meta, titles: allSheets, at: Date.now() };
      configCheckedRef.current = true;
      }

      const titles = resolveViewSheetTitles(currentConfig, currentView, allSheets);
      const {
        main: mainSheetTitle,
        events: eventsSheetTitle,
        products: prodSheetTitle,
        policies: polSheetTitle,
        recepBultos: recepBultosSheetTitle,
        target: targetSheetTitle,
      } = titles;

      const autoUpdates: Partial<SheetConfig> = {};
      if (!currentConfig.main && mainSheetTitle) autoUpdates.main = mainSheetTitle;
      if (!currentConfig.events && eventsSheetTitle) autoUpdates.events = eventsSheetTitle;
      if (!currentConfig.products && prodSheetTitle) autoUpdates.products = prodSheetTitle;
      if (!currentConfig.policies && polSheetTitle) autoUpdates.policies = polSheetTitle;
      if (!currentConfig.recepBultos && recepBultosSheetTitle) autoUpdates.recepBultos = recepBultosSheetTitle;

      if (Object.keys(autoUpdates).length > 0) {
        currentConfig = { ...currentConfig, ...autoUpdates };
        configChanged = true;
      }
      if (configChanged) {
        setSheetConfig(currentConfig);
        writeStorage(STORAGE_KEYS.SHEET_CONFIG, currentConfig);
      }

      const targetSheetProp = meta.sheets.find(s => s.properties.title === targetSheetTitle)?.properties;
      if (targetSheetProp) {
        setActiveSheet(targetSheetProp);
      } else {
        setActiveSheet(null);
      }

      // Preparar lista unificada de hojas para descargar en UN SOLO VIAJE (Batch Fetching).
      // Catálogo/políticas frescos en memoria se omiten: ya están renderizados desde caché.
      const isRelationalFresh = (title?: string) => {
        const entry = title ? memorySheetCache.get(title) : undefined;
        return !!entry && Date.now() - entry.ts < RELATIONAL_FRESH_MS;
      };
      const sheetsToFetch = planSheetsToFetch(
        { ...titles, target: targetSheetProp?.title || '' },
        currentView,
        isRelationalFresh
      );

      // 🚀 Batch Fetching: Reduce llamadas HTTP secuenciales a 1 sola petición paralela o agregada
      const batchData = await getAllSheetsData(sheetsToFetch, forceRefresh);
      if (isStale()) return;

      let hasRelational = false;

      // Procesar Catálogo de Productos
      if (prodSheetTitle && batchData[prodSheetTitle] && batchData[prodSheetTitle].length > 0) {
        const prodRows = batchData[prodSheetTitle];
        const h = prodRows[0];
        setProducts(prodRows.slice(1).map((row: SheetRow) => rowToObject(h, row)));
        memorySheetCache.set(prodSheetTitle, { rows: prodRows, ts: Date.now() });
        indexedDbService.saveCachedSheet(prodSheetTitle, prodRows).catch(e => console.warn('[Cache] Error saving products:', e));
        hasRelational = true;
      } else if (products.length > 0) {
        hasRelational = true;
      }

      // Procesar Políticas de Canje
      if (polSheetTitle && batchData[polSheetTitle] && batchData[polSheetTitle].length > 0) {
        const polRows = batchData[polSheetTitle];
        const h = polRows[0];
        setPolicies(polRows.slice(1).map((row: SheetRow) => rowToObject(h, row)));
        memorySheetCache.set(polSheetTitle, { rows: polRows, ts: Date.now() });
        indexedDbService.saveCachedSheet(polSheetTitle, polRows).catch(e => console.warn('[Cache] Error saving policies:', e));
        hasRelational = true;
      } else if (policies.length > 0) {
        hasRelational = true;
      }

      // Procesar Datos de Vencimientos (si la vista actual es otra)
      if (mainSheetTitle && currentView !== 'main' && batchData[mainSheetTitle] && batchData[mainSheetTitle].length > 0) {
        const mainRows = batchData[mainSheetTitle];
        const h = mainRows[0];
        setAllMainItems(mainRows.slice(1).map((row: SheetRow, index: number) => ({ ...rowToObject(h, row), _rowIndex: index + 2 })));
        memorySheetCache.set(mainSheetTitle, { rows: mainRows, ts: Date.now() });
        indexedDbService.saveCachedSheet(mainSheetTitle, mainRows).catch(e => console.warn('[Cache] Error saving main items:', e));
      }

      // Procesar la Hoja Activa
      if (targetSheetProp && batchData[targetSheetProp.title]) {
        const rows = batchData[targetSheetProp.title];
        memorySheetCache.set(targetSheetProp.title, { rows, ts: Date.now() });
        indexedDbService.saveCachedSheet(targetSheetProp.title, rows).catch(e => console.warn('[Cache] Error saving active sheet:', e));
        setLastCachedAt(new Date().toISOString());
        setIsOffline(false);

        if (rows.length > 0) {
          const headerRow = rows[0];
          const stringHeaders = headerRow.map(String);
          setHeaders(stringHeaders);
          const parsedItems = parseSheetRows(
            rows,
            targetSheetProp.title,
            schemaKeysFor(currentConfig, targetSheetProp.title)
          );
          if (isStale()) return;
          renderedViewRef.current = currentView;
          setItems(parsedItems);
          if (currentView === 'main') setAllMainItems(parsedItems);
        } else {
          if (isStale()) return;
          renderedViewRef.current = currentView;
          setHeaders([]);
          setItems([]);
        }
      }

      if (isStale()) return;
      setIsRelationalActive(hasRelational);

      // Prefetch en idle de Incidencias: el cambio desde Vencimientos se siente instantáneo
      if (currentView === 'main' && !forceRefresh) {
        const eventsTitle = eventsSheetTitle || currentConfig.events || 'FRC';
        if (!memorySheetCache.has(eventsTitle) && !prefetchInflight.has(eventsTitle)) {
          prefetchInflight.add(eventsTitle);
          setTimeout(() => {
            // El usuario pudo cambiar de vista mientras corría el temporizador.
            if (activeViewRef.current !== 'main') {
              prefetchInflight.delete(eventsTitle);
              return;
            }
            getAllSheetsData([eventsTitle], false)
              .then((batch) => {
                const rows = batch[eventsTitle];
                if (rows && rows.length > 0) {
                  memorySheetCache.set(eventsTitle, { rows, ts: Date.now() });
                  indexedDbService.saveCachedSheet(eventsTitle, rows).catch(() => {});
                }
              })
              .catch(() => {})
              .finally(() => prefetchInflight.delete(eventsTitle));
          }, 2500);
        }
      }
    } catch (err: unknown) {
      if (isStale()) return;
      console.warn('Network or Apps Script error:', err);

      // Conservar lo ya renderizado SOLO si pertenece a la vista actual. Si el usuario
      // cambio de hoja, los `items`/`headers` son residuo de la anterior: conservarlos
      // dejaria el gate de capacidad (derivado de `headers`) desincronizado de
      // `activeView`. En ese caso se cae al modo demo, que si carga la hoja correcta.
      const renderedMatchesView = renderedViewRef.current === currentView;
      if ((hasRenderedCache || items.length > 0) && renderedMatchesView) {
        setIsOffline(true);
        setIsRelationalActive(true);
        return;
      }

      // Fallback a modo demo solo si no hay datos ni caché
      setMetadata({
        sheets: [
          { properties: { sheetId: 1, title: 'Vencimientos_Inventario', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
          { properties: { sheetId: 2, title: 'FRC', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
          { properties: { sheetId: 3, title: 'Catalogo_Productos', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
          { properties: { sheetId: 4, title: 'Politicas_Canje', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } },
          { properties: { sheetId: 5, title: currentConfig.recepBultos || 'RECEP_BULTOS', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } } }
        ]
      });

      if (currentView === 'events') {
        setActiveSheet({ sheetId: 2, title: 'FRC', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(SAMPLE_EVENTS_HEADERS);
        setItems(getStoredDemoItems('events', SAMPLE_EVENTS_ITEMS));
      } else if (currentView === 'products') {
        setActiveSheet({ sheetId: 3, title: 'Catalogo_Productos', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(Object.keys(SAMPLE_PRODUCTS[0] || {}));
        const defaultProds = SAMPLE_PRODUCTS.map((p, i) => ({ _rowIndex: i + 2, ...p }));
        setItems(getStoredDemoItems('products', defaultProds));
      } else if (currentView === 'policies') {
        setActiveSheet({ sheetId: 4, title: 'Politicas_Canje', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(Object.keys(SAMPLE_POLICIES[0] || {}));
        const defaultPols = SAMPLE_POLICIES.map((p, i) => ({ _rowIndex: i + 2, ...p }));
        setItems(getStoredDemoItems('policies', defaultPols));
      } else if (currentView === 'recepBultos') {
        const bultoTitle = currentConfig.recepBultos || 'RECEP_BULTOS';
        setActiveSheet({ sheetId: 5, title: bultoTitle, hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(['TIMESTAMP', 'CODIGO_BULTO']);
        setItems(getStoredDemoItems('recepBultos', []));
      } else if (currentView === 'main' || currentView === 'analytics' || currentView === 'conteo') {
        setActiveSheet({ sheetId: 1, title: 'Vencimientos_Inventario', hidden: false, gridProperties: { rowCount: 10, columnCount: 10 } });
        setHeaders(SAMPLE_HEADERS);
        setItems(getStoredDemoItems('main', SAMPLE_ITEMS));
      } else {
        setActiveSheet({ sheetId: 0, title: currentView, hidden: false, gridProperties: { rowCount: 0, columnCount: 0 } });
        setHeaders([]);
        setItems([]);
      }

      renderedViewRef.current = currentView;
      setAllMainItems(getStoredDemoItems('main', SAMPLE_ITEMS));
      const defaultProds = SAMPLE_PRODUCTS.map((p, i) => ({ _rowIndex: i + 2, ...p }));
      setProducts(getStoredDemoItems('products', defaultProds));
      const defaultPols = SAMPLE_POLICIES.map((p, i) => ({ _rowIndex: i + 2, ...p }));
      setPolicies(getStoredDemoItems('policies', defaultPols));
      setIsRelationalActive(true);
      setError(
        isDemoMode()
          ? 'Modo Demostración activo: Estás usando datos locales de ejemplo. Puedes volver a producción desde Ajustes → Entorno.'
          : `Sin conexión con Google Sheets (${getErrorMessage(err) || 'error de red'}): Mostrando datos de ejemplo temporales.`
      );
    } finally {
      setLoading(false);
      setIsBackgroundSyncing(false);
    }
  }, [
    sheetConfig,
    activeView,
    items.length,
    policies.length,
    products.length,
    setCloudConfigSheetName,
    setConfigStorageMode,
    setHasCloudConfigSheet,
    setIsOffline,
    setLastCachedAt,
    setSheetConfig,
  ]);

  return {
    metadata,
    setMetadata,
    activeSheet,
    setActiveSheet,
    headers,
    setHeaders,
    items,
    setItems,
    allMainItems,
    setAllMainItems,
    products,
    setProducts,
    policies,
    setPolicies,
    isRelationalActive,
    setIsRelationalActive,
    loading,
    setLoading,
    error,
    setError,
    isBackgroundSyncing,
    fetchData,
  };
}
