import React, { lazy, Suspense, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, Package } from 'lucide-react';
import { DashboardTableContainer } from './DashboardTableContainer';
import { ItemDetailDrawer } from '../drawers/ItemDetailDrawer';
import { ItemDetailMobile } from '../drawers/itemDetail/ItemDetailMobile';
import { LazyFallback } from '../common/LazyFallback';
import { AjustesView } from '../views/AjustesView';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { useConfirm } from '../common/ConfirmDialog';
import { isActionEnabledForTable } from '../../utils/bulkActionsRegistry';
import { getStoredFormatRules } from '../../utils/formatRulesEngine';
import { findColumnBySemantic } from '../../utils/columnAliases';
import { getItemStatus } from '../../utils/dateCalculations';
import { InventoryItem } from '../../types';
import { useIsMobile } from '../../hooks/useIsMobile';
import type { ConfigStorageMode } from '../../hooks/useCloudConfigSync';

const SchemaEditorView = lazy(() => import('../views/SchemaEditorView').then(m => ({ default: m.SchemaEditorView })));
const OperationalCalendarView = lazy(() => import('../views/OperationalCalendarView').then(m => ({ default: m.OperationalCalendarView })));
const AnalyticsDashboard = lazy(() => import('../views/AnalyticsDashboard').then(m => ({ default: m.AnalyticsDashboard })));

export interface DashboardViewRouterProps {
  configStorageMode: ConfigStorageMode;
  hasCloudConfigSheet: boolean;
  cloudConfigSheetName: string;
  syncSuccessMessage: string | null;
  isSyncingCloud: boolean;
  isSchemaLoading: boolean;
  setIsSchemaLoading: React.Dispatch<React.SetStateAction<boolean>>;

  // Detecta móvil para usar la vista dedicada de detalle
  isMobile?: boolean;
  handlePushPropertiesConfig: () => Promise<void>;
  handlePushCloudConfig: () => Promise<void>;
}

export const DashboardViewRouter: React.FC<DashboardViewRouterProps> = ({
  isMobile: isMobileProp,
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
  const detectedIsMobile = useIsMobile();
  const isMobile = isMobileProp ?? detectedIsMobile;
  const data = useDashboardData();
  const ui = useDashboardUI();
  const modalsActions = useModalsActions();
  const location = useLocation();

  const activeView = ui.activeView;
  const error = ui.error;
  const filteredItems = data.filteredItems ?? [];
  const items = useMemo(() => data.items ?? [], [data.items]);
  const headers = useMemo(() => data.headers ?? [], [data.headers]);
  const setHeaders = data.setHeaders;
  const activeSheet = data.activeSheet;
  const setActiveSheet = data.setActiveSheet;
  const loading = ui.loading;
  const metadata = data.metadata;
  const sheetConfig = data.sheetConfig;
  const saveConfig = data.saveConfig;
  const setSelectedProduct = ui.setSelectedProduct;
  const selectedProduct = ui.selectedProduct;
  const handleOpenModal = data.handleOpenModal;
  const handleOpenCopyModal = data.handleOpenCopyModal;
  const handleDelete = data.handleDelete;
  const handlePrintTicket = data.handlePrintTicket;
  const allMainItems = useMemo(() => data.allMainItems ?? [], [data.allMainItems]);
  const detailDrawerPosition = ui.detailDrawerPosition || 'right';
  const setDetailDrawerPosition = ui.setDetailDrawerPosition;
  const policies = data.policies ?? [];
  const products = data.products ?? [];
  const bulkActionCtx = data.bulkActionCtx;

  const setIsScriptModalOpen = modalsActions.setIsScriptModalOpen;
  const setIsConfigOpen = modalsActions.setIsConfigOpen;
  const confirm = useConfirm();
  const handleInlineSave = data.handleInlineSave;
  const setSheetConfig = data.setSheetConfig;
  const showToast = ui.showToast;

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

  if (location.pathname === '/ajustes') {
    return <AjustesView />;
  }

  const DetailComponent = isMobile ? ItemDetailMobile : ItemDetailDrawer;

  return (
    <div className={`flex-1 min-h-0 flex flex-col p-3 md:p-4 ${activeView === 'main' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
      {error && (
        <div className="mb-6 rounded-xl bg-red-50 p-4 border border-red-100">
          <div className="flex items-center">
            <AlertCircle className="h-5 w-5 text-red-500" />
            <div className="ml-3 text-sm font-medium text-red-700">{error}</div>
          </div>
        </div>
      )}

      {activeView === 'schema' ? (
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
            sampleItems={allMainItems.length > 0 ? allMainItems : items}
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
      ) : !activeSheet && !loading && items.length === 0 && filteredItems.length === 0 ? (
        <div className="flex h-full w-full items-start justify-center pt-10 md:pt-16">
          <div className="w-full max-w-md rounded-2xl border border-dashed border-[var(--app-border-strong)] bg-[var(--app-surface)] px-6 py-10 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--app-contrast-well)] border border-[var(--app-border)]">
              <Package className="h-6 w-6 text-[var(--app-ink-muted)]" />
            </div>
            <h3 className="text-base font-bold text-[var(--app-ink)]">Aún no hay una hoja asignada</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--app-ink-muted)]">Elige la pestaña de tu Google Sheet que contiene los vencimientos para empezar a trabajar.</p>
            <button onClick={() => setIsConfigOpen(true)} className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700">
              Abrir Configuración
            </button>
          </div>
        </div>
      ) : (
        <div className={`flex-1 flex ${detailDrawerPosition === 'bottom' && selectedProduct ? 'flex-col' : 'flex-row'} gap-3 lg:gap-4 min-h-0 overflow-hidden relative h-full`}>
          <div className="flex-1 min-w-0 h-full [contain:layout_style] rounded-xl border border-[var(--app-border-strong)] shadow-sm overflow-hidden">
            <DashboardTableContainer />
          </div>
          {detailDrawerPosition !== 'inline' && (
            <DetailComponent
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