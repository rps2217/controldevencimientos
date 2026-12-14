import { InventoryItem, SheetConfig, SheetRecord } from '../types';
import { getColumnEnumValues } from './enumOptionsHelper';
import { findColumnBySemantic } from './columnAliases';

/**
 * Lógica pura del campo de formulario: opciones de un enum, alternancia de
 * listas y resolución de la clave SKU sobre los datos capturados.
 */

export interface EnumOptionsInput {
  header: string;
  sheetConfig?: SheetConfig;
  activeSheetTitle?: string;
  customAliases?: Record<string, string[]>;
  products?: SheetRecord[];
  isPolicyCol: boolean;
  policySuggestions: string[];
  isProviderCol: boolean;
  providerSuggestions: string[];
}

/** Opciones del enum: esquema/columnas primero, luego sugerencias de política o proveedor. */
export function resolveEnumOptions({
  header,
  sheetConfig,
  activeSheetTitle,
  customAliases,
  products,
  isPolicyCol,
  policySuggestions,
  isProviderCol,
  providerSuggestions,
}: EnumOptionsInput): string[] {
  const values = getColumnEnumValues(
    header,
    sheetConfig,
    activeSheetTitle,
    customAliases,
    (products ?? []) as unknown as InventoryItem[]
  );
  if (values.length > 0) return values;
  if (isPolicyCol && policySuggestions.length > 0) return policySuggestions;
  if (isProviderCol && providerSuggestions.length > 0) return providerSuggestions;
  return [];
}

/** Alterna un valor en una lista separada por comas, preservando el orden. */
export function toggleEnumListValue(currentValue: string, optionVal: string): string {
  const currentList = currentValue
    ? currentValue.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const updated = currentList.includes(optionVal)
    ? currentList.filter((item) => item !== optionVal)
    : [...currentList, optionVal];
  return updated.join(', ');
}

/** SKU capturado en el formulario, resuelto por semántica de columna o por nombre. */
export function resolveCurrentSku(formData: Record<string, string>, customAliases?: Record<string, string[]>): string {
  const keys = Object.keys(formData);
  const skuKey =
    findColumnBySemantic(keys, 'sku', customAliases) ||
    keys.find((k) => /sku|código|codigo/i.test(k));
  return skuKey && formData[skuKey] ? String(formData[skuKey]).trim() : '';
}
