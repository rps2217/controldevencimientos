import { SheetRecord } from '../types';
import { normalizeRut } from './referenceResolver';

/**
 * Mapa RUT de proveedor -> nombre del proveedor, construido desde el
 * catálogo maestro (products). Permite mostrar el nombre donde la planilla
 * solo trae el RUT (chips rápidos, columna RUT_PROVEEDOR_VC, grupos),
 * sin alterar los valores reales que usa el filtrado.
 */
export function buildProviderNameMap(products: SheetRecord[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!products) return map;

  for (const product of products) {
    const keys = Object.keys(product);
    const rutKey = keys.find((k) => /rut/i.test(k));
    const nameKey = keys.find(
      (k) => /proveedor|nombre|empresa|razon/i.test(k) && !/rut/i.test(k),
    );
    if (!rutKey || !nameKey) continue;

    const rut = normalizeRut(product[rutKey]);
    const name = String(product[nameKey] ?? '').trim();
    if (rut && name && /[a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1]/i.test(name) && !map.has(rut)) {
      map.set(rut, name);
    }
  }
  return map;
}

export function resolveProviderDisplay(value: unknown, map: Map<string, string>): string {
  const raw = String(value ?? '');
  return map.get(normalizeRut(raw)) ?? raw;
}
