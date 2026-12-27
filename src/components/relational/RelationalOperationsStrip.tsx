import React, { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  ListOrdered,
  RefreshCw,
  Sliders,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { getMemoryCachedSheet } from '../../features/inventory/hooks/sheetMemoryCache';
import { resolveExpectedTargetSheet, resolveViewSheetTitles } from '../../features/inventory/hooks/inventoryViewSheets';
import {
  buildFefoWithdrawalQueue,
  buildLocalRelationalSnapshot,
  computeSupplierExposure,
  detectPolicyDivergences
} from '../../utils/localRelationalStore';
import { validatePharmacyDataHealth } from '../../utils/pharmacyDataHealth';
import { RelationalOperationsDrawer, type RelationalTabKey } from './RelationalOperationsDrawer';

export const RelationalOperationsStrip: React.FC = () => {
  const {
    sheetConfig,
    metadata,
    headers = [],
    items = [],
    allMainItems = [],
    products = [],
    policies = [],
    handleSyncPolicyDivergences
  } = useDashboardData();
  const { activeView, setActiveView, isSaving } = useDashboardUI();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<RelationalTabKey>('fefo');

  const isSupportedView =
    activeView === 'main' || activeView === 'products' || activeView === 'policies';

  const mainSheetTitle = useMemo(() => {
    const allTitles = metadata?.sheets?.map(s => s.properties.title) ?? [];
    if (allTitles.length > 0) {
      return resolveViewSheetTitles(sheetConfig, 'main', allTitles).main;
    }
    return resolveExpectedTargetSheet(sheetConfig, 'main');
  }, [metadata, sheetConfig]);

  const mainItems = activeView === 'main' ? items : allMainItems;

  const mainHeaders = useMemo(() => {
    if (activeView === 'main' && headers.length > 0) return headers;
    const cached = mainSheetTitle ? getMemoryCachedSheet(mainSheetTitle)?.rows : undefined;
    if (cached && cached[0] && cached[0].length > 0) {
      return cached[0].map(String);
    }
    if (mainItems[0]) {
      return Object.keys(mainItems[0]).filter(k => !k.startsWith('_'));
    }
    return [];
  }, [activeView, headers, mainSheetTitle, mainItems]);

  const relationalData = useMemo(() => {
    if (!isSupportedView) return null;
    if (mainItems.length === 0 && products.length === 0 && policies.length === 0) {
      return null;
    }

    const snapshot = buildLocalRelationalSnapshot({
      products,
      policies,
      items: mainItems,
      headers: mainHeaders,
      customAliases: sheetConfig.customAliases
    });
    const divergences = detectPolicyDivergences(snapshot, sheetConfig.customAliases);
    const suppliers = computeSupplierExposure(snapshot, divergences);
    const fefo = buildFefoWithdrawalQueue(snapshot);
    const health = validatePharmacyDataHealth({
      products,
      policies,
      items: mainItems,
      headers: mainHeaders,
      customAliases: sheetConfig.customAliases
    });

    return { snapshot, divergences, suppliers, fefo, health };
  }, [isSupportedView, mainItems, mainHeaders, products, policies, sheetConfig.customAliases]);

  if (!isSupportedView || !relationalData) {
    return null;
  }

  const { snapshot, divergences, suppliers, fefo, health } = relationalData;
  const urgentFefoCount = fefo.counts.EXPIRED + fefo.counts.RETIRE_7D;
  const healthAlertCount =
    health.stats.invalidRutCount +
    health.stats.suppliersWithoutPolicy +
    health.stats.orphanSkuCount +
    health.stats.itemsWithoutPolicy;

  const openTab = (tab: RelationalTabKey) => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const handleJumpToMainWithSearch = (term: string) => {
    setActiveView('main', term);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-1.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 overflow-x-auto no-scrollbar shrink-0 text-xs">
        <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap">
          {activeView === 'main' && (
            <>
              <button
                type="button"
                onClick={() => openTab('fefo')}
                className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  urgentFefoCount > 0
                    ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800 hover:bg-orange-100'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
                title="Abrir Cola FEFO priorizada de retiro y rotación"
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>Cola FEFO</span>
                <span className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                  urgentFefoCount > 0 ? 'bg-orange-600 text-white' : 'bg-slate-200 dark:bg-slate-700'
                }`}>
                  {urgentFefoCount} urg.
                </span>
              </button>

              {divergences.length > 0 ? (
                <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-0.5 pl-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openTab('divergences')}
                    className="flex items-center gap-1 text-amber-800 dark:text-amber-300 font-bold cursor-pointer hover:underline"
                    title="Ver detalle de filas desactualizadas respecto de Políticas y Catálogo"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{divergences.length} desactualizado(s)</span>
                  </button>
                  {handleSyncPolicyDivergences && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSyncPolicyDivergences(divergences)}
                      className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Recalcular y actualizar estas filas en Vencimientos desde Políticas y Catálogo"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSaving ? 'animate-spin' : ''}`} />
                      <span>Sincronizar</span>
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => openTab('divergences')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap hover:bg-emerald-100/70"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Políticas al día</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openTab('health')}
                className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  healthAlertCount > 0
                    ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-50'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Salud {health.healthScore}%</span>
                {health.stats.orphanSkuCount > 0 && (
                  <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                    ({health.stats.orphanSkuCount} huérf.)
                  </span>
                )}
              </button>
            </>
          )}

          {activeView === 'policies' && (
            <>
              <button
                type="button"
                onClick={() => openTab('suppliers')}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Proveedores Unificados ({suppliers.length})</span>
                {health.stats.suppliersWithoutPolicy > 0 && (
                  <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                    {health.stats.suppliersWithoutPolicy} sin pol.
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openTab('health')}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <Sliders className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Simulador de Impacto</span>
              </button>

              {divergences.length > 0 && (
                <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-0.5 pl-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openTab('divergences')}
                    className="text-amber-800 dark:text-amber-300 font-bold cursor-pointer hover:underline"
                  >
                    {divergences.length} impacto(s) en Vencimientos
                  </button>
                  {handleSyncPolicyDivergences && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSyncPolicyDivergences(divergences)}
                      className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSaving ? 'animate-spin' : ''}`} />
                      <span>Sincronizar</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {activeView === 'products' && (
            <>
              <button
                type="button"
                onClick={() => openTab('suppliers')}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Proveedores ({suppliers.length})</span>
                {health.stats.invalidRutCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                    {health.stats.invalidRutCount} RUT inv.
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openTab('health')}
                className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  health.stats.orphanSkuCount > 0 || health.stats.suppliersWithoutPolicy > 0
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Salud Catálogo ({health.healthScore}%)</span>
                {health.stats.orphanSkuCount > 0 && (
                  <span className="font-mono text-[10px]">
                    · {health.stats.orphanSkuCount} SKU(s) huérfanos en inv.
                  </span>
                )}
              </button>

              {divergences.length > 0 && (
                <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg p-0.5 pl-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openTab('divergences')}
                    className="text-amber-800 dark:text-amber-300 font-bold cursor-pointer hover:underline"
                  >
                    {divergences.length} desactualizado(s) en Vencimientos
                  </button>
                  {handleSyncPolicyDivergences && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSyncPolicyDivergences(divergences)}
                      className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSaving ? 'animate-spin' : ''}`} />
                      <span>Sincronizar</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <RelationalOperationsDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        initialTab={drawerTab}
        snapshot={snapshot}
        divergences={divergences}
        suppliers={suppliers}
        healthReport={health}
        customAliases={sheetConfig.customAliases}
        isSaving={isSaving}
        onSyncDivergences={handleSyncPolicyDivergences}
        onJumpToMainWithSearch={handleJumpToMainWithSearch}
      />
    </>
  );
};
