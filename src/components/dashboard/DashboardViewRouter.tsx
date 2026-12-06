import React, { lazy, Suspense, useCallback } from 'react';
import { AlertCircle, Package } from 'lucide-react';
import { DashboardTableContainer } from './DashboardTableContainer';
import { ItemDetailDrawer } from '../drawers/ItemDetailDrawer';
import { LazyFallback } from '../common/LazyFallback';
import { useDashboard } from '../../context/DashboardContext';
import { useModalsActions } from '../../context/ModalsContext';
import { useConfirm } from '../common/ConfirmDialog';
import { isActionEnabledForTable } from '../../utils/bulkActionsRegistry';
import { getStoredFormatRules } from '../../utils/formatRulesEngine';
import { findColumnBySemantic } from '../../utils/columnAliases';
import { getItemStatus } from '../../utils/dateCalculations';
import { InventoryItem } from '../../types';

const SchemaEditorView = lazy(() => import('../views/SchemaEditorView').then(m => ({ default: m.SchemaEditorView })));
const OperationalCalendarView = lazy(() => import('../views/OperationalCalendarView').then(m => ({ default: m.OperationalCalendarView })));
const AnalyticsDashboard = lazy(() => import('../views/AnalyticsDashboard').then(m => ({ default: m.AnalyticsDashboard })));
const StockCountTerminal = lazy(() => import('../views/StockCountTerminal').then(m => ({ default: m.StockCountTerminal })));

export interface DashboardViewRouterProps {
  configStorageMode: any;
  hasCloudConfigSheet: boolean;
  cloudConfigSheetName: string;
  syncSuccessMessage: string | null;
  isSyncingCloud: boolean;
  isSchemaLoading: boolean;
  setIsSchemaLoading: React.Dispatch<React.SetStateAction<boolean>>;
  handlePushPropertiesConfig: () => Promise<void>;
  handlePushCloudConfig: () => Promise<void>;
}

export const DashboardViewRouter: React.FC<DashboardViewRouterProps> = ({
  configStorageMode,
  hasCloudConfigSheet,
  cloudConfigSheetName,
  syncSuccessMessage,
  isSyncingCloud,
  isSchemaLoading,
  setIsSchemaLoading,
  handlePushPropertiesConfig,
  handlePushCloudConfig
}) => {
  const dashboard = useDashboard();
  const modalsActions = useModalsActions();

  const activeView = dashboard.activeView;
  const error = dashboard.error;
  const filteredItems = dashboard.filteredItems ?? [];
  const items = dashboard.items ?? [];
  const headers = dashboard.headers ?? [];
  const setHeaders = (dashboard as any).setHeaders ?? (() => {});
  const activeSheet = dashboard.activeSheet;
  const setActiveSheet = (dashboard as any).setActiveSheet ?? (() => {});
  const loading = dashboard.loading;
  const metadata = dashboard.metadata;
  const sheetConfig = dashboard.sheetConfig;
  const saveConfig = dashboard.saveConfig;
  const setSelectedProduct = dashboard.setSelectedProduct;
  const selectedProduct = dashboard.selectedProduct;
  const handleOpenModal = dashboard.handleOpenModal;
  const handleOpenCopyModal = dashboard.handleOpenCopyModal;
  const handleDelete = dashboard.handleDelete;
  const handlePrintTicket = dashboard.handlePrintTicket;
  const allMainItems = dashboard.allMainItems ?? [];
  const detailDrawerPosition = dashboard.detailDrawerPosition || 'right';
  const setDetailDrawerPosition = dashboard.setDetailDrawerPosition;
  const policies = dashboard.policies ?? [];
  const products = dashboard.products ?? [];
  const bulkActionCtx = dashboard.bulkActionCtx;

  const setIsScriptModalOpen = modalsActions.setIsScriptModalOpen;
  const setIsConfigOpen = modalsActions.setIsConfigOpen;
  const confirm = useConfirm();
  const handleInlineSave = dashboard.handleInlineSave;
  const setSheetConfig = dashboard.setSheetConfig;
  const showToast = dashboard.showToast;
  const setActiveView = dashboard.setActiveView;
  const handleSyncRowsToVencimientos = dashboard.handleSyncRowsToVencimientos;

  const handleSyncTasksCloud = useCallback(
    (
      nextTasks: NonNullable<typeof sheetConfig>['operationalTasks'],
      nextCompleted: NonNullable<typeof sheetConfig>['operationalTasksCompletedDates']
    ) => {
      if (!sheetConfig || !saveConfig) return;
      const updated = {
        ...sheetConfig,
        operationalTasks: nextTasks,
        operationalTasksCompletedDates: nextCompleted,
        updatedAt: new Date().toISOString()
      };
      setSheetConfig?.(updated);
      saveConfig(updated);
    },
    [sheetConfig, setSheetConfig, saveConfig]
  );

  const handleDraftCanje = useCallback(
    (prod: InventoryItem) => {
      const customAliases = sheetConfig?.customAliases;
      const provCol = findColumnBySemantic(headers, 'proveedor', customAliases);
      const provVal = provCol ? String(prod[provCol] || '').trim().toLowerCase() : '';
      const source = items.length > 0 ? items : allMainItems;

      const matchingProviderCanje = provVal
        ? source.filter((it: InventoryItem) => {
            const p = provCol ? String(it[provCol] || '').trim().toLowerCase() : '';
            if (p !== provVal) return false;
            const st = getItemStatus(it, headers);
            return st.actionType === 'CANJE_PROVEEDOR' && (st.code === 'EXPIRED' || st.code === 'RETIRE_NOW' || st.code === 'DRAINAGE_PM' || st.code === 'UPCOMING');
          })
        : [];

      const draftItems = matchingProviderCanje.length > 0 ? matchingProviderCanje : [prod];
      modalsActions.openSupplierCanjeDraft(draftItems);
    },
    [headers, items, allMainItems, sheetConfig?.customAliases, modalsActions]
  );

  const handleRegisterMerma = useCallback(
    async (prod: InventoryItem) => {
      const customAliases = sheetConfig?.customAliases;
      const skuCol = findColumnBySemantic(headers, 'sku', customAliases);
      const descCol = findColumnBySemantic(headers, 'descripcion', customAliases);
      const qtyCol = findColumnBySemantic(headers, 'cantidad', customAliases);
      const estadoCol = headers.find(h => /^(estado|status|situacion)$/i.test(h.trim()));

      const sku = skuCol ? String(prod[skuCol] || '').trim() : '';
      const desc = descCol ? String(prod[descCol] || '').trim() : '';

      const confirmed = await confirm({
        title: 'Registrar Merma Directa',
        message: `¿Confirmas dar de baja como Merma Directa${sku ? ` el SKU ${sku}` : ' este producto'}${desc ? ` (${desc})` : ''}? Se ajustará la cantidad vigente a 0 conservando la trazabilidad en Google Sheets.`,
        confirmLabel: 'Registrar Merma',
        variant: 'danger'
      });
      if (!confirmed) return;

      if (handleInlineSave && qtyCol) {
        const preparedItem = estadoCol ? { ...prod, [estadoCol]: 'MERMA REGISTRADA' } : prod;
        await handleInlineSave(preparedItem, qtyCol, '0');
        setSelectedProduct?.({ ...preparedItem, [qtyCol]: '0' });
        showToast?.('Merma Directa registrada y encolada para sincronización', 'success', 'Cierre Operativo');
      } else if (handleInlineSave && estadoCol) {
        await handleInlineSave(prod, estadoCol, 'MERMA REGISTRADA');
        setSelectedProduct?.({ ...prod, [estadoCol]: 'MERMA REGISTRADA' });
        showToast?.('Estado actualizado a Merma Registrada', 'success', 'Cierre Operativo');
      } else {
        handleOpenModal?.(undefined, sku, 'MERMAS');
      }
    },
    [headers, sheetConfig?.customAliases, confirm, handleInlineSave, setSelectedProduct, showToast, handleOpenModal]
  );

  const handleOpenDrainageReport = useCallback(() => {
    modalsActions.setIsPmReportOpen(true);
  }, [modalsActions]);

  const currentNavIndex = selectedProduct && filteredItems.length > 0
    ? filteredItems.findIndex((item: InventoryItem) => (item._entityKey && selectedProduct._entityKey && item._entityKey === selectedProduct._entityKey) || item._rowIndex === selectedProduct._rowIndex)
    : -1;

  const handleNavigatePrev = currentNavIndex > 0
    ? () => setSelectedProduct?.(filteredItems[currentNavIndex - 1])
    : undefined;

  const handleNavigateNext = currentNavIndex >= 0 && currentNavIndex < filteredItems.length - 1
    ? () => setSelectedProduct?.(filteredItems[currentNavIndex + 1])
    : undefined;

  return (
    <div className={`flex-1 min-h-0 flex flex-col ${activeView === 'conteo' ? 'p-0 overflow-hidden' : `p-2 md:p-6 ${activeView === 'main' ? 'overflow-hidden' : 'overflow-y-auto'}`}`}>
      {error && activeView !== 'conteo' && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 border border-red-100">
          <div className="flex items-center">
            <AlertCircle className="h-5 w-5 text-red-500" />
            <div className="ml-3 text-sm font-medium text-red-700">{error}</div>
          </div>
        </div>
      )}

      {activeView === 'conteo' ? (
        <Suspense fallback={<LazyFallback message="Cargando módulo de conteo..." />}>
          <StockCountTerminal
            sheetItems={items}
            headers={headers}
            masterProducts={products}
            activeSheetTitle={activeSheet?.title || 'VENCIMIENTOS'}
            onSyncRowsToVencimientos={handleSyncRowsToVencimientos ?? (async () => {})}
            showToast={showToast ?? (() => {})}
            onClose={() => setActiveView?.('main')}
          />
        </Suspense>
      ) : activeView === 'schema' ? (
        <Suspense fallback={<LazyFallback message="Cargando editor de esquema..." />}>
          <SchemaEditorView
            configStorageMode={configStorageMode}
            hasCloudConfigSheet={hasCloudConfigSheet}
            cloudConfigSheetName={cloudConfigSheetName}
            syncSuccessMessage={syncSuccessMessage}
            isSyncingCloud={isSyncingCloud}
            metadata={metadata}
            activeSheet={activeSheet}
            setActiveSheet={setActiveSheet}
            headers={headers}
            setHeaders={setHeaders}
            isSchemaLoading={isSchemaLoading}
            setIsSchemaLoading={setIsSchemaLoading}
            sheetConfig={sheetConfig}
            saveConfig={saveConfig}
            setIsScriptModalOpen={setIsScriptModalOpen}
            handlePushPropertiesConfig={handlePushPropertiesConfig}
            handlePushCloudConfig={handlePushCloudConfig}
            activeView={activeView}
            products={products}
            policies={policies}
            sampleItems={items}
          />
        </Suspense>
      ) : activeView === 'analytics' ? (
        <Suspense fallback={<LazyFallback />}>
          <AnalyticsDashboard items={filteredItems} headers={headers} />
        </Suspense>
      ) : activeView === 'calendar' ? (
        <Suspense fallback={<LazyFallback message="Cargando calendario operativo..." />}>
          <OperationalCalendarView
            items={filteredItems.length > 0 ? filteredItems : items}
            headers={headers}
            onSelectItem={(item) => setSelectedProduct?.(item)}
            cloudTasks={sheetConfig?.operationalTasks}
            cloudCompletedDates={sheetConfig?.operationalTasksCompletedDates}
            onSyncCloud={handleSyncTasksCloud}
          />
        </Suspense>
      ) : !activeSheet && !loading ? (
        <div className="h-full w-full flex items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-slate-50 dark:bg-slate-900/60">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl shadow-sm flex items-center justify-center mx-auto mb-4">
              <Package className="w-8 h-8 text-slate-300 dark:text-slate-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200">Módulo sin asignar</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm">Aún no has seleccionado qué pestaña de tu Google Sheet cumplirá esta función.</p>
            <button onClick={() => setIsConfigOpen(true)} className="mt-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm px-6 py-2.5 rounded-xl shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-all">
              Abrir Configuración
            </button>
          </div>
        </div>
      ) : (
        <div className={`flex-1 flex ${detailDrawerPosition === 'bottom' && selectedProduct ? 'flex-col' : 'flex-row'} gap-3 lg:gap-4 min-h-0 overflow-hidden relative h-full`}>
          <div className="flex-1 min-w-0 h-full [contain:layout_style]">
            <DashboardTableContainer />
          </div>
          {detailDrawerPosition !== 'inline' && (
            <ItemDetailDrawer
              product={selectedProduct ?? null}
              position={detailDrawerPosition}
              onChangePosition={setDetailDrawerPosition}
              onClose={() => setSelectedProduct?.(null)}
              onEdit={(prod) => {
                setSelectedProduct?.(null);
                handleOpenModal?.(prod);
              }}
              onCopy={(bulkActionCtx && isActionEnabledForTable('copy_edit', bulkActionCtx, sheetConfig)) ? (prod) => {
                setSelectedProduct?.(null);
                handleOpenCopyModal?.(prod);
              } : undefined}
              onDeleteRow={(bulkActionCtx && isActionEnabledForTable('delete', bulkActionCtx, sheetConfig)) ? handleDelete : undefined}
              onPrintBarcode={(bulkActionCtx && isActionEnabledForTable('barcode_ticket', bulkActionCtx, sheetConfig)) ? (prod) => handlePrintTicket?.([prod], 'barcode') : undefined}
              onPrintBluetooth={(prod) => modalsActions.openBluetoothPrinter([prod])}
              onNewEventForProduct={(sku, category) => {
                handleOpenModal?.(undefined, sku, category);
              }}
              onNavigatePrev={handleNavigatePrev}
              onNavigateNext={handleNavigateNext}
              currentIndex={currentNavIndex >= 0 ? currentNavIndex + 1 : undefined}
              totalCount={filteredItems.length}
              allMainItems={allMainItems}
              policies={policies}
              products={products}
              customAliases={sheetConfig.customAliases}
              formatRules={getStoredFormatRules(sheetConfig.formatRules)}
              onOpenParentChildInspector={(entityType, entityValue) => {
                modalsActions.openRelationalMenu?.(entityType, entityValue);
              }}
              onSelectRelatedItem={(item) => setSelectedProduct?.(item)}
              onDraftCanje={handleDraftCanje}
              onRegisterMerma={handleRegisterMerma}
              onOpenDrainageReport={handleOpenDrainageReport}
            />
          )}
        </div>
      )}
    </div>
  );
};
