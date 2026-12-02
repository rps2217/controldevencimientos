import { useState, useEffect, useCallback, useRef } from 'react';
import { OperationalTask } from '../types/calendar';
import {
  STORAGE_KEYS,
  readStorage,
  writeStorage,
  operationalTasksArraySchema,
  booleanMapSchema
} from '../utils/appStorage';

const SYNC_EVENT_NAME = 'appsheet-operational-tasks-sync';

const DEFAULT_INITIAL_TASKS: OperationalTask[] = [
  {
    id: 'task-demo-1',
    title: 'Auditoría mensual de mermas y averías',
    description: 'Revisión y cuadratura de productos dados de baja en bodega principal',
    date: new Date(new Date().getFullYear(), new Date().getMonth(), 5).toISOString().slice(0, 10),
    category: 'AUDITORIA',
    isRecurring: true,
    recurrenceRule: 'MONTHLY_DATE',
    recurrenceDay: 5,
    completed: false,
    assignedTo: 'Jefe de Bodega',
    createdAt: new Date().toISOString()
  },
  {
    id: 'task-demo-2',
    title: 'Revisión de cámaras de frío y temperaturas',
    description: 'Verificación de sensores e informe de temperatura semanal',
    date: new Date(new Date().getFullYear(), new Date().getMonth(), 12).toISOString().slice(0, 10),
    category: 'REVISION',
    isRecurring: true,
    recurrenceRule: 'MONTHLY_DATE',
    recurrenceDay: 12,
    completed: false,
    assignedTo: 'Control de Calidad',
    createdAt: new Date().toISOString()
  },
  {
    id: 'task-demo-3',
    title: 'Cierre de inventario rotativo mensual',
    description: 'Conteo físico de SKUs clase A y consolidación con ERP',
    date: new Date(new Date().getFullYear(), new Date().getMonth(), 25).toISOString().slice(0, 10),
    category: 'ROTATIVO',
    isRecurring: true,
    recurrenceRule: 'MONTHLY_DATE',
    recurrenceDay: 25,
    completed: false,
    assignedTo: 'Equipo de Inventario',
    createdAt: new Date().toISOString()
  }
];

export interface UseOperationalTasksOptions {
  cloudTasks?: OperationalTask[];
  cloudCompletedDates?: Record<string, boolean>;
  onSyncCloud?: (tasks: OperationalTask[], completedDates: Record<string, boolean>) => void;
}

export function useOperationalTasks(options?: UseOperationalTasksOptions) {
  const cloudTasks = options?.cloudTasks;
  const cloudCompletedDates = options?.cloudCompletedDates;
  const onSyncCloud = options?.onSyncCloud;

  const [tasks, setTasks] = useState<OperationalTask[]>(() => {
    if (cloudTasks && cloudTasks.length > 0) return cloudTasks;
    const stored = readStorage<OperationalTask[]>(STORAGE_KEYS.OPERATIONAL_TASKS, operationalTasksArraySchema, []);
    return stored.length > 0 ? stored : DEFAULT_INITIAL_TASKS;
  });

  const [completedDates, setCompletedDates] = useState<Record<string, boolean>>(() => {
    if (cloudCompletedDates && Object.keys(cloudCompletedDates).length > 0) {
      return cloudCompletedDates;
    }
    return readStorage<Record<string, boolean>>(STORAGE_KEYS.OPERATIONAL_TASKS_COMPLETED, booleanMapSchema, {});
  });

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const completedDatesRef = useRef(completedDates);
  completedDatesRef.current = completedDates;

  // Reconciliar actualizaciones remotas desde SheetConfig cuando llegan de la nube
  useEffect(() => {
    if (cloudTasks && cloudTasks.length > 0) {
      setTasks(prev => {
        const mergedMap = new Map<string, OperationalTask>();
        prev.forEach(t => mergedMap.set(t.id, t));
        cloudTasks.forEach(t => mergedMap.set(t.id, t));
        const next = Array.from(mergedMap.values());
        if (JSON.stringify(next) === JSON.stringify(prev)) return prev;
        writeStorage(STORAGE_KEYS.OPERATIONAL_TASKS, next);
        return next;
      });
    }
  }, [cloudTasks]);

  useEffect(() => {
    if (cloudCompletedDates && Object.keys(cloudCompletedDates).length > 0) {
      setCompletedDates(prev => {
        const next = { ...prev, ...cloudCompletedDates };
        if (JSON.stringify(next) === JSON.stringify(prev)) return prev;
        writeStorage(STORAGE_KEYS.OPERATIONAL_TASKS_COMPLETED, next);
        return next;
      });
    }
  }, [cloudCompletedDates]);

  // Mantener sincronizados múltiples consumidores montados (ShiftMissionsBar + Calendario)
  useEffect(() => {
    const handleExternalSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tasks: OperationalTask[]; completedDates: Record<string, boolean> }>).detail;
      if (!detail) return;
      if (JSON.stringify(detail.tasks) !== JSON.stringify(tasksRef.current)) {
        setTasks(detail.tasks);
      }
      if (JSON.stringify(detail.completedDates) !== JSON.stringify(completedDatesRef.current)) {
        setCompletedDates(detail.completedDates);
      }
    };
    window.addEventListener(SYNC_EVENT_NAME, handleExternalSync);
    return () => window.removeEventListener(SYNC_EVENT_NAME, handleExternalSync);
  }, []);

  const commitChange = useCallback(
    (nextTasks: OperationalTask[], nextCompletedDates: Record<string, boolean>) => {
      setTasks(nextTasks);
      setCompletedDates(nextCompletedDates);
      writeStorage(STORAGE_KEYS.OPERATIONAL_TASKS, nextTasks);
      writeStorage(STORAGE_KEYS.OPERATIONAL_TASKS_COMPLETED, nextCompletedDates);
      try {
        window.dispatchEvent(
          new CustomEvent(SYNC_EVENT_NAME, {
            detail: { tasks: nextTasks, completedDates: nextCompletedDates }
          })
        );
      } catch {
        // Ignore in non-DOM test environments
      }
      onSyncCloud?.(nextTasks, nextCompletedDates);
    },
    [onSyncCloud]
  );

  const addTask = useCallback((newTask: Omit<OperationalTask, 'id' | 'createdAt' | 'completed'>) => {
    const created: OperationalTask = {
      ...newTask,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      completed: false,
      createdAt: new Date().toISOString()
    };
    const nextTasks = [...tasksRef.current, created];
    commitChange(nextTasks, completedDatesRef.current);
    return created;
  }, [commitChange]);

  const updateTask = useCallback((updatedTask: OperationalTask) => {
    const nextTasks = tasksRef.current.map(t => (t.id === updatedTask.id ? updatedTask : t));
    commitChange(nextTasks, completedDatesRef.current);
  }, [commitChange]);

  const deleteTask = useCallback((taskId: string) => {
    const nextTasks = tasksRef.current.filter(t => t.id !== taskId);
    commitChange(nextTasks, completedDatesRef.current);
  }, [commitChange]);

  const toggleTaskCompletion = useCallback((taskId: string, targetDateStr: string) => {
    const key = `${taskId}_${targetDateStr}`;
    const prevDates = completedDatesRef.current;
    const newStatus = !prevDates[key];
    const nextCompletedDates = {
      ...prevDates,
      [key]: newStatus
    };

    const nextTasks = tasksRef.current.map(t => {
      if (t.id === taskId && t.date === targetDateStr) {
        return {
          ...t,
          completed: newStatus,
          completedAt: newStatus ? new Date().toISOString() : undefined
        };
      }
      return t;
    });

    commitChange(nextTasks, nextCompletedDates);
  }, [commitChange]);

  /**
   * Generates tasks applicable to a specific date string (YYYY-MM-DD)
   * taking recurring rules into account.
   */
  const getTasksForDate = useCallback((dateStr: string): OperationalTask[] => {
    const [year, month, day] = dateStr.split('-').map(Number);
    const targetDate = new Date(year, month - 1, day);
    const dayOfWeek = targetDate.getDay(); // 0 = Sun, 1 = Mon ...

    const result: OperationalTask[] = [];

    for (const task of tasks) {
      const completionKey = `${task.id}_${dateStr}`;
      const isCompletedOnDate = completedDates[completionKey] ?? (task.date === dateStr ? task.completed : false);

      if (task.date === dateStr) {
        result.push({
          ...task,
          completed: isCompletedOnDate
        });
      } else if (task.isRecurring) {
        let matches = false;

        if (task.recurrenceRule === 'MONTHLY_DATE' && task.recurrenceDay === day) {
          matches = true;
        } else if (task.recurrenceRule === 'WEEKLY' && task.recurrenceDay === dayOfWeek) {
          matches = true;
        }

        if (matches) {
          result.push({
            ...task,
            date: dateStr,
            completed: isCompletedOnDate
          });
        }
      }
    }

    return result;
  }, [tasks, completedDates]);

  return {
    tasks,
    completedDates,
    addTask,
    updateTask,
    deleteTask,
    toggleTaskCompletion,
    getTasksForDate
  };
}
