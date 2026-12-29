import React, { createContext, useContext } from 'react';
import { EventCategory, InventoryItem } from '../types';
import type { SaveItemOptions } from '../features/inventory/hooks/useInventoryMutations';

/**
 * Contexto dedicado al estado efímero del formulario de captura/edición.
 *
 * Aisla `formData`, `formErrors`, `editingItem` y sus handlers del resto de
 * `DashboardUIContext` / `DashboardContext` para que cada pulsación de tecla,
 * escaneo o toque de mes/año no re-renderice el dashboard completo detrás del modal.
 */
export interface DashboardFormContextType {
  editingItem: InventoryItem | null;
  setEditingItem: React.Dispatch<React.SetStateAction<InventoryItem | null>>;
  formData: Record<string, string>;
  setFormData: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  formErrors: Record<string, string>;
  setFormErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  selectedEventCategory: EventCategory;
  setSelectedEventCategory: React.Dispatch<React.SetStateAction<EventCategory>>;
  handleSelectEventCategory: (cat: EventCategory) => void;
  handleFormChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  handleBatchFormUpdate: (updates: Record<string, string>) => void;
  handleSave: (e: React.FormEvent, options?: SaveItemOptions) => Promise<InventoryItem | null>;
}

const DashboardFormContext = createContext<DashboardFormContextType | undefined>(undefined);

export const DashboardFormProvider: React.FC<{
  children: React.ReactNode;
  value: DashboardFormContextType;
}> = ({ children, value }) => (
  <DashboardFormContext.Provider value={value}>{children}</DashboardFormContext.Provider>
);

export const useDashboardForm = (): DashboardFormContextType => {
  const context = useContext(DashboardFormContext);
  if (!context) {
    throw new Error('useDashboardForm must be used within a DashboardFormProvider');
  }
  return context;
};
