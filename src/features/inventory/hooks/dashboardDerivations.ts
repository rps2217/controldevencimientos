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

function collectUniqueValues(items: InventoryItem[], col: string, limit: number): string[] {
  if (limit <= 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const raw = items[i]?.[col];
    if (!raw) continue;
    const str = String(raw);
    if (!seen.has(str)) {
      seen.add(str);
      out.push(str);
      if (out.length >= limit) break;
    }
  }
  return out;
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
      chips.push(...collectUniqueValues(items, providerCol, Math.min(8, chipsLimit)));
    }
    return chips.slice(0, chipsLimit);
  }

  if (tableCapabilities.has('incidencia')) {
    const respCol = headers.find((h) => /responsable|usuario|creado_por|registrado/i.test(h));
    const originCol = headers.find((h) => /origen|tienda|almac[eé]n/i.test(h));

    if (respCol) {
      chips.push(...collectUniqueValues(items, respCol, 2));
    }
    if (originCol) {
      chips.push(...collectUniqueValues(items, originCol, 2));
    }
    return chips.slice(0, chipsLimit);
  }

  if (tableCapabilities.has('catalogo')) {
    const providerCol = resolveChipCol() || headers.find((h) => /proveedor|marca|fabricante/i.test(h));
    const categoryCol = headers.find((h) => /categor[ií]a|familia|tipo/i.test(h));

    if (providerCol) {
      chips.push(...collectUniqueValues(items, providerCol, Math.min(8, chipsLimit)));
    }
    if (categoryCol) {
      chips.push(...collectUniqueValues(items, categoryCol, 2));
    }
    return chips.slice(0, chipsLimit);
  }

  return chips.slice(0, chipsLimit);
}
