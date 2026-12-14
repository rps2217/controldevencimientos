import { ReactNode, useMemo } from 'react';
import { ModalsProvider } from '../context/ModalsContext';
import { UiSettingsProvider } from '../context/UiSettingsContext';
import { RightDrawerProvider } from '../context/RightDrawerContext';
import type { UiSettingsContextType } from '../context/UiSettingsContext';

export function AppProviders({ children, uiSettings }: { children: ReactNode; uiSettings?: UiSettingsContextType }) {
  const fallbackSettings: UiSettingsContextType = useMemo(() => ({
    themeMode: 'light',
    setThemeMode: () => {},
    onEditBackendUrl: () => {},
  }), []);
  return useMemo(
    () => (
      <ModalsProvider>
        <RightDrawerProvider>
          <UiSettingsProvider value={uiSettings ?? fallbackSettings}>{children}</UiSettingsProvider>
        </RightDrawerProvider>
      </ModalsProvider>
    ),
    [children, fallbackSettings, uiSettings]
  );
}
