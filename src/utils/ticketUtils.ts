import { 
  TicketColumnConfig, 
  TicketGeneralSettings, 
  ViewTicketConfig, 
  NormalizedTicketSettings, 
  GlobalTicketConfig,
  TableCapability,
  TableCapabilitySetting
} from '../types';
import { findColumnBySemantic } from './columnAliases';

import { z } from 'zod';
import { STORAGE_KEYS, readStorage } from '../utils/appStorage';
import { resolveTableCapabilities } from './sliceRegistry';

/**
 * Título por defecto del ticket, decidido por las COLUMNAS (capacidad), no por el
 * nombre de la pestaña. Es el mismo criterio que el resto de la app: manda la
 * columna.
 *
 * El respaldo por nombre de vista existe solo para hojas sin semántica detectable
 * (p. ej. una hoja de políticas, cuyas columnas FAMILIA/DIAS_RETIRO/ACCION no son
 * una capacidad). Sin él, esa hoja perdería su título sin ganar nada a cambio.
 */
const TITULO_POR_CAPACIDAD: Array<[TableCapability, string]> = [
  ['catalogo', 'CATÁLOGO DE PRODUCTOS'],
  ['vencimiento', 'REPORTE VENCIMIENTOS'],
  ['incidencia', 'REGISTRO DE INCIDENCIAS'],
];

const TITULO_POR_VISTA_CANONICA: Record<string, string> = {
  main: 'REPORTE VENCIMIENTOS',
  events: 'REGISTRO DE INCIDENCIAS',
  products: 'CATÁLOGO DE PRODUCTOS',
  policies: 'POLÍTICAS DE RETIRO',
};

export function getDefaultTicketTitle(params: {
  headers?: string[];
  customAliases?: Record<string, string[]>;
  activeView?: string;
  capabilityOverride?: TableCapabilitySetting;
  capabilities?: Set<TableCapability>;
} = {}): string {
  const { headers, customAliases, activeView = 'main', capabilityOverride, capabilities } = params;
  const caps = capabilities ?? resolveTableCapabilities(headers ?? [], customAliases, capabilityOverride, activeView);
  for (const [cap, titulo] of TITULO_POR_CAPACIDAD) {
    if (caps.has(cap)) return titulo;
  }
  return TITULO_POR_VISTA_CANONICA[activeView] ?? `REPORTE - ${activeView.toUpperCase()}`;
}

/**
 * Returns default general ticket settings based on the table's capabilities.
 */
export function getDefaultTicketGeneralSettings(
  activeView: string = 'main',
  opts: {
    headers?: string[];
    customAliases?: Record<string, string[]>;
    capabilityOverride?: TableCapabilitySetting;
    capabilities?: Set<TableCapability>;
  } = {}
): TicketGeneralSettings {
  return {
    title: getDefaultTicketTitle({ ...opts, activeView }),
    paperWidth: '80mm',
    orientation: 'portrait',
    showDateTime: true,
    showTotalCount: true,
    footerText: '--- FIN DEL REPORTE ---',
    includeSkuBarcode: false,
    barcodeHeightMm: 8,
    showBarcodeTextInReport: false,
    cutMarginMm: 2,
    marklifeBarcodeOnly: true,
    marklifeShowSkuText: true,
  };
}

/**
 * Returns intelligent default column configuration using semantic detection
 */
export function getDefaultColumnConfig(header: string): TicketColumnConfig {
  const isSku = findColumnBySemantic([header], 'sku') !== undefined;
  if (isSku) {
    return { show: true, size: 12, bold: true };
  }

  const isDesc = findColumnBySemantic([header], 'descripcion') !== undefined;
  if (isDesc) {
    return { show: true, size: 11, bold: false };
  }

  const isFechaVc = findColumnBySemantic([header], 'fecha_vc') !== undefined;
  if (isFechaVc) {
    return { show: true, size: 11, bold: true };
  }

  const isCant = findColumnBySemantic([header], 'cantidad') !== undefined;
  if (isCant) {
    return { show: true, size: 10, bold: true };
  }

  const isLote = findColumnBySemantic([header], 'lote') !== undefined;
  if (isLote) {
    return { show: true, size: 10, bold: false };
  }

  const isTipoEvento = findColumnBySemantic([header], 'tipo_evento') !== undefined;
  if (isTipoEvento) {
    return { show: true, size: 11, bold: true };
  }

  const isNTraspaso = findColumnBySemantic([header], 'n_traspaso') !== undefined;
  if (isNTraspaso) {
    return { show: true, size: 10, bold: false };
  }

  const isFrcBod = findColumnBySemantic([header], 'frc_bod') !== undefined;
  if (isFrcBod) {
    return { show: true, size: 10, bold: false };
  }

  // Default for non-primary columns
  return { show: false, size: 10, bold: false };
}

/**
 * Creates full default settings for all headers
 */
export function getDefaultViewTicketSettings(
  headers: string[],
  activeView: string = 'main',
  opts: {
    customAliases?: Record<string, string[]>;
    capabilityOverride?: TableCapabilitySetting;
    capabilities?: Set<TableCapability>;
  } = {}
): NormalizedTicketSettings {
  const columns: Record<string, TicketColumnConfig> = {};
  headers.forEach(h => {
    columns[h] = getDefaultColumnConfig(h);
  });

  return {
    columns,
    general: getDefaultTicketGeneralSettings(activeView, { ...opts, headers })
  };
}

/**
 * Normalizes any legacy or partial ticket config into a complete settings object (con `general` siempre resuelto)
 */
export function normalizeTicketConfig(
  rawConfig: ViewTicketConfig | undefined,
  headers: string[],
  activeView: string = 'main',
  opts: {
    customAliases?: Record<string, string[]>;
    capabilityOverride?: TableCapabilitySetting;
    capabilities?: Set<TableCapability>;
  } = {}
): NormalizedTicketSettings {
  const defaultGeneral = getDefaultTicketGeneralSettings(activeView, { ...opts, headers });

  if (!rawConfig) {
    return getDefaultViewTicketSettings(headers, activeView, opts);
  }

  let rawColumns: Record<string, TicketColumnConfig> = {};
  let generalSettings: TicketGeneralSettings = { ...defaultGeneral };

  if ('columns' in rawConfig && typeof rawConfig.columns === 'object' && rawConfig.columns !== null) {
    rawColumns = rawConfig.columns as Record<string, TicketColumnConfig>;
    if (rawConfig.general) {
      generalSettings = { ...defaultGeneral, ...rawConfig.general };
    }
  } else {
    // Legacy format: rawConfig is directly Record<string, TicketColumnConfig>
    rawColumns = rawConfig as Record<string, TicketColumnConfig>;
  }

  // Check if at least one column is configured or visible
  const hasAnyConfigured = Object.keys(rawColumns).length > 0;
  const hasAnyVisible = Object.values(rawColumns).some(c => c && c.show === true);

  const columns: Record<string, TicketColumnConfig> = {};

  headers.forEach(header => {
    if (rawColumns[header] && typeof rawColumns[header] === 'object') {
      columns[header] = {
        show: Boolean(rawColumns[header].show),
        size: Number(rawColumns[header].size) || 10,
        bold: Boolean(rawColumns[header].bold)
      };
    } else if (!hasAnyConfigured || !hasAnyVisible) {
      // If config was completely empty, apply smart defaults
      columns[header] = getDefaultColumnConfig(header);
    } else {
      columns[header] = { show: false, size: 10, bold: false };
    }
  });

  return {
    columns,
    general: generalSettings
  };
}

/**
 * Loads ticket configs from localStorage
 */
export function loadTicketConfigFromStorage(): GlobalTicketConfig {
  // Sin validar, un `null` persistido se devolvia como config y reventaba mas
  // tarde al leer sus campos. Se exige forma de objeto.
  return readStorage<GlobalTicketConfig>(
    STORAGE_KEYS.TICKET_CONFIG,
    z.record(z.string(), z.unknown()),
    {}
  );
}

/**
 * Saves ticket configs to localStorage
 */
export function saveTicketConfigToStorage(config: GlobalTicketConfig): void {
  try {
    localStorage.setItem(STORAGE_KEYS.TICKET_CONFIG, JSON.stringify(config));
  } catch (e) {
    console.error('Failed to save global ticket config to storage', e);
  }
}

export interface ThermalPrintOptions {
  elementId?: string;
  paperWidth?: '80mm' | '58mm';
  orientation?: 'portrait' | 'landscape';
  cutMarginMm?: number;
  /**
   * Tamaño exacto del rollo de etiquetas. Tiene prioridad sobre `paperWidth`:
   * un rollo de 12 mm no es un ticket de 58 mm, y el driver debe recibir la
   * medida real para no alimentar papel de más.
   */
  rollSizeMm?: { widthMm: number; heightMm: number };
  onBeforePrint?: () => void;
  onAfterPrint?: () => void;
}

/**
 * Executes a clean thermal print job without leaving excessive blank paper.
 * Measures the exact rendered height of the ticket DOM element, calculates
 * exact millimeters, and injects a dynamic @page CSS rule so the printer
 * cuts immediately after the ticket footer, avoiding wasteful 11-inch/A4 feeds.
 * Also forces portrait/vertical or landscape orientation at the driver level.
 */
export function executeThermalPrint(options: ThermalPrintOptions = {}): void {
  const {
    elementId = 'thermal-ticket-root',
    paperWidth = '80mm',
    orientation = 'portrait',
    cutMarginMm = 2,
    rollSizeMm,
    onBeforePrint,
    onAfterPrint
  } = options;

  if (onBeforePrint) onBeforePrint();

  // Puede haber más de un ticket montado a la vez (dashboard y terminal de conteo).
  // El CSS de impresión destapa todo .print:block, así que sin esto se imprimirían
  // ambos. Se ocultan todos los tickets y se destapa únicamente el solicitado.
  const otherTickets = Array.from(
    document.querySelectorAll<HTMLElement>('[data-print-ticket-root="true"]')
  ).filter(node => node.id !== elementId);
  const otherTicketsPrevDisplay = otherTickets.map(node => node.style.display);
  otherTickets.forEach(node => { node.style.display = 'none'; });

  const restoreOtherTickets = () => {
    otherTickets.forEach((node, i) => { node.style.display = otherTicketsPrevDisplay[i]; });
  };

  // Give React 100ms to mount/update the ticket DOM if needed
  setTimeout(() => {
    const el = document.getElementById(elementId);
    let calculatedHeightMm = 0;

    if (el) {
      // Temporarily measure if display is none
      const prevDisplay = el.style.display;
      const prevPosition = el.style.position;
      const prevVisibility = el.style.visibility;
      const prevLeft = el.style.left;

      const isHidden = window.getComputedStyle(el).display === 'none';
      if (isHidden) {
        el.style.position = 'fixed';
        el.style.left = '-9999px';
        el.style.top = '0';
        el.style.visibility = 'hidden';
        el.style.display = 'block';
      }

      // Exact pixel height of the full ticket
      const heightPx = Math.max(
        el.scrollHeight || 0,
        el.offsetHeight || 0,
        Math.ceil(el.getBoundingClientRect().height || 0)
      );

      // Restore inline styles immediately
      if (isHidden) {
        el.style.display = prevDisplay;
        el.style.position = prevPosition;
        el.style.visibility = prevVisibility;
        el.style.left = prevLeft;
      }

      // Convert standard CSS pixels (96 DPI) to millimeters: 1px = 25.4 / 96 = ~0.264583 mm
      if (heightPx > 0) {
        calculatedHeightMm = Math.ceil(heightPx * 0.264583) + Math.max(0, cutMarginMm);
      }
    }

    // Inject or update dynamic page style tag in head
    let styleTag = document.getElementById('thermal-print-dynamic-page-style') as HTMLStyleElement | null;
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = 'thermal-print-dynamic-page-style';
      document.head.appendChild(styleTag);
    }

    const effectiveMargin = Math.max(0, cutMarginMm);
    const orientationKeyword = orientation === 'landscape' ? 'landscape' : 'portrait';
    const isLandscape = orientation === 'landscape';

    // Con un rollo de etiquetas la altura NO se mide: la etiqueta es troquelada y
    // tiene un tamaño fijo. Medir el contenido daría una altura arbitraria y el
    // driver alimentaría papel de más o cortaría a media etiqueta.
    if (rollSizeMm) {
      const { widthMm, heightMm } = rollSizeMm;
      styleTag.textContent = `
        @media print {
          @page {
            size: ${widthMm}mm ${heightMm}mm ${orientationKeyword};
            margin: 0mm;
          }
          html, body {
            width: ${widthMm}mm !important;
            height: ${heightMm}mm !important;
            max-height: ${heightMm}mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
          }
          #${elementId} {
            width: ${widthMm}mm !important;
            max-width: ${widthMm}mm !important;
            height: ${heightMm}mm !important;
            max-height: ${heightMm}mm !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: hidden !important;
            box-sizing: border-box !important;
          }
        }
      `;
      window.print();
      window.onafterprint = () => {
        restoreOtherTickets();
        if (onAfterPrint) onAfterPrint();
      };
      return;
    }

    // When landscape, the width becomes the larger dimension or auto
    const sizeRule = calculatedHeightMm > 10
      ? `size: ${isLandscape ? `${calculatedHeightMm}mm ${paperWidth}` : `${paperWidth} ${calculatedHeightMm}mm`} ${orientationKeyword};`
      : `size: ${paperWidth} auto ${orientationKeyword};`;

    styleTag.textContent = `
      @media print {
        @page {
          ${sizeRule}
          margin: 0mm;
        }
        html, body {
          width: ${paperWidth} !important;
          ${calculatedHeightMm > 10 ? `height: ${calculatedHeightMm}mm !important; max-height: ${calculatedHeightMm}mm !important;` : 'height: auto !important;'}
          min-height: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: hidden !important;
        }
        #${elementId} {
          padding-bottom: ${effectiveMargin}mm !important;
          box-sizing: border-box !important;
        }
      }
    `;

    // Trigger browser print dialog
    window.print();

    // Clean up dynamic style element after printing
    const cleanup = () => {
      if (styleTag && styleTag.parentNode) {
        styleTag.parentNode.removeChild(styleTag);
      }
      restoreOtherTickets();
      window.removeEventListener('afterprint', cleanup);
      if (onAfterPrint) onAfterPrint();
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    // Safety fallback cleanup in case afterprint does not fire in some browsers
    setTimeout(cleanup, 4000);
  }, 120);
}
