import React, { createContext, useContext } from 'react';
import {
  InventoryItem,
  SheetConfig,
  SheetRecord,
  SpreadsheetMetadata,
  SheetProperties,
  EventCategory,
  GlobalTicketConfig,
  ViewTicketConfig,
  TableCapability
} from '../types';
import type { BulkActionContext } from '../utils/bulkActionsRegistry';
import type { CalculationColumnsContext } from '../utils/pureCalculations';
import type { ColumnMetadata } from '../hooks/usePrecomputedColumns';
import type { ImportConsolidationMode } from '../utils/cuVcConsolidator';
import type { PolicyDivergenceItem } from '../utils/localRelationalStore';

export interface DashboardDataContextType {
  sheetConfig: SheetConfig;
  setSheetConfig: React.Dispatch<React.SetStateAction<SheetConfig>>;
  saveConfig: (newConfig: SheetConfig) => void;
  metadata: SpreadsheetMetadata | null;
  activeSheet: SheetProperties | null;
  setActiveSheet: React.Dispatch<React.SetStateAction<SheetProperties | null>>;
  headers: string[];
  allTableHeaders: string[];
  setHeaders: React.Dispatch<React.SetStateAction<string[]>>;
  visibleHeaders: string[];
  effectiveVisibleHeaders?: string[];
  visibleColumnMeta?: ColumnMetadata[];
  allMainItems: InventoryItem[];
  items: InventoryItem[];
  setAllMainItems: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  setItems: React.Dispatch<React.SetStateAction<InventoryItem[]>>;
  products: SheetRecord[];
  setProducts: React.Dispatch<React.SetStateAction<SheetRecord[]>>;
  policies: SheetRecord[];
  setPolicies: React.Dispatch<React.SetStateAction<SheetRecord[]>>;
  filteredItems: InventoryItem[];
  drainageReportItems?: InventoryItem[];
  pmMetrics?: Record<string, any>;
  eventResolutionMetrics?: { pending?: number; completed?: number; total?: number };
  domainItemsCount?: number;
  tableCapabilities?: Set<TableCapability>;
  columnLabelsMap?: Record<string, string>;
  columnsContext?: CalculationColumnsContext;
  bulkActionCtx?: BulkActionContext;
  phoneCol?: string | null;
  emailCol?: string | null;
  frcBodCol?: string | null;
  globalTicketConfig?: GlobalTicketConfig;
  fetchData: (config?: SheetConfig, view?: string, force?: boolean) => Promise<void>;
  handleDelete: (item: InventoryItem) => Promise<void>;
  handleInlineSave?: (item: InventoryItem, columnHeader?: string, newValue?: string) => Promise<void>;
  handleBulkDelete?: () => Promise<void>;
  handleReconcileWithCatalog?: () => Promise<void>;
  handleSyncPolicyDivergences?: (divergences?: PolicyDivergenceItem[]) => Promise<void>;
  handleApplyBulkEdit?: (values: { frc_n: string; n_traspaso: string; tipo_evento: string; frc_bod: string }) => Promise<void>;
  handlePrintTicket: (items: InventoryItem[], mode?: 'standard' | 'barcode') => void;
  handleOpenModal: (item?: InventoryItem, prefillSku?: string, initialCategory?: EventCategory) => void;
  handleOpenCopyModal?: (item: InventoryItem) => void;
  handleSavePistoleoItem?: (formData: Record<string, string>, targetExistingItem?: InventoryItem) => Promise<void>;
  handleSaveQuickTraspaso?: (item: InventoryItem, traspasoNumber: string) => Promise<void>;
  handleSaveTicketConfig?: (view: string, newConfig: ViewTicketConfig) => void;
  handleUniversalImportConfirmed?: (mappedRows: SheetRecord[], mode?: ImportConsolidationMode) => Promise<void>;
  handleSyncRowsToVencimientos?: (rows: SheetRecord[]) => Promise<void>;
}

const DashboardDataContext = createContext<DashboardDataContextType | undefined>(undefined);

export const DashboardDataProvider: React.FC<{ children: React.ReactNode; value: DashboardDataContextType }> = ({ children, value }) => (
  <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>
);

export const useDashboardData = () => {
  const context = useContext(DashboardDataContext);
  if (!context) throw new Error('useDashboardData must be used within a DashboardDataProvider');
  return context;
};
