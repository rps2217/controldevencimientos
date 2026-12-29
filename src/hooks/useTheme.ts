import { useState, useEffect, useMemo } from 'react';
import type { ThemeMode } from '../types';
import { STORAGE_KEYS, getRawStorageItem, writeRawStorage } from '../utils/appStorage';

export function useTheme() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const isDark = getRawStorageItem(STORAGE_KEYS.DARK_MODE) === 'true';
    if (!isDark) return 'light';
    // Solo queda el Gris: cualquier variante oscura anterior (slate,
    // sage, amber) se normaliza a este único modo oscuro.
    return 'dark-gray';
  });

  useEffect(() => {
    try {
      document.documentElement.classList.remove('dark', 'theme-gray', 'theme-sage', 'theme-amber');
      if (themeMode === 'light') {
        writeRawStorage(STORAGE_KEYS.DARK_MODE, 'false');
      } else {
        writeRawStorage(STORAGE_KEYS.DARK_MODE, 'true');
        writeRawStorage(STORAGE_KEYS.THEME_VARIANT, 'gray');
        document.documentElement.classList.add('dark', 'theme-gray');
      }
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', themeMode === 'light' ? '#e2e0dc' : '#22252b');
      }
    } catch (err) {
      console.warn('LocalStorage error setting theme:', err);
    }
  }, [themeMode]);

  const uiSettingsValue = useMemo(
    () => ({ themeMode, setThemeMode, onEditBackendUrl: () => {} }),
    [themeMode]
  );

  return { themeMode, setThemeMode, uiSettingsValue };
}
