// src/features/inventory/index.ts
// ============================================================================
// Barrel exports para el módulo de Inventario (estilo AppSheet)
// Este módulo agrupa toda la lógica de control de vencimientos, inventario
// y radar PM en un único punto de entrada.
// ============================================================================

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ Componente principal                                                    │
// └──────────────────────────────────────────────────────────────────────────┘
export { InventoryDashboard } from './components/InventoryDashboard';

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ Tipos de dominio                                                        │
// └──────────────────────────────────────────────────────────────────────────┘
export type { InventoryItem } from '../../types';
export type { SheetConfig } from '../../types';
export { VIEW_KEYS } from '../../types';
export type { ViewKey } from '../../types';
export type { TableCapability } from '../../types';
export type { EventCategory } from '../../types';
export type { StockCountSession } from '../../types';
export type { InventoryCampaign } from '../../types';
export type { CampaignAuditRow } from '../../types';

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ Hooks de dominio de inventario                                          │
// └──────────────────────────────────────────────────────────────────────────┘
export * from './hooks';
