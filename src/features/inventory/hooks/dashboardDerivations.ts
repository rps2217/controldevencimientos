import { InventoryItem, TableCapability } from '../../../types';
import { findColumnBySemantic } from '../../../utils/columnAliases';

/**
 * Chips de filtro rápido: describen el dominio de la hoja según sus
 * capacidades (vencimiento, incidencia o catálogo), no según su nombre.
 */
export interface QuickChipsInput {
  items: InventoryItem[];
  headers: string[];
  tableCapabilities: Set<TableCapability>;
  customAliases?: Record<string, string[]>;
  quickChipsLimit?: number;
  /** Columna forzada desde Vistas & Ajustes → Filtros rápidos. */
  forcedChipColumn?: string;
}

/**
 * Columna que origina los chips de proveedor. Debe ser la MISMA al generarlos y al
 * filtrar: si divergen, el chip muestra un valor que el filtro no encuentra.
 */
export function resolveQuickChipProviderColumn(headers: string[], customAliases?: Record<string, string[]>): string | undefined {
  return findColumnBySemantic(headers, 'proveedor', customAliases)
    || headers.find((h) => /proveedor|marca|laboratorio|fabricante|rut/i.test(h));
}

export function computeQuickChips({
  items,
  headers,
  tableCapabilities,
  customAliases,
  quickChipsLimit,
  forcedChipColumn,
}: QuickChipsInput): string[] {
  const chips: string[] = [];
  const chipsLimit = quickChipsLimit ?? 4;
  const resolveChipCol = () =>
    forcedChipColumn && headers.includes(forcedChipColumn) ? forcedChipColumn : undefined;

  if (tableCapabilities.has('vencimiento')) {
    const providerCol = resolveChipCol() || resolveQuickChipProviderColumn(headers, customAliases);
    if (providerCol) {
      const topProviders = Array.from(new Set(items.map((i) => i[providerCol]))).filter(Boolean).slice(0, 8);
      topProviders.forEach((p) => chips.push(String(p)));
    }
    return chips.slice(0, chipsLimit);
  }

  if (tableCapabilities.has('incidencia')) {
    const respCol = headers.find((h) => /responsable|usuario|creado_por|registrado/i.test(h));
    const originCol = headers.find((h) => /origen|tienda|almac[eé]n/i.test(h));

    if (respCol) {
      const topResp = Array.from(new Set(items.map((i) => i[respCol]))).filter(Boolean).slice(0, 2);
      topResp.forEach((r) => chips.push(String(r)));
    }
    if (originCol) {
      const topOrigin = Array.from(new Set(items.map((i) => i[originCol]))).filter(Boolean).slice(0, 2);
      topOrigin.forEach((o) => chips.push(String(o)));
    }
    return chips.slice(0, chipsLimit);
  }

  if (tableCapabilities.has('catalogo')) {
    const providerCol = resolveChipCol() || headers.find((h) => /proveedor|marca|fabricante/i.test(h));
    const categoryCol = headers.find((h) => /categor[ií]a|familia|tipo/i.test(h));

    if (providerCol) {
      const topProviders = Array.from(new Set(items.map((i) => i[providerCol]))).filter(Boolean).slice(0, 8);
      topProviders.forEach((p) => chips.push(String(p)));
    }
    if (categoryCol) {
      const topCategories = Array.from(new Set(items.map((i) => i[categoryCol]))).filter(Boolean).slice(0, 2);
      topCategories.forEach((c) => chips.push(String(c)));
    }
    return chips.slice(0, chipsLimit);
  }

  return chips.slice(0, chipsLimit);
}
