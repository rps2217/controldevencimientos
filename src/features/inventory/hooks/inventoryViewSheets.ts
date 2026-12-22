import { SheetConfig } from '../../../types';

/**
 * Resolución de hojas por vista, separada de `useInventoryData` para poder
 * probarla sin montar React ni tocar la red.
 *
 * Las regex de respaldo son deliberadamente tolerantes: la pestaña real de una
 * planilla del usuario rara vez se llama como el módulo ("FRC", "Vencimientos").
 */
export interface ViewSheetTitles {
  target: string;
  main: string;
  events?: string;
  products?: string;
  policies?: string;
  recepBultos?: string;
}

/** Hoja objetivo de la vista, sin necesitar la metadata de la planilla. */
export function resolveExpectedTargetSheet(config: SheetConfig, view: string): string {
  if (view === 'main' || view === 'analytics' || view === 'conteo') return config.main || 'Vencimientos_Inventario';
  if (view === 'events') return config.events || 'FRC';
  if (view === 'products') return config.products || 'Catalogo_Productos';
  if (view === 'policies') return config.policies || 'Politicas_Canje';
  if (view === 'recepBultos') return config.recepBultos || 'RECEP_BULTOS';
  return view;
}

/** Nombres canónicos de cada módulo, con respaldo por patrón sobre las pestañas existentes. */
export function resolveViewSheetTitles(config: SheetConfig, view: string, allSheets: string[]): ViewSheetTitles {
  const visibleSheets = allSheets.filter((t) => !/^_/i.test(t.trim()));
  const main = config.main || visibleSheets.find((t) => /vencimiento|caducidad/i.test(t)) || visibleSheets[0] || '';
  const nonMainSheets = visibleSheets.filter((t) => t !== main);
  const events =
    config.events ||
    nonMainSheets.find((t) => /^frc$/i.test(t.trim())) ||
    nonMainSheets.find((t) => /frc|evento|incidencia|averia|merma|diferencia|transporte/i.test(t));
  const products =
    config.products ||
    nonMainSheets.find((t) => t !== events && /producto|cat[aá]logo/i.test(t));
  const policies =
    config.policies ||
    nonMainSheets.find((t) => t !== events && t !== products && /pol[ií]tica|canje/i.test(t));
  const recepBultos =
    config.recepBultos ||
    nonMainSheets.find((t) => t !== events && t !== products && t !== policies && /bulto|recep/i.test(t));

  let target: string;
  if (view === 'main' || view === 'analytics' || view === 'conteo') target = main;
  else if (view === 'events') target = config.events || events || '';
  else if (view === 'products') target = config.products || products || '';
  else if (view === 'policies') target = config.policies || policies || '';
  else if (view === 'recepBultos') target = config.recepBultos || recepBultos || 'RECEP_BULTOS';
  else target = view;

  return { target, main, events, products, policies, recepBultos };
}

/**
 * Hojas a descargar en un solo viaje. Catálogo y políticas frescos se omiten
 * (ya están renderizados); la hoja principal se incluye si no es la activa.
 */
export function planSheetsToFetch(
  titles: ViewSheetTitles,
  view: string,
  isRelationalFresh: (title?: string) => boolean
): string[] {
  return Array.from(new Set([
    titles.target || null,
    isRelationalFresh(titles.products) ? null : titles.products,
    isRelationalFresh(titles.policies) ? null : titles.policies,
    (titles.main && view !== 'main') ? titles.main : null,
  ].filter(Boolean) as string[]));
}
