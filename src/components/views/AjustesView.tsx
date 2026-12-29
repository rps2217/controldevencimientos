import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Code2,
  Columns3,
  Compass,
  Database,
  Layers,
  Palette,
  Printer,
  Server,
  Sliders,
  Sparkles,
  TableProperties,
  ToggleRight,
} from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { useModalsActions } from '../../context/ModalsContext';
import { ALL_APP_MODULES, isModuleEnabled } from '../../utils/modulesRegistry';
import { isDemoMode } from '../../utils/appStorage';

interface SettingCardItem {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  badge?: string;
  onClick: () => void;
}

export const AjustesView: React.FC = () => {
  const { sheetConfig } = useDashboardData();
  const { setActiveView } = useDashboardUI();
  const modalsActions = useModalsActions();
  const navigate = useNavigate();

  const inDemo = isDemoMode();
  const enabledModules = useMemo(() => sheetConfig.enabledModules ?? {}, [sheetConfig.enabledModules]);

  const coreMappedCount = useMemo(() => {
    const keys: Array<'main' | 'products' | 'policies' | 'events'> = ['main', 'products', 'policies', 'events'];
    return keys.filter((k) => Boolean(sheetConfig[k])).length;
  }, [sheetConfig]);

  const customAliasesCount = useMemo(() => {
    return Object.values(sheetConfig.customAliases ?? {}).reduce((acc, list) => acc + (list?.length ?? 0), 0);
  }, [sheetConfig.customAliases]);

  const activeModulesCount = useMemo(
    () => ALL_APP_MODULES.filter((m) => isModuleEnabled(m.id, enabledModules)).length,
    [enabledModules]
  );

  const essentialCards: SettingCardItem[] = [
    {
      id: 'sheets',
      icon: Database,
      title: 'Pestañas de Google Sheets',
      description: 'Asigna las hojas de Vencimientos, Catálogo Maestro, Políticas de Canje e Incidencias.',
      badge: `${coreMappedCount}/4 mapeadas`,
      onClick: () => modalsActions.openConfigModal('sheets'),
    },
    {
      id: 'modules',
      icon: ToggleRight,
      title: 'Módulos Activos',
      description: 'Decide qué secciones aparecen en tu barra lateral y navegación rápida.',
      badge: `${activeModulesCount}/${ALL_APP_MODULES.length} activos`,
      onClick: () => modalsActions.openConfigModal('globalModules'),
    },
    {
      id: 'columns',
      icon: Columns3,
      title: 'Columnas y Vista de Tabla',
      description: 'Reordena y muestra u oculta columnas. SKU y Descripción permanecen visibles.',
      onClick: () => modalsActions.setIsColumnManagerOpen(true),
    },
    {
      id: 'slices',
      icon: Layers,
      title: 'Vistas Rápidas (Slices) y Chips',
      description: 'Personaliza los slices de vencimientos, horizontes de meses y chips de filtrado.',
      onClick: () => modalsActions.setIsSliceManagerOpen(true),
    },
    {
      id: 'tickets',
      icon: Printer,
      title: 'Tickets e Impresión Térmica',
      description: 'Configura bobina (58mm/80mm), código de barras Code128, QR y rotuladoras BLE.',
      onClick: () => modalsActions.setIsTicketConfigOpen(true),
    },
    {
      id: 'environment',
      icon: Compass,
      title: 'Entorno y Conexión',
      description: 'Alterna entre Google Sheets en producción o modo demostración offline.',
      badge: inDemo ? 'Modo Demo' : 'Producción',
      onClick: () => modalsActions.openConfigModal('environment'),
    },
  ];

  const advancedCards: SettingCardItem[] = [
    {
      id: 'aliases',
      icon: BookOpen,
      title: 'Sinónimos de Columnas',
      description: 'Registra encabezados alternativos para el reconocimiento semántico automático.',
      badge: customAliasesCount > 0 ? `${customAliasesCount} alias` : undefined,
      onClick: () => modalsActions.openConfigModal('dictionary'),
    },
    {
      id: 'capabilities',
      icon: Sparkles,
      title: 'Capacidades de Hoja',
      description: 'Ajusta manualmente si una pestaña opera como vencimientos, incidencias o mixta.',
      onClick: () => modalsActions.openConfigModal('capabilities'),
    },
    {
      id: 'bulkActions',
      icon: Sliders,
      title: 'Acciones Masivas por Hoja',
      description: 'Controla la visibilidad de WhatsApp, Gmail, Excel, Tickets y Reporte PM.',
      onClick: () => modalsActions.openConfigModal('bulkActions'),
    },
    {
      id: 'formatRules',
      icon: Palette,
      title: 'Reglas de Formato Visual',
      description: 'Destaca filas o celdas automáticamente según días de vencimiento o categoría.',
      onClick: () => modalsActions.setIsFormatRulesModalOpen(true),
    },
    {
      id: 'automation',
      icon: Bot,
      title: 'Automatizaciones y Alertas',
      description: 'Administra reglas automáticas y disparos operativos sobre tu inventario.',
      onClick: () => modalsActions.setIsAutomationModalOpen(true),
    },
    {
      id: 'schema',
      icon: TableProperties,
      title: 'Editor de Esquema y Fórmulas',
      description: 'Define columnas virtuales calculadas, tipos y claves por pestaña.',
      onClick: () => {
        setActiveView?.('schema');
        navigate('/');
      },
    },
    {
      id: 'appsScript',
      icon: Code2,
      title: 'Código Google Apps Script',
      description: 'Copia o revisa el script de sincronización atómica instalado en tu planilla.',
      onClick: () => modalsActions.setIsScriptModalOpen(true),
    },
    {
      id: 'backendMirror',
      icon: Server,
      title: 'Espejo Backend REST',
      description: 'Replica escrituras en un endpoint secundario de baja latencia.',
      badge: sheetConfig.backendMirror?.enabled ? 'Activo' : undefined,
      onClick: () => modalsActions.openConfigModal('backendMirror'),
    },
  ];

  const quickModuleLinks = ALL_APP_MODULES.filter(
    (mod) => mod.id !== 'main' && isModuleEnabled(mod.id, enabledModules)
  );

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950 md:p-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
          >
            <ArrowLeft size={14} /> Volver a Vencimientos
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                Centro de Ajustes
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Un solo lugar para configurar tus hojas de Google Sheets, vistas operativas y reglas avanzadas.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span
                className={`px-2.5 py-1 rounded-full border ${
                  inDemo
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {inDemo ? 'Entorno Demo' : 'Google Sheets En Línea'}
              </span>
              <span className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                Núcleo: {coreMappedCount}/4 hojas
              </span>
            </div>
          </div>
        </div>

        {/* Tier 1: Operación Diaria & Vista */}
        <section className="space-y-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Operación y Vista
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              Ajustes frecuentes de conexión, pestañas, columnas, slices e impresión.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {essentialCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md dark:hover:border-blue-500 cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition group-hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-400">
                        <Icon size={18} />
                      </span>
                      {card.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {card.badge}
                        </span>
                      )}
                    </div>
                    <strong className="block text-sm text-slate-900 dark:text-slate-100">
                      {card.title}
                    </strong>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {card.description}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tier 2: Avanzado & Sistema */}
        <section className="space-y-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Avanzado, Esquema y Sistema
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              Personalización técnica de columnas, reglas condicionales, fórmulas y sincronización.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {advancedCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3.5 text-left transition hover:border-blue-400 hover:shadow-sm dark:hover:border-blue-500 cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition group-hover:bg-blue-50 group-hover:text-blue-600 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-blue-950/60 dark:group-hover:text-blue-400">
                        <Icon size={16} />
                      </span>
                      {card.badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                          {card.badge}
                        </span>
                      )}
                    </div>
                    <strong className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                      {card.title}
                    </strong>
                    <span className="mt-1 block text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {card.description}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Acceso rápido a módulos activos */}
        {quickModuleLinks.length > 0 && (
          <section className="space-y-3 pb-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Módulos Activos
              </h2>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                Salto directo a las demás vistas habilitadas en tu espacio de trabajo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {quickModuleLinks.map((mod) => {
                const Icon = mod.icon;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      setActiveView?.(mod.id);
                      navigate('/');
                    }}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500 cursor-pointer"
                  >
                    <Icon size={15} className="text-blue-600 dark:text-blue-400" />
                    <span>{mod.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
