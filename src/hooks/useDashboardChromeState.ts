import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { STORAGE_KEYS, readStorage, writeStorage, readRawStorage, writeRawStorage, tableDensitySchema, tableDensityByViewSchema, detailDrawerPositionSchema, filterBarConfigSchema, DetailDrawerPosition, TableDensity } from '../utils/appStorage';
import type { FilterBarConfig } from '../types';

/**
 * Estado de "chrome" del dashboard: sidebar, visibilidad de filtros,
 * preferencias de la barra de filtros, densidad de tabla, ubicación del panel de detalle y vista resumida. Son flags de presentación puros, sin
 * relación con los datos, por lo que se agrupan y persisten de forma aislada.
 */
export const useDashboardChromeState = ({
  headers,
  setVisibleColumns,
  showAllColumns,
  showToast,
  activeView
}: {
  headers: string[];
  setVisibleColumns: (cols: string[]) => void;
  showAllColumns: () => void;
  showToast: (msg: string, type: 'info' | 'success' | 'error', title?: string) => void;
  activeView: string;
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(true);
  // Opción 3: Modo Minimalista Integrado en Cabecera (paneles flotantes colapsados por defecto)
  const [areFiltersVisible, setAreFiltersVisible] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.FILTERS_VISIBLE, z.boolean(), false)
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.FILTERS_VISIBLE, areFiltersVisible);
  }, [areFiltersVisible]);

  // Preferencias de la barra de filtros: locales e instantáneas (sin nube).
  const [filterBarConfig, setFilterBarConfigState] = useState<FilterBarConfig>(() =>
    readStorage<FilterBarConfig>(STORAGE_KEYS.FILTER_BAR_CONFIG, filterBarConfigSchema, {})
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.FILTER_BAR_CONFIG, filterBarConfig);
  }, [filterBarConfig]);

  const setFilterBarConfig = useCallback((partial: Partial<FilterBarConfig>) => {
    setFilterBarConfigState((prev) => ({ ...prev, ...partial }));
  }, []);

  const [isSchemaLoading, setIsSchemaLoading] = useState(false);
  const [isSummaryView, setIsSummaryView] = useState<boolean>(false);

  // Densidad por módulo: cada vista recuerda la suya; las vistas sin
  // elección propia heredan el valor global legado (antes único).
  const [legacyDensity] = useState<TableDensity>(() =>
    readRawStorage<TableDensity>(
      STORAGE_KEYS.TABLE_DENSITY,
      tableDensitySchema,
      'comfortable'
    )
  );

  const [densityByView, setDensityByView] = useState<Record<string, TableDensity>>(() =>
    readStorage<Record<string, TableDensity>>(
      STORAGE_KEYS.TABLE_DENSITY_BY_VIEW,
      tableDensityByViewSchema,
      {}
    )
  );

  useEffect(() => {
    writeStorage(STORAGE_KEYS.TABLE_DENSITY_BY_VIEW, densityByView);
  }, [densityByView]);

  const tableDensity: TableDensity = densityByView[activeView] ?? legacyDensity;

  const setTableDensity = useCallback((density: TableDensity) => {
    setDensityByView((prev) => ({ ...prev, [activeView]: density }));
    writeRawStorage(STORAGE_KEYS.TABLE_DENSITY, density);
  }, [activeView]);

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
    isSchemaLoading,
    setIsSchemaLoading,
    isSummaryView,
    setIsSummaryView,
    filterBarConfig,
    setFilterBarConfig,
    tableDensity,
    setTableDensity,
    detailDrawerPosition,
    setDetailDrawerPosition,
    handleToggleSummaryView
  };
};