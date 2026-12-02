import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { InventoryItem, TableSlice } from '../types';

/**
 * Estado de apertura de los modales y paneles de UI del dashboard.
 *
 * Antes vivían como ~19 `useState` dentro de `InventoryDashboard` y se
 * publicaban en el value del contexto. Medido en navegador real: abrir un modal
 * de UI pura ("Configuración global") costaba 2 renders del cuerpo del dashboard
 * (2.270 líneas) y 2 de `InventoryTable`, más una long task de ~54 ms. El
 * disparador es que el value del contexto cambiaba en el dashboard, que arrastra
 * por cascada la tabla, aunque el modal no muestre datos.
 *
 * El estado se separa de las acciones a propósito:
 *
 * - `ModalsStateContext` cambia al abrir/cerrar. Solo lo leen los componentes que
 *   realmente pintan según el flag (`DashboardModalsManager`, `DashboardMobileDrawer`).
 * - `ModalsActionsContext` es un bundle de setters de `useState` (identidad
 *   estable por contrato de React). Los componentes que solo *abren* modales
 *   (el dashboard, el top nav, la barra flotante…) lo consumen sin suscribirse
 *   al estado, así que abrir un modal ya no los re-renderiza.
 */
export type GlobalConfigTab = 'sheets' | 'dictionary' | 'bulkActions' | 'capabilities' | 'globalModules' | 'backendMirror' | 'environment';
export type GmailDraftPreset = 'GENERAL' | 'CANJE_PROVEEDOR' | 'DRENAJE_PM';

interface ModalsState {
  isPmReportOpen: boolean;
  isScriptModalOpen: boolean;
  isConfigOpen: boolean;
  configInitialTab: GlobalConfigTab;
  isScannerOpen: boolean;
  isMobilePistoleoOpen: boolean;
  isBulkEditOpen: boolean;
  isGmailModalOpen: boolean;
  gmailModalItems: InventoryItem[];
  gmailDraftPreset: GmailDraftPreset;
  isWhatsAppModalOpen: boolean;
  whatsAppModalItems: InventoryItem[];
  isColumnManagerOpen: boolean;
  isQuickTraspasoOpen: boolean;
  quickTraspasoItem: InventoryItem | null;
  isTicketConfigOpen: boolean;
  isBulkImportOpen: boolean;
  isBulkActionsConfigOpen: boolean;
  isStockCountOpen: boolean;
  isSyncAuditOpen: boolean;
  isMobileMenuOpen: boolean;
  isSliceManagerOpen: boolean;
  isSliceModalOpen: boolean;
  editingSliceModalItem: TableSlice | null;
  isRelationalMenuOpen: boolean;
  relationalEntity: { type: 'proveedor' | 'bodega' | 'sku' | 'categoria'; value: string } | null;
  isBluetoothPrinterOpen: boolean;
  bluetoothPrinterItems: InventoryItem[];
  isFormatRulesModalOpen: boolean;
  isCommandPaletteOpen: boolean;
  isAutomationModalOpen: boolean;
}

interface ModalsActions {
  setIsPmReportOpen: (open: boolean) => void;
  setIsScriptModalOpen: (open: boolean) => void;
  setIsConfigOpen: (open: boolean) => void;
  openConfigModal: (tab?: GlobalConfigTab) => void;
  setIsScannerOpen: (open: boolean) => void;
  setIsMobilePistoleoOpen: (open: boolean) => void;
  setIsBulkEditOpen: (open: boolean) => void;
  setIsGmailModalOpen: (open: boolean) => void;
  setGmailModalItems: (items: InventoryItem[]) => void;
  setIsWhatsAppModalOpen: (open: boolean) => void;
  setWhatsAppModalItems: (items: InventoryItem[]) => void;
  setIsColumnManagerOpen: (open: boolean) => void;
  setIsQuickTraspasoOpen: (open: boolean) => void;
  setQuickTraspasoItem: (item: InventoryItem | null) => void;
  setIsTicketConfigOpen: (open: boolean) => void;
  setIsBulkImportOpen: (open: boolean) => void;
  setIsBulkActionsConfigOpen: (open: boolean) => void;
  setIsStockCountOpen: (open: boolean) => void;
  setIsSyncAuditOpen: (open: boolean) => void;
  setIsMobileMenuOpen: (open: boolean) => void;
  setIsSliceManagerOpen: (open: boolean) => void;
  setIsSliceModalOpen: (open: boolean) => void;
  setEditingSliceModalItem: (slice: TableSlice | null) => void;
  setIsBluetoothPrinterOpen: (open: boolean) => void;
  setBluetoothPrinterItems: (items: InventoryItem[]) => void;
  openBluetoothPrinter: (items?: InventoryItem[]) => void;
  setIsFormatRulesModalOpen: (open: boolean) => void;
  setIsCommandPaletteOpen: (open: boolean) => void;
  setIsAutomationModalOpen: (open: boolean) => void;

  /** Abre el editor de slices con el slice a editar (o null para crear). */
  openSliceEditor: (slice: TableSlice | null) => void;

  /** Abre traspaso con el item ya cargado. Identidad estable: se pasa a cada fila. */
  openQuickTraspaso: (item: InventoryItem) => void;
  openWhatsApp: (item: InventoryItem) => void;
  openEmail: (item: InventoryItem, preset?: GmailDraftPreset) => void;
  openSupplierCanjeDraft: (items: InventoryItem[]) => void;
  openRelationalMenu: (type: 'proveedor' | 'bodega' | 'sku' | 'categoria', value: string) => void;
  closeRelationalMenu: () => void;
}

const ModalsStateContext = createContext<ModalsState | null>(null);
const ModalsActionsContext = createContext<ModalsActions | null>(null);

const NOOP_STATE: ModalsState = {
  isPmReportOpen: false, isScriptModalOpen: false, isConfigOpen: false,
  configInitialTab: 'sheets',
  isScannerOpen: false, isMobilePistoleoOpen: false, isBulkEditOpen: false,
  isGmailModalOpen: false, gmailModalItems: [], gmailDraftPreset: 'GENERAL', isWhatsAppModalOpen: false,
  whatsAppModalItems: [], isColumnManagerOpen: false, isQuickTraspasoOpen: false,
  quickTraspasoItem: null, isTicketConfigOpen: false, isBulkImportOpen: false,
  isBulkActionsConfigOpen: false, isStockCountOpen: false, isSyncAuditOpen: false,
  isMobileMenuOpen: false, isSliceManagerOpen: false, isSliceModalOpen: false,
  editingSliceModalItem: null, isRelationalMenuOpen: false, relationalEntity: null,
  isBluetoothPrinterOpen: false, bluetoothPrinterItems: [],
  isFormatRulesModalOpen: false, isCommandPaletteOpen: false,
  isAutomationModalOpen: false
};

export const ModalsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isPmReportOpen, setIsPmReportOpen] = useState(false);
  const [isScriptModalOpen, setIsScriptModalOpen] = useState(false);
  const [isConfigOpenState, setIsConfigOpenState] = useState(false);
  const [configInitialTab, setConfigInitialTab] = useState<GlobalConfigTab>('sheets');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isMobilePistoleoOpen, setIsMobilePistoleoOpen] = useState(false);
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const [isGmailModalOpenState, setIsGmailModalOpenState] = useState(false);
  const [gmailModalItems, setGmailModalItems] = useState<InventoryItem[]>([]);
  const [gmailDraftPreset, setGmailDraftPreset] = useState<GmailDraftPreset>('GENERAL');

  const setIsGmailModalOpen = useCallback((open: boolean) => {
    if (!open) setGmailDraftPreset('GENERAL');
    setIsGmailModalOpenState(open);
  }, []);
  const isGmailModalOpen = isGmailModalOpenState;
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsAppModalItems, setWhatsAppModalItems] = useState<InventoryItem[]>([]);
  const [isColumnManagerOpen, setIsColumnManagerOpen] = useState(false);
  const [isQuickTraspasoOpen, setIsQuickTraspasoOpen] = useState(false);
  const [quickTraspasoItem, setQuickTraspasoItem] = useState<InventoryItem | null>(null);
  const [isTicketConfigOpen, setIsTicketConfigOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);

  const openConfigModal = useCallback((tab: GlobalConfigTab = 'sheets') => {
    setConfigInitialTab(tab);
    setIsConfigOpenState(true);
  }, []);

  const setIsConfigOpen = useCallback((open: boolean) => {
    if (open) setConfigInitialTab('sheets');
    setIsConfigOpenState(open);
  }, []);

  const setIsBulkActionsConfigOpen = useCallback((open: boolean) => {
    if (open) {
      setConfigInitialTab('bulkActions');
      setIsConfigOpenState(true);
    } else {
      setIsConfigOpenState(false);
    }
  }, []);

  const isConfigOpen = isConfigOpenState;
  const isBulkActionsConfigOpen = isConfigOpenState && configInitialTab === 'bulkActions';
  const [isStockCountOpen, setIsStockCountOpen] = useState(false);
  const [isSyncAuditOpen, setIsSyncAuditOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSliceManagerOpen, setIsSliceManagerOpen] = useState(false);
  const [isSliceModalOpen, setIsSliceModalOpen] = useState(false);
  const [editingSliceModalItem, setEditingSliceModalItem] = useState<TableSlice | null>(null);
  const [isRelationalMenuOpen, setIsRelationalMenuOpen] = useState(false);
  const [relationalEntity, setRelationalEntity] = useState<{ type: 'proveedor' | 'bodega' | 'sku' | 'categoria'; value: string } | null>(null);
  const [isBluetoothPrinterOpen, setIsBluetoothPrinterOpen] = useState(false);
  const [bluetoothPrinterItems, setBluetoothPrinterItems] = useState<InventoryItem[]>([]);
  const [isFormatRulesModalOpen, setIsFormatRulesModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isAutomationModalOpen, setIsAutomationModalOpen] = useState(false);

  const openBluetoothPrinter = useCallback((items?: InventoryItem[]) => {
    if (items && items.length > 0) {
      setBluetoothPrinterItems(items);
    }
    setIsBluetoothPrinterOpen(true);
  }, []);

  const openRelationalMenu = useCallback((type: 'proveedor' | 'bodega' | 'sku' | 'categoria', value: string) => {
    setRelationalEntity({ type, value });
    setIsRelationalMenuOpen(true);
  }, []);

  const closeRelationalMenu = useCallback(() => {
    setIsRelationalMenuOpen(false);
    setRelationalEntity(null);
  }, []);

  const state = useMemo<ModalsState>(() => ({
    isPmReportOpen, isScriptModalOpen, isConfigOpen, configInitialTab, isScannerOpen,
    isMobilePistoleoOpen, isBulkEditOpen, isGmailModalOpen, gmailModalItems, gmailDraftPreset,
    isWhatsAppModalOpen, whatsAppModalItems, isColumnManagerOpen,
    isQuickTraspasoOpen, quickTraspasoItem, isTicketConfigOpen, isBulkImportOpen,
    isBulkActionsConfigOpen, isStockCountOpen, isSyncAuditOpen, isMobileMenuOpen,
    isSliceManagerOpen, isSliceModalOpen, editingSliceModalItem,
    isRelationalMenuOpen, relationalEntity,
    isBluetoothPrinterOpen, bluetoothPrinterItems,
    isFormatRulesModalOpen, isCommandPaletteOpen, isAutomationModalOpen,
  }), [
    isPmReportOpen, isScriptModalOpen, isConfigOpen, configInitialTab, isScannerOpen,
    isMobilePistoleoOpen, isBulkEditOpen, isGmailModalOpen, gmailModalItems, gmailDraftPreset,
    isWhatsAppModalOpen, whatsAppModalItems, isColumnManagerOpen,
    isQuickTraspasoOpen, quickTraspasoItem, isTicketConfigOpen, isBulkImportOpen,
    isBulkActionsConfigOpen, isStockCountOpen, isSyncAuditOpen, isMobileMenuOpen,
    isSliceManagerOpen, isSliceModalOpen, editingSliceModalItem,
    isRelationalMenuOpen, relationalEntity,
    isBluetoothPrinterOpen, bluetoothPrinterItems,
    isFormatRulesModalOpen, isCommandPaletteOpen, isAutomationModalOpen,
  ]);

  const openSliceEditor = useCallback((slice: TableSlice | null) => {
    setEditingSliceModalItem(slice);
    setIsSliceModalOpen(true);
  }, []);

  const openQuickTraspaso = useCallback((item: InventoryItem) => {
    setQuickTraspasoItem(item);
    setIsQuickTraspasoOpen(true);
  }, []);

  const openWhatsApp = useCallback((item: InventoryItem) => {
    setWhatsAppModalItems([item]);
    setIsWhatsAppModalOpen(true);
  }, []);

  const openEmail = useCallback((item: InventoryItem, preset: GmailDraftPreset = 'GENERAL') => {
    setGmailDraftPreset(preset);
    setGmailModalItems([item]);
    setIsGmailModalOpenState(true);
  }, []);

  const openSupplierCanjeDraft = useCallback((items: InventoryItem[]) => {
    setGmailDraftPreset('CANJE_PROVEEDOR');
    setGmailModalItems(items);
    setIsGmailModalOpenState(true);
  }, []);

  // Los setters de useState son estables; listarlos como dependencias mantiene
  // el value inmutable entre renders sin engañar a exhaustive-deps.
  const actions = useMemo<ModalsActions>(() => ({
    setIsPmReportOpen, setIsScriptModalOpen, setIsConfigOpen, openConfigModal, setIsScannerOpen,
    setIsMobilePistoleoOpen, setIsBulkEditOpen, setIsGmailModalOpen, setGmailModalItems,
    setIsWhatsAppModalOpen, setWhatsAppModalItems, setIsColumnManagerOpen,
    setIsQuickTraspasoOpen, setQuickTraspasoItem, setIsTicketConfigOpen,
    setIsBulkImportOpen, setIsBulkActionsConfigOpen, setIsStockCountOpen,
    setIsSyncAuditOpen, setIsMobileMenuOpen,
    setIsSliceManagerOpen, setIsSliceModalOpen, setEditingSliceModalItem,
    setIsBluetoothPrinterOpen, setBluetoothPrinterItems, openBluetoothPrinter,
    setIsFormatRulesModalOpen, setIsCommandPaletteOpen, setIsAutomationModalOpen,
    openSliceEditor, openQuickTraspaso, openWhatsApp, openEmail, openSupplierCanjeDraft,
    openRelationalMenu, closeRelationalMenu,
  }), [setIsConfigOpen, openConfigModal, setIsGmailModalOpen, setIsBulkActionsConfigOpen, openSliceEditor, openQuickTraspaso, openWhatsApp, openEmail, openSupplierCanjeDraft, openRelationalMenu, closeRelationalMenu, openBluetoothPrinter]);

  return (
    <ModalsActionsContext.Provider value={actions}>
      <ModalsStateContext.Provider value={state}>{children}</ModalsStateContext.Provider>
    </ModalsActionsContext.Provider>
  );
};

/** Estado de los modales. Solo para quien pinta según el flag. */
export function useModalsState(): ModalsState {
  return useContext(ModalsStateContext) ?? NOOP_STATE;
}

/** Setters. Identidad estable: consumirlo no re-renderiza al abrir un modal. */
export function useModalsActions(): ModalsActions {
  const ctx = useContext(ModalsActionsContext);
  return ctx ?? NOOP_ACTIONS;
}

const noop = () => {};
const NOOP_ACTIONS: ModalsActions = {
  setIsPmReportOpen: noop, setIsScriptModalOpen: noop, setIsConfigOpen: noop, openConfigModal: noop,
  setIsScannerOpen: noop, setIsMobilePistoleoOpen: noop, setIsBulkEditOpen: noop,
  setIsGmailModalOpen: noop, setGmailModalItems: noop, setIsWhatsAppModalOpen: noop,
  setWhatsAppModalItems: noop, setIsColumnManagerOpen: noop, setIsQuickTraspasoOpen: noop,
  setQuickTraspasoItem: noop, setIsTicketConfigOpen: noop, setIsBulkImportOpen: noop,
  setIsBulkActionsConfigOpen: noop, setIsStockCountOpen: noop, setIsSyncAuditOpen: noop,
  setIsMobileMenuOpen: noop, setIsSliceManagerOpen: noop, setIsSliceModalOpen: noop,
  setEditingSliceModalItem: noop, setIsBluetoothPrinterOpen: noop, setBluetoothPrinterItems: noop,
  openBluetoothPrinter: noop, openSliceEditor: noop,
  setIsFormatRulesModalOpen: noop,
  setIsCommandPaletteOpen: noop,
  setIsAutomationModalOpen: noop,
  openQuickTraspaso: noop, openWhatsApp: noop, openEmail: noop, openSupplierCanjeDraft: noop,
  openRelationalMenu: noop, closeRelationalMenu: noop,
};