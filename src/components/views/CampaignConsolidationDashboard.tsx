import React, { useState, useMemo } from 'react';
import { Download, Plus, Store, RotateCcw, Zap, Database, Loader2, Scan, MoreVertical, UploadCloud } from 'lucide-react';
import { InventoryCampaign, CampaignConsolidationMatrix, CampaignAuditRow, StockCountSession } from '../../types';
import { computeCampaignConsolidationMatrix, markSkuAsClosedInCampaign, reopenSkuInCampaign, setCampaignManualSalesAdjustment, setCampaignBulkSalesAdjustments, exportCampaignReportToExcel, exportDiscrepanciesForRecountSheet, createNewCampaign, buildAuditRowsFromCampaignMatrix, validateShiftMovementsInCampaign } from '../../utils/campaignUtils';
import { playBeep } from '../../utils/stockCountUtils';
import { saveAuditRowsToDedicatedSheet, getEffectiveSpreadsheetId, getSpreadsheetUrl } from '../../lib/sheets';
import { formatLocaleNumber, getErrorMessage } from '../../utils/pureCalculations';
import { resolveActiveCampaign, collectAllAuditRows, getAuditProviders, filterAuditRows, computeProviderProgress, getProviderPendingSkus } from '../../utils/campaignAggregation';
import { CampaignQuickScanModal } from '../modals/CampaignQuickScanModal';
import { BulkSalesAdjustmentModal } from '../modals/BulkSalesAdjustmentModal';
import { CampaignMatrixTable } from '../campaign/CampaignMatrixTable';
import { CampaignKpiSemaphore } from '../campaign/CampaignKpiSemaphore';
import { CampaignProviderProgress } from '../campaign/CampaignProviderProgress';
import { CampaignLocationProgress } from '../campaign/CampaignLocationProgress';

interface CampaignConsolidationDashboardProps {
  campaigns: InventoryCampaign[];
  activeCampaignId: string | null;
  sessions: StockCountSession[];
  onUpdateCampaigns: (campaigns: InventoryCampaign[]) => void;
  onSelectCampaign: (id: string) => void;
  onStartTargetedRecount: (sessionName: string, skus: string[]) => void;
  /** Conteo NUEVO acotado a los SKUs pendientes de un proveedor (suma, no reemplaza). */
  onStartProviderCount: (proveedor: string, skus: string[]) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'warning' | 'info', title?: string) => void;
  onSwitchToTerminal: (sku?: string) => void;
  onNavigateToSessionList?: () => void;
  isSyncingCloud: boolean;
  lastCloudSyncDate: string | null;
  onCloudSync: () => Promise<void>;
  onAutoSyncCloud: (campaigns: InventoryCampaign[], activeId: string | null) => Promise<void>;
  onOpenErpUpload: () => void;
}

export const CampaignConsolidationDashboard: React.FC<CampaignConsolidationDashboardProps> = ({
  campaigns,
  activeCampaignId,
  sessions,
  onUpdateCampaigns,
  onSelectCampaign,
  onStartTargetedRecount,
  onStartProviderCount,
  showToast,
  onSwitchToTerminal,
  onNavigateToSessionList,
  isSyncingCloud,
  lastCloudSyncDate,
  onCloudSync,
  onAutoSyncCloud,
  onOpenErpUpload
}) => {
  // Status filter for Matrix: 'ALL' | 'VALIDADO_OK' | 'DISCREPANCIA' | 'NUNCA_PISTOLEADO' | 'HALLAZGO'
  const [matrixFilter, setMatrixFilter] = useState<'ALL' | 'VALIDADO_OK' | 'DISCREPANCIA' | 'NUNCA_PISTOLEADO' | 'HALLAZGO'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('ALL');
  const [progressView, setProgressView] = useState<'PROVEEDORES' | 'UBICACIONES'>('PROVEEDORES');
  const [selectedLocation, setSelectedLocation] = useState<string>('ALL');
  
  // New campaign modal / creation form states
  const [isNewCampaignOpen, setIsNewCampaignOpen] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState('');
  const [newCampaignLocal, setNewCampaignLocal] = useState('');

  // Quick Scan modal state & Tools menu state
  const [isQuickScanModalOpen, setIsQuickScanModalOpen] = useState(false);
  const [isBulkSalesModalOpen, setIsBulkSalesModalOpen] = useState(false);
  const [isToolsDropdownOpen, setIsToolsDropdownOpen] = useState(false);
  const [isSavingToAuditSheet, setIsSavingToAuditSheet] = useState(false);

  // Active campaign entity
  const activeCampaign = useMemo(() => {
    return resolveActiveCampaign(campaigns, activeCampaignId);
  }, [campaigns, activeCampaignId]);

  // Computed live matrix for the active campaign
  const matrix: CampaignConsolidationMatrix | null = useMemo(() => {
    if (!activeCampaign) return null;
    return computeCampaignConsolidationMatrix(activeCampaign, sessions);
  }, [activeCampaign, sessions]);

  // All audit rows across all categories
  const allAuditRows = useMemo<CampaignAuditRow[]>(() => {
    return collectAllAuditRows(matrix);
  }, [matrix]);

  // Unique list of providers in snapshot for filter dropdown
  const providerList = useMemo(() => {
    return getAuditProviders(allAuditRows);
  }, [allAuditRows]);

  // Avance por proveedor (cuánto falta contar de cada laboratorio)
  const providerProgress = useMemo(() => {
    return computeProviderProgress(matrix);
  }, [matrix]);

  // Filtered rows for the matrix table
  const displayedRows = useMemo(() => {
    return filterAuditRows(matrix, matrixFilter, selectedProvider, searchTerm, selectedLocation);
  }, [matrix, matrixFilter, selectedProvider, searchTerm, selectedLocation]);

  const shiftExplainedCount = useMemo(() => {
    if (!matrix) return 0;
    return matrix.discrepancias.filter(r => !r.esCerrado && r.explicadoPorMovimiento).length;
  }, [matrix]);

  // Handle creating a new campaign
  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampaignName.trim()) {
      showToast('Por favor ingresa un nombre para la campaña', 'warning');
      return;
    }

    const newCamp = createNewCampaign(newCampaignName, newCampaignLocal);
    const updated = [newCamp, ...campaigns];
    onUpdateCampaigns(updated);
    onSelectCampaign(newCamp.id);
    void onAutoSyncCloud(updated, newCamp.id);
    setIsNewCampaignOpen(false);
    setNewCampaignName('');
    setNewCampaignLocal('');
    showToast(`Campaña "${newCamp.nombre}" creada y respaldada en la nube`, 'success');
  };

  // Handle single SKU audit closure
  const handleToggleCloseSku = (row: CampaignAuditRow) => {
    if (!activeCampaign) return;
    if (row.esCerrado) {
      const updated = reopenSkuInCampaign(activeCampaign, row.sku);
      const allUpdated = campaigns.map(c => c.id === updated.id ? updated : c);
      onUpdateCampaigns(allUpdated);
      void onAutoSyncCloud(allUpdated, activeCampaign.id);
      playBeep('skip');
      showToast(`SKU ${row.sku} reabierto para revisión`, 'info');
    } else {
      const updated = markSkuAsClosedInCampaign(
        activeCampaign, 
        row.sku, 
        row.stockTeorico, 
        row.stockFisicoTotal, 
        'Validado y cuadrado por operario'
      );
      const allUpdated = campaigns.map(c => c.id === updated.id ? updated : c);
      onUpdateCampaigns(allUpdated);
      void onAutoSyncCloud(allUpdated, activeCampaign.id);
      playBeep('success');
      showToast(`SKU ${row.sku} validado y marcado como cerrado`, 'success');
    }
  };

  // Handle manual sales adjustment for a SKU
  const handleUpdateSalesAdjustment = (sku: string, val: number) => {
    if (!activeCampaign) return;
    const updated = setCampaignManualSalesAdjustment(activeCampaign, sku, val);
    const allUpdated = campaigns.map(c => c.id === updated.id ? updated : c);
    onUpdateCampaigns(allUpdated);
    void onAutoSyncCloud(allUpdated, activeCampaign.id);
  };

  // Handle bulk sales adjustment for multiple SKUs from pasted POS/cashier report
  const handleApplyBulkSales = (adjustments: Record<string, number>, mode: 'ADD' | 'REPLACE') => {
    if (!activeCampaign) return;
    const { updatedCampaign, appliedCount, totalUnits } = setCampaignBulkSalesAdjustments(activeCampaign, adjustments, mode);
    const allUpdated = campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c);
    onUpdateCampaigns(allUpdated);
    void onAutoSyncCloud(allUpdated, activeCampaign.id);
    playBeep('success');
    showToast(
      `¡Se aplicaron ${appliedCount} ajustes de venta (${formatLocaleNumber(totalUnits)} unidades vendidas en turno)!`,
      'success',
      'Ventas Aplicadas'
    );
  };

  // Validate discrepancies explained by Stock en Movimiento (Inicial -> Cierre) in 1 click
  const handleValidateShiftMovements = () => {
    if (!activeCampaign || !matrix) return;
    const { updatedCampaign, validatedCount } = validateShiftMovementsInCampaign(activeCampaign, matrix.discrepancias);
    if (validatedCount === 0) {
      showToast('No hay diferencias explicadas por movimientos del turno pendientes.', 'info');
      return;
    }
    const allUpdated = campaigns.map(c => c.id === updatedCampaign.id ? updatedCampaign : c);
    onUpdateCampaigns(allUpdated);
    void onAutoSyncCloud(allUpdated, activeCampaign.id);
    playBeep('success');
    showToast(
      `Se validaron ${validatedCount} SKU(s) cuyo conteo físico coincide con el movimiento del turno.`,
      'success',
      'Movimientos Validados'
    );
  };



  // Export full campaign report
  const handleExportFullReport = async () => {
    if (!matrix || !activeCampaign) return;
    try {
      await exportCampaignReportToExcel(matrix, activeCampaign);
      playBeep('success');
      showToast('Reporte consolidado de campaña descargado en Excel (.xlsx)', 'success');
    } catch (e: unknown) {
      showToast(`Error al exportar: ${getErrorMessage(e)}`, 'error');
    }
  };

  // Export discrepant items sheet for 2nd physical count
  const handleExportDiscrepanciesSheet = async () => {
    if (!matrix || !activeCampaign) return;
    if (matrix.discrepancias.length === 0) {
      showToast('No hay discrepancias registradas en la campaña.', 'info');
      return;
    }
    try {
      await exportDiscrepanciesForRecountSheet(matrix, activeCampaign.nombre);
      playBeep('success');
      showToast('Planilla de 2do conteo descargada en Excel (.xlsx)', 'success');
    } catch (e: unknown) {
      showToast(`Error al exportar: ${getErrorMessage(e)}`, 'error');
    }
  };

  // Start targeted 2nd round count in terminal
  const handleLaunchTargetedRecount = () => {
    if (!matrix || !activeCampaign) return;
    if (matrix.discrepancias.length === 0) {
      showToast('No hay discrepancias pendientes para recontar.', 'info');
      return;
    }
    const skus = matrix.discrepancias.map(r => r.sku);
    const sessionName = `2da Vuelta - Discrepancias (${skus.length} SKUs)`;
    onStartTargetedRecount(sessionName, skus);
  };

  // Conteo NUEVO por proveedor: toma sus SKUs pendientes (nunca pistoleados) y abre una
  // sesión normal acotada a ellos. Distinto del reconteo: aquí las lecturas SUMAN.
  const handleLaunchProviderCount = (proveedor: string) => {
    const skus = getProviderPendingSkus(matrix, proveedor);
    if (skus.length === 0) {
      showToast(`${proveedor} no tiene SKUs pendientes por contar.`, 'info');
      return;
    }
    onStartProviderCount(proveedor, skus);
  };

  // 🛡️ GUARDAR EN PESTAÑA DEDICADA "_AUDITORIA_INVENTARIO" (SIN TOCAR VENCIMIENTOS)
  const handleSaveToDedicatedAuditSheet = async () => {
    if (!matrix || !activeCampaign) return;
    setIsSavingToAuditSheet(true);
    try {
      const rows = buildAuditRowsFromCampaignMatrix(matrix, activeCampaign);
      const targetSpreadsheetId = getEffectiveSpreadsheetId();
      const targetSpreadsheetUrl = getSpreadsheetUrl(targetSpreadsheetId);
      console.info('[AuditSave] destino', { sheetName: '_AUDITORIA_INVENTARIO', spreadsheetId: targetSpreadsheetId, url: targetSpreadsheetUrl, rows: rows.length });
      showToast(`Guardando ${rows.length} registros en la hoja _AUDITORIA_INVENTARIO...`, 'info', 'Guardando Auditoría');
      
      const res = await saveAuditRowsToDedicatedSheet('_AUDITORIA_INVENTARIO', rows);
      playBeep('success');
      showToast(
        `${res.count} registros guardados en "${res.sheetName}".\nSpreadsheet: ...${targetSpreadsheetId.slice(-8)}\n${targetSpreadsheetUrl}`,
        'success',
        'Auditoría Respaldada'
      );
    } catch (e: unknown) {
      showToast(`Error al guardar en hoja de auditoría: ${getErrorMessage(e)}`, 'error', 'Error');
    } finally {
      setIsSavingToAuditSheet(false);
    }
  };

  // If no campaign exists yet, prompt creation screen
  if (!activeCampaign) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50 dark:bg-slate-900">
        <div className="w-16 h-16 rounded-2xl bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
          <Store className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">
          Campaña de Inventario Cíclico
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mb-6 leading-relaxed">
          Inicia una campaña para consolidar múltiples sesiones de conteo (por mueble o pasillo) contra los snapshots diarios del ERP de tu farmacia.
        </p>
        <button
          onClick={() => setIsNewCampaignOpen(true)}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Iniciar Nueva Campaña</span>
        </button>

        {/* Modal New Campaign */}
        {isNewCampaignOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in zoom-in-95 duration-150">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4 flex items-center gap-2">
                <Store className="w-5 h-5 text-blue-600" />
                <span>Nueva Campaña de Inventario</span>
              </h3>
              <form onSubmit={handleCreateCampaign} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                    Nombre de la Campaña
                  </label>
                  <input
                    type="text"
                    value={newCampaignName}
                    onChange={(e) => setNewCampaignName(e.target.value)}
                    placeholder="Ej: Inventario General Farmacia - Septiembre 2026"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                    Local o Sucursal (Opcional)
                  </label>
                  <input
                    type="text"
                    value={newCampaignLocal}
                    onChange={(e) => setNewCampaignLocal(e.target.value)}
                    placeholder="Ej: LOCAL 121"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2.5 mt-2">
                  <button
                    type="button"
                    onClick={() => setIsNewCampaignOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
                  >
                    Crear Campaña
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      
      {/* ======================================================== */}
      {/* 1. COMPACT CAMPAIGN BAR & CONSOLIDATED ACTIONS           */}
      {/* ======================================================== */}
      <div className="px-4 sm:px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <select
                value={activeCampaign.id}
                onChange={(e) => onSelectCampaign(e.target.value)}
                className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 bg-transparent border-0 outline-none cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate max-w-[240px] sm:max-w-md"
              >
                {campaigns.map(c => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-medium">
                    {c.nombre} {c.local ? `(${c.local})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsNewCampaignOpen(true)}
                title="Crear otra campaña"
                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{activeCampaign.historialSnapshots.length} foto(s) ERP</span>
              <span>·</span>
              <span>{sessions.length} muebles</span>
            </div>
          </div>
        </div>

        {/* Consolidated Action Strip */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsQuickScanModalOpen(true)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Abrir Pistola Verificadora para consultar estado de productos en estantería"
          >
            <Scan className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Pistola Consulta</span>
          </button>

          <button
            type="button"
            onClick={handleSaveToDedicatedAuditSheet}
            disabled={isSavingToAuditSheet || !matrix}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Guardar matriz consolidada en la pestaña _AUDITORIA_INVENTARIO de Google Sheets"
          >
            {isSavingToAuditSheet ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Database className="w-4 h-4" />
            )}
            <span>{isSavingToAuditSheet ? 'Guardando...' : 'Guardar en _AUDITORIA_INVENTARIO'}</span>
          </button>

          {/* Secondary Tools Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsToolsDropdownOpen(!isToolsDropdownOpen)}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Más acciones de campaña"
            >
              <MoreVertical className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline">Más</span>
            </button>

            {isToolsDropdownOpen && (
              <div 
                className="absolute right-0 top-full mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl z-40 p-1.5 flex flex-col gap-0.5"
                onClick={() => setIsToolsDropdownOpen(false)}
              >
                <button
                  type="button"
                  onClick={onOpenErpUpload}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Cargar / Actualizar ERP</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportFullReport}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Exportar Cierre (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportDiscrepanciesSheet}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Planilla 2da Vuelta</span>
                </button>

                <button
                  type="button"
                  onClick={() => void onCloudSync()}
                  disabled={isSyncingCloud}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Zap className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{isSyncingCloud ? 'Sincronizando...' : 'Sincronizar Nube'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Empty ERP state prompt or Active KPI Semaphore + Matrix */}
      {(!matrix || matrix.totalSkusTeoricos === 0) && sessions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900 flex items-center justify-center mb-4">
            <UploadCloud className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1">
            Aún no hay foto ERP ni conteos en esta campaña
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mb-5 leading-relaxed">
            Carga el reporte de stock del ERP (.xlsx o .csv) para ver cobertura, faltantes y sobrantes de toda la tienda.
          </p>
          <button
            type="button"
            onClick={onOpenErpUpload}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Cargar Archivo ERP</span>
          </button>
        </div>
      ) : (
        <>
          <CampaignKpiSemaphore
            matrix={matrix}
            sessions={sessions}
            matrixFilter={matrixFilter}
            lastCloudSyncDate={lastCloudSyncDate}
            onNavigateToSessionList={onNavigateToSessionList}
            onSwitchToTerminal={onSwitchToTerminal}
            onSelectFilter={(f) => setMatrixFilter(f)}
            isMatrixTabActive={true}
          />

          <div className="p-4 sm:p-6 flex flex-col gap-4">
            {/* Sub-header de Avance: Toggle entre Proveedores y Muebles/Ubicaciones */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setProgressView('PROVEEDORES')}
                  className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    progressView === 'PROVEEDORES'
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>Por Proveedor</span>
                  <span className="text-xs font-mono text-slate-400">
                    · {providerProgress.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setProgressView('UBICACIONES')}
                  className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    progressView === 'UBICACIONES'
                      ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>Por Mueble</span>
                  <span className="text-xs font-mono text-slate-400">
                    · {matrix?.resumenPorUbicacion.length ?? 0}
                  </span>
                </button>
              </div>

              {(selectedProvider !== 'ALL' || selectedLocation !== 'ALL') && (
                <div className="flex items-center gap-3 text-xs">
                  {selectedProvider !== 'ALL' && (
                    <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-semibold">
                      Proveedor: {selectedProvider}
                      <button type="button" onClick={() => setSelectedProvider('ALL')} className="hover:text-indigo-950 dark:hover:text-white font-bold ml-1 cursor-pointer">×</button>
                    </span>
                  )}
                  {selectedLocation !== 'ALL' && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                      Mueble: {selectedLocation}
                      <button type="button" onClick={() => setSelectedLocation('ALL')} className="hover:text-emerald-950 dark:hover:text-white font-bold ml-1 cursor-pointer">×</button>
                    </span>
                  )}
                </div>
              )}
            </div>

            {progressView === 'PROVEEDORES' ? (
              <CampaignProviderProgress
                providers={providerProgress}
                selectedProvider={selectedProvider}
                onSelectProvider={(p) => setSelectedProvider(selectedProvider === p ? 'ALL' : p)}
                onStartCount={handleLaunchProviderCount}
              />
            ) : (
              <CampaignLocationProgress
                locations={matrix?.resumenPorUbicacion ?? []}
                selectedLocation={selectedLocation}
                onSelectLocation={(loc) => setSelectedLocation(selectedLocation === loc ? 'ALL' : loc)}
              />
            )}

            <CampaignMatrixTable
              matrix={matrix}
              displayedRows={displayedRows}
              providerList={providerList}
              matrixFilter={matrixFilter}
              searchTerm={searchTerm}
              selectedProvider={selectedProvider}
              shiftExplainedCount={shiftExplainedCount}
              onMatrixFilterChange={setMatrixFilter}
              onSearchTermChange={setSearchTerm}
              onSelectedProviderChange={setSelectedProvider}
              onQuickScan={() => setIsQuickScanModalOpen(true)}
              onExportDiscrepancies={handleExportDiscrepanciesSheet}
              onLaunchTargetedRecount={handleLaunchTargetedRecount}
              onToggleCloseSku={handleToggleCloseSku}
              onUpdateSalesAdjustment={handleUpdateSalesAdjustment}
              onOpenBulkSalesModal={() => setIsBulkSalesModalOpen(true)}
              onValidateShiftMovements={handleValidateShiftMovements}
            />
          </div>
        </>
      )}

      {/* Modal New Campaign */}
      {isNewCampaignOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-4 flex items-center gap-2">
              <Store className="w-5 h-5 text-blue-600" />
              <span>Nueva Campaña de Inventario</span>
            </h3>
            <form onSubmit={handleCreateCampaign} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Nombre de la Campaña
                </label>
                <input
                  type="text"
                  value={newCampaignName}
                  onChange={(e) => setNewCampaignName(e.target.value)}
                  placeholder="Ej: Inventario General Farmacia - Septiembre 2026"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                  Local o Sucursal (Opcional)
                </label>
                <input
                  type="text"
                  value={newCampaignLocal}
                  onChange={(e) => setNewCampaignLocal(e.target.value)}
                  placeholder="Ej: LOCAL 121"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => setIsNewCampaignOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  Crear Campaña
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Embedded High-Performance Campaign Quick Scan Modal */}
      <CampaignQuickScanModal
        isOpen={isQuickScanModalOpen}
        onClose={() => setIsQuickScanModalOpen(false)}
        matrix={matrix}
        sessions={sessions}
        onMarkSkuClosed={(sku) => {
          const row = allAuditRows.find(r => r.sku === sku);
          if (row) handleToggleCloseSku(row);
        }}
        onReopenSku={(sku) => {
          const row = allAuditRows.find(r => r.sku === sku);
          if (row) handleToggleCloseSku(row);
        }}
        onAdjustSales={handleUpdateSalesAdjustment}
        onSwitchToCounting={(sku) => {
          setIsQuickScanModalOpen(false);
          onSwitchToTerminal(sku);
        }}
        showToast={showToast}
      />

      {/* Bulk Sales Adjustment Modal for Fast POS / Cashier Pasting */}
      <BulkSalesAdjustmentModal
        isOpen={isBulkSalesModalOpen}
        onClose={() => setIsBulkSalesModalOpen(false)}
        onApply={handleApplyBulkSales}
        title="Cargar Ventas del Turno (POS / Caja)"
        subtitle="Pega las ventas en caja ocurridas durante la jornada para ajustar masivamente la góndola"
        sourceContext="CAMPAIGN"
      />
    </div>
  );
};
