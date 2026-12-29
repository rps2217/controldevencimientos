import React, { useState, useRef, useEffect, useMemo } from 'react';
import { X, Loader2, Plus, Sparkles, CheckCircle2, AlertCircle, Smartphone } from 'lucide-react';
import { SheetProperties, InventoryItem, EventCategory, SheetConfig, SheetRecord, TableFormConfig } from '../../types';
import { 
  EVENT_CATEGORIES, 
  parseLocaleNumber
} from '../../utils/dateCalculations';
import {
  evaluateFormFieldVisibility,
  getTableFormConfig,
  orderFormHeaders
} from '../../utils/dynamicFormRules';
import { 
  findMasterProduct, 
  searchMasterProducts, 
  dereferenceMasterProduct, 
  getMasterProductSummary,
  getMasterCatalogIndex,
  MasterProductSummary,
  resolveItemPolicyAndRetiro
} from '../../utils/referenceResolver';
import { findColumnBySemantic } from '../../utils/columnAliases';
import { findExistingItemByCuVc, extractCuVcFromRow } from '../../utils/cuVcConsolidator';
import { parseGs1Barcode } from '../../utils/gs1Parser';

// Subcomponents (Ponytail Protocol Modularization)
import { ItemFormMasterRefCard } from './itemForm/ItemFormMasterRefCard';
import { ItemFormPolicyCard } from './itemForm/ItemFormPolicyCard';
import { ItemFormCuVcBanner } from './itemForm/ItemFormCuVcBanner';
import { ItemFormControlsHeader } from './itemForm/ItemFormControlsHeader';
import { ItemFormFieldInput } from './itemForm/ItemFormFieldInput';
import { ItemFormFieldCustomizer } from './itemForm/ItemFormFieldCustomizer';
import { MobileExpirationQuickCapture } from './itemForm/MobileExpirationQuickCapture';
import type { OfflineMutation } from '../../db/indexedDbService';
import type { SaveItemOptions } from '../../features/inventory/hooks/useInventoryMutations';

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 1023px)').matches;
  }
  return window.innerWidth < 1024;
}

interface ItemFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem: InventoryItem | null;
  onSetEditingItem?: (item: InventoryItem | null) => void;
  existingItems?: InventoryItem[];
  activeSheet: SheetProperties | null;
  /** Capacidad de vencimiento de la hoja activa (columna virtual de retiro). */
  canExpire?: boolean;
  /** Capacidad de incidencia de la hoja activa (selector de evento). */
  canLogEvents?: boolean;
  headers: string[];
  formData: Record<string, string>;
  formErrors: Record<string, string>;
  selectedEventCategory: EventCategory;
  onSelectEventCategory: (cat: EventCategory) => void;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onSave: (e: React.FormEvent, options?: SaveItemOptions) => Promise<InventoryItem | null | void>;
  onDeleteItem?: (item: InventoryItem, options?: { nonBlocking?: boolean }) => Promise<boolean | void>;
  isSaving: boolean;
  sheetConfig: SheetConfig;
  onSaveConfig?: (newConfig: SheetConfig) => void;
  products: SheetRecord[];
  onBatchUpdateFormData?: (updates: Record<string, string>) => void;
  policies?: SheetRecord[];
  offlineQueue?: OfflineMutation[];
  isOffline?: boolean;
  onRetryMutation?: (id: string) => Promise<unknown>;
}

interface FullItemFormModalProps extends Omit<ItemFormModalProps, 'isOpen' | 'activeSheet'> {
  activeSheet: SheetProperties;
  onSwitchToQuickCapture?: () => void;
}

export const ItemFormModal: React.FC<ItemFormModalProps> = (props) => {
  const {
    isOpen,
    onClose,
    editingItem,
    onSetEditingItem,
    existingItems = [],
    activeSheet,
    canExpire = false,
    canLogEvents = false,
    headers,
    formData,
    formErrors,
    onChange,
    onSave,
    onDeleteItem,
    isSaving,
    sheetConfig,
    products,
    policies,
    onBatchUpdateFormData,
    offlineQueue,
    isOffline,
    onRetryMutation,
  } = props;

  const [captureMode, setCaptureMode] = useState<'quick' | 'full'>('full');
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (justOpened) {
      const shouldUseQuickMobile = canExpire && !canLogEvents && !editingItem && detectMobileViewport();
      setCaptureMode(shouldUseQuickMobile ? 'quick' : 'full');
    }
  }, [isOpen, canExpire, canLogEvents, editingItem]);

  if (!isOpen || !activeSheet) return null;

  if (captureMode === 'quick' && canExpire && !canLogEvents) {
    return (
      <MobileExpirationQuickCapture
        onClose={onClose}
        onSwitchToFullForm={() => setCaptureMode('full')}
        editingItem={editingItem}
        onSetEditingItem={onSetEditingItem}
        existingItems={existingItems}
        activeSheet={activeSheet}
        headers={headers}
        formData={formData}
        formErrors={formErrors}
        onChange={onChange}
        onBatchUpdateFormData={onBatchUpdateFormData}
        onSave={onSave}
        onDeleteItem={onDeleteItem}
        isSaving={isSaving}
        sheetConfig={sheetConfig}
        products={products}
        policies={policies}
        offlineQueue={offlineQueue}
        isOffline={isOffline}
        onRetryMutation={onRetryMutation}
      />
    );
  }

  return (
    <FullItemFormModal
      {...props}
      activeSheet={activeSheet}
      onSwitchToQuickCapture={canExpire && !canLogEvents ? () => setCaptureMode('quick') : undefined}
    />
  );
};

const FullItemFormModal: React.FC<FullItemFormModalProps> = ({
  onClose,
  editingItem,
  onSetEditingItem,
  existingItems = [],
  activeSheet,
  canExpire = false,
  canLogEvents = false,
  headers,
  formData,
  formErrors,
  selectedEventCategory,
  onSelectEventCategory: _onSelectEventCategory,
  onChange,
  onSave,
  isSaving,
  sheetConfig,
  onSaveConfig,
  products,
  onBatchUpdateFormData,
  policies = [],
  onSwitchToQuickCapture,
}) => {
  // Show_If state: whether to force show all fields or keep conditional filter
  const [showAllFields, setShowAllFields] = useState(false);
  const [isCustomizingFields, setIsCustomizingFields] = useState(false);

  // Continuous Entry state (ingreso ágil consecutivo de vencimientos y lotes)
  const [continuousStrategy, setContinuousStrategy] = useState<'same_product' | 'new_product'>('same_product');
  const [sessionSavedCount, setSessionSavedCount] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Ref / Master Catalog Search Typeahead state
  const [catalogSearchOpen, setCatalogSearchOpen] = useState(false);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const catalogSearchRef = useRef<HTMLDivElement>(null);

  const emitFieldChange = (name: string, value: string) =>
    onChange({ target: { name, value } } as React.ChangeEvent<HTMLInputElement>);

  // Close catalog search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (catalogSearchRef.current && !catalogSearchRef.current.contains(e.target as Node)) {
        setCatalogSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const candidateCuVc = useMemo(() => {
    if (!formData || !headers) return { cuVc: '', sku: '', yyyy: '', mm: '', isValidComposite: false };
    return extractCuVcFromRow(formData, headers, sheetConfig?.customAliases);
  }, [formData, headers, sheetConfig?.customAliases]);

  const existingCuVcMatch = useMemo(() => {
    if (editingItem || !existingItems || existingItems.length === 0 || !candidateCuVc.isValidComposite) {
      return null;
    }
    const match = findExistingItemByCuVc(formData, existingItems, headers, sheetConfig?.customAliases);
    return match.exists ? match : null;
  }, [editingItem, existingItems, formData, headers, sheetConfig?.customAliases, candidateCuVc]);

  const isMainOrEvents = canExpire || canLogEvents;
  const categoryDef = EVENT_CATEGORIES[selectedEventCategory] || EVENT_CATEGORIES.VENCIMIENTO;

  // Identify key semantic columns in current headers
  const skuHeader = findColumnBySemantic(headers, 'sku', sheetConfig.customAliases) || headers.find(h => /sku|código|codigo/i.test(h));
  const currentSkuVal = skuHeader ? String(formData[skuHeader] || '').trim() : '';

  const cantHeader = findColumnBySemantic(headers, 'cantidad', sheetConfig.customAliases) || 
                     headers.find(h => /^(frc(_|\s)?)?(cant|cantidad|stock|unidades)$/i.test(String(h).trim()));

  const currentEnteredQty = cantHeader && formData[cantHeader] 
    ? parseLocaleNumber(formData[cantHeader]) 
    : 0;

  const handleConsolidateWithExisting = () => {
    if (!existingCuVcMatch || !existingCuVcMatch.existingItem) return;
    const existing = existingCuVcMatch.existingItem;
    const newSummedQty = existingCuVcMatch.currentQuantity + currentEnteredQty;

    const updates: Record<string, string> = {};
    headers.forEach(h => {
      updates[h] = existing[h] !== undefined && existing[h] !== null ? String(existing[h]) : (formData[h] || '');
    });

    if (cantHeader) {
      updates[cantHeader] = String(newSummedQty);
    }

    if (onBatchUpdateFormData) {
      onBatchUpdateFormData(updates);
    }
    if (onSetEditingItem) {
      onSetEditingItem(existing);
    }
  };

  const handleLoadExistingRow = () => {
    if (!existingCuVcMatch || !existingCuVcMatch.existingItem) return;
    const existing = existingCuVcMatch.existingItem;
    const updates: Record<string, string> = {};
    headers.forEach(h => {
      updates[h] = existing[h] !== undefined && existing[h] !== null ? String(existing[h]) : '';
    });
    if (onBatchUpdateFormData) {
      onBatchUpdateFormData(updates);
    }
    if (onSetEditingItem) {
      onSetEditingItem(existing);
    }
  };

  // Look up linked master product (memoized)
  const masterSummaries = useMemo(() => {
    if (!products || products.length === 0) return [];
    return getMasterCatalogIndex(products, sheetConfig.customAliases).summaries;
  }, [products, sheetConfig.customAliases]);

  const linkedMasterProduct = useMemo(() => {
    return currentSkuVal && currentSkuVal.length >= 2 && products.length > 0 
      ? findMasterProduct(currentSkuVal, products, sheetConfig.customAliases) 
      : null;
  }, [currentSkuVal, products, sheetConfig.customAliases]);

  const linkedMasterSummary = useMemo(() => {
    return linkedMasterProduct 
      ? getMasterProductSummary(linkedMasterProduct, sheetConfig.customAliases) 
      : null;
  }, [linkedMasterProduct, sheetConfig.customAliases]);

  // UNIFIED POLICY & RETIREMENT RESOLUTION (uses exact same logic as Virtual Column)
  const resolvedPolicyInfo = useMemo(() => {
    return resolveItemPolicyAndRetiro(formData, headers, products, policies, sheetConfig.customAliases);
  }, [formData, headers, products, policies, sheetConfig.customAliases]);

  const policySuggestions = useMemo(() => {
    if (!policies || policies.length === 0) return [];
    const set = new Set<string>();
    
    // Find the policy column name from policies keys once
    const firstRow = policies[0];
    const keys = firstRow ? Object.keys(firstRow) : [];
    const polColName = findColumnBySemantic(keys, 'politica', sheetConfig.customAliases) ||
                       keys.find(k => /pol[ií]tica|acc[ió]n|accion|canje|condici[oó]n|nombre/i.test(k));
                       
    policies.forEach(p => {
      const val = polColName ? p[polColName] : (p['POLITICA'] || p['ACCION'] || p['CANJE'] || p['CONDICION'] || p['NOMBRE']);
      if (val && String(val).trim()) {
        set.add(String(val).trim());
      }
    });
    return Array.from(set);
  }, [policies, sheetConfig.customAliases]);

  const providerSuggestions = useMemo(() => {
    const set = new Set<string>();
    
    // Find supplier column in products once
    const firstProd = products[0];
    const prodKeys = firstProd ? Object.keys(firstProd) : [];
    const prodProvCol = findColumnBySemantic(prodKeys, 'proveedor', sheetConfig.customAliases) ||
                        prodKeys.find(k => /proveedor|lab|fabricante|rut_prov/i.test(k));
                        
    products.forEach(p => {
      const val = prodProvCol ? p[prodProvCol] : (p['PROVEEDOR'] || p['LABORATORIO'] || p['FABRICANTE'] || p['B']);
      if (val && String(val).trim()) {
        set.add(String(val).trim());
      }
    });
    
    // Find supplier column in policies once
    const firstPol = policies[0];
    const polKeys = firstPol ? Object.keys(firstPol) : [];
    const polProvCol = findColumnBySemantic(polKeys, 'proveedor', sheetConfig.customAliases) ||
                       polKeys.find(k => /proveedor|lab|fabricante|rut_prov|nombre|razon(_|\s)?social/i.test(k));
                       
    policies.forEach(p => {
      const val = polProvCol ? p[polProvCol] : (p['PROVEEDOR'] || p['NOMBRE'] || p['RAZON SOCIAL'] || p['LABORATORIO'] || p['B']);
      if (val && String(val).trim()) {
        set.add(String(val).trim());
      }
    });
    return Array.from(set);
  }, [products, policies, sheetConfig.customAliases]);

  const activeTableSchemaMap = useMemo(() => {
    const title = activeSheet?.title;
    if (!title) return undefined;
    const base = { ...(sheetConfig.schema?.[title] || {}) };
    const hasRetiroCalc = headers.some(h => /fecha(_|\s)?retiro/i.test(h) || /retiro(_|\s)?calc/i.test(h));
    if (canExpire && !hasRetiroCalc) {
      base['FECHA_RETIRO_CALC'] = { visible: true, searchable: false, type: 'date', behavior: 'calc_retiro', label: 'Fecha Retiro Calc.' };
    }
    return base;
  }, [activeSheet?.title, sheetConfig.schema, headers, canExpire]);

  const allFormHeaders = useMemo(() => {
    const hasRetiroCalc = headers.some(h => /fecha(_|\s)?retiro/i.test(h) || /retiro(_|\s)?calc/i.test(h));
    return canExpire && !hasRetiroCalc ? [...headers, 'FECHA_RETIRO_CALC'] : headers;
  }, [headers, canExpire]);

  const activeFormConfig = useMemo(
    () => getTableFormConfig(activeSheet?.title, sheetConfig),
    [activeSheet?.title, sheetConfig]
  );

  const customHiddenSet = useMemo(
    () => new Set(activeFormConfig?.hiddenFields || []),
    [activeFormConfig?.hiddenFields]
  );

  const orderedFormHeaders = useMemo(
    () => orderFormHeaders(allFormHeaders, activeFormConfig?.fieldOrder),
    [allFormHeaders, activeFormConfig?.fieldOrder]
  );

  // Evaluate form layout visibility + Show_If for all ordered headers
  const evaluatedFields = useMemo(() => {
    return orderedFormHeaders.map(header => {
      const colSchema = activeTableSchemaMap?.[header];
      const evaluation = evaluateFormFieldVisibility({
        header,
        selectedCategory: selectedEventCategory,
        formData,
        colSchema,
        canExpire,
        showAllFields,
        customHiddenSet
      });
      return {
        header,
        colSchema,
        isKey: colSchema?.isKey,
        isRequired: colSchema?.required,
        ...evaluation
      };
    });
  }, [orderedFormHeaders, activeTableSchemaMap, selectedEventCategory, formData, canExpire, showAllFields, customHiddenSet]);

  const visibleFields = evaluatedFields.filter(f => f.isVisible);
  const hiddenFieldsCount = evaluatedFields.length - visibleFields.length;
  const customHiddenCount = evaluatedFields.filter(f => f.isCustomHidden).length;
  const hasCustomOrder = Boolean(activeFormConfig?.fieldOrder && activeFormConfig.fieldOrder.length > 0);

  const handleSaveFormConfig = (nextTableFormConfig: TableFormConfig) => {
    if (!activeSheet?.title || !onSaveConfig) return;
    const sheetKey = activeSheet.title;
    const nextFormConfigs: Record<string, TableFormConfig> = {};
    Object.entries(sheetConfig.formConfigs || {}).forEach(([k, v]) => {
      if (k.toLowerCase() !== sheetKey.toLowerCase()) {
        nextFormConfigs[k] = v;
      }
    });

    const hasHidden = (nextTableFormConfig.hiddenFields?.length || 0) > 0;
    const hasOrder = (nextTableFormConfig.fieldOrder?.length || 0) > 0;
    if (hasHidden || hasOrder) {
      nextFormConfigs[sheetKey] = nextTableFormConfig;
    }

    onSaveConfig({
      ...sheetConfig,
      formConfigs: nextFormConfigs
    });
    setIsCustomizingFields(false);
  };

  // Handler for selecting a product from the Ref Catalog
  const handleSelectMasterProduct = (selectedProd: MasterProductSummary) => {
    const updates: Record<string, string> = {};

    if (skuHeader) {
      updates[skuHeader] = selectedProd.sku;
    }

    // De-reference fields from master product to current sheet
    if (selectedProd.raw) {
      const dereferenced = dereferenceMasterProduct(selectedProd.raw, headers, sheetConfig.customAliases);
      Object.assign(updates, dereferenced);
    }

    if (onBatchUpdateFormData) {
      onBatchUpdateFormData(updates);
    } else {
      Object.entries(updates).forEach(([k, v]) => {
        onChange({
          target: { name: k, value: String(v) }
        } as React.ChangeEvent<HTMLInputElement>);
      });
    }

    setCatalogSearchOpen(false);
    setCatalogSearchQuery('');
  };

  // Auto-fill master SKU + expiry + lot when a GS1 DataMatrix string is pasted or scanned
  const handleCatalogSearchChange = (value: string) => {
    const parsed = parseGs1Barcode(value);
    if (parsed.isGs1) {
      const updates: Record<string, string> = {};
      let matchedProd: SheetRecord | null = null;
      for (const candidate of parsed.lookupCandidates) {
        matchedProd = findMasterProduct(candidate, products, sheetConfig.customAliases);
        if (matchedProd) break;
      }

      if (matchedProd) {
        const dereferenced = dereferenceMasterProduct(matchedProd, headers, sheetConfig.customAliases);
        Object.assign(updates, dereferenced);
      } else if (skuHeader && parsed.ean13Candidate) {
        updates[skuHeader] = parsed.ean13Candidate;
      }

      const vcCol = findColumnBySemantic(headers, 'fecha_vc', sheetConfig.customAliases);
      const mesCol = findColumnBySemantic(headers, 'mes', sheetConfig.customAliases);
      const anioCol = findColumnBySemantic(headers, 'anio', sheetConfig.customAliases);
      const lotCol = findColumnBySemantic(headers, 'lote', sheetConfig.customAliases);

      if (vcCol && parsed.expiryDisplay) updates[vcCol] = parsed.expiryDisplay;
      if (mesCol && parsed.mm) updates[mesCol] = parsed.mm;
      if (anioCol && parsed.yyyy) updates[anioCol] = parsed.yyyy;
      if (lotCol && parsed.lot) updates[lotCol] = parsed.lot;

      if (Object.keys(updates).length > 0) {
        if (onBatchUpdateFormData) {
          onBatchUpdateFormData(updates);
        } else {
          Object.entries(updates).forEach(([k, v]) => emitFieldChange(k, v));
        }
        setCatalogSearchOpen(false);
        setCatalogSearchQuery('');
        return;
      }
    }

    setCatalogSearchQuery(value);
    setCatalogSearchOpen(true);
  };

  // Handler for applying resolved commercial policy and retirement days directly
  const handleApplyResolvedPolicy = () => {
    const updates: Record<string, string> = {};
    const policyCol = findColumnBySemantic(headers, 'politica', sheetConfig?.customAliases) || 
                      headers.find(h => /pol[ií]tica|politica|regla/i.test(h));
    const diasCol = findColumnBySemantic(headers, 'dias_retiro', sheetConfig?.customAliases) || 
                    findColumnBySemantic(headers, 'dias_anticipacion', sheetConfig?.customAliases) ||
                    headers.find(h => /dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i.test(h));
    const fechaRetiroCol = findColumnBySemantic(headers, 'fecha_retiro', sheetConfig?.customAliases) ||
                           headers.find(h => /retiro|canje_retiro|fecha_canje/i.test(h) && !/dias|d[ií]as|cant/i.test(h));

    if (policyCol && resolvedPolicyInfo.hasExplicitPolicy && resolvedPolicyInfo.policy) {
      updates[policyCol] = resolvedPolicyInfo.policy;
    }
    if (
      diasCol &&
      resolvedPolicyInfo.hasExplicitPolicy &&
      resolvedPolicyInfo.diasRetiro !== undefined &&
      resolvedPolicyInfo.diasRetiro >= 0
    ) {
      updates[diasCol] = String(resolvedPolicyInfo.diasRetiro);
    }
    if (fechaRetiroCol && resolvedPolicyInfo.fechaRetiroDisplay && resolvedPolicyInfo.fechaRetiroDisplay !== '-') {
      updates[fechaRetiroCol] = resolvedPolicyInfo.fechaRetiroDisplay;
    }
    if (resolvedPolicyInfo.fechaRetiroDisplay && resolvedPolicyInfo.fechaRetiroDisplay !== '-') {
      updates['FECHA_RETIRO_CALC'] = resolvedPolicyInfo.fechaRetiroDisplay;
    }

    if (onBatchUpdateFormData) {
      onBatchUpdateFormData(updates);
    } else {
      Object.entries(updates).forEach(([k, v]) => {
        emitFieldChange(k, v);
      });
    }
  };

  // Handler for inserting operational comment suggestion (Valid_If)
  const handleApplySuggestion = (header: string, suggestion: string) => {
    const currentVal = String(formData[header] || '').trim();
    const newVal = currentVal ? `${currentVal}. ${suggestion}` : suggestion;

    if (onBatchUpdateFormData) {
      onBatchUpdateFormData({ [header]: newVal });
    } else {
      onChange({
        target: { name: header, value: newVal }
      } as React.ChangeEvent<HTMLTextAreaElement>);
    }
  };

  // Handler for quantity shortcuts (permite negativos en FRC_CANT / módulo de incidencias)
  const handleAdjustQuantity = (header: string, delta: number, allowNegative = false) => {
    const raw = String(formData[header] || '').trim();
    const currentVal = raw ? parseLocaleNumber(raw, 0) : 0;
    const isFrcCantHeader = /^frc(_|\s)?cant(idad)?$/i.test(header.trim());
    const canBeNegative = allowNegative || isFrcCantHeader || canLogEvents;
    const sum = (isNaN(currentVal) ? 0 : currentVal) + delta;
    const newVal = canBeNegative ? sum : Math.max(1, sum);

    if (onBatchUpdateFormData) {
      onBatchUpdateFormData({ [header]: String(newVal) });
    } else {
      onChange({
        target: { name: header, value: String(newVal) }
      } as React.ChangeEvent<HTMLInputElement>);
    }
  };

  // Handler for generating TR folio
  const handleGenerateTraspaso = (header: string) => {
    const randomNum = Math.floor(10000 + Math.random() * 90000);
    const folio = `TR-${randomNum}`;
    if (onBatchUpdateFormData) {
      onBatchUpdateFormData({ [header]: folio });
    } else {
      onChange({
        target: { name: header, value: folio }
      } as React.ChangeEvent<HTMLInputElement>);
    }
  };

  const handleClearTraspaso = (header: string) => {
    if (onBatchUpdateFormData) {
      onBatchUpdateFormData({ [header]: '' });
    } else {
      onChange({
        target: { name: header, value: '' }
      } as React.ChangeEvent<HTMLInputElement>);
    }
  };

  // Filtered master catalog products for typeahead (memoized)
  const catalogSearchResults = useMemo(() => {
    if (!catalogSearchOpen) return [];
    return searchMasterProducts(
      catalogSearchQuery, 
      products, 
      8, 
      sheetConfig.customAliases
    );
  }, [catalogSearchOpen, catalogSearchQuery, products, sheetConfig.customAliases]);

  const getMissingRequiredLabels = () => {
    return visibleFields
      .filter(field => field.isRequired && (!formData[field.header] || String(formData[field.header]).trim() === ''))
      .map(field => field.colSchema?.label || field.header);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = getMissingRequiredLabels();
    if (missing.length > 0) {
      setValidationError(`Completa los campos obligatorios: ${missing.join(', ')}.`);
      return;
    }
    setValidationError(null);
    await onSave(e);
  };

  const handleSaveAndNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = getMissingRequiredLabels();
    if (missing.length > 0) {
      setValidationError(`Completa los campos obligatorios: ${missing.join(', ')}.`);
      return;
    }
    setValidationError(null);

    await onSave(e, { keepOpen: true });
    setSessionSavedCount(prev => prev + 1);

    if (continuousStrategy === 'same_product') {
      const updates: Record<string, string> = {};
      const fieldsToClear = headers.filter(h => 
        /lote|batch|partida|cant|stock|unidades|vencimiento|caducidad|fecha_vc|^f_vc$|cu_vc|^cu$/i.test(h) ||
        /^(mes|mm|a[nñ]o|yyyy)$/i.test(h)
      );
      fieldsToClear.forEach(h => {
        updates[h] = '';
      });
      const idVcCol = headers.find(h => /^ID_VC$/i.test(h.trim()));
      if (idVcCol) {
        updates[idVcCol] = `VC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      }
      const idFrcCol = headers.find(h => /^ID_FRC$/i.test(h.trim()));
      if (idFrcCol) {
        updates[idFrcCol] = `FRC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      }
      if (onBatchUpdateFormData) {
        onBatchUpdateFormData(updates);
      }
    } else {
      const updates: Record<string, string> = {};
      headers.forEach(h => {
        updates[h] = '';
      });
      const idVcCol = headers.find(h => /^ID_VC$/i.test(h.trim()));
      if (idVcCol) {
        updates[idVcCol] = `VC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      }
      const idFrcCol = headers.find(h => /^ID_FRC$/i.test(h.trim()));
      if (idFrcCol) {
        updates[idFrcCol] = `FRC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      }
      if (onBatchUpdateFormData) {
        onBatchUpdateFormData(updates);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm md:p-4">
      <div className="w-full h-full md:h-auto max-w-2xl app-panel flex flex-col md:max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/40">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-lg">
                {editingItem ? 'Editar Registro' : 'Nuevo Registro'}
              </h3>
              <span className="text-[11px] font-mono font-bold bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-800">
                {activeSheet?.title || 'Hoja'}
              </span>
              {sessionSavedCount > 0 && (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-700 flex items-center gap-1 animate-in fade-in">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{sessionSavedCount} guardado{sessionSavedCount > 1 ? 's' : ''} en sesión</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Formulario operativo con reglas condicionales y referencias maestras
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onSwitchToQuickCapture && (
              <button
                type="button"
                onClick={onSwitchToQuickCapture}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Cambiar a captura rápida móvil / PDA"
              >
                <Smartphone className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Captura rápida</span>
              </button>
            )}
            <button 
              onClick={onClose} 
              className="text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 p-2 rounded-xl transition-colors"
              aria-label="Cerrar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Body or AppSheet Field Customizer */}
        {isCustomizingFields ? (
          <ItemFormFieldCustomizer
            sheetTitle={activeSheet.title}
            allHeaders={allFormHeaders}
            schemaMap={activeTableSchemaMap}
            canExpire={canExpire}
            canLogEvents={canLogEvents}
            formData={formData}
            initialConfig={activeFormConfig}
            onSave={handleSaveFormConfig}
            onCancel={() => setIsCustomizingFields(false)}
          />
        ) : (
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-5 flex-1">

            {validationError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>{validationError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setValidationError(null)}
                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  aria-label="Ocultar aviso"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* AppSheet Feature 1: Ref Active Banner (Linked Master Product) */}
            {linkedMasterSummary && (
              <ItemFormMasterRefCard
                linkedMasterSummary={linkedMasterSummary}
                onSelectMasterProduct={handleSelectMasterProduct}
              />
            )}

            {/* Commercial Policy & Withdrawal Info Card */}
            {(isMainOrEvents || Boolean(resolvedPolicyInfo.matchedPolicyEntry || resolvedPolicyInfo.matchedProductEntry || (resolvedPolicyInfo.warnings && resolvedPolicyInfo.warnings.length > 0))) && (
              <ItemFormPolicyCard
                resolvedPolicyInfo={resolvedPolicyInfo}
                onApplyResolvedPolicy={handleApplyResolvedPolicy}
              />
            )}

            {/* Business Rule Banner: CU_VC Expiration Match */}
            {existingCuVcMatch && (
              <ItemFormCuVcBanner
                existingCuVcMatch={existingCuVcMatch}
                currentEnteredQty={currentEnteredQty}
                onConsolidateWithExisting={handleConsolidateWithExisting}
                onLoadExistingRow={handleLoadExistingRow}
              />
            )}

            {/* Search in Master Catalog & Show_If Controls */}
            <ItemFormControlsHeader
              productsCount={products.length}
              catalogSearchOpen={catalogSearchOpen}
              setCatalogSearchOpen={setCatalogSearchOpen}
              catalogSearchQuery={catalogSearchQuery}
              setCatalogSearchQuery={handleCatalogSearchChange}
              catalogSearchResults={catalogSearchResults}
              catalogSearchRef={catalogSearchRef}
              onSelectMasterProduct={handleSelectMasterProduct}
              showAllFields={showAllFields}
              setShowAllFields={setShowAllFields}
              hiddenFieldsCount={hiddenFieldsCount}
              customHiddenCount={customHiddenCount}
              hasCustomOrder={hasCustomOrder}
              onOpenFieldCustomizer={onSaveConfig ? () => setIsCustomizingFields(true) : undefined}
            />

            {/* Input Fields Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {visibleFields.map(({ header, colSchema, isKey }) => (
                <ItemFormFieldInput
                  key={header}
                  header={header}
                  colSchema={colSchema}
                  isKey={isKey}
                  canExpire={canExpire}
                  canLogEvents={canLogEvents}
                  headers={headers}
                  resolvedPolicyInfo={resolvedPolicyInfo}
                  onBatchUpdateFormData={onBatchUpdateFormData}
                  formData={formData}
                  formErrors={formErrors}
                  masterSummaries={masterSummaries}
                  selectedEventCategory={selectedEventCategory}
                  resolvedRetiroDisplay={resolvedPolicyInfo.fechaRetiroDisplay}
                  policySuggestions={policySuggestions}
                  providerSuggestions={providerSuggestions}
                  products={products}
                  customAliases={sheetConfig.customAliases}
                  sheetConfig={sheetConfig}
                  activeSheetTitle={activeSheet?.title}
                  onSelectMasterProduct={handleSelectMasterProduct}
                  onChange={onChange}
                  onApplySuggestion={handleApplySuggestion}
                  onAdjustQuantity={handleAdjustQuantity}
                  onGenerateTraspaso={handleGenerateTraspaso}
                  onClearTraspaso={handleClearTraspaso}
                />
              ))}
            </div>

            {/* Expand additional fields banner when some fields are hidden */}
            {hiddenFieldsCount > 0 && !showAllFields && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowAllFields(true)}
                  className="w-full py-2.5 px-4 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    Mostrar {hiddenFieldsCount} campos ocultos en este formulario ({customHiddenCount > 0 ? `${customHiddenCount} personalizados` : categoryDef.shortLabel})
                  </span>
                </button>
              </div>
            )}

          </div>

          {/* Footer Actions */}
          <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs w-full sm:w-auto">
              {!editingItem && (
                <div className="flex items-center gap-1.5 p-1 bg-slate-200/60 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] font-bold text-slate-500 uppercase px-1.5">
                    Al guardar:
                  </span>
                  <button
                    type="button"
                    onClick={() => setContinuousStrategy('same_product')}
                    className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      continuousStrategy === 'same_product'
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                    title="Mantiene SKU, producto y proveedor; limpia lote y vencimiento para el siguiente registro"
                  >
                    Mismo Producto
                  </button>
                  <button
                    type="button"
                    onClick={() => setContinuousStrategy('new_product')}
                    className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      continuousStrategy === 'new_product'
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                    title="Limpia todos los campos para ingresar un producto diferente"
                  >
                    Nuevo Producto
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="app-button bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cerrar
              </button>
              {!editingItem && (
                <button
                  type="button"
                  onClick={handleSaveAndNew}
                  disabled={isSaving}
                  className="app-button bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm flex items-center gap-1.5 cursor-pointer"
                  title="Guarda la fila y mantiene el formulario abierto para ingresar el siguiente lote o producto"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Guardar y Siguiente</span>
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="app-button bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-200 dark:shadow-none flex items-center gap-2 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>{isSaving ? 'Guardando...' : editingItem ? 'Actualizar Fila' : 'Guardar y Cerrar'}</span>
              </button>
            </div>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};
