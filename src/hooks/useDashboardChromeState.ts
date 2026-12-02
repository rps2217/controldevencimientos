import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { STORAGE_KEYS, readStorage, writeStorage, readRawStorage, writeRawStorage, tableDensitySchema, detailDrawerPositionSchema, DetailDrawerPosition } from '../utils/appStorage';

/**
 * Estado de "chrome" del dashboard: sidebar, visibilidad de filtros, modo Zen,
 * densidad de tabla, ubicación del panel de detalle y vista resumida. Son flags de presentación puros, sin
 * relación con los datos, por lo que se agrupan y persisten de forma aislada.
 */
export const useDashboardChromeState = ({
  headers,
  setVisibleColumns,
  showAllColumns,
  showToast
}: {
  headers: string[];
  setVisibleColumns: (cols: string[]) => void;
  showAllColumns: () => void;
  showToast: (msg: string, type: 'info' | 'success' | 'error', title?: string) => void;
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(true);
  // Opción 3: Modo Minimalista Integrado en Cabecera (paneles flotantes colapsados por defecto)
  const [areFiltersVisible, setAreFiltersVisible] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.FILTERS_VISIBLE, z.boolean(), false)
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.FILTERS_VISIBLE, areFiltersVisible);
  }, [areFiltersVisible]);

  const [isShiftMissionsOpen, setIsShiftMissionsOpen] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.SHIFT_MISSIONS_EXPANDED, z.boolean(), false)
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.SHIFT_MISSIONS_EXPANDED, isShiftMissionsOpen);
  }, [isShiftMissionsOpen]);

  const [isSchemaLoading, setIsSchemaLoading] = useState(false);
  const [isSummaryView, setIsSummaryView] = useState<boolean>(false);

  const [tableDensity, setTableDensity] = useState<'comfortable' | 'compact' | 'ultra'>(() =>
    readRawStorage<'comfortable' | 'compact' | 'ultra'>(
      STORAGE_KEYS.TABLE_DENSITY,
      tableDensitySchema,
      'compact'
    )
  );

  useEffect(() => {
    writeRawStorage(STORAGE_KEYS.TABLE_DENSITY, tableDensity);
  }, [tableDensity]);

  const [detailDrawerPosition, setDetailDrawerPosition] = useState<DetailDrawerPosition>(() =>
    readRawStorage<DetailDrawerPosition>(
      STORAGE_KEYS.DETAIL_DRAWER_POSITION,
      detailDrawerPositionSchema,
      'right'
    )
  );

  useEffect(() => {
    writeRawStorage(STORAGE_KEYS.DETAIL_DRAWER_POSITION, detailDrawerPosition);
  }, [detailDrawerPosition]);

  const [isZenMode, setIsZenMode] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.ZEN_MODE, z.boolean(), false)
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.ZEN_MODE, isZenMode);
  }, [isZenMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isZenMode) {
        setIsZenMode(false);
        showToast('Modo Zen desactivado', 'info', 'Enfoque');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZenMode, showToast]);

  const handleToggleSummaryView = useCallback(() => {
    if (!isSummaryView) {
      const keyCols = headers.filter(h => {
        const clean = h.toLowerCase();
        return /sku|código|codigo|descrip|producto|cant|unidades|stock|vencimiento|fecha_vc|pol[ií]tica|estado/i.test(clean);
      });
      if (keyCols.length > 0) {
        setVisibleColumns(keyCols);
      }
      setIsSummaryView(true);
      showToast('Vista Resumida activada: mostrando columnas indispensables', 'info', 'Densidad de Vista');
    } else {
      showAllColumns();
      setIsSummaryView(false);
      showToast('Vista Completa activada: mostrando todas las columnas', 'info', 'Densidad de Vista');
    }
  }, [isSummaryView, headers, setVisibleColumns, showAllColumns, showToast]);

  return {
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    areFiltersVisible,
    setAreFiltersVisible,
    isShiftMissionsOpen,
    setIsShiftMissionsOpen,
    isSchemaLoading,
    setIsSchemaLoading,
    isSummaryView,
    setIsSummaryView,
    tableDensity,
    setTableDensity,
    detailDrawerPosition,
    setDetailDrawerPosition,
    isZenMode,
    setIsZenMode,
    handleToggleSummaryView
  };
};