/**
 * Carga la librería xlsx (SheetJS) de forma diferida.
 *
 * Intenta primero el import local (desarrollo / build con dependencia instalada).
 * Si falla, la carga desde un CDN (unpkg) para no bloquear el bundle principal.
 * Esto mantiene vendor-xlsx fuera del chunk inicial y solo se descarga cuando el
 * usuario realmente necesita exportar o importar Excel.
 */
type XLSXModule = typeof import('xlsx');

let cachedXLSX: XLSXModule | null = null;
let loadingPromise: Promise<XLSXModule> | null = null;

export async function loadXLSX(): Promise<XLSXModule> {
  // Ya cargado
  if (cachedXLSX) return cachedXLSX;

  // Ya hay una carga en vuelo
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      // Intento 1: import local (funciona en dev y si la dependencia está instalada)
      const mod = await import('xlsx');
      const loaded = (mod.default || mod) as XLSXModule;
      cachedXLSX = loaded;
      return loaded;
    } catch {
      // Intento 2: cargar desde CDN (unpkg) como fallback para producción
      const url = 'https://unpkg.com/xlsx@0.20.3/dist/xlsx.full.min.js';
      const xlsxGlobal = (window as Window & { XLSX?: XLSXModule }).XLSX;
      if (xlsxGlobal) {
        cachedXLSX = xlsxGlobal;
        return xlsxGlobal;
      }

      // Inyectar script dinámicamente si no está cargado
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.onload = () => {
          const global = (window as Window & { XLSX?: XLSXModule }).XLSX;
          if (global) {
            cachedXLSX = global;
            resolve();
          } else {
            reject(new Error('XLSX no se expuso globalmente tras cargar el CDN'));
          }
        };
        script.onerror = reject;
        document.head.appendChild(script);
      });

      const loaded = cachedXLSX;
      if (!loaded) throw new Error('XLSX no disponible tras la carga');
      return loaded;
    }
  })();

  return loadingPromise;
}

export default { loadXLSX };
