/**
 * Carga la librería xlsx (SheetJS) de forma diferida.
 *
 * Intenta primero el import local (chunk lazy `vendor-xlsx`).
 * Si falla, intenta cargarla desde el CDN oficial de SheetJS (`cdn.sheetjs.com`),
 * ya que SheetJS no publica versiones >= 0.19 en npm/unpkg.
 */
type XLSXModule = typeof import('xlsx');

const SHEETJS_CDN_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

let cachedXLSX: XLSXModule | null = null;
let loadingPromise: Promise<XLSXModule> | null = null;

function isValidXLSX(candidate: unknown): candidate is XLSXModule {
  if (!candidate || typeof candidate !== 'object') return false;
  const mod = candidate as Partial<XLSXModule>;
  return Boolean(mod.utils && typeof mod.write === 'function' && typeof mod.writeFile === 'function');
}

export async function loadXLSX(): Promise<XLSXModule> {
  if (cachedXLSX) return cachedXLSX;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      // Intento 1: import local diferido (chunk vendor-xlsx empaquetado por Vite)
      const mod: unknown = await import('xlsx');
      const modDefault = (mod as { default?: unknown } | null)?.default;
      const loaded = isValidXLSX(mod)
        ? mod
        : isValidXLSX(modDefault)
          ? modDefault
          : null;
      if (!loaded) {
        throw new Error('El módulo xlsx cargado no expone utils/writeFile');
      }
      cachedXLSX = loaded;
      return loaded;
    } catch (localError) {
      // Intento 2: fallback al CDN oficial de SheetJS
      const xlsxGlobal = (window as Window & { XLSX?: XLSXModule }).XLSX;
      if (isValidXLSX(xlsxGlobal)) {
        cachedXLSX = xlsxGlobal;
        return xlsxGlobal;
      }

      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SHEETJS_CDN_URL;
        script.async = true;
        script.onload = () => {
          const global = (window as Window & { XLSX?: XLSXModule }).XLSX;
          if (isValidXLSX(global)) {
            cachedXLSX = global;
            resolve();
          } else {
            script.remove();
            reject(new Error('XLSX no se expuso globalmente tras cargar el CDN oficial'));
          }
        };
        script.onerror = () => {
          script.remove();
          const localMsg = localError instanceof Error ? localError.message : String(localError);
          reject(new Error(`No se pudo cargar la librería de Excel (${localMsg})`));
        };
        document.head.appendChild(script);
      });

      const loaded = cachedXLSX;
      if (!loaded) throw new Error('XLSX no disponible tras la carga');
      return loaded;
    }
  })().catch((err) => {
    // No envenenar la caché si falla una carga transitoria (ej. red móvil)
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}
