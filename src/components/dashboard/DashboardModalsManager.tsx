import React, { lazy, Suspense } from 'react';
import { EventCategory } from '../../types';
import { LazyFallback } from '../common/LazyFallback';
import { ScopedErrorBoundary } from '../common/ScopedErrorBoundary';
import { ConnectionHealthStatus } from '../../hooks/useOfflineSync';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardFilter } from '../../context/DashboardFilterProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useDashboardForm } from '../../context/DashboardFormContext';
import { useModalsActions, useModalsState } from '../../context/ModalsContext';
import { getStoredFormatRules } from '../../utils/formatRulesEngine';
import { formatGs1Summary } from '../../utils/gs1Parser';

const PmReportModal = lazy(() => import('../modals/PmReportModal').then(m => ({ default: m.PmReportModal })));
const ScriptCodeModal = lazy(() => import('../modals/ScriptCodeModal').then(m => ({ default: m.ScriptCodeModal })));
const ItemFormModal = lazy(() => import('../modals/ItemFormModal').then(m => ({ default: m.ItemFormModal })));
const GlobalConfigModal = lazy(() => import('../modals/GlobalConfigModal').then(m => ({ default: m.GlobalConfigModal })));
const BarcodeScannerModal = lazy(() => import('../modals/BarcodeScannerModal').then(m => ({ default: m.BarcodeScannerModal })));
const BulkEditModal = lazy(() => import('../modals/BulkEditModal').then(m => ({ default: m.BulkEditModal })));
const GmailDraftModal = lazy(() => import('../modals/GmailDraftModal').then(m => ({ default: m.GmailDraftModal })));
const WhatsAppModal = lazy(() => import('../modals/WhatsAppModal').then(m => ({ default: m.WhatsAppModal })));
const ColumnManagerModal = lazy(() => import('../modals/ColumnManagerModal').then(m => ({ default: m.ColumnManagerModal })));
const QuickTransferModal = lazy(() => import('../modals/QuickTransferModal').then(m => ({ default: m.QuickTransferModal })));
const TicketConfigModal = lazy(() => import('../modals/TicketConfigModal').then(m => ({ default: m.TicketConfigModal })));
const UniversalImportModal = lazy(() => import('../modals/UniversalImportModal').then(m => ({ default: m.UniversalImportModal })));
const SliceManagerModal = lazy(() => import('../modals/SliceManagerModal').then(m => ({ default: m.SliceManagerModal })));
const SliceEditorModal = lazy(() => import('../modals/SliceEditorModal').then(m => ({ default: m.SliceEditorModal })));
const SyncAuditModal = lazy(() => import('../modals/SyncAuditModal').then(m => ({ default: m.SyncAuditModal })));
const CrossTableRelationalMenu = lazy(() => import('../views/CrossTableRelationalMenu').then(m => ({ default: m.CrossTableRelationalMenu })));
const BluetoothPrinterModal = lazy(() => import('../modals/BluetoothPrinterModal').then(m => ({ default: m.BluetoothPrinterModal })));
const FormatRulesManagerModal = lazy(() => import('../modals/FormatRulesManagerModal').then(m => ({ default: m.FormatRulesManagerModal })));
const CommandPaletteModal = lazy(() => import('../modals/CommandPaletteModal').then(m => ({ default: m.CommandPaletteModal })));
const AutomationStudioModal = lazy(() => import('../modals/AutomationStudioModal').then(m => ({ default: m.AutomationStudioModal })));

export const DashboardModalsManager: React.FC = () => {
  const data = useDashboardData();
  const filter = useDashboardFilter();
  const ui = useDashboardUI();
  const {
    handleOpenModal,
    items = [],
    allMainItems = [],
    policies = [],
    products = [],
    sheetConfig,
    setSheetConfig,
    saveConfig = () => {},
    drainageReportItems = [],
    activeSheet = null,
    headers = [],
    tableCapabilities,
    metadata = null,
    fetchData = async () => {},
    handleApplyBulkEdit = async () => {},
    filteredItems = [],
    visibleHeaders = [],
    handleSaveQuickTraspaso = async () => {},
    globalTicketConfig = {},
    handleSaveTicketConfig = () => {},
    handleUniversalImportConfirmed = async () => {},
  } = data;

  const {
    setSearchTerm = () => {},
    currentTableSlices = [],
    deletedTableSlices = [],
    sliceCounts = {},
    activeSliceId = null,
    hiddenSliceIds = [],
    deletedSliceIds = [],
    handleSelectSlice = () => {},
    handleDeleteSlice = () => {},
    handleRestoreSlice,
    handleResetDefaultSlices,
    handleToggleSliceVisibility = () => {},
    handleSetBulkVisibility = () => {},
    currentFilters = {},
    sortConfig = { column: null, direction: 'asc' },
    groupByColumn,
    groupByDirection = 'asc',
    handleSaveSlice = () => {},
  } = filter;

  const {
    isModalOpen = false,
    handleCloseModal = () => {},
    activeView = 'main',
    isSaving = false,
    selectedRowIds = [],
    allManageableColumns = [],
    toggleVisibility = () => {},
    moveColumn = () => {},
    showAllColumns = () => {},
    resetColumnOrder = () => {},
    handleColumnDrop = () => {},
    showToast = () => {},
    offlineQueue = [],
    auditLog = [],
    isOffline = false,
    isSyncing = false,
    latencyMs = null,
    connectionStatus = 'connected',
    healthErrorMessage = null,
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
  } = ui;

  const {
    editingItem = null,
    setEditingItem = () => {},
    formData = {},
    formErrors = {},
    selectedEventCategory = 'TRANSPORTE' as EventCategory,
    handleSelectEventCategory = () => {},
    handleFormChange = () => {},
    handleSave = async () => null,
    handleBatchFormUpdate = () => {},
  } = useDashboardForm();

  // Estado y acciones de modales vienen del contexto dedicado (Fase 1.3), no del
  // value del dashboard: abrir un modal ya no re-renderiza el cuerpo del dashboard.
  const modalsState = useModalsState();
  const modalsActions = useModalsActions();
  const {
    isPmReportOpen, isScriptModalOpen, isConfigOpen, configInitialTab, isScannerOpen,
    isBulkEditOpen, isGmailModalOpen, gmailModalItems, gmailDraftPreset,
    isWhatsAppModalOpen, whatsAppModalItems, isColumnManagerOpen,
    isQuickTraspasoOpen, quickTraspasoItem, isTicketConfigOpen, isBulkImportOpen,
    isSyncAuditOpen, isAutomationModalOpen,
  } = modalsState;
  // Slices: UI pura, movida a ModalsContext en el segundo corte de Fase 1.3.
  const { isSliceManagerOpen, isSliceModalOpen, editingSliceModalItem } = modalsState;
  const {
    setIsPmReportOpen, setIsScriptModalOpen, setIsConfigOpen, setIsScannerOpen,
    setIsBulkEditOpen, setIsGmailModalOpen, setGmailModalItems,
    setIsWhatsAppModalOpen, setWhatsAppModalItems, setIsColumnManagerOpen,
    setIsQuickTraspasoOpen, setQuickTraspasoItem, setIsTicketConfigOpen,
    setIsBulkImportOpen, setIsSyncAuditOpen,
    setIsAutomationModalOpen,
  } = modalsActions;
  const { setIsSliceManagerOpen, setIsSliceModalOpen, setEditingSliceModalItem } = modalsActions;

  return (
    <>
      {/* 2. PM DRAINAGE REPORT MODAL */}
      {isPmReportOpen && (
        <ScopedErrorBoundary moduleName="Reporte PM / Drenaje" onReset={() => setIsPmReportOpen(false)}>
          <Suspense fallback={<LazyFallback />}>
            <PmReportModal
              isOpen={isPmReportOpen}
              onClose={() => setIsPmReportOpen(false)}
              drainageReportItems={selectedRowIds.length > 0 ? filteredItems.filter(i => new Set(selectedRowIds.map(Number)).has(Number(i._rowIndex))) : drainageReportItems}
            />
          </Suspense>
        </ScopedErrorBoundary>
      )}

      {/* 3. GOOGLE APPS SCRIPT CODE MODAL */}
      {isScriptModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <ScriptCodeModal
            isOpen={isScriptModalOpen}
            onClose={() => setIsScriptModalOpen(false)}
          />
        </Suspense>
      )}

      {/* 4. MAIN FORM MODAL */}
      {isModalOpen && (
        <ScopedErrorBoundary moduleName="Formulario de Registro" onReset={handleCloseModal}>
          <Suspense fallback={<LazyFallback />}>
            <ItemFormModal
              isOpen={isModalOpen}
              onClose={handleCloseModal}
              editingItem={editingItem}
              onSetEditingItem={setEditingItem}
              existingItems={items}
              activeSheet={activeSheet}
              canExpire={tableCapabilities?.has('vencimiento') ?? false}
              canLogEvents={tableCapabilities?.has('incidencia') ?? false}
              headers={headers}
              formData={formData}
              formErrors={formErrors}
              selectedEventCategory={selectedEventCategory}
              onSelectEventCategory={handleSelectEventCategory}
              onChange={handleFormChange}
              onSave={handleSave}
              onDeleteItem={data.handleDelete}
              isSaving={isSaving}
              sheetConfig={sheetConfig}
              onSaveConfig={saveConfig}
              products={products}
              onBatchUpdateFormData={handleBatchFormUpdate}
              policies={policies}
              offlineQueue={offlineQueue}
              isOffline={isOffline}
              onRetryMutation={retryMutation}
            />
          </Suspense>
        </ScopedErrorBoundary>
      )}

      {/* 5. GLOBAL CONFIG MODAL */}
      {isConfigOpen && (
        <ScopedErrorBoundary moduleName="Configuración Global" onReset={() => setIsConfigOpen(false)}>
          <Suspense fallback={<LazyFallback />}>
            <GlobalConfigModal
              isOpen={isConfigOpen}
              onClose={() => setIsConfigOpen(false)}
              sheetConfig={sheetConfig}
              setSheetConfig={setSheetConfig}
              saveConfig={saveConfig}
              metadata={metadata}
              fetchData={fetchData}
              activeView={activeView}
              activeSheetTitle={activeSheet?.title || activeView}
              headers={headers}
              initialTab={configInitialTab}
            />
          </Suspense>
        </ScopedErrorBoundary>
      )}

      {/* BARCODE SCANNER MODAL */}
      {isScannerOpen && (
        <Suspense fallback={<LazyFallback />}>
          <BarcodeScannerModal
            isOpen={isScannerOpen}
            onClose={() => setIsScannerOpen(false)}
            onScanSuccess={(code) => setSearchTerm(code)}
            onGs1Scan={(parsed) => {
              if (parsed.isGs1) {
                showToast(formatGs1Summary(parsed), 'info', 'GS1 DataMatrix detectado');
              }
            }}
          />
        </Suspense>
      )}

      {/* BULK EDIT MODAL */}
      {isBulkEditOpen && (
        <Suspense fallback={<LazyFallback />}>
          <BulkEditModal
            isOpen={isBulkEditOpen}
            onClose={() => setIsBulkEditOpen(false)}
            selectedCount={selectedRowIds.length}
            onApply={handleApplyBulkEdit}
            sheetConfig={sheetConfig}
            activeSheetTitle={activeSheet?.title}
            existingItems={items}
          />
        </Suspense>
      )}

      {/* GMAIL DRAFT MODAL */}
      {isGmailModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <GmailDraftModal
            isOpen={isGmailModalOpen}
            onClose={() => {
              setIsGmailModalOpen(false);
              setGmailModalItems([]);
            }}
            selectedItems={gmailModalItems.length > 0 ? gmailModalItems : (selectedRowIds.length > 0 ? filteredItems.filter(i => new Set(selectedRowIds.map(Number)).has(Number(i._rowIndex))) : filteredItems)}
            headers={visibleHeaders.length > 0 ? visibleHeaders : headers}
            customAliases={sheetConfig.customAliases}
            activeViewTitle={
              activeView === 'main' ? 'Vencimientos y Drenaje' :
              activeView === 'events' ? 'Incidencias FRC' :
              activeView === 'products' ? 'Productos' : 'Inventario'
            }
            allMainItems={allMainItems}
            products={products}
            policies={policies}
            draftPreset={gmailDraftPreset}
          />
        </Suspense>
      )}

      {/* WHATSAPP MODAL */}
      {isWhatsAppModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <WhatsAppModal
            isOpen={isWhatsAppModalOpen}
            onClose={() => {
              setIsWhatsAppModalOpen(false);
              setWhatsAppModalItems([]);
            }}
            selectedItems={whatsAppModalItems.length > 0 ? whatsAppModalItems : (selectedRowIds.length > 0 ? filteredItems.filter(i => new Set(selectedRowIds.map(Number)).has(Number(i._rowIndex))) : filteredItems)}
            headers={headers}
            customAliases={sheetConfig.customAliases}
          />
        </Suspense>
      )}

      {/* COLUMN MANAGER MODAL */}
      {isColumnManagerOpen && (
        <Suspense fallback={<LazyFallback />}>
          <ColumnManagerModal
            isOpen={isColumnManagerOpen}
            onClose={() => setIsColumnManagerOpen(false)}
            columns={allManageableColumns}
            toggleVisibility={toggleVisibility}
            moveColumn={moveColumn}
            showAllColumns={showAllColumns}
            resetColumnOrder={resetColumnOrder}
            handleColumnDrop={handleColumnDrop}
          />
        </Suspense>
      )}

      {/* QUICK TRANSFER MODAL */}
      {isQuickTraspasoOpen && (
        <Suspense fallback={<LazyFallback />}>
          <QuickTransferModal
            isOpen={isQuickTraspasoOpen}
            onClose={() => {
              setIsQuickTraspasoOpen(false);
              setQuickTraspasoItem(null);
            }}
            item={quickTraspasoItem}
            headers={headers}
            onSave={handleSaveQuickTraspaso}
          />
        </Suspense>
      )}
      
      {/* TICKET CONFIG MODAL */}
      {isTicketConfigOpen && (
        <Suspense fallback={<LazyFallback />}>
          <TicketConfigModal
            isOpen={isTicketConfigOpen}
            onClose={() => setIsTicketConfigOpen(false)}
            headers={headers}
            activeView={activeView}
            config={globalTicketConfig[activeView] || sheetConfig.ticketPrintConfig?.[activeView] || {}}
            onSave={handleSaveTicketConfig}
            sampleItems={selectedRowIds && selectedRowIds.length > 0 
              ? filteredItems.filter(i => new Set(selectedRowIds.map(Number)).has(Number(i._rowIndex))) 
              : filteredItems}
            capabilities={tableCapabilities}
            customAliases={sheetConfig.customAliases}
          />
        </Suspense>
      )}

      {/* UNIVERSAL IMPORT MODAL */}
      {isBulkImportOpen && (
        <ScopedErrorBoundary moduleName="Importador Universal" onReset={() => setIsBulkImportOpen(false)}>
          <Suspense fallback={<LazyFallback />}>
            <UniversalImportModal
              isOpen={isBulkImportOpen}
              onClose={() => setIsBulkImportOpen(false)}
              targetHeaders={headers}
              activeSheetTitle={activeSheet?.title || 'Hoja Activa'}
              existingItems={items}
              customAliases={sheetConfig.customAliases}
              products={products}
              policies={policies}
              onImportConfirmed={handleUniversalImportConfirmed}
            />
          </Suspense>
        </ScopedErrorBoundary>
      )}



      {/* SLICE MANAGER MODAL */}
      {isSliceManagerOpen && (
        <Suspense fallback={<LazyFallback />}>
          <SliceManagerModal
            isOpen={isSliceManagerOpen}
            onClose={() => setIsSliceManagerOpen(false)}
            tableKey={activeView}
            slices={currentTableSlices}
            deletedSlices={deletedTableSlices}
            sliceCounts={sliceCounts}
            activeSliceId={activeSliceId}
            hiddenSliceIds={hiddenSliceIds}
            deletedSliceIds={deletedSliceIds}
            onSelectSlice={handleSelectSlice}
            onEditSlice={(slice) => {
              setEditingSliceModalItem(slice);
              setIsSliceModalOpen(true);
            }}
            onCreateSlice={() => {
              setEditingSliceModalItem(null);
              setIsSliceModalOpen(true);
            }}
            onDeleteSlice={handleDeleteSlice}
            onRestoreSlice={handleRestoreSlice}
            onResetDefaultSlices={handleResetDefaultSlices}
            onToggleSliceVisibility={handleToggleSliceVisibility}
            onSetBulkVisibility={handleSetBulkVisibility}
            filterBarConfig={ui.filterBarConfig ?? {}}
            headers={data.allTableHeaders ?? headers}
            onSaveFilterBarConfig={(partial) => ui.setFilterBarConfig?.(partial)}
          />
        </Suspense>
      )}

      {/* SLICE EDITOR MODAL */}
      {isSliceModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <SliceEditorModal
            isOpen={isSliceModalOpen}
            onClose={() => {
              setIsSliceModalOpen(false);
              setEditingSliceModalItem(null);
            }}
            tableKey={activeView ?? 'main'}
            headers={data.allTableHeaders ?? headers ?? []}
            currentFilters={currentFilters ?? {}}
            currentSort={sortConfig ?? { column: null, direction: 'asc' }}
            currentGroupBy={groupByColumn ?? undefined}
            currentGroupByDirection={groupByDirection ?? 'asc'}
            currentVisibleHeaders={visibleHeaders ?? undefined}
            editingSlice={editingSliceModalItem}
            onSaveSlice={handleSaveSlice ?? (() => {})}
            onDeleteSlice={handleDeleteSlice ?? (() => {})}
          />
        </Suspense>
      )}

      {/* SYNC & AUDIT MODAL */}
      {isSyncAuditOpen && (
        <Suspense fallback={<LazyFallback />}>
          <SyncAuditModal
            isOpen={isSyncAuditOpen}
            onClose={() => setIsSyncAuditOpen(false)}
            offlineQueue={offlineQueue ?? []}
            auditLog={auditLog ?? []}
            isOffline={!!isOffline}
            isSyncing={!!isSyncing}
            latencyMs={latencyMs ?? null}
            connectionStatus={connectionStatus ?? 'connected'}
            healthErrorMessage={healthErrorMessage ?? null}
            testConnectionHealth={testConnectionHealth ?? (async () => ({ success: false, latencyMs: 0, status: 'offline' as ConnectionHealthStatus }))}
            syncQueue={syncQueue ?? (async () => ({ success: false, count: 0, errors: [] }))}
            removeMutation={removeMutation ?? (async () => {})}
            discardMutation={discardMutation}
            discardAllFailedMutations={discardAllFailedMutations}
            retryMutation={retryMutation}
            retryAllFailedMutations={retryAllFailedMutations}
            forkMutationAsAppend={forkMutationAsAppend}
            clearQueue={clearQueue ?? (async () => {})}
            clearAuditLog={clearAuditLog ?? (async () => {})}
            showToast={showToast ?? ((_msg: string, _type?: 'success' | 'error' | 'warning' | 'info', _title?: string) => {})}
          />
        </Suspense>
      )}
      {/* CROSS-TABLE RELATIONAL DRILLDOWN MENU */}
      {modalsState.isRelationalMenuOpen && modalsState.relationalEntity && (
        <Suspense fallback={<LazyFallback />}>
          <CrossTableRelationalMenu
            isOpen={modalsState.isRelationalMenuOpen}
            onClose={() => modalsActions.closeRelationalMenu?.()}
            entityType={modalsState.relationalEntity.type}
            entityValue={modalsState.relationalEntity.value}
          />
        </Suspense>
      )}

      {/* BLUETOOTH PRINTER MODAL (MARKLIFE P15 / TÉRMICA BLE) */}
      {modalsState.isBluetoothPrinterOpen && (
        <Suspense fallback={<LazyFallback />}>
          <BluetoothPrinterModal
            isOpen={modalsState.isBluetoothPrinterOpen}
            onClose={() => modalsActions.setIsBluetoothPrinterOpen(false)}
            itemsToPrint={modalsState.bluetoothPrinterItems}
          />
        </Suspense>
      )}

      {/* APPSHEET FORMAT RULES MANAGER MODAL */}
      {modalsState.isFormatRulesModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <FormatRulesManagerModal
            isOpen={modalsState.isFormatRulesModalOpen}
            onClose={() => modalsActions.setIsFormatRulesModalOpen(false)}
            formatRules={getStoredFormatRules(sheetConfig?.formatRules)}
            onSaveRules={(newRules) => {
              if (!sheetConfig) return;
              const updatedConfig = { ...sheetConfig, formatRules: newRules };
              setSheetConfig?.(updatedConfig);
              saveConfig?.(updatedConfig);
            }}
            headers={headers ?? []}
            currentTableKey={activeView ?? 'main'}
          />
        </Suspense>
      )}

      {/* APPSHEET AUTOMATION BOTS STUDIO MODAL */}
      {isAutomationModalOpen && (
        <Suspense fallback={<LazyFallback />}>
          <AutomationStudioModal
            isOpen={isAutomationModalOpen}
            onClose={() => setIsAutomationModalOpen(false)}
            sampleItems={items ?? []}
            showToast={showToast ?? (() => {})}
          />
        </Suspense>
      )}

      {/* APPSHEET COMMAND CENTER PALETTE MODAL (Cmd+K) */}
      {modalsState.isCommandPaletteOpen && (
        <Suspense fallback={<LazyFallback />}>
          <CommandPaletteModal
            isOpen={modalsState.isCommandPaletteOpen}
            onClose={() => modalsActions.setIsCommandPaletteOpen(false)}
            onSelectAction={(actionId) => {
              if (actionId.startsWith('view_')) {
                const view = actionId.replace('view_', '');
                ui.setActiveView?.(view);
              } else if (actionId === 'new_item') {
                if (handleOpenModal) handleOpenModal();
              } else if (actionId === 'open_scanner') {
                modalsActions.setIsScannerOpen(true);
              } else if (actionId === 'open_pm_report') {
                if (setIsPmReportOpen) setIsPmReportOpen(true);
              } else if (actionId === 'open_settings') {
                if (setIsConfigOpen) setIsConfigOpen(true);
              } else if (actionId === 'export_excel') {
                import('../../utils/exportUtils').then(({ exportToExcel }) => {
                  exportToExcel(`${activeView || 'inventario'}_export.xlsx`, headers || [], filteredItems || []);
                });
              }
            }}
          />
        </Suspense>
      )}
    </>
  );
};
