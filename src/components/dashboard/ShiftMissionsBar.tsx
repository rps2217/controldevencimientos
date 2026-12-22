import React, { useState, useMemo, useCallback } from 'react';
import {
  AlertTriangle, Clock, CalendarCheck,
  ArrowRight, Filter, ListTodo, PlusCircle, Check, X, Handshake
} from 'lucide-react';
import { useDashboard } from '../../context/DashboardContext';
import { useModalsActions } from '../../context/ModalsContext';
import { useOperationalTasks } from '../../hooks/useOperationalTasks';
import { TableSlice } from '../../types';
import { getItemStatus } from '../../utils/dateCalculations';

export const ShiftMissionsBar: React.FC = () => {
  const dashboard = useDashboard();
  const modalsActions = useModalsActions();
  const sheetConfig = dashboard.sheetConfig;
  const saveConfig = dashboard.saveConfig;
  const setSheetConfig = dashboard.setSheetConfig;

  const handleSyncTasksCloud = useCallback(
    (nextTasks: NonNullable<typeof sheetConfig>['operationalTasks'], nextCompleted: NonNullable<typeof sheetConfig>['operationalTasksCompletedDates']) => {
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

  const { getTasksForDate, toggleTaskCompletion, addTask } = useOperationalTasks({
    cloudTasks: sheetConfig?.operationalTasks,
    cloudCompletedDates: sheetConfig?.operationalTasksCompletedDates,
    onSyncCloud: handleSyncTasksCloud
  });

  const isOpen = dashboard.isShiftMissionsOpen ?? false;
  const setIsOpen = dashboard.setIsShiftMissionsOpen;
  const caps = dashboard.tableCapabilities;
  const canExpire = caps ? caps.has('vencimiento') : dashboard.activeView === 'main';
  const canLogEvents = caps ? caps.has('incidencia') : dashboard.activeView === 'events';

  const [isAddingTask, setIsAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const todayDisplay = useMemo(() => {
    return new Date().toLocaleDateString('es-CL', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  }, []);

  // 1. Vencimientos críticos: Retiro Inmediato + Radar PM (Drenaje)
  const pmMetrics = dashboard.pmMetrics;
  const criticalExpirationsCount = useMemo(() => {
    if (!pmMetrics) return 0;
    return (pmMetrics.retireNow || 0) + (pmMetrics.drainage || 0);
  }, [pmMetrics]);

  // 2. Incidencias / Traspasos Pendientes
  const eventResolutionMetrics = dashboard.eventResolutionMetrics;
  const pendingIncidentsCount = useMemo(() => {
    if (!eventResolutionMetrics) return 0;
    return eventResolutionMetrics.pending || 0;
  }, [eventResolutionMetrics]);

  // 3. Tareas Operativas de Hoy
  const todayTasks = useMemo(() => {
    return getTasksForDate(todayStr);
  }, [getTasksForDate, todayStr]);

  const completedTodayTasksCount = useMemo(() => {
    return todayTasks.filter(t => t.completed).length;
  }, [todayTasks]);

  // Cálculo de avance ponderado solo sobre misiones aplicables al dominio activo
  const totalMissions =
    (canExpire ? 1 : 0) +
    (canLogEvents ? 1 : 0) +
    (todayTasks.length > 0 ? todayTasks.length : 1);

  const completedMissions =
    (canExpire ? (criticalExpirationsCount === 0 ? 1 : 0) : 0) +
    (canLogEvents ? (pendingIncidentsCount === 0 ? 1 : 0) : 0) +
    (todayTasks.length > 0 ? completedTodayTasksCount : 1);

  const completionPercentage = totalMissions > 0
    ? Math.round((completedMissions / totalMissions) * 100)
    : 100;

  const handleFilterCriticalExpirations = () => {
    const slices: TableSlice[] = dashboard.visibleTableSlices || dashboard.currentTableSlices || [];
    const retiroSlice = slices.find(s => s.id === 'builtin_main_retire_now' || /retiro/i.test(s.name));
    if (retiroSlice && dashboard.handleSelectSlice) {
      dashboard.handleSelectSlice(retiroSlice);
    } else if (dashboard.setPmRadarFilter) {
      dashboard.setPmRadarFilter(['retire_now', 'drainage']);
    }
  };

  const handleFilterPendingIncidents = () => {
    const slices: TableSlice[] = dashboard.visibleTableSlices || dashboard.currentTableSlices || [];
    const traspasoSlice = slices.find(s => s.id === 'builtin_events_pendientes' || /traspaso|pendiente/i.test(s.name));
    if (traspasoSlice && dashboard.handleSelectSlice) {
      dashboard.handleSelectSlice(traspasoSlice);
    } else if (dashboard.setEventResolutionFilter) {
      dashboard.setEventResolutionFilter(['pending']);
    }
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    addTask({
      title: newTaskTitle.trim(),
      date: todayStr,
      category: 'REVISION',
      isRecurring: false,
      recurrenceRule: 'NONE'
    });
    setNewTaskTitle('');
    setIsAddingTask(false);
  };

  if (!isOpen) return null;

  const hasDomainDual = canExpire && canLogEvents;

  return (
    <section
      aria-label="Misiones del Turno"
      className="bg-slate-50/90 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-3 transition-colors"
    >
      {/* Cabecera compacta del panel de turno */}
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 min-w-0">
          <ListTodo className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="font-bold whitespace-nowrap">Misiones del Turno</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-slate-500 dark:text-slate-400 capitalize truncate">{todayDisplay}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden sm:inline">·</span>
          <span className="hidden sm:inline font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Avance {completionPercentage}%
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2">
            <div className="w-24 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  completionPercentage === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                }`}
                style={{ width: `${completionPercentage}%` }}
              />
            </div>
          </div>

          {setIsOpen && (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Ocultar Misiones del Turno"
              aria-label="Cerrar panel de Misiones del Turno"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tarjetas operativas según capacidades reales de la tabla */}
      <div className={`grid grid-cols-1 gap-3 ${hasDomainDual ? 'md:grid-cols-3 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
        {canExpire && (
          <div className="bg-white dark:bg-slate-800/90 rounded-xl p-3 border border-slate-200/90 dark:border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${criticalExpirationsCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                  <span className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">
                    Retiro y Drenaje
                  </span>
                </div>
                <span className={`text-[11px] font-mono tabular-nums font-bold shrink-0 ${
                  criticalExpirationsCount > 0
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}>
                  {criticalExpirationsCount > 0 ? `${criticalExpirationsCount} críticos` : 'Al día'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
                Productos en plazo de retiro inmediato ({pmMetrics?.retireNow ?? 0}) o alerta PM ({pmMetrics?.drainage ?? 0}).
              </p>
            </div>

            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-700/60">
              <button
                type="button"
                onClick={handleFilterCriticalExpirations}
                className="flex-1 py-1.5 px-2.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Filter className="w-3 h-3 shrink-0" />
                <span>Filtrar</span>
              </button>
              {(pmMetrics?.canjeProveedor ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const source = dashboard.items || dashboard.allMainItems || [];
                    const hdrs = dashboard.headers || [];
                    const canjeItems = source.filter((it: any) => {
                      const st = getItemStatus(it, hdrs);
                      return st.actionType === 'CANJE_PROVEEDOR' && (st.code === 'EXPIRED' || st.code === 'RETIRE_NOW' || st.code === 'DRAINAGE_PM' || st.code === 'UPCOMING');
                    });
                    if (canjeItems.length > 0) {
                      modalsActions.openSupplierCanjeDraft?.(canjeItems);
                    }
                  }}
                  className="py-1.5 px-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  title="Generar borrador agrupado de Canje Proveedor"
                >
                  <Handshake className="w-3 h-3 shrink-0" />
                  <span>Canje</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => modalsActions.setIsPmReportOpen(true)}
                className="py-1.5 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Generar reporte de drenaje para Jefe de Producto"
              >
                Reporte PM
              </button>
            </div>
          </div>
        )}

        {canLogEvents && (
          <div className="bg-white dark:bg-slate-800/90 rounded-xl p-3 border border-slate-200/90 dark:border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Clock className={`w-4 h-4 shrink-0 ${pendingIncidentsCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                  <span className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">
                    Traspasos FRC
                  </span>
                </div>
                <span className={`text-[11px] font-mono tabular-nums font-bold shrink-0 ${
                  pendingIncidentsCount > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}>
                  {pendingIncidentsCount > 0 ? `${pendingIncidentsCount} pendientes` : 'Al día'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
                Incidencias o devoluciones registradas sin folio de traspaso al ERP.
              </p>
            </div>

            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-700/60">
              <button
                type="button"
                onClick={handleFilterPendingIncidents}
                className="w-full py-1.5 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Filter className="w-3 h-3 shrink-0" />
                <span>Ver Traspasos Pendientes</span>
              </button>
            </div>
          </div>
        )}

        {/* Checklist Operativo de Hoy */}
        <div className={`bg-white dark:bg-slate-800/90 rounded-xl p-3 border border-slate-200/90 dark:border-slate-700/80 flex flex-col justify-between ${
          canExpire || canLogEvents ? 'md:col-span-2' : 'md:col-span-3'
        }`}>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5">
                <CalendarCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-bold text-xs text-slate-800 dark:text-slate-200">
                  Checklist Operativo de Hoy
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingTask(!isAddingTask)}
                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{isAddingTask ? 'Cancelar' : 'Nueva'}</span>
              </button>
            </div>

            {isAddingTask && (
              <form onSubmit={handleCreateTask} className="mb-2 flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Nombre de tarea para hoy..."
                  autoFocus
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-blue-400 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={!newTaskTitle.trim()}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  Guardar
                </button>
              </form>
            )}

            <div className="space-y-1.5 max-h-[105px] overflow-y-auto pr-1 no-scrollbar">
              {todayTasks.length === 0 ? (
                <div className="text-center py-2 text-[11px] text-slate-400 dark:text-slate-500">
                  No hay tareas operativas programadas para hoy. Haz clic en "+ Nueva" para agendar una.
                </div>
              ) : (
                todayTasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => toggleTaskCompletion(task.id, todayStr)}
                    className={`flex items-center justify-between gap-2 p-1.5 rounded-lg border transition-colors cursor-pointer ${
                      task.completed
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/40 text-slate-400 dark:text-slate-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/60 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        aria-label={`Marcar tarea ${task.title}`}
                        className={`w-4 h-4 rounded flex items-center justify-center transition-colors shrink-0 ${
                          task.completed
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-300 dark:border-slate-600 hover:border-blue-500'
                        }`}
                      >
                        {task.completed && <Check size={11} strokeWidth={3} />}
                      </button>
                      <span className={`text-xs truncate ${task.completed ? 'line-through opacity-70' : 'font-medium'}`}>
                        {task.title}
                      </span>
                    </div>

                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {task.category}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700/60 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {completedTodayTasksCount} de {todayTasks.length} completadas
            </span>
            <button
              type="button"
              onClick={() => dashboard.setActiveView?.('calendar')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Abrir Calendario</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
