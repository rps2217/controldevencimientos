import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { saveCloudConfig, saveScriptPropertiesConfig } from '../../../lib/sheets';
import { InventoryItem, SheetConfig, EventCategory, VIEW_KEYS } from '../../../types';
import { useItemFormManager } from '../../../hooks/useItemFormManager';
import { useModalsActions } from '../../../context/ModalsContext';
import { DashboardProvider, DashboardContextType } from '../../../context/DashboardContext';
import type { DashboardDataContextType } from '../../../context/DashboardDataProvider';
import type { DashboardFilterContextType } from '../../../context/DashboardFilterProvider';
import type { DashboardUIContextType } from '../../../context/DashboardUIProvider';
import { DashboardFormProvider, DashboardFormContextType } from '../../../context/DashboardFormContext';

// Utilities & Hooks
import { getEventCategory, getItemStatus, createColumnsContext } from '../../../utils/dateCalculations';
import { findColumnBySemantic } from '../../../utils/columnAliases';
import { resolveTableCapabilities, getTableCapabilitySetting } from '../../../utils/sliceRegistry';
import { applyTableSchemaFormulasPreSorted, sortColumnsByDependency } from '../../../utils/appSheetFormulaEngine';
import { findTableSchema } from '../../../utils/virtualColumnsEvaluator';
import { useColumnResize } from '../../../hooks/useColumnResize';
import { useColumnManager } from '../../../hooks/useColumnManager';
import { useInventoryFiltering, handleFilterToggle } from '../hooks/useInventoryFiltering';
import { computeQuickChips } from '../hooks/dashboardDerivations';
import { useOfflineSyncFeedback } from '../../../hooks/useOfflineSyncFeedback';
import { useCloudConfigSync } from '../../../hooks/useCloudConfigSync';
import { useDashboardChromeState } from '../../../hooks/useDashboardChromeState';
import { useInventoryData } from '../hooks/useInventoryData';
import type { FetchDataFn } from '../hooks/useInventoryData';
import { useTicketPrinting } from '../../../hooks/useTicketPrinting';
import { useModuleViewState } from '../../../hooks/useModuleViewState';
import { useTableVirtualization } from '../../../hooks/useTableVirtualization';
import { useInventoryMutations } from '../hooks/useInventoryMutations';
import { STORAGE_KEYS, readStorage, writeStorage, readStorageWithIndexedDbFallback, sheetConfigShapeSchema, getEffectiveScriptUrl, isDemoMode } from '../../../utils/appStorage';

// Modals & Drawers & Sub-components
import { Sidebar } from '../../../components/navigation/Sidebar';
import { MobileBottomNav } from '../../../components/navigation/MobileBottomNav';
import { DashboardTopNav } from '../../../components/navigation/DashboardTopNav';
import { DashboardPageHeader } from '../../../components/navigation/DashboardPageHeader';
import { DashboardFilterPanels } from '../../../components/views/DashboardFilterPanels';
import { FloatingBulkActionBar } from '../../../components/dashboard/FloatingBulkActionBar';
import { DashboardModalsManager } from '../../../components/dashboard/DashboardModalsManager';
import { DashboardViewRouter } from '../../../components/dashboard/DashboardViewRouter';
import { DashboardMobileDrawer } from '../../../components/dashboard/DashboardMobileDrawer';
import { DashboardMobileFABs } from '../../../components/dashboard/DashboardMobileFABs';
import { ViewConfigControlDrawer } from '../../../components/drawers/ViewConfigControlDrawer';
import { usePrecomputedColumns } from '../../../hooks/usePrecomputedColumns';
import { TicketPrintView } from '../../../components/views/TicketPrintView';
import { isModuleEnabled } from '../../../utils/modulesRegistry';
import { buildBulkActionContext, isActionEnabledForTable } from '../../../utils/bulkActionsRegistry';
import { SkeletonLoader } from '../../../components/common/SkeletonLoader';
import { useToast } from '../../../components/common/ToastContainer';
import { useConfirm } from '../../../components/common/ConfirmDialog';
import { useTableSlices } from '../../../hooks/useTableSlices';
import { useTableGrouping } from '../../../hooks/useTableGrouping';
import { useInventoryIngestion } from '../hooks/useInventoryIngestion';
import { useInventoryBulkActions } from '../hooks/useInventoryBulkActions';

export const InventoryDashboard: React.FC = () => {
  // Acciones de modales: identidad estable, no suscriben al estado.
  const {
    setIsConfigOpen, setIsTicketConfigOpen,
    openQuickTraspaso: handleOpenQuickTraspaso,
    openWhatsApp: handleOpenWhatsApp,
    openEmail: handleOpenEmail,
  } = useModalsActions();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [selectedProduct, setSelectedProduct] = useState<InventoryItem | null>(null);
  
  // Storage & Cloud Sync Status

  // Advanced features: Pagination, Offline Cache & Concurrency
  const [pageSize] = useState<number | 'all'>(100);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const location = useLocation();
  const [activeView, setActiveView] = useState<string>('main');
  const [isInlineEditMode, setIsInlineEditMode] = useState(false);
  const isSettingsRoute = location.pathname === '/ajustes';

  // Search, Selection and Scoped Module States via useModuleViewState Hook
  const {
    searchTerm,
    setSearchTerm,
    setSearchTermForView,
    activeQuickChip,
    setActiveQuickChip,
    activeSliceId,
    setActiveSliceId,
    sortConfig,
    setSortConfig,
    eventFilter,
    setEventFilter,
    frcBodFilter,
    setFrcBodFilter,
    eventResolutionFilter,
    setEventResolutionFilter,
    pmRadarFilter,
    setPmRadarFilter,
    columnFilters,
    setColumnFilters,
    dynamicMonthFilter,
    setDynamicMonthFilter,
    dynamicMonthRange,
    setDynamicMonthRange,
    groupByColumn,
    setGroupByColumn,
    groupByDirection,
    setGroupByDirection
  } = useModuleViewState({ activeView });

  const [selectedRowIds, setSelectedRowIds] = useState<number[]>([]);

  // Sheet configuration state
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>(() =>
    readStorage<SheetConfig>(STORAGE_KEYS.SHEET_CONFIG, sheetConfigShapeSchema, {})
  );

  // Hidratación asíncrona unificada desde IndexedDB si localStorage estaba vacío o corrupto
  useEffect(() => {
    readStorageWithIndexedDbFallback<SheetConfig>(STORAGE_KEYS.SHEET_CONFIG, sheetConfigShapeSchema, {}).then((recovered) => {
      if (recovered && Object.keys(recovered).length > 0) {
        setSheetConfig(prev => (!prev || Object.keys(prev).length === 0) ? recovered : prev);
      }
    }).catch(() => {});
  }, []);

  // Puente hacia `useInventoryData.fetchData`: se asigna tras declararlo. El
  // callback de sincronización lo lee al vaciar la cola, no durante el render,
  // así que un ref rompe el ciclo sin provocar cierres obsoletos.
  const fetchDataRef = useRef<FetchDataFn | null>(null);
  const deferAutoRefetchRef = useRef(false);

  const {
    offlineQueue,
    auditLog,
    isOffline,
    setIsOffline,
    isSyncing: isSyncingCloud,
    setIsSyncing: setIsSyncingCloud,
    lastCachedAt,
    setLastCachedAt,
    latencyMs,
    connectionStatus,
    healthErrorMessage,
    testConnectionHealth,
    enqueueMutation,
    syncQueue,
    removeMutation,
    discardMutation,
    discardAllFailedMutations,
    retryMutation,
    retryAllFailedMutations,
    forkMutationAsAppend,
    failedMutations,
    failedCount,
    clearQueue,
    clearAuditLog,
    handleSyncOfflineQueue,
    flushDeferredRefetch,
  } = useOfflineSyncFeedback({ fetchDataRef, sheetConfig, activeView, deferAutoRefetchRef });

  const {
    hasCloudConfigSheet,
    setHasCloudConfigSheet,
    cloudConfigSheetName,
    setCloudConfigSheetName,
    configStorageMode,
    setConfigStorageMode,
    syncSuccessMessage,
    handlePushPropertiesConfig,
    handlePushCloudConfig
  } = useCloudConfigSync(sheetConfig, setIsSyncingCloud, showToast);

  const {
    metadata,
    activeSheet,
    setActiveSheet: _setActiveSheet,
    headers,
    setHeaders: _setHeaders,
    items,
    setItems,
    allMainItems,
    setAllMainItems,
    products,
    setProducts,
    policies,
    setPolicies,
    isRelationalActive,
    loading,
    error,
    isBackgroundSyncing,
    fetchData
  } = useInventoryData({
    sheetConfig,
    setSheetConfig,
    activeView,
    showToast,
    setIsOffline,
    setLastCachedAt,
    setHasCloudConfigSheet,
    setCloudConfigSheetName,
    setConfigStorageMode
  });

  // `useOfflineSyncFeedback` necesita recargar los datos al vaciar su cola, y
  // este hook necesita sus setters de estado offline: el ciclo se rompe con un
  // ref, que el callback diferido lee en la sincronización (no en render).
  fetchDataRef.current = fetchData;

  // Redirección si la vista activa se desactiva globalmente en los módulos
  useEffect(() => {
    if (sheetConfig?.enabledModules && activeView !== 'main') {
      if (!isModuleEnabled(activeView, sheetConfig.enabledModules)) {
        setActiveView('main');
      }
    }
  }, [activeView, sheetConfig?.enabledModules]);

  const frcBodCol = useMemo<string | null>(() => {
    return findColumnBySemantic(headers, 'frc_bod') || 
           headers.find(h => {
             const clean = h.trim().toLowerCase();
             return /frc.*bod|bodega|destino|warehouse|^bod$/i.test(clean) || clean.includes('bod');
           }) || null;
  }, [headers]);

  const [draggedCol, setDraggedCol] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  // Capacidades de dominio de la hoja activa, derivadas de sus columnas: gobiernan qué UI
  // de dominio (conteo, pistoleo, columnas de estado, radar) se ofrece, en vez de asumir
  // por identidad de vista o nombre de pestaña. La corrección manual del usuario se aplica
  // encima, indexada por `activeView` (la misma clave que usan los slices; para hojas no
  // canónicas `activeView` es el título de la pestaña).
  const tableCapabilityOverride = useMemo(
    () => getTableCapabilitySetting(sheetConfig, activeView, activeSheet?.title),
    [sheetConfig, activeView, activeSheet?.title]
  );

  const tableCapabilities = useMemo(
    () => resolveTableCapabilities(headers, sheetConfig.customAliases, tableCapabilityOverride, activeView),
    [headers, sheetConfig.customAliases, tableCapabilityOverride, activeView]
  );

  const {
    isModalOpen,
    setIsModalOpen,
    editingItem,
    setEditingItem,
    formData,
    setFormData,
    formErrors,
    setFormErrors,
    selectedEventCategory,
    setSelectedEventCategory,
    handleOpenModal,
    handleOpenCopyModal,
    handleCloseModal,
    handleSelectEventCategory,
    validateForm,
    handleFormChange,
    handleBatchFormUpdate
  } = useItemFormManager({
    headers,
    activeSheet,
    canLogEvents: tableCapabilities.has('incidencia'),
    sheetConfig,
    products,
    policies,
    eventFilter,
    onBeforeOpen: () => setIsConfigOpen(false)
  });

  // Contextual intelligence for bulk actions on the current table
  const bulkActionCtx = useMemo(() => {
    return buildBulkActionContext(
      headers,
      activeView,
      activeSheet?.title,
      tableCapabilityOverride,
      sheetConfig.customAliases,
      tableCapabilities
    );
  }, [headers, activeView, activeSheet?.title, tableCapabilityOverride, sheetConfig.customAliases, tableCapabilities]);


  // Column Resizing Custom Hook
  const activeSheetKey = activeSheet?.title || activeView;
  const {
    resizingCol,
    getColWidth,
    handleStartResize,
    handleAutoFitColumn,
    handleResetColWidths,
    hasCustomColWidths
  } = useColumnResize({
    activeSheetKey,
    items
  });

  // `saveConfig` se redefine en cada render, lo que hace cambiar de identidad a
  // los dos useCallback que lo listan como dependencia (handleSetGroupByColumn /
  // handleSetGroupByDirection). Estabilizarlo corta esa cadena.
  const saveConfig = useCallback((newConfig: SheetConfig) => {
    const configWithTimestamp: SheetConfig = {
      ...newConfig,
      updatedAt: new Date().toISOString()
    };
    setSheetConfig(configWithTimestamp);
    writeStorage(STORAGE_KEYS.SHEET_CONFIG, configWithTimestamp);

    // Auto-sync background push to Google Apps Script PropertiesService / Cloud Config if connected
    const scriptUrl = getEffectiveScriptUrl();
    if (!isDemoMode() && scriptUrl) {
      saveScriptPropertiesConfig(configWithTimestamp).catch(err => {
        console.warn('Auto-sync ScriptProperties failed:', err);
        if (hasCloudConfigSheet) {
          saveCloudConfig(configWithTimestamp, cloudConfigSheetName || '_CONFIG_APP').catch(cloudErr => {
            console.warn('Auto-sync CloudConfig fallback failed:', cloudErr);
          });
        }
      });
    }
  }, [cloudConfigSheetName, hasCloudConfigSheet]);

  const {
    globalTicketConfig,
    ticketPrintMode,
    itemsToPrintList,
    handleSaveTicketConfig,
    handlePrintTicket
  } = useTicketPrinting({
    sheetConfig,
    setSheetConfig,
    saveConfig,
    activeView,
    showToast,
    closeTicketConfig: () => setIsTicketConfigOpen(false)
  });

  // Fusiona encabezados físicos con columnas virtuales declaradas en el esquema de la tabla activa
  const activeTableSchema = useMemo(() => {
    return findTableSchema(activeSheet?.title, sheetConfig, activeView);
  }, [activeSheet?.title, sheetConfig, activeView]);

  const allTableHeaders = useMemo(() => {
    if (!activeTableSchema) return headers;
    const virtualKeys = Object.keys(activeTableSchema).filter(k => 
      activeTableSchema[k]?.isVirtual || activeTableSchema[k]?.type === 'calculated' || Boolean(activeTableSchema[k]?.formula)
    );
    if (virtualKeys.length === 0) return headers;
    const combined = [...headers];
    virtualKeys.forEach(vk => {
      if (!combined.includes(vk)) combined.push(vk);
    });
    return combined;
  }, [headers, activeTableSchema]);

  // Centralized Column Manager Hook
  const {
    visibleHeaders,
    allManageableColumns,
    toggleVisibility,
    handleColumnDrop,
    moveColumn,
    showAllColumns,
    resetColumnOrder,
    setVisibleColumns,
    hiddenColumns
  } = useColumnManager({
    headers: allTableHeaders,
    activeSheetTitle: activeSheet?.title,
    activeView,
    tableCapabilities,
    sheetConfig
  });

  const columnLabelsMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (activeTableSchema) {
      Object.keys(activeTableSchema).forEach(colId => {
        if (activeTableSchema[colId]?.label) {
          map[colId] = activeTableSchema[colId].label;
        }
      });
    }
    return map;
  }, [activeTableSchema]);

  const {
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    areFiltersVisible,
    setAreFiltersVisible,
    isSchemaLoading,
    setIsSchemaLoading,
    isSummaryView,
    filterBarConfig,
    setFilterBarConfig,
    tableDensity,
    setTableDensity,
    detailDrawerPosition,
    setDetailDrawerPosition,
    handleToggleSummaryView
  } = useDashboardChromeState({
    headers,
    setVisibleColumns,
    showAllColumns,
    showToast,
    activeView
  });

  // Caché incremental por fila: al guardar o editar 1 registro solo recalcula fórmulas de esa fila,
  // evitando bloquear el hilo principal recalculando toda la hoja.
  const enrichedRowCacheRef = useRef<{
    schema: typeof activeTableSchema;
    headers: typeof allTableHeaders;
    products: typeof products;
    policies: typeof policies;
    aliases: typeof sheetConfig.customAliases;
    map: WeakMap<InventoryItem, InventoryItem>;
  }>({
    schema: undefined,
    headers: allTableHeaders,
    products,
    policies,
    aliases: sheetConfig.customAliases,
    map: new WeakMap(),
  });

  // Evaluación en memoria de fórmulas de columnas virtuales sobre cada registro cargado
  const enrichedItems = useMemo(() => {
    if (items.length === 0 || !activeTableSchema) return items;
    const hasFormulas = Object.values(activeTableSchema).some(col => col.formula && col.formula.trim());
    if (!hasFormulas) return items;

    const cache = enrichedRowCacheRef.current;
    if (
      cache.schema !== activeTableSchema ||
      cache.headers !== allTableHeaders ||
      cache.products !== products ||
      cache.policies !== policies ||
      cache.aliases !== sheetConfig.customAliases
    ) {
      cache.schema = activeTableSchema;
      cache.headers = allTableHeaders;
      cache.products = products;
      cache.policies = policies;
      cache.aliases = sheetConfig.customAliases;
      cache.map = new WeakMap();
    }

    const allCols = Array.from(new Set([...allTableHeaders, ...Object.keys(activeTableSchema)]));
    const sortedCols = sortColumnsByDependency(allCols, activeTableSchema);
    const rowMap = cache.map;
    const formulaCtx = {
      products,
      policies,
      customAliases: sheetConfig.customAliases
    };

    return items.map(item => {
      const cached = rowMap.get(item);
      if (cached) return cached;
      const computed = applyTableSchemaFormulasPreSorted(item, sortedCols, activeTableSchema, formulaCtx) as InventoryItem;
      rowMap.set(item, computed);
      return computed;
    });
  }, [items, activeTableSchema, allTableHeaders, products, policies, sheetConfig.customAliases]);

  const searchableHeaders = useMemo(() => {
    if (!activeTableSchema) return allTableHeaders;
    return allTableHeaders.filter(h => {
      if (activeTableSchema[h] !== undefined) {
        return activeTableSchema[h].searchable !== false;
      }
      return true;
    });
  }, [allTableHeaders, activeTableSchema]);

  // Unified filtering, metrics aggregation, virtual columns, and grouping hook
  const {
    toggleGroupByDirection,
    handleToggleSort,
    collapsedGroups,
    toggleGroupCollapse,
    expandAllGroups,
    collapseAllGroups,
    clearAllFilters: clearHookFilters,
    isWorkerProcessing,
    domainItemsCount,
    pmMetrics,
    eventResolutionMetrics,
    frcBodValues,
    frcBodCounts,
    augmentedItems,
    columnOptionsMap,
    filteredItems,
    groupedItems,
    paginatedDisplayRows
  } = useInventoryFiltering({
    items: enrichedItems,
    headers: allTableHeaders,
    activeSheetTitle: activeSheet?.title,
    tableCapabilities,
    frcBodCol,
    sheetConfig,
    products,
    policies,
    searchTerm,
    activeQuickChip,
    searchableHeaders,
    pageSize,
    currentPage,
    sortConfig,
    setSortConfig,
    eventFilter,
    setEventFilter,
    frcBodFilter,
    setFrcBodFilter,
    eventResolutionFilter,
    setEventResolutionFilter,
    pmRadarFilter,
    setPmRadarFilter,
    columnFilters,
    setColumnFilters,
    dynamicMonthFilter,
    setDynamicMonthFilter,
    dynamicMonthRange,
    setDynamicMonthRange,
    groupByColumn,
    setGroupByColumn,
    groupByDirection,
    setGroupByDirection,
  });

  // Contextual persistent grouping handlers per table
  const {
    handleSetGroupByColumn,
    handleSetGroupByDirection,
    effectiveVisibleHeaders
  } = useTableGrouping({
    activeSheetKey,
    headers: allTableHeaders,
    visibleHeaders,
    sheetConfig,
    saveConfig,
    groupByColumn,
    setGroupByColumn,
    setGroupByDirection,
    isLoading: loading,
    activeView
  });

  // Precomputed metadata for visible columns to prevent per-cell regex in 60fps virtualization
  const { 
    visibleColumnMeta,
    phoneCol,
    emailCol,
    columnsContext
  } = usePrecomputedColumns(allTableHeaders, effectiveVisibleHeaders, frcBodCol, activeTableSchema);

  const hasActiveFilters = 
    searchTerm !== '' || 
    eventFilter.length > 0 || 
    frcBodFilter.length > 0 || 
    eventResolutionFilter.length > 0 || 
    pmRadarFilter.length > 0 || 
    dynamicMonthRange !== null ||
    dynamicMonthFilter.length > 0 ||
    activeQuickChip !== null ||
    Object.values(columnFilters).some((vals: string[]) => vals && vals.length > 0);

  const clearAllFilters = useCallback(() => {
    setSearchTerm('');
    setActiveQuickChip(null);
    clearHookFilters();
  }, [clearHookFilters, setSearchTerm, setActiveQuickChip]);

  // AppSheet Pattern: Slices / Vistas Personalizadas
  const {
    customSlices,
    hiddenSliceIds,
    deletedSliceIds,
    currentTableSlices,
    deletedTableSlices,
    visibleTableSlices,
    activeSlice,
    sliceCounts,
    handleSelectSlice,
    handleSaveSlice,
    handleDeleteSlice,
    handleRestoreSlice,
    handleResetDefaultSlices,
    handleToggleStickyColumns,
    handleToggleSliceVisibility,
    handleSetBulkVisibility
  } = useTableSlices({
    activeView,
    activeSheetTitle: activeSheet?.title,
    sheetConfig,
    setSheetConfig,
    saveConfig,
    headers: allTableHeaders,
    augmentedItems,
    frcBodCol,
    activeSliceId,
    setActiveSliceId,
    clearAllFilters,
    showAllColumns,
    setVisibleColumns,
    setSortConfig,
    handleSetGroupByColumn,
    handleSetGroupByDirection,
    setSearchTerm,
    setActiveQuickChip,
    setEventFilter,
    setPmRadarFilter,
    setEventResolutionFilter,
    setFrcBodFilter,
    setColumnFilters,
    setDynamicMonthFilter,
    setDynamicMonthRange,
    setCurrentPage,
    showToast
  });

  // Auto-reset page when search terms or filter constraints change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, activeQuickChip, activeView]);


  // Unified TanStack virtualization hook
  const {
    tableContainerRef,
    virtualRows,
    paddingTop,
    paddingBottom,
    measureElement
  } = useTableVirtualization(paginatedDisplayRows);

  // Critical items for PM drainage report
  const drainageReportItems = useMemo(() => {
    // La capacidad manda: una hoja con columnas de vencimiento alimenta su propio informe.
    const source = tableCapabilities.has('vencimiento') ? items : allMainItems;
    const colContext = createColumnsContext(allTableHeaders);
    return source.filter(item => {
      const cat = getEventCategory(item, allTableHeaders, colContext);
      if (cat !== 'VENCIMIENTO') return false;
      const st = getItemStatus(item, allTableHeaders, colContext);
      return st.code === 'DRAINAGE_PM' || st.code === 'UPCOMING' || st.code === 'RETIRE_NOW';
    });
  }, [items, allMainItems, tableCapabilities, allTableHeaders]);

  const quickChips = useMemo(() => computeQuickChips({
    items,
    headers,
    tableCapabilities,
    customAliases: sheetConfig.customAliases,
    quickChipsLimit: filterBarConfig.quickChipsLimit,
    forcedChipColumn: filterBarConfig.quickChipColumnByView?.[activeView],
  }), [items, headers, tableCapabilities, sheetConfig.customAliases, filterBarConfig, activeView]);


  const {
    handleSaveQuickTraspaso,
    handleUniversalImportConfirmed
  } = useInventoryIngestion({
    activeSheet,
    activeView,
    canExpire: tableCapabilities.has('vencimiento'),
    sheetConfig,
    headers,
    items,
    setItems,
    setAllMainItems,
    setProducts,
    setPolicies,
    setIsSaving: () => {},
    enqueueMutation,
    fetchData,
    showToast
  });

  const { handleApplyBulkEdit, handleBulkDelete, handleReconcileWithCatalog, handleSyncPolicyDivergences } = useInventoryBulkActions({
    activeSheet,
    activeView,
    metadata,
    sheetConfig,
    headers,
    items,
    allMainItems,
    products,
    policies,
    selectedRowIds,
    setSelectedRowIds,
    setItems,
    setAllMainItems,
    setIsSaving: () => {},
    enqueueMutation,
    fetchData
  });

  // Centralized Hook for Row Mutations and Deletions
  const {
    isSaving,
    handleSave,
    handleDelete,
    handleInlineSave
  } = useInventoryMutations({
    activeSheet,
    activeView,
    tableCapabilities,
    sheetConfig,
    headers,
    items,
    allMainItems,
    products,
    policies,
    editingItem,
    formData,
    validateForm,
    setFormErrors,
    handleCloseModal,
    setItems,
    setAllMainItems,
    setProducts,
    setPolicies,
    enqueueMutation,
    removeMutation,
    syncQueue,
    fetchData,
    showToast,
    confirm,
    selectedEventCategory
  });

  // Evitar recargas completas de toda la hoja mientras el modal de captura está abierto
  deferAutoRefetchRef.current = isModalOpen;
  useEffect(() => {
    if (!isModalOpen) {
      flushDeferredRefetch();
    }
  }, [isModalOpen, flushDeferredRefetch]);

  useEffect(() => {
    fetchDataRef.current?.(sheetConfig, activeView, false);
    setSelectedRowIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView]);

  const handleSelectRow = useCallback((rowIndex: number, selected: boolean) => {
    setSelectedRowIds(prev => selected ? [...prev, rowIndex] : prev.filter(id => id !== rowIndex));
  }, []);

  const handleSelectGroupRows = useCallback((rowIndexes: number[], selected: boolean) => {
    setSelectedRowIds(prev => {
      const set = new Set(prev);
      if (selected) {
        rowIndexes.forEach(id => set.add(id));
      } else {
        rowIndexes.forEach(id => set.delete(id));
      }
      return Array.from(set);
    });
  }, []);

  const handleRowClick = useCallback((item: InventoryItem) => {
    setSelectedProduct(item);
  }, []);

  const handlePmRadarFilterClick = useCallback((targetFilter: string, isMulti: boolean) => {
    setPmRadarFilter(prev => handleFilterToggle(prev, targetFilter, isMulti));
  }, [setPmRadarFilter]);

  const handleEventResolutionFilterClick = useCallback((status: 'pending' | 'completed', isMulti: boolean) => {
    setEventResolutionFilter(prev => handleFilterToggle(prev, status, isMulti));
  }, [setEventResolutionFilter]);

  const handleEventFilterClick = useCallback((eventCat: EventCategory, isMulti: boolean) => {
    setEventFilter(prev => handleFilterToggle(prev, eventCat, isMulti));
  }, [setEventFilter]);

  const handleFrcBodFilterClick = useCallback((bodVal: string, isMulti: boolean) => {
    setFrcBodFilter(prev => handleFilterToggle(prev, bodVal, isMulti));
  }, [setFrcBodFilter]);

  const handleSetActiveView = useCallback((newView: string, searchOverride?: string) => {
    if (searchOverride !== undefined) {
      setSearchTermForView(newView, searchOverride);
    }
    setActiveView(newView);
  }, [setSearchTermForView]);

  const otherSheets = useMemo(() => {
    const mappedSheets = VIEW_KEYS.map(k => sheetConfig[k]).filter(Boolean);
    return metadata?.sheets
      .map(s => s.properties.title)
      .filter((t: string) => !mappedSheets.includes(t) && !/^_/i.test(t.trim())) || [];
  }, [metadata, sheetConfig]);

  const currentFiltersObj = useMemo(() => ({
    searchTerm,
    quickChip: activeQuickChip,
    eventFilter,
    pmRadarFilter,
    eventResolutionFilter,
    frcBodFilter,
    columnFilters,
    dynamicMonthFilter,
    dynamicMonthRange
  }), [
    searchTerm,
    activeQuickChip,
    eventFilter,
    pmRadarFilter,
    eventResolutionFilter,
    frcBodFilter,
    columnFilters,
    dynamicMonthFilter,
    dynamicMonthRange
  ]);

  const setGroupByColNormalized = useCallback((col: string | null) => {
    setGroupByColumn(col ?? 'none');
  }, [setGroupByColumn]);

  const dataContextValue: DashboardDataContextType = useMemo(() => ({
    sheetConfig,
    setSheetConfig,
    saveConfig,
    metadata,
    activeSheet,
    setActiveSheet: _setActiveSheet,
    headers,
    allTableHeaders,
    setHeaders: _setHeaders,
    visibleHeaders,
    effectiveVisibleHeaders,
    visibleColumnMeta,
    products,
    setProducts,
    policies,
    setPolicies,
    allMainItems,
    setAllMainItems,
    items,
    setItems,
    filteredItems,
    drainageReportItems,
    pmMetrics,
    eventResolutionMetrics,
    domainItemsCount,
    tableCapabilities,
    columnLabelsMap,
    columnsContext,
    bulkActionCtx,
    phoneCol,
    emailCol,
    frcBodCol,
    globalTicketConfig,
    fetchData,
    handleDelete,
    handleInlineSave,
    handleBulkDelete,
    handleReconcileWithCatalog,
    handleSyncPolicyDivergences,
    handleApplyBulkEdit,
    handlePrintTicket,
    handleOpenModal,
    handleOpenCopyModal,
    handleSaveQuickTraspaso,
    handleSaveTicketConfig,
    handleUniversalImportConfirmed,
  }), [
    sheetConfig,
    setSheetConfig,
    saveConfig,
    metadata,
    activeSheet,
    _setActiveSheet,
    headers,
    allTableHeaders,
    _setHeaders,
    visibleHeaders,
    effectiveVisibleHeaders,
    visibleColumnMeta,
    products,
    setProducts,
    policies,
    setPolicies,
    allMainItems,
    setAllMainItems,
    items,
    setItems,
    filteredItems,
    drainageReportItems,
    pmMetrics,
    eventResolutionMetrics,
    domainItemsCount,
    tableCapabilities,
    columnLabelsMap,
    columnsContext,
    bulkActionCtx,
    phoneCol,
    emailCol,
    frcBodCol,
    globalTicketConfig,
    fetchData,
    handleDelete,
    handleInlineSave,
    handleBulkDelete,
    handleReconcileWithCatalog,
    handleSyncPolicyDivergences,
    handleApplyBulkEdit,
    handlePrintTicket,
    handleOpenModal,
    handleOpenCopyModal,
    handleSaveQuickTraspaso,
    handleSaveTicketConfig,
    handleUniversalImportConfirmed,
  ]);

  const filterContextValue: DashboardFilterContextType = useMemo(() => ({
    searchTerm,
    setSearchTerm,
    searchableHeaders,
    activeSliceId,
    setActiveSliceId,
    activeSlice,
    currentTableSlices,
    visibleTableSlices,
    customSlices,
    hiddenSliceIds,
    deletedSliceIds,
    deletedTableSlices,
    sliceCounts,
    handleSelectSlice,
    handleDeleteSlice,
    handleRestoreSlice,
    handleResetDefaultSlices,
    handleToggleSliceVisibility,
    handleSetBulkVisibility,
    handleSaveSlice,
    currentFilters: currentFiltersObj,
    columnFilters,
    setColumnFilters,
    columnOptionsMap,
    sortConfig,
    setSortConfig,
    handleToggleSort,
    groupByColumn,
    setGroupByColumn: setGroupByColNormalized,
    groupByDirection,
    setGroupByDirection,
    handleSetGroupByColumn,
    handleSetGroupByDirection,
    toggleGroupByDirection,
    quickChips,
    activeQuickChip,
    setActiveQuickChip,
    eventFilter,
    setEventFilter,
    onEventFilterClick: handleEventFilterClick,
    pmRadarFilter,
    setPmRadarFilter,
    onPmRadarFilterClick: handlePmRadarFilterClick,
    eventResolutionFilter,
    setEventResolutionFilter,
    onEventResolutionFilterClick: handleEventResolutionFilterClick,
    frcBodValues,
    frcBodCounts,
    frcBodFilter,
    setFrcBodFilter,
    onFrcBodFilterClick: handleFrcBodFilterClick,
    dynamicMonthFilter,
    setDynamicMonthFilter,
    dynamicMonthRange,
    setDynamicMonthRange,
    handleFilterToggle,
    hasActiveFilters,
    clearAllFilters,
  }), [
    searchTerm,
    setSearchTerm,
    searchableHeaders,
    activeSliceId,
    setActiveSliceId,
    activeSlice,
    currentTableSlices,
    visibleTableSlices,
    customSlices,
    hiddenSliceIds,
    deletedSliceIds,
    deletedTableSlices,
    sliceCounts,
    handleSelectSlice,
    handleDeleteSlice,
    handleRestoreSlice,
    handleResetDefaultSlices,
    handleToggleSliceVisibility,
    handleSetBulkVisibility,
    handleSaveSlice,
    currentFiltersObj,
    columnFilters,
    setColumnFilters,
    columnOptionsMap,
    sortConfig,
    setSortConfig,
    handleToggleSort,
    groupByColumn,
    setGroupByColNormalized,
    groupByDirection,
    setGroupByDirection,
    handleSetGroupByColumn,
    handleSetGroupByDirection,
    toggleGroupByDirection,
    quickChips,
    activeQuickChip,
    setActiveQuickChip,
    eventFilter,
    setEventFilter,
    handleEventFilterClick,
    pmRadarFilter,
    setPmRadarFilter,
    handlePmRadarFilterClick,
    eventResolutionFilter,
    setEventResolutionFilter,
    handleEventResolutionFilterClick,
    frcBodValues,
    frcBodCounts,
    frcBodFilter,
    setFrcBodFilter,
    handleFrcBodFilterClick,
    dynamicMonthFilter,
    setDynamicMonthFilter,
    dynamicMonthRange,
    setDynamicMonthRange,
    hasActiveFilters,
    clearAllFilters,
  ]);

  // Callback estable para consumidores fuera del árbol del formulario (ej. CrossTableRelationalMenu)
  // sin invalidar `uiContextValue` ni `dashboardContextValue` en cada tecla/escaneo.
  const handleBatchFormUpdateRef = useRef(handleBatchFormUpdate);
  handleBatchFormUpdateRef.current = handleBatchFormUpdate;
  const stableBatchFormUpdate = useCallback((updates: Record<string, string>) => {
    handleBatchFormUpdateRef.current(updates);
  }, []);

  const formContextValue: DashboardFormContextType = useMemo(() => ({
    editingItem,
    setEditingItem,
    formData,
    setFormData,
    formErrors,
    setFormErrors,
    selectedEventCategory,
    setSelectedEventCategory,
    handleSelectEventCategory,
    handleFormChange,
    handleBatchFormUpdate,
    handleSave,
  }), [
    editingItem,
    setEditingItem,
    formData,
    setFormData,
    formErrors,
    setFormErrors,
    selectedEventCategory,
    setSelectedEventCategory,
    handleSelectEventCategory,
    handleFormChange,
    handleBatchFormUpdate,
    handleSave,
  ]);

  const uiContextValue: DashboardUIContextType = useMemo(() => ({
    activeView,
    currentPage,
    pageSize,
    setCurrentPage,
    setActiveView: handleSetActiveView,
    otherSheets,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isModalOpen,
    setIsModalOpen,
    isSaving,
    loading,
    error,
    isOffline,
    isSyncing: isBackgroundSyncing || isSyncingCloud,
    latencyMs,
    connectionStatus,
    healthErrorMessage,
    offlineQueue,
    auditLog,
    failedMutations,
    failedCount,
    lastCachedAt,
    testConnectionHealth,
    syncQueue,
    removeMutation,
    discardMutation,
    discardAllFailedMutations,
    retryMutation,
    retryAllFailedMutations,
    forkMutationAsAppend,
    clearQueue,
    clearAuditLog,
    handleSyncOfflineQueue,
    showToast,
    selectedProduct,
    setSelectedProduct,
    selectedRowIds,
    setSelectedRowIds,
    onSelectRow: handleSelectRow,
    onSelectGroupRows: handleSelectGroupRows,
    onClickItem: handleRowClick,
    isInlineEditMode,
    setIsInlineEditMode,
    tableDensity,
    setTableDensity,
    detailDrawerPosition,
    setDetailDrawerPosition,
    isSummaryView,
    handleToggleSummaryView,
    filterBarConfig,
    setFilterBarConfig,
    areFiltersVisible,
    setAreFiltersVisible,
    isWorkerProcessing,
    isRelationalActive,
    hiddenColumns,
    allManageableColumns,
    toggleVisibility,
    moveColumn,
    showAllColumns,
    resetColumnOrder,
    handleColumnDrop,
    hasCustomColWidths,
    handleResetColWidths,
    handleToggleStickyColumns,
    tableContainerRef,
    getColWidth,
    handleStartResize,
    handleAutoFitColumn,
    resizingCol,
    draggedCol,
    setDraggedCol,
    dragOverCol,
    setDragOverCol,
    virtualRows,
    paginatedDisplayRows,
    paddingTop,
    paddingBottom,
    toggleGroupCollapse,
    measureElementRef: measureElement,
    expandAllGroups,
    collapseAllGroups,
    collapsedGroups,
    groupedItems,
    handleCloseModal,
    handleBatchFormUpdate: stableBatchFormUpdate,
    isWhatsAppEnabled: isActionEnabledForTable('whatsapp', bulkActionCtx, sheetConfig),
    isEmailEnabled: isActionEnabledForTable('gmail', bulkActionCtx, sheetConfig),
    isCopyEnabled: isActionEnabledForTable('copy_edit', bulkActionCtx, sheetConfig),
    onOpenQuickTraspaso: handleOpenQuickTraspaso,
    onOpenWhatsApp: handleOpenWhatsApp,
    onOpenEmail: handleOpenEmail,
  }), [
    activeView,
    currentPage,
    pageSize,
    setCurrentPage,
    handleSetActiveView,
    otherSheets,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isModalOpen,
    setIsModalOpen,
    isSaving,
    loading,
    error,
    isOffline,
    isBackgroundSyncing,
    isSyncingCloud,
    latencyMs,
    connectionStatus,
    healthErrorMessage,
    offlineQueue,
    auditLog,
    failedMutations,
    failedCount,
    lastCachedAt,
    testConnectionHealth,
    syncQueue,
    removeMutation,
    discardMutation,
    discardAllFailedMutations,
    retryMutation,
    retryAllFailedMutations,
    forkMutationAsAppend,
    clearQueue,
    clearAuditLog,
    handleSyncOfflineQueue,
    showToast,
    selectedProduct,
    setSelectedProduct,
    selectedRowIds,
    setSelectedRowIds,
    handleSelectRow,
    handleSelectGroupRows,
    handleRowClick,
    isInlineEditMode,
    setIsInlineEditMode,
    tableDensity,
    setTableDensity,
    detailDrawerPosition,
    setDetailDrawerPosition,
    isSummaryView,
    handleToggleSummaryView,
    filterBarConfig,
    setFilterBarConfig,
    areFiltersVisible,
    setAreFiltersVisible,
    isWorkerProcessing,
    isRelationalActive,
    hiddenColumns,
    allManageableColumns,
    toggleVisibility,
    moveColumn,
    showAllColumns,
    resetColumnOrder,
    handleColumnDrop,
    hasCustomColWidths,
    handleResetColWidths,
    handleToggleStickyColumns,
    tableContainerRef,
    getColWidth,
    handleStartResize,
    handleAutoFitColumn,
    resizingCol,
    draggedCol,
    setDraggedCol,
    dragOverCol,
    setDragOverCol,
    virtualRows,
    paginatedDisplayRows,
    paddingTop,
    paddingBottom,
    toggleGroupCollapse,
    measureElement,
    expandAllGroups,
    collapseAllGroups,
    collapsedGroups,
    groupedItems,
    handleCloseModal,
    stableBatchFormUpdate,
    bulkActionCtx,
    sheetConfig,
    handleOpenQuickTraspaso,
    handleOpenWhatsApp,
    handleOpenEmail,
  ]);

  const dashboardContextValue: DashboardContextType = useMemo(
    () => ({ ...dataContextValue, ...filterContextValue, ...uiContextValue }),
    [dataContextValue, filterContextValue, uiContextValue]
  );

  return (
    <DashboardProvider
      value={dashboardContextValue}
      dataValue={dataContextValue}
      filterValue={filterContextValue}
      uiValue={uiContextValue}
    >
    <div className="flex h-full overflow-hidden bg-[var(--app-canvas)] text-[var(--app-ink)] print:hidden">
      
      {/* DESKTOP SIDEBAR NAVIGATION */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      {/* MOBILE SIDEBAR DRAWER */}
      <DashboardMobileDrawer />

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        
        {/* MACRO SEARCH NAV (Always top, sticky) */}
        {!isSettingsRoute && (
          <DashboardTopNav />
        )}

        {/* CONTEXTUAL PAGE HEADER (Unified Command & Slices Toolbar — Desktop + Mobile Parity) */}
        {!isSettingsRoute && (
          <div className="flex flex-col shrink-0">
            <DashboardPageHeader />
          </div>
        )}

        {/* ORTHOGONAL FILTERS PANEL (Collapsible — Desktop + Mobile Parity) */}
        {!isSettingsRoute && (
          <div className="flex flex-col shrink-0">
            <DashboardFilterPanels />
          </div>
        )}

        {/* Content Body & Active View Routing (Modularized - Ponytail Protocol) */}
        {loading && !metadata ? (
          <div className="flex-1 p-6 flex flex-col justify-center">
            <SkeletonLoader type="card" count={3} />
          </div>
        ) : (
          <DashboardViewRouter
            configStorageMode={configStorageMode}
            hasCloudConfigSheet={hasCloudConfigSheet}
            cloudConfigSheetName={cloudConfigSheetName}
            syncSuccessMessage={syncSuccessMessage}
            isSyncingCloud={isSyncingCloud}
            isSchemaLoading={isSchemaLoading}
            setIsSchemaLoading={setIsSchemaLoading}
            handlePushPropertiesConfig={handlePushPropertiesConfig}
            handlePushCloudConfig={handlePushCloudConfig}
          />
        )}

        {/* FLOATING ACTION BAR (BULK ACTIONS) */}
        <FloatingBulkActionBar />

        {/* MOBILE ONLY FABs (Floating Action Buttons) */}
        {!isSettingsRoute && <DashboardMobileFABs />}

        {/* MOBILE BOTTOM NAVIGATION (Thumb-zone, flex flow — zero overlap) */}
        {!isSettingsRoute && (
          <MobileBottomNav />
        )}
      </div>

      {/* WORKSPACE SIDE DRAWER */}
      <ViewConfigControlDrawer />

      {/* CENTRALIZED DASHBOARD MODALS AND DRAWERS (Consumes state from DashboardContext & isolated DashboardFormContext) */}
      <DashboardFormProvider value={formContextValue}>
        <DashboardModalsManager />
      </DashboardFormProvider>
    </div>

    {/* HIDDEN UNLESS PRINTING: TICKET PRINT VIEW */}
    <TicketPrintView 
      items={itemsToPrintList ?? []} 
      headers={headers} 
      config={globalTicketConfig[activeView] || sheetConfig.ticketPrintConfig?.[activeView] || {}} 
      activeView={activeView}
      mode={ticketPrintMode}
      capabilities={tableCapabilities}
      customAliases={sheetConfig.customAliases}
    />
    </DashboardProvider>
  );
};
