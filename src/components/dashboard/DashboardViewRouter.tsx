import React, { lazy, Suspense, useCallback, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CalendarDays, Columns3, Database, FileSpreadsheet, FileText, Layers, Package, PieChart, Printer, Settings2 } from 'lucide-react';
import { isModuleEnabled } from '../../utils/modulesRegistry';
import { DashboardTableContainer } from './DashboardTableContainer';
import { ItemDetailDrawer } from '../drawers/ItemDetailDrawer';
import { ItemDetailMobile } from '../drawers/itemDetail/ItemDetailMobile';
import { MobileCountView } from './MobileCountView';
import { LazyFallback } from '../common/LazyFallback';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { useConfirm } from '../common/ConfirmDialog';
import { isActionEnabledForTable } from '../../utils/bulkActionsRegistry';
import { getStoredFormatRules } from '../../utils/formatRulesEngine';
import { findColumnBySemantic } from '../../utils/columnAliases';
import { getItemStatus } from '../../utils/dateCalculations';
import { InventoryItem } from '../../types';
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
  isMobile = typeof window !== 'undefined' && window.innerWidth < 640,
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
  const data = useDashboardData();
  const ui = useDashboardUI();
  const modalsActions = useModalsActions();
  const location = useLocation();
  const navigate = useNavigate();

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
    const moduleLinks = [
      { view: 'events', label: 'Incidencias', icon: FileSpreadsheet },
      { view: 'products', label: 'Catálogo', icon: Database },
      { view: 'policies', label: 'Políticas', icon: FileText },
      { view: 'calendar', label: 'Agenda', icon: CalendarDays },
      { view: 'analytics', label: 'Analítica', icon: PieChart },
    ].filter((mod) => isModuleEnabled(mod.view, sheetConfig?.enabledModules ?? {}));

    const settingsCards = [
      {
        icon: Settings2,
        title: 'Configuración general',
        description: 'Conexión, hojas, módulos y preferencias.',
        onClick: () => modalsActions.setIsConfigOpen(true),
      },
      {
        icon: Columns3,
        title: 'Columnas y vista',
        description: 'Elige qué columnas aparecen en la tabla. SKU y Descripción siempre visibles.',
        onClick: () => modalsActions.setIsColumnManagerOpen(true),
      },
      {
        icon: Printer,
        title: 'Tickets de impresión',
        description: 'Ancho de papel, rollos y formato térmico.',
        onClick: () => modalsActions.setIsTicketConfigOpen(true),
      },
      {
        icon: Layers,
        title: 'Vistas y filtros',
        description: 'Personaliza slices, horizonte de meses y chips rápidos.',
        onClick: () => modalsActions.setIsSliceManagerOpen(true),
      },
    ];

    return (
      <div className="flex-1 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950 md:p-8">
        <div className="mx-auto max-w-3xl">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400">
            <ArrowLeft size={14} /> Volver a Vencimientos
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-slate-100">Ajustes</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Configura solo lo necesario para trabajar con tus vencimientos.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {settingsCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={card.onClick}
                  className="group rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-5 text-left shadow-md transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:shadow-sm dark:hover:border-blue-500"
                >
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition group-hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-400">
                    <Icon size={20} />
                  </span>
                  <strong className="block text-sm text-slate-900 dark:text-slate-100">{card.title}</strong>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">{card.description}</span>
                </button>
              );
            })}
          </div>

          <h2 className="mt-8 text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">Módulos</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Acceso directo a las demás vistas de tu planilla.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {moduleLinks.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.view}
                  type="button"
                  onClick={() => { ui.setActiveView?.(mod.view); navigate('/'); }}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500"
                >
                  <Icon size={18} className="text-blue-600 dark:text-blue-400" />
                  <span>{mod.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const DetailComponent = isMobile ? ItemDetailMobile : ItemDetailDrawer;

  return (
    <div className={`flex-1 min-h-0 flex flex-col ${activeView === 'conteo' ? 'p-0 overflow-hidden' : `p-3 md:p-4 ${activeView === 'main' ? 'overflow-hidden' : 'overflow-y-auto'}`}`}>
      {error && activeView !== 'conteo' && (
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
      ) : !activeSheet && !loading && items.length === 0 && filteredItems.length === 0 ? (
        <div className="flex h-full w-full items-start justify-center pt-10 md:pt-16">
          <div className="w-full max-w-md rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800">
              <Package className="h-6 w-6 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">Aún no hay una hoja asignada</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">Elige la pestaña de tu Google Sheet que contiene los vencimientos para empezar a trabajar.</p>
            <button onClick={() => setIsConfigOpen(true)} className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700">
              Abrir Configuración
            </button>
          </div>
        </div>
      ) : activeView === 'conteo' ? (
        <MobileCountView
          sheetTitle={activeSheet?.title || 'Vencimientos'}
          onClose={() => ui.setActiveView?.('main')}
        />
      ) : (
        <div className={`flex-1 flex ${detailDrawerPosition === 'bottom' && selectedProduct ? 'flex-col' : 'flex-row'} gap-3 lg:gap-4 min-h-0 overflow-hidden relative h-full`}>
          <div className="flex-1 min-w-0 h-full [contain:layout_style]">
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