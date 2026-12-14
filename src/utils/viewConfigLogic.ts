import { findColumnBySemantic } from './columnAliases';
import type { ManageableColumn } from '../hooks/useColumnManager';

/**
 * Lógica pura del panel "Vistas y Ajustes": clasificación de columnas para
 * agrupar, columnas fijadas (pin), lista efectiva y búsqueda.
 */
export interface GroupOptionGroup {
  label: string;
  headers: string[];
}

/** Agrupa las columnas elegibles por tipo para que el selector comunique qué hacen. */
export function buildGroupOptionGroups(allHeaders: string[]): GroupOptionGroup[] {
  const groups: GroupOptionGroup[] = [
    { label: 'Fechas (vencimiento y retiro)', headers: [] },
    { label: 'Proveedor, PM y responsables', headers: [] },
    { label: 'Estado y eventos', headers: [] },
    { label: 'Otras columnas', headers: [] },
  ];
  for (const h of allHeaders) {
    const n = h.toLowerCase();
    if (/fecha|venc|retiro|caduc|exp_date/.test(n)) groups[0].headers.push(h);
    else if (/proveedor|proveed|(^|_)pm($|_)|marca|laboratorio|responsable|usuario|creado/.test(n)) groups[1].headers.push(h);
    else if (/estado|status|tipo_evento|evento|resoluci|situacion/.test(n)) groups[2].headers.push(h);
    else groups[3].headers.push(h);
  }
  return groups.filter((g) => g.headers.length > 0);
}

/** Columnas fijadas por defecto cuando la tabla no tiene configuración explícita. */
export function resolveDefaultPinnedLeft(allHeaders: string[]): string[] {
  return [
    findColumnBySemantic(allHeaders, 'sku'),
    findColumnBySemantic(allHeaders, 'descripcion'),
  ].filter((value): value is string => Boolean(value));
}

/** Alterna una columna en la lista de fijadas, descartando las que ya no existen. */
export function togglePinnedColumn(currentPinned: string[], allHeaders: string[], colId: string): string[] {
  const current = currentPinned.filter((h) => allHeaders.includes(h));
  return current.includes(colId)
    ? current.filter((h) => h !== colId)
    : [...current, colId];
}

/** Columnas administrables; si el gestor aún no respondió, se derivan de los encabezados. */
export function resolveEffectiveColumns(
  manageableColumns: ManageableColumn[],
  allHeaders: string[],
  hiddenColumns: string[]
): ManageableColumn[] {
  if (manageableColumns.length > 0) return manageableColumns;
  return allHeaders.map((h) => ({
    id: h,
    label: h,
    isVisible: !hiddenColumns.includes(h),
    isVirtual: false,
    isSchemaHidden: false,
  }));
}

/** Filtra por texto libre contra etiqueta o id de columna. */
export function filterColumnsBySearch(columns: ManageableColumn[], query: string): ManageableColumn[] {
  const q = query.toLowerCase().trim();
  if (!q) return columns;
  return columns.filter(
    (c) => c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
  );
}
