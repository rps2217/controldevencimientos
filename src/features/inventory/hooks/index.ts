// src/features/inventory/hooks/index.ts
// Barrel exports para los hooks de dominio de inventario

export { useInventoryData } from './useInventoryData';
export type { FetchDataFn } from './useInventoryData';
export { useInventoryFiltering } from './useInventoryFiltering';
export type { DisplayRowItem, DisplayRowHeader, DisplayRow, UseInventoryFilteringProps } from './useInventoryFiltering';
export { handleFilterToggle } from './useInventoryFiltering';
export { useInventoryMutations } from './useInventoryMutations';
export type { UseInventoryMutationsParams } from './useInventoryMutations';
export { useInventoryIngestion } from './useInventoryIngestion';
export { useInventoryBulkActions } from './useInventoryBulkActions';
export { useInventoryWorker } from './useInventoryWorker';
export type { UseInventoryWorkerProps } from './useInventoryWorker';
