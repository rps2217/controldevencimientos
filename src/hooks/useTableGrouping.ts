import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SheetConfig } from '../types';
import { findTableSchema } from '../utils/virtualColumnsEvaluator';
import { resolveColumnInHeaders } from '../utils/columnAliases';

/**
 * Agrupación contextual de filas por columna, persistida por tabla en
 * `sheetConfig.tableGroupings`. Los handlers comparten la misma escritura de
 * configuración (fusionar el ajuste en la tabla activa y persistir), por eso se
 * agrupan aquí: es cohesión de dominio, no de frecuencia de cambio.
 */
export const useTableGrouping = ({
  activeSheetKey,
  headers,
  visibleHeaders,
  sheetConfig,
  saveConfig,
  groupByColumn,
  setGroupByColumn,
  setGroupByDirection,
  isLoading,
  activeView = activeSheetKey
}: {
  activeSheetKey: string;
  headers: string[];
  visibleHeaders: string[];
  sheetConfig: SheetConfig;
  saveConfig: (config: SheetConfig) => void;
  groupByColumn: string;
  setGroupByColumn: (col: string) => void;
  setGroupByDirection: (dir: 'asc' | 'desc') => void;
  isLoading?: boolean;
  activeView?: string;
}) => {
  const persistGrouping = useCallback((partial: { groupByColumn?: string; groupByDirection?: 'asc' | 'desc' }) => {
    const prevSetting =
      sheetConfig.tableGroupings?.[activeSheetKey] ||
      sheetConfig.tableGroupings?.[activeView] ||
      {};
    const nextSetting = { ...prevSetting, ...partial };
    saveConfig({
      ...sheetConfig,
      tableGroupings: {
        ...(sheetConfig.tableGroupings || {}),
        // Doble clave (título de hoja y vista): la activa puede cambiar
        // entre carga y título resuelto; ambas deben encontrar el valor.
        [activeSheetKey]: nextSetting,
        ...(activeView !== activeSheetKey ? { [activeView]: nextSetting } : {}),
      }
    });
  }, [activeSheetKey, activeView, sheetConfig, saveConfig]);

  // Última elección explícita del usuario en esta sesión. La hidratación
  // desde la config guardada (otra clave de hoja, merge de nube tardío) no
  // debe pisarla: si llega un valor guardado distinto, se ignora.
  const userSetGroupByColumnRef = useRef<string | null>(null);

  const handleSetGroupByColumn = useCallback((col: string, persist = true) => {
    const schemaForTable = findTableSchema(activeSheetKey, sheetConfig);
    const resolved = col === 'none' ? 'none' : (resolveColumnInHeaders(col, headers, schemaForTable, sheetConfig.customAliases) || col);
    userSetGroupByColumnRef.current = resolved;
    setGroupByColumn(resolved);
    if (persist) {
      persistGrouping({ groupByColumn: resolved });
    }
  }, [activeSheetKey, headers, sheetConfig, persistGrouping, setGroupByColumn]);

  const handleSetGroupByDirection = useCallback((dir: 'asc' | 'desc', persist = true) => {
    setGroupByDirection(dir);
    if (persist) {
      persistGrouping({ groupByDirection: dir });
    }
  }, [persistGrouping, setGroupByDirection]);

  const savedGroupByColumn =
    sheetConfig.tableGroupings?.[activeSheetKey]?.groupByColumn ??
    sheetConfig.tableGroupings?.[activeView]?.groupByColumn;
  const savedGroupByDirection =
    sheetConfig.tableGroupings?.[activeSheetKey]?.groupByDirection ??
    sheetConfig.tableGroupings?.[activeView]?.groupByDirection;

  // Hidratar cuando cambia savedGroupByColumn (ej. config de la nube llega tarde) o al cambiar de hoja.
  // Guardas anti-reversión:
  // - Una elección explícita del usuario en esta sesión manda sobre el valor
  //   guardado que llegue después (merge de nube, otra clave de hoja).
  // - sheetConfig fuera de las dependencias: cada guardado crea un objeto
  //   nuevo y re-disparaba este efecto pisando la selección recién hecha.
  useEffect(() => {
    if (!savedGroupByColumn || savedGroupByColumn === 'none') return;
    const schemaForTable = findTableSchema(activeSheetKey, sheetConfig);
    const resolved = resolveColumnInHeaders(savedGroupByColumn, headers, schemaForTable, sheetConfig.customAliases);
    const userChoice = userSetGroupByColumnRef.current;
    if (userChoice !== null && resolved !== userChoice) return;
    // Contexto por módulo: si la columna guardada no existe en esta tabla
    // (ej. la de Vencimientos al entrar a Incidencias), esta vista parte
    // sin agrupar en vez de heredar la configuración ajena.
    if (resolved && !headers.includes(resolved)) {
      if (userChoice === null) {
        setGroupByColumn('none');
        setGroupByDirection('asc');
      }
      return;
    }
    if (resolved) {
      setGroupByColumn(resolved);
      setGroupByDirection(savedGroupByDirection || 'asc');
    } else if (userChoice === null) {
      setGroupByColumn('none');
      setGroupByDirection('asc');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSheetKey, headers, savedGroupByColumn, savedGroupByDirection, setGroupByColumn, setGroupByDirection]);

  // Contexto por módulo: la agrupación activa debe existir en esta tabla.
  // Si el estado restaurado de la vista trae una columna ajena (ej. la de
  // Vencimientos en Incidencias), se limpia en vez de agrupar todo como
  // "(Sin asignar)".
  useEffect(() => {
    // Durante la carga/cambio de vista los encabezados aún son de la vista
    // anterior: validar ahí borraría la agrupación legítima recién restaurada.
    if (isLoading) return;
    if (!groupByColumn || groupByColumn === 'none') return;
    const schemaForTable = findTableSchema(activeSheetKey, sheetConfig);
    const resolved = resolveColumnInHeaders(groupByColumn, headers, schemaForTable, sheetConfig.customAliases);
    if (!resolved || !headers.includes(resolved)) {
      setGroupByColumn('none');
      setGroupByDirection('asc');
    }
  }, [groupByColumn, headers, activeSheetKey, sheetConfig, setGroupByColumn, setGroupByDirection, isLoading]);

  // La columna de agrupación se oculta del cuerpo de la tabla: ya aparece en la
  // cabecera del grupo, repetirla añade ruido.
  const effectiveVisibleHeaders = useMemo(() => {
    if (groupByColumn && groupByColumn !== 'none') {
      const schemaForTable = findTableSchema(activeSheetKey, sheetConfig);
      const resolved = resolveColumnInHeaders(groupByColumn, headers, schemaForTable, sheetConfig.customAliases) || groupByColumn;
      const lowerGroup = resolved.toLowerCase().trim();
      return visibleHeaders.filter(h => h !== groupByColumn && h !== resolved && h.toLowerCase().trim() !== lowerGroup);
    }
    return visibleHeaders;
  }, [visibleHeaders, groupByColumn, headers, activeSheetKey, sheetConfig]);

  return { handleSetGroupByColumn, handleSetGroupByDirection, effectiveVisibleHeaders };
};
