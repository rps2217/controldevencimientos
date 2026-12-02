import React, { createContext, useContext } from 'react';
import { DynamicMonthRange, EventCategory, SliceFilterConfig, SortConfig, TableSlice } from '../types';
import type { FilterOption } from '../components/views/ColumnFilterMenu';

export interface DashboardFilterContextType {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  searchableHeaders?: string[];
  activeSliceId: string | null;
  setActiveSliceId: (id: string | null) => void;
  activeSlice?: TableSlice | null;
  currentTableSlices?: TableSlice[];
  visibleTableSlices?: TableSlice[];
  customSlices?: TableSlice[];
  hiddenSliceIds?: string[];
  deletedSliceIds?: string[];
  deletedTableSlices?: TableSlice[];
  sliceCounts?: Record<string, number>;
  handleSelectSlice?: (slice: TableSlice | null) => void;
  handleDeleteSlice?: (sliceId: string) => void;
  handleRestoreSlice?: (sliceId: string) => void;
  handleResetDefaultSlices?: () => void;
  handleToggleSliceVisibility?: (sliceId: string) => void;
  handleSetBulkVisibility?: (sliceIds: string[], visible: boolean) => void;
  handleSaveSlice?: (slice: TableSlice) => void;
  currentFilters?: SliceFilterConfig;
  columnFilters: Record<string, string[]>;
  setColumnFilters: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  columnOptionsMap?: Record<string, FilterOption[]>;
  sortConfig: SortConfig;
  setSortConfig: React.Dispatch<React.SetStateAction<SortConfig>>;
  handleToggleSort?: (column: string) => void;
  groupByColumn: string | null;
  setGroupByColumn: (col: string | null) => void;
  handleSetGroupByColumn?: (col: string) => void;
  groupByDirection: 'asc' | 'desc';
  setGroupByDirection: (dir: 'asc' | 'desc') => void;
  handleSetGroupByDirection?: (dir: 'asc' | 'desc') => void;
  toggleGroupByDirection?: () => void;
  quickChips?: string[];
  activeQuickChip?: string | null;
  setActiveQuickChip?: (chip: string | null) => void;
  eventFilter?: string[];
  setEventFilter?: React.Dispatch<React.SetStateAction<string[]>>;
  onEventFilterClick?: (eventCat: EventCategory, isMulti: boolean) => void;
  pmRadarFilter?: string[];
  setPmRadarFilter?: React.Dispatch<React.SetStateAction<string[]>>;
  onPmRadarFilterClick?: (targetFilter: string, isMulti: boolean) => void;
  eventResolutionFilter?: string[];
  setEventResolutionFilter?: React.Dispatch<React.SetStateAction<string[]>>;
  onEventResolutionFilterClick?: (status: 'pending' | 'completed', isMulti: boolean) => void;
  frcBodValues?: string[];
  frcBodCounts?: Record<string, number>;
  frcBodFilter?: string[];
  setFrcBodFilter?: React.Dispatch<React.SetStateAction<string[]>>;
  onFrcBodFilterClick?: (bodVal: string, isMulti: boolean) => void;
  dynamicMonthFilter?: number[];
  setDynamicMonthFilter?: React.Dispatch<React.SetStateAction<number[]>>;
  dynamicMonthRange?: DynamicMonthRange | null;
  setDynamicMonthRange?: React.Dispatch<React.SetStateAction<DynamicMonthRange | null>>;
  handleFilterToggle?: <T,>(prev: T[], item: T, isMulti?: boolean) => T[];
  hasActiveFilters?: boolean;
  clearAllFilters?: () => void;
}

const DashboardFilterContext = createContext<DashboardFilterContextType | undefined>(undefined);

export const DashboardFilterProvider: React.FC<{ children: React.ReactNode; value: DashboardFilterContextType }> = ({ children, value }) => (
  <DashboardFilterContext.Provider value={value}>{children}</DashboardFilterContext.Provider>
);

export const useDashboardFilter = () => {
  const context = useContext(DashboardFilterContext);
  if (!context) throw new Error('useDashboardFilter must be used within a DashboardFilterProvider');
  return context;
};
