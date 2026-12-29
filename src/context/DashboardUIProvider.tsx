import React, { createContext, useContext } from 'react';
import { EventCategory, FilterBarConfig, InventoryItem } from '../types';
import type { ConnectionHealthStatus } from '../hooks/useOfflineSync';
import type { DetailDrawerPosition } from '../utils/appStorage';
import type { OfflineMutation, AuditLogEntry } from '../db/indexedDbService';
import type { ManageableColumn } from '../hooks/useColumnManager';
import type { DisplayRow } from '../features/inventory/hooks/useInventoryFiltering';
import type { GmailDraftPreset } from './ModalsContext';
import type { VirtualItem } from '@tanstack/react-virtual';

export interface DashboardUIContextType {
  activeView: string;
  currentPage?: number;
  pageSize?: number | 'all';
  setCurrentPage?: React.Dispatch<React.SetStateAction<number>>;
  setActiveView: (view: string, searchTermOverride?: string) => void;
  otherSheets?: string[];
  isSidebarCollapsed?: boolean;
  setIsSidebarCollapsed?: React.Dispatch<React.SetStateAction<boolean>>;
  isModalOpen: boolean;
  setIsModalOpen: (open: boolean) => void;
  isSaving: boolean;
  loading: boolean;
  error?: string | null;
  isOffline: boolean;
  isSyncing: boolean;
  latencyMs?: number | null;
  connectionStatus?: ConnectionHealthStatus;
  healthErrorMessage?: string | null;
  offlineQueue?: OfflineMutation[];
  auditLog?: AuditLogEntry[];
  failedMutations?: OfflineMutation[];
  failedCount?: number;
  lastCachedAt?: string | null;
  testConnectionHealth?: () => Promise<{ success: boolean; latencyMs: number; status: ConnectionHealthStatus; error?: string }>;
  syncQueue?: () => Promise<{ success: boolean; count: number; errors: string[] }>;
  removeMutation?: (id: string) => Promise<void>;
  discardMutation?: (id: string) => Promise<OfflineMutation | null>;
  discardAllFailedMutations?: () => Promise<number>;
  retryMutation?: (id: string) => Promise<{ success: boolean; count: number; errors: string[] }>;
  retryAllFailedMutations?: () => Promise<{ success: boolean; count: number; errors: string[] }>;
  forkMutationAsAppend?: (id: string) => Promise<OfflineMutation | null>;
  clearQueue?: () => Promise<void>;
  clearAuditLog?: () => Promise<void>;
  handleSyncOfflineQueue?: () => Promise<void>;
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info', title?: string) => void;
  selectedProduct?: InventoryItem | null;
  setSelectedProduct?: React.Dispatch<React.SetStateAction<InventoryItem | null>>;
  selectedRowIds?: number[];
  setSelectedRowIds?: React.Dispatch<React.SetStateAction<number[]>>;
  onSelectRow?: (rowIndex: number, selected: boolean) => void;
  onSelectGroupRows?: (rowIndexes: number[], selected: boolean) => void;
  onClickItem?: (item: InventoryItem) => void;
  isInlineEditMode?: boolean;
  setIsInlineEditMode?: React.Dispatch<React.SetStateAction<boolean>>;
  tableDensity?: 'comfortable' | 'compact' | 'ultra';
  setTableDensity?: (density: 'comfortable' | 'compact' | 'ultra') => void;
  detailDrawerPosition?: DetailDrawerPosition;
  setDetailDrawerPosition?: React.Dispatch<React.SetStateAction<DetailDrawerPosition>>;
  filterBarConfig?: FilterBarConfig;
  setFilterBarConfig?: (partial: Partial<FilterBarConfig>) => void;
  isSummaryView?: boolean;
  handleToggleSummaryView?: () => void;
  areFiltersVisible?: boolean;
  setAreFiltersVisible?: React.Dispatch<React.SetStateAction<boolean>>;
  isWorkerProcessing?: boolean;
  isRelationalActive?: boolean;
  hiddenColumns?: Record<string, string[]>;
  allManageableColumns?: ManageableColumn[];
  toggleVisibility?: (col: string) => void;
  moveColumn?: (colId: string, direction: 'up' | 'down') => void;
  showAllColumns?: () => void;
  resetColumnOrder?: () => void;
  handleColumnDrop?: (dragged: string, target: string) => void;
  hasCustomColWidths?: boolean;
  handleResetColWidths?: () => void;
  handleToggleStickyColumns?: () => void;
  tableContainerRef?: React.RefObject<HTMLDivElement | null>;
  getColWidth?: (colId: string, headerName?: string, type?: string) => number;
  handleStartResize?: (colId: string, initialWidth: number, e: React.MouseEvent) => void;
  handleAutoFitColumn?: (colId: string, headerName?: string) => void;
  resizingCol?: {
    sheetKey: string;
    colId: string;
    startX: number;
    startWidth: number;
    currentWidth: number;
  } | null;
  draggedCol?: string | null;
  setDraggedCol?: React.Dispatch<React.SetStateAction<string | null>>;
  dragOverCol?: string | null;
  setDragOverCol?: React.Dispatch<React.SetStateAction<string | null>>;
  virtualRows?: VirtualItem[];
  paginatedDisplayRows?: DisplayRow[];
  paddingTop?: number;
  paddingBottom?: number;
  toggleGroupCollapse?: (groupKey: string) => void;
  measureElementRef?: (node: HTMLElement | null) => void;
  expandAllGroups?: () => void;
  collapseAllGroups?: () => void;
  collapsedGroups?: Record<string, boolean>;
  groupedItems?: [string, InventoryItem[]][] | null;
  editingItem?: InventoryItem | null;
  setEditingItem?: React.Dispatch<React.SetStateAction<InventoryItem | null>>;
  formData?: Record<string, string>;
  setFormData?: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  formErrors?: Record<string, string>;
  setFormErrors?: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  selectedEventCategory?: EventCategory;
  setSelectedEventCategory?: React.Dispatch<React.SetStateAction<EventCategory>>;
  handleCloseModal?: () => void;
  handleSelectEventCategory?: (cat: EventCategory) => void;
  handleFormChange?: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  handleBatchFormUpdate?: (updates: Record<string, string>) => void;
  handleSave?: (
    e: React.FormEvent,
    options?: {
      keepOpen?: boolean;
      nonBlocking?: boolean;
      formDataOverride?: Record<string, string>;
      onEnqueued?: (mutationId: string) => void;
    }
  ) => Promise<InventoryItem | null | void>;
  onDeleteRow?: (item: InventoryItem, options?: { nonBlocking?: boolean }) => Promise<boolean | void>;
  isWhatsAppEnabled?: boolean;
  isEmailEnabled?: boolean;
  isCopyEnabled?: boolean;
  onOpenQuickTraspaso?: (item: InventoryItem) => void;
  onOpenWhatsApp?: (item: InventoryItem) => void;
  onOpenEmail?: (item: InventoryItem, preset?: GmailDraftPreset) => void;
}

const DashboardUIContext = createContext<DashboardUIContextType | undefined>(undefined);

export const DashboardUIProvider: React.FC<{ children: React.ReactNode; value: DashboardUIContextType }> = ({ children, value }) => (
  <DashboardUIContext.Provider value={value}>{children}</DashboardUIContext.Provider>
);

export const useDashboardUI = () => {
  const context = useContext(DashboardUIContext);
  if (!context) throw new Error('useDashboardUI must be used within a DashboardUIProvider');
  return context;
};
