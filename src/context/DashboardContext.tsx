import React, { createContext, useContext, useMemo } from 'react';
import { DashboardDataProvider, DashboardDataContextType } from './DashboardDataProvider';
import { DashboardFilterProvider, DashboardFilterContextType } from './DashboardFilterProvider';
import { DashboardUIProvider, DashboardUIContextType } from './DashboardUIProvider';

export type UnifiedDashboardContextType = DashboardDataContextType & DashboardFilterContextType & DashboardUIContextType & {
  [key: string]: any;
};

export type DashboardContextType = UnifiedDashboardContextType;

const DashboardContext = createContext<UnifiedDashboardContextType | undefined>(undefined);

interface DashboardProviderProps {
  children: React.ReactNode;
  value?: UnifiedDashboardContextType;
  dataValue?: DashboardDataContextType;
  filterValue?: DashboardFilterContextType;
  uiValue?: DashboardUIContextType;
}

export const DashboardProvider: React.FC<DashboardProviderProps> = ({
  children,
  value,
  dataValue,
  filterValue,
  uiValue
}) => {
  const resolvedData = useMemo(
    () => dataValue ?? (value as DashboardDataContextType),
    [dataValue, value]
  );
  const resolvedFilter = useMemo(
    () => filterValue ?? (value as DashboardFilterContextType),
    [filterValue, value]
  );
  const resolvedUI = useMemo(
    () => uiValue ?? (value as DashboardUIContextType),
    [uiValue, value]
  );
  const resolvedUnified = useMemo(
    () => value ?? ({ ...resolvedData, ...resolvedFilter, ...resolvedUI } as UnifiedDashboardContextType),
    [value, resolvedData, resolvedFilter, resolvedUI]
  );

  return (
    <DashboardDataProvider value={resolvedData}>
      <DashboardFilterProvider value={resolvedFilter}>
        <DashboardUIProvider value={resolvedUI}>
          <DashboardContext.Provider value={resolvedUnified}>
            {children}
          </DashboardContext.Provider>
        </DashboardUIProvider>
      </DashboardFilterProvider>
    </DashboardDataProvider>
  );
};

export const useDashboard = () => {
  const context = useContext(DashboardContext);
  if (!context) throw new Error('useDashboard must be used within a DashboardProvider');
  return context;
};
