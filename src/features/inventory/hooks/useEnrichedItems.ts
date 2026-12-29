import { useMemo, useRef } from 'react';
import { ColumnSchema, InventoryItem, SheetRecord } from '../../../types';
import {
  applyTableSchemaFormulasPreSorted,
  sortColumnsByDependency,
} from '../../../utils/appSheetFormulaEngine';
import { markItemsVirtualColumnsReady } from '../../../utils/virtualColumnsEvaluator';

export interface UseEnrichedItemsParams {
  items: InventoryItem[];
  activeTableSchema: Record<string, ColumnSchema> | undefined;
  allTableHeaders: string[];
  products: SheetRecord[];
  policies: SheetRecord[];
  customAliases?: Record<string, string[]>;
}

/**
 * Evalúa fórmulas de columnas virtuales con caché incremental por fila (`WeakMap`).
 *
 * Al editar o agregar 1 registro en captura rápida móvil solo se recalcula esa fila,
 * evitando bloquear el hilo principal recalculando toda la hoja. Además marca el arreglo
 * resultante vía `markItemsVirtualColumnsReady` para que exportaciones posteriores omitan
 * re-evaluaciones redundantes en O(1).
 */
export function useEnrichedItems({
  items,
  activeTableSchema,
  allTableHeaders,
  products,
  policies,
  customAliases,
}: UseEnrichedItemsParams): InventoryItem[] {
  const cacheRef = useRef<{
    schema: typeof activeTableSchema;
    headers: typeof allTableHeaders;
    products: typeof products;
    policies: typeof policies;
    aliases: typeof customAliases;
    map: WeakMap<InventoryItem, InventoryItem>;
  }>({
    schema: undefined,
    headers: allTableHeaders,
    products,
    policies,
    aliases: customAliases,
    map: new WeakMap(),
  });

  return useMemo(() => {
    if (items.length === 0 || !activeTableSchema) return items;
    const hasFormulas = Object.values(activeTableSchema).some(
      (col) => col.formula && col.formula.trim()
    );
    if (!hasFormulas) return items;

    const cache = cacheRef.current;
    if (
      cache.schema !== activeTableSchema ||
      cache.headers !== allTableHeaders ||
      cache.products !== products ||
      cache.policies !== policies ||
      cache.aliases !== customAliases
    ) {
      cache.schema = activeTableSchema;
      cache.headers = allTableHeaders;
      cache.products = products;
      cache.policies = policies;
      cache.aliases = customAliases;
      cache.map = new WeakMap();
    }

    const allCols = Array.from(
      new Set([...allTableHeaders, ...Object.keys(activeTableSchema)])
    );
    const sortedCols = sortColumnsByDependency(allCols, activeTableSchema);
    const rowMap = cache.map;
    const formulaCtx = {
      products,
      policies,
      customAliases,
    };

    const result = items.map((item) => {
      const cached = rowMap.get(item);
      if (cached) return cached;
      const computed = applyTableSchemaFormulasPreSorted(
        item,
        sortedCols,
        activeTableSchema,
        formulaCtx
      ) as InventoryItem;
      rowMap.set(item, computed);
      return computed;
    });

    markItemsVirtualColumnsReady(result);
    return result;
  }, [items, activeTableSchema, allTableHeaders, products, policies, customAliases]);
}
