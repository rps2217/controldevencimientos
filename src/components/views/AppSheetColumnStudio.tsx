import React, { useState, useMemo, useCallback } from 'react';
import { Database, Key, Edit3, Search, Sparkles, RefreshCw, CheckSquare, Square, X, ChevronRight, Eye, EyeOff, Lock, Layers, Zap, Plus, Trash2 } from 'lucide-react';
import { 
  SheetConfig, SpreadsheetMetadata, SheetProperties, 
  ColumnSchema, ColumnType, SheetRecord
} from '../../types';
import { getSheetData } from '../../lib/sheets';
import { 
  SAMPLE_HEADERS, 
  SAMPLE_EVENTS_HEADERS, 
  SAMPLE_PRODUCTS, 
  SAMPLE_POLICIES 
} from '../../data/sampleInventory';
import { 
  validateFormulaSyntax
} from '../../utils/appSheetFormulaEngine';
import { ExpressionAssistantModal } from './schema/ExpressionAssistantModal';
import { ColumnInspectorModal } from './schema/ColumnInspectorModal';
import { useConfirm } from '../common/ConfirmDialog';

interface AppSheetColumnStudioProps {
  metadata: SpreadsheetMetadata | null;
  activeSheet: SheetProperties | null;
  setActiveSheet?: (sheet: SheetProperties | null) => void;
  headers: string[];
  setHeaders?: (headers: string[]) => void;
  isSchemaLoading: boolean;
  setIsSchemaLoading: (loading: boolean) => void;
  sheetConfig: SheetConfig;
  saveConfig: (newConfig: SheetConfig) => void;
  activeView: string;
  products?: SheetRecord[];
  policies?: SheetRecord[];
  sampleItems?: any[];
}

export const AppSheetColumnStudio: React.FC<AppSheetColumnStudioProps> = ({
  metadata,
  activeSheet,
  setActiveSheet,
  headers,
  setHeaders,
  isSchemaLoading,
  setIsSchemaLoading,
  sheetConfig,
  saveConfig,
  activeView: _activeView,
  products = [],
  policies = [],
  sampleItems = []
}) => {
  const confirm = useConfirm();
  const [tableSearchQuery, setTableSearchQuery] = useState('');
  const [columnSearchQuery, setColumnSearchQuery] = useState('');
  const [editingColumnHeader, setEditingColumnHeader] = useState<string | null>(null);
  const [formulaAssistantCol, setFormulaAssistantCol] = useState<string | null>(null);
  const [newColumnNameInput, setNewColumnNameInput] = useState('');
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [isAddingVirtualColumn, setIsAddingVirtualColumn] = useState(false);
  const [columnActionError, setColumnActionError] = useState<string | null>(null);

  // Available sheets list excluding internal hidden sheets
  const availableSheets = useMemo(() => {
    if (!metadata?.sheets || metadata.sheets.length === 0) {
      // Default standard sheets if metadata is not yet populated
      return [
        { properties: { sheetId: 1, title: sheetConfig.main || 'Vencimientos_Inventario', hidden: false } },
        { properties: { sheetId: 2, title: sheetConfig.events || 'FRC', hidden: false } },
        { properties: { sheetId: 3, title: sheetConfig.products || 'Catalogo_Productos', hidden: false } },
        { properties: { sheetId: 4, title: sheetConfig.policies || 'Politicas_Canje', hidden: false } }
      ] as any[];
    }
    return metadata.sheets.filter(s => !/^_/i.test(s.properties.title || ''));
  }, [metadata, sheetConfig.main, sheetConfig.events, sheetConfig.products, sheetConfig.policies]);

  // Resolves fallback headers for a given sheet title
  const resolveFallbackHeaders = useCallback((title: string): string[] => {
    if (!title) return [];

    let baseHeaders: string[] = [];
    if (activeSheet?.title === title && headers.length > 0) {
      baseHeaders = [...headers];
    } else if (title === sheetConfig.products || /catalogo|product/i.test(title)) {
      baseHeaders = (products && products.length > 0) 
        ? Object.keys(products[0]).filter(k => !k.startsWith('_')) 
        : Object.keys(SAMPLE_PRODUCTS[0]);
    } else if (title === sheetConfig.policies || /pol[ií]tic|canje/i.test(title)) {
      baseHeaders = (policies && policies.length > 0) 
        ? Object.keys(policies[0]).filter(k => !k.startsWith('_')) 
        : Object.keys(SAMPLE_POLICIES[0]);
    } else if (title === sheetConfig.events || /frc|evento|incidenc/i.test(title)) {
      baseHeaders = [...SAMPLE_EVENTS_HEADERS];
    } else if (title === sheetConfig.recepBultos || /bulto/i.test(title)) {
      baseHeaders = ['TIMESTAMP', 'CODIGO_BULTO', 'ESTADO', 'OPERADOR'];
    } else if (title === sheetConfig.main || /vencimiento/i.test(title)) {
      baseHeaders = headers.length > 0 ? [...headers] : [...SAMPLE_HEADERS];
    }

    // Merge any schema-defined columns (including virtual columns)
    if (sheetConfig.schema?.[title]) {
      const schemaKeys = Object.keys(sheetConfig.schema[title]);
      schemaKeys.forEach(k => {
        if (!baseHeaders.includes(k)) baseHeaders.push(k);
      });
      if (baseHeaders.length === 0) {
        return schemaKeys;
      }
    }

    return baseHeaders;
  }, [sheetConfig, activeSheet, headers, products, policies]);

  // Internal reactive selection of table in studio
  const [selectedSheet, setSelectedSheet] = useState<SheetProperties>(() => {
    if (activeSheet) return activeSheet;
    const pref = availableSheets.find(s => 
      s.properties.title === sheetConfig.main || /vencimiento/i.test(s.properties.title)
    ) || availableSheets[0];
    return pref ? pref.properties : { sheetId: 1, title: sheetConfig.main || 'Vencimientos_Inventario', hidden: false };
  });

  // Internal table headers for the currently selected table
  const [tableHeaders, setTableHeaders] = useState<string[]>(() => {
    const initTitle = activeSheet?.title || sheetConfig.main || 'Vencimientos_Inventario';
    const resolved = resolveFallbackHeaders(initTitle);
    if (resolved.length > 0) return resolved;
    if (headers && headers.length > 0) return headers;
    return SAMPLE_HEADERS;
  });

  // Switch active table and load headers with immediate local response
  const handleSelectTable = async (sheetProp: SheetProperties) => {
    setSelectedSheet(sheetProp);
    setEditingColumnHeader(null);
    setFormulaAssistantCol(null);
    setIsAddingColumn(false);
    
    // Notify parent if available
    setActiveSheet?.(sheetProp);

    // 1. Immediately update tableHeaders with fallback/cached/schema headers
    const immediate = resolveFallbackHeaders(sheetProp.title);
    if (immediate.length > 0) {
      setTableHeaders(immediate);
      setHeaders?.(immediate);
    }

    // 2. Fetch live headers from Google Sheets in the background
    setIsSchemaLoading(true);
    try {
      const rows = await getSheetData(sheetProp.title);
      if (rows && rows.length > 0 && Array.isArray(rows[0]) && rows[0].length > 0) {
        const liveHeaders = rows[0].map(String).map(s => s.trim()).filter(Boolean);
        if (liveHeaders.length > 0) {
          const schemaForTable = sheetConfig.schema?.[sheetProp.title];
          const virtualCols = schemaForTable 
            ? Object.keys(schemaForTable).filter(k => schemaForTable[k]?.isVirtual || schemaForTable[k]?.type === 'calculated')
            : [];
          const combined = [...liveHeaders];
          virtualCols.forEach(vk => {
            if (!combined.includes(vk)) combined.push(vk);
          });
          setTableHeaders(combined);
          setHeaders?.(combined);
        }
      }
    } catch (err) {
      // In demo mode or if offline, the immediate fallback headers are already preserved
      console.warn('[AppSheetStudio] Usando encabezados locales/caché para:', sheetProp.title);
      if (immediate.length > 0) {
        setTableHeaders(immediate);
        setHeaders?.(immediate);
      }
    } finally {
      setIsSchemaLoading(false);
    }
  };


  // Filtered sheets based on search
  const filteredSheets = useMemo(() => {
    if (!tableSearchQuery.trim()) return availableSheets;
    const q = tableSearchQuery.toLowerCase().trim();
    return availableSheets.filter(s => s.properties.title.toLowerCase().includes(q));
  }, [availableSheets, tableSearchQuery]);

  // Filtered headers based on column search
  const filteredHeaders = useMemo(() => {
    if (!columnSearchQuery.trim()) return tableHeaders;
    const q = columnSearchQuery.toLowerCase().trim();
    return tableHeaders.filter(h => {
      const schema = sheetConfig.schema?.[selectedSheet.title]?.[h];
      const typeStr = schema?.type || '';
      const formulaStr = schema?.formula || '';
      return (
        h.toLowerCase().includes(q) ||
        typeStr.toLowerCase().includes(q) ||
        formulaStr.toLowerCase().includes(q)
      );
    });
  }, [tableHeaders, columnSearchQuery, sheetConfig.schema, selectedSheet.title]);

  // Helper to get schema for a column with defaults
  const getColSchema = useCallback((header: string): ColumnSchema => {
    const currentTable = selectedSheet.title;
    const current = sheetConfig.schema?.[currentTable]?.[header];
    if (current) return current;

    const isNaturalKey = /^ID_VC$|^ID_EVENTO$|^ID$|^SKU$/i.test(header.trim());
    const isNaturalDate = /fecha|vencimiento|caducidad|retiro/i.test(header) && !/dias|d[ií]as/i.test(header);
    const isNaturalNum = /dias|d[ií]as|cant|stock|unidades|num/i.test(header);

    return {
      visible: true,
      searchable: true,
      editable: true,
      required: isNaturalKey,
      scannable: /sku|codigo|c[oó]digo|ean|qr|barcode/i.test(header),
      type: isNaturalDate ? 'date' : isNaturalNum ? 'number' : 'text',
      behavior: isNaturalKey && /^ID_VC$/i.test(header.trim()) ? 'auto_id' : 'none',
      isKey: isNaturalKey,
      isLabel: /descripci[oó]n|nombre|producto/i.test(header),
      options: '',
      formula: '',
      initialValue: '',
      refTable: /sku/i.test(header) ? (sheetConfig.products || '') : ''
    };
  }, [selectedSheet.title, sheetConfig]);

  // Table schema metrics summary (AppSheet stats)
  const schemaStats = useMemo(() => {
    let requiredCount = 0;
    let searchableCount = 0;
    let formulaCount = 0;
    let scannableCount = 0;

    tableHeaders.forEach(h => {
      const s = getColSchema(h);
      if (s.required || s.isKey) requiredCount++;
      if (s.searchable !== false) searchableCount++;
      if (s.formula && s.formula.trim()) formulaCount++;
      if (s.scannable) scannableCount++;
    });

    return { requiredCount, searchableCount, formulaCount, scannableCount };
  }, [tableHeaders, getColSchema]);

  // Update a single property on a column
  const updateColumnProperty = <K extends keyof ColumnSchema>(
    colName: string, 
    key: K, 
    value: ColumnSchema[K]
  ) => {
    const currentTable = selectedSheet.title;
    const currentSchema = getColSchema(colName);
    
    const newSchema = { ...sheetConfig.schema };
    if (!newSchema[currentTable]) newSchema[currentTable] = {};

    // Single Key rule: If marking as key, unmark other columns as isKey
    if (key === 'isKey' && value === true) {
      Object.keys(newSchema[currentTable]).forEach(c => {
        if (c !== colName) {
          newSchema[currentTable][c] = {
            ...newSchema[currentTable][c],
            isKey: false
          };
        }
      });
    }

    // Single Label rule: If marking as label, unmark other columns as isLabel
    if (key === 'isLabel' && value === true) {
      Object.keys(newSchema[currentTable]).forEach(c => {
        if (c !== colName) {
          newSchema[currentTable][c] = {
            ...newSchema[currentTable][c],
            isLabel: false
          };
        }
      });
    }

    newSchema[currentTable][colName] = {
      ...currentSchema,
      [key]: value
    };

    saveConfig({ ...sheetConfig, schema: newSchema });
  };

  // Add a new column to the current table
  const handleAddNewColumn = () => {
    const trimmed = newColumnNameInput.trim().toUpperCase().replace(/\s+/g, '_');
    if (!trimmed) return;
    if (tableHeaders.includes(trimmed)) {
      setColumnActionError(`La columna ${trimmed} ya existe en esta tabla.`);
      return;
    }
    const updated = [...tableHeaders, trimmed];
    setTableHeaders(updated);
    setHeaders?.(updated);
    updateColumnProperty(trimmed, 'visible', true);
    setNewColumnNameInput('');
    setColumnActionError(null);
    setIsAddingColumn(false);
  };

  // Add a new AppSheet Virtual Column (computed dynamically in memory)
  const handleAddNewVirtualColumn = () => {
    const trimmed = newColumnNameInput.trim().toUpperCase().replace(/\s+/g, '_');
    if (!trimmed) return;
    if (tableHeaders.includes(trimmed)) {
      setColumnActionError(`La columna ${trimmed} ya existe en esta tabla.`);
      return;
    }
    const updated = [...tableHeaders, trimmed];
    setTableHeaders(updated);
    setHeaders?.(updated);
    
    // Configure as virtual calculated column
    const currentTable = selectedSheet.title;
    const newSchema = { ...sheetConfig.schema };
    if (!newSchema[currentTable]) newSchema[currentTable] = {};
    newSchema[currentTable][trimmed] = {
      visible: true,
      searchable: false,
      type: 'calculated',
      behavior: 'none',
      isVirtual: true,
      editable: false,
      formula: ''
    };
    saveConfig({ ...sheetConfig, schema: newSchema });
    setNewColumnNameInput('');
    setColumnActionError(null);
    setIsAddingVirtualColumn(false);
    // Open Formula Assistant immediately so user can define formula easily
    setFormulaAssistantCol(trimmed);
  };

  // Delete a column configuration from the current table
  const handleDeleteColumn = async (colName: string) => {
    const ok = await confirm({
      title: 'Eliminar columna',
      message: `¿Eliminar la columna "${colName}" de la configuración de la tabla?`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
    });
    if (!ok) return;
    const updated = tableHeaders.filter(h => h !== colName);
    setTableHeaders(updated);
    setHeaders?.(updated);
    
    const currentTable = selectedSheet.title;
    if (sheetConfig.schema?.[currentTable]?.[colName]) {
      const newSchema = { ...sheetConfig.schema };
      const tableCopy = { ...newSchema[currentTable] };
      delete tableCopy[colName];
      newSchema[currentTable] = tableCopy;
      saveConfig({ ...sheetConfig, schema: newSchema });
    }
  };

  const currentlyInspectedSchema = editingColumnHeader ? getColSchema(editingColumnHeader) : null;

  return (
    <div className="w-full bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row min-h-[650px] overflow-hidden">
      
      {/* ========================================================================= */}
      {/* 📁 PANEL IZQUIERDO: LISTA DE TABLAS (AppSheet Data Sidebar)              */}
      {/* ========================================================================= */}
      <div className="w-full md:w-64 lg:w-72 bg-slate-50/70 dark:bg-slate-900/60 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col shrink-0">
        
        {/* Header Data */}
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              Data & Tablas
            </span>
          </div>
          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {availableSheets.length}
          </span>
        </div>

        {/* Search input for tables */}
        <div className="relative mb-3">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar tabla..."
            value={tableSearchQuery}
            onChange={(e) => setTableSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 text-slate-800 dark:text-slate-100 placeholder-slate-400 transition-all"
          />
        </div>

        {/* Tables list */}
        <div className="space-y-1 overflow-y-auto flex-1 max-h-[220px] md:max-h-[520px] pr-1">
          {filteredSheets.map((sheet) => {
            const isSelected = selectedSheet.title === sheet.properties.title;
            const tableSchema = sheetConfig.schema?.[sheet.properties.title] || {};
            const colCount = Object.keys(tableSchema).length;
            const keyCol = Object.keys(tableSchema).find(k => tableSchema[k]?.isKey);

            return (
              <button
                key={sheet.properties.sheetId || sheet.properties.title}
                onClick={() => handleSelectTable(sheet.properties)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium transition-all flex items-center justify-between group cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs font-bold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers className={`w-4 h-4 shrink-0 ${isSelected ? 'text-blue-100' : 'text-slate-400 group-hover:text-blue-500'}`} />
                  <span className="truncate">{sheet.properties.title}</span>
                </div>
                
                <div className="flex items-center gap-1.5 shrink-0">
                  {keyCol && !isSelected && (
                    <span title={`Clave: ${keyCol}`}>
                      <Key className="w-3 h-3 text-amber-500" />
                    </span>
                  )}
                  {colCount > 0 && (
                    <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md ${
                      isSelected 
                        ? 'bg-blue-700/60 text-blue-100' 
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500'
                    }`}>
                      {colCount}
                    </span>
                  )}
                  <ChevronRight className={`w-3.5 h-3.5 opacity-40 group-hover:opacity-100 transition-opacity ${isSelected ? 'text-white' : ''}`} />
                </div>
              </button>
            );
          })}

          {filteredSheets.length === 0 && (
            <div className="p-4 text-center text-xs text-slate-400">
              No se encontraron pestañas coincidentes.
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 📊 PANEL DERECHO: MATRIZ DE COLUMNAS (AppSheet Columns Canvas)           */}
      {/* ========================================================================= */}
      <div className="flex-1 p-5 md:p-6 flex flex-col min-w-0 bg-white dark:bg-slate-900 overflow-x-auto">
        
        {/* Table Canvas Header (Matching AppSheet table banner) */}
        <div className="mb-5 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base md:text-lg font-black text-slate-900 dark:text-slate-50">
                  Table: <span className="text-blue-600 dark:text-blue-400 font-mono">{selectedSheet.title}</span>
                </h3>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400 mt-1 flex-wrap font-mono">
                <span>Source: <strong className="text-slate-700 dark:text-slate-300">LOCAL</strong></span>
                <span>·</span>
                <span>Qualifier: <strong className="text-slate-700 dark:text-slate-300">{selectedSheet.title}</strong></span>
                <span>·</span>
                <span>Columns: <strong className="text-blue-600 dark:text-blue-400">{tableHeaders.length}</strong></span>
                <span>·</span>
                <span title="Columnas requeridas obligatorias">Required: <strong className="text-rose-600 dark:text-rose-400">{schemaStats.requiredCount}</strong></span>
                <span>·</span>
                <span title="Columnas indexables en el buscador general">Searchable: <strong className="text-indigo-600 dark:text-indigo-400">{schemaStats.searchableCount}</strong></span>
                <span>·</span>
                <span title="Columnas con fórmulas AppSheet activas">Formulas: <strong className="text-purple-600 dark:text-purple-400">{schemaStats.formulaCount}</strong></span>
                <span>·</span>
                <span title="Columnas con escaneo de código de barras / QR">Scan: <strong className="text-emerald-600 dark:text-emerald-400">{schemaStats.scannableCount}</strong></span>
              </div>
            </div>

            {/* Action buttons & Column Filter */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filtrar columnas..."
                  value={columnSearchQuery}
                  onChange={(e) => setColumnSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:border-blue-500 text-slate-800 dark:text-slate-100 placeholder-slate-400 w-44 sm:w-56 transition-all"
                />
                {columnSearchQuery && (
                  <button
                    onClick={() => setColumnSearchQuery('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Add Virtual Column Button (AppSheet Add Virtual Column) */}
              <button
                type="button"
                onClick={() => {
                  setIsAddingVirtualColumn(!isAddingVirtualColumn);
                  setIsAddingColumn(false);
                  setColumnActionError(null);
                }}
                className="px-3 py-1.5 text-xs font-bold bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                title="Crear nueva Columna Virtual calculada en memoria mediante App Formula"
              >
                <Zap className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span className="hidden sm:inline">Columna Virtual</span>
              </button>

              {/* Add Column Button */}
              <button
                type="button"
                onClick={() => {
                  setIsAddingColumn(!isAddingColumn);
                  setIsAddingVirtualColumn(false);
                  setColumnActionError(null);
                }}
                className="px-3 py-1.5 text-xs font-bold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Agregar nueva columna física a la tabla"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nueva Columna</span>
              </button>

              <button
                onClick={() => handleSelectTable(selectedSheet)}
                disabled={isSchemaLoading}
                className="px-3 py-1.5 text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Recargar columnas de la hoja"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSchemaLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Recargar</span>
              </button>
            </div>
          </div>

          {/* New Virtual Column Inline Form */}
          {isAddingVirtualColumn && (
            <div className="mt-3 p-3 bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl flex flex-col gap-2 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex items-center gap-2 flex-1">
                  <Zap className="w-4 h-4 text-purple-600 shrink-0" />
                  <input
                    type="text"
                    value={newColumnNameInput}
                    onChange={(e) => {
                      setNewColumnNameInput(e.target.value);
                      if (columnActionError) setColumnActionError(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddNewVirtualColumn()}
                    placeholder="Nombre de la Columna Virtual (ej. CU_VC, DIAS_VENCIMIENTO, TOTAL_COSTO)..."
                    className="flex-1 bg-white dark:bg-slate-800 border border-purple-200 dark:border-purple-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:border-purple-500"
                    autoFocus
                  />
                </div>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={handleAddNewVirtualColumn}
                    className="px-4 py-1.5 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3 h-3" />
                    Crear y Formular
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsAddingVirtualColumn(false); setNewColumnNameInput(''); setColumnActionError(null); }}
                    className="px-3 py-1.5 text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
              {columnActionError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {columnActionError}
                </p>
              )}
            </div>
          )}

          {/* New Regular Column Inline Form */}
          {isAddingColumn && (
            <div className="mt-3 p-3 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl flex flex-col gap-2 animate-in fade-in duration-200">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newColumnNameInput}
                  onChange={(e) => {
                    setNewColumnNameInput(e.target.value);
                    if (columnActionError) setColumnActionError(null);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddNewColumn()}
                  placeholder="Nombre de la nueva columna (ej. ESTADO_AUDITORIA)..."
                  className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleAddNewColumn}
                  className="px-4 py-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors cursor-pointer"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => { setIsAddingColumn(false); setNewColumnNameInput(''); setColumnActionError(null); }}
                  className="px-3 py-1.5 text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              {columnActionError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {columnActionError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Loading Spinner */}
        {isSchemaLoading && (
          <div className="flex-1 flex items-center justify-center py-20">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        )}

        {/* Empty Headers Alert */}
        {!isSchemaLoading && tableHeaders.length === 0 && (
          <div className="p-8 text-center bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl text-amber-800 dark:text-amber-300 text-xs">
            Esta hoja no contiene columnas configuradas. Puedes agregar una con el botón "+ Nueva Columna".
          </div>
        )}

        {/* ========================================================================= */}
        {/* 📋 LA GRILLA MAESTRA DE COLUMNAS (AppSheet Column Grid)                  */}
        {/* ========================================================================= */}
        {!isSchemaLoading && tableHeaders.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xs">
            <table className="w-full text-left border-collapse min-w-[1120px]">
              <thead className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-3 px-3 w-14 text-center">#</th>
                  <th className="py-3 px-3 w-40">NAME</th>
                  <th className="py-3 px-3 w-36">TYPE</th>
                  <th className="py-3 px-2 w-12 text-center" title="Clave Primaria (Key)">KEY?</th>
                  <th className="py-3 px-2 w-12 text-center" title="Etiqueta de Visualización (Label)">LABEL?</th>
                  <th className="py-3 px-3 min-w-[200px]" title="Cálculo Automático (App Formula)">FORMULA (App Formula)</th>
                  <th className="py-3 px-2 w-12 text-center" title="Visible en Formularios y Vistas">SHOW?</th>
                  <th className="py-3 px-2 w-12 text-center" title="Editable por el Usuario">EDIT?</th>
                  <th className="py-3 px-2 w-14 text-center" title="Campo Requerido / Obligatorio">REQUIRE?</th>
                  <th className="py-3 px-2 w-14 text-center" title="Indexable en el Buscador General de la App">SEARCH?</th>
                  <th className="py-3 px-2 w-12 text-center" title="Habilita Escaneo con Cámara / Pistola de Código de Barras">SCAN?</th>
                  <th className="py-3 px-3 w-36" title="Valor Inicial al Crear Registro">INITIAL VALUE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-800 dark:text-slate-100">
                {filteredHeaders.map((header, idx) => {
                  const schema = getColSchema(header);
                  const isFormulaPreset = Boolean(schema.formula && schema.formula.trim());
                  const hasSyntaxWarning = isFormulaPreset ? validateFormulaSyntax(schema.formula || '', tableHeaders).error : undefined;

                  return (
                    <tr 
                      key={header} 
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group"
                    >
                      {/* Row Index + Edit Pencil + Delete (AppSheet Pencil Icon) */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <span className="text-[11px] font-mono text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingColumnHeader(header)}
                            className="p-1 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                            title={`Editar configuración avanzada de ${header}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {(schema.isVirtual || isFormulaPreset) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteColumn(header)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors cursor-pointer opacity-0 group-hover:opacity-100"
                              title={`Eliminar columna virtual ${header}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* NAME */}
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="truncate max-w-[130px]" title={header}>{header}</span>
                          {schema.isVirtual && (
                            <span className="text-[8px] bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-700 px-1 py-0.2 rounded font-bold font-mono flex items-center gap-0.5" title="Columna Virtual calculada en memoria">
                              <Zap className="w-2.5 h-2.5" /> VIRTUAL
                            </span>
                          )}
                          {schema.isKey && (
                            <span className="text-[8px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-1 py-0.2 rounded font-bold font-mono">
                              KEY
                            </span>
                          )}
                          {schema.isLabel && (
                            <span className="text-[8px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 px-1 py-0.2 rounded font-bold font-mono">
                              LABEL
                            </span>
                          )}
                        </div>
                      </td>

                      {/* TYPE */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <select
                          value={schema.type || 'text'}
                          onChange={(e) => updateColumnProperty(header, 'type', e.target.value as ColumnType)}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="text">Text</option>
                          <option value="number">Number</option>
                          <option value="date">Date</option>
                          <option value="datetime">DateTime</option>
                          <option value="enum">Enum</option>
                          <option value="enumlist">EnumList</option>
                          <option value="ref">Ref (Relación)</option>
                          <option value="longtext">LongText</option>
                          <option value="calculated">Calculated</option>
                        </select>
                      </td>

                      {/* KEY? Checkbox */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'isKey', !schema.isKey)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-amber-600 transition-colors"
                          title={schema.isKey ? 'Clave primaria activa' : 'Hacer clave primaria'}
                        >
                          {schema.isKey ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* LABEL? Checkbox */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'isLabel', !schema.isLabel)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-600 transition-colors"
                          title={schema.isLabel ? 'Etiqueta de visualización activa' : 'Hacer etiqueta de visualización'}
                        >
                          {schema.isLabel ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* FORMULA (App Formula) */}
                      <td className="py-2.5 px-3 min-w-[200px]">
                        <div className="flex items-center gap-1.5">
                          <div className={`flex items-center flex-1 bg-slate-50 dark:bg-slate-800/80 border rounded-lg px-2 py-1 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/20 transition-all ${
                            hasSyntaxWarning 
                              ? 'border-amber-300 dark:border-amber-700' 
                              : 'border-slate-200 dark:border-slate-700'
                          }`}>
                            <span className="text-slate-400 font-mono font-bold mr-1.5 select-none">=</span>
                            <input
                              type="text"
                              value={schema.formula || ''}
                              onChange={(e) => updateColumnProperty(header, 'formula', e.target.value)}
                              placeholder="Ej: [RUT].[POLITICA] o [SKU] & [YYYY]"
                              className="w-full bg-transparent text-xs font-mono text-blue-700 dark:text-blue-300 placeholder-slate-400 outline-none"
                            />
                            {isFormulaPreset && (
                              <button
                                type="button"
                                onClick={() => updateColumnProperty(header, 'formula', '')}
                                className="text-slate-300 hover:text-slate-500 p-0.5"
                                title="Borrar fórmula"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {/* Quick Formula Assistant trigger */}
                          <button
                            type="button"
                            onClick={() => {
                              setFormulaAssistantCol(header);
                            }}
                            className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors shrink-0 cursor-pointer"
                            title="Abrir asistente de fórmulas y probador interactivo"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* SHOW? Checkbox */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'visible', schema.visible === false ? true : false)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600 transition-colors"
                          title={schema.visible !== false ? 'Visible' : 'Oculto'}
                        >
                          {schema.visible !== false ? (
                            <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <EyeOff className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* EDITABLE? Checkbox */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'editable', schema.editable === false ? true : false)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-blue-600 transition-colors"
                          title={schema.editable !== false ? 'Editable' : 'Bloqueado'}
                        >
                          {schema.editable !== false ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-amber-500" />
                          )}
                        </button>
                      </td>

                      {/* REQUIRE? Checkbox */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'required', !schema.required)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-600 transition-colors"
                          title={schema.required ? 'Campo obligatorio / requerido' : 'Campo opcional'}
                        >
                          {schema.required ? (
                            <CheckSquare className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* SEARCH? Checkbox (Indexable en buscador general) */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'searchable', schema.searchable === false ? true : false)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-indigo-600 transition-colors"
                          title={schema.searchable !== false ? 'Indexable en el buscador general de la app' : 'No indexable en el buscador'}
                        >
                          {schema.searchable !== false ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* SCAN? Checkbox (Habilita escáner de código de barras) */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => updateColumnProperty(header, 'scannable', !schema.scannable)}
                          className="cursor-pointer inline-flex items-center justify-center p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-600 transition-colors"
                          title={schema.scannable ? 'Habilitado para escáner / cámara de código de barras' : 'Escáner deshabilitado'}
                        >
                          {schema.scannable ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                          )}
                        </button>
                      </td>

                      {/* INITIAL VALUE */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <input
                          type="text"
                          value={schema.initialValue || ''}
                          onChange={(e) => updateColumnProperty(header, 'initialValue', e.target.value)}
                          placeholder="Ej: TODAY() o PENDIENTE"
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-700 dark:text-slate-300 placeholder-slate-400 outline-none focus:border-blue-500"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 🪄 MODAL: EXPRESSION ASSISTANT (AppSheet Style with Data Explorer)         */}
      {/* ========================================================================= */}
      {formulaAssistantCol && (
        <ExpressionAssistantModal
          isOpen={Boolean(formulaAssistantCol)}
          onClose={() => setFormulaAssistantCol(null)}
          columnHeader={formulaAssistantCol}
          columnType={getColSchema(formulaAssistantCol).type}
          tableName={selectedSheet.title}
          initialFormula={getColSchema(formulaAssistantCol).formula || ''}
          onSave={(newFormula) => updateColumnProperty(formulaAssistantCol, 'formula', newFormula)}
          availableSheets={availableSheets}
          sheetConfig={sheetConfig}
          tableHeaders={tableHeaders}
          products={products}
          policies={policies}
          sampleItems={sampleItems}
        />
      )}

      {/* ========================================================================= */}
      {/* ✏️ MODAL: DETALLE AVANZADO DE COLUMNA (AppSheet Column Inspector)         */}
      {/* ========================================================================= */}
      {editingColumnHeader && currentlyInspectedSchema && (
        <ColumnInspectorModal
          columnHeader={editingColumnHeader}
          schema={currentlyInspectedSchema}
          tableTitle={selectedSheet.title}
          availableSheets={availableSheets}
          onClose={() => setEditingColumnHeader(null)}
          onUpdateProperty={updateColumnProperty}
        />
      )}

    </div>
  );
};
