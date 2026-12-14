/**
 * Servicio de Impresión Bluetooth Low Energy (BLE) para Impresoras Térmicas Portátiles
 * Especialmente optimizado para Marklife P15 (Familia Zhuhai Quin / L11 / P12 / P15).
 * 
 * Utiliza Web Bluetooth API (navigator.bluetooth) disponible en Chrome (Android, Windows, macOS, Linux, ChromeOS).
 * No requiere controladores de sistema operativo ni servicios de impresión de Android/iOS.
 */

import { LabelMedia, ROLLOS, findRoll, DOTS_PER_MM } from '../utils/labelMediaProfile';
import { InventoryItem } from '../types';
import { encodeCode128, codesToBinaryString } from '../utils/barcodeGenerator';
import { formatDisplayDate } from '../utils/pureCalculations';

/**
 * Tipos mínimos de Web Bluetooth: `lib.dom` de TypeScript aún no los incluye.
 * Solo se declara lo que este servicio realmente usa.
 */
interface BluetoothCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothCharacteristicLike>;
  addEventListener(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
}

interface BluetoothServiceLike {
  getCharacteristic(uuid: string | number): Promise<BluetoothCharacteristicLike>;
  getCharacteristics(): Promise<BluetoothCharacteristicLike[]>;
}

interface BluetoothServerLike {
  connected: boolean;
  connect(): Promise<BluetoothServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string | number): Promise<BluetoothServiceLike>;
  getPrimaryServices(): Promise<BluetoothServiceLike[]>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: BluetoothServerLike;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface BluetoothNavigator {
  requestDevice(options: {
    filters?: Array<{ namePrefix?: string }>;
    acceptAllDevices?: boolean;
    optionalServices?: Array<string | number>;
  }): Promise<BluetoothDeviceLike>;
}

/** Fila heterogénea de la planilla que se imprime en una etiqueta. */
export interface BluetoothLabelItem {
  sku: string;
  descripcion?: string;
  fechaVc?: string;
  lote?: string;
  cantidad?: string | number;
  ubicacion?: string;
  [key: string]: unknown;
}

// Constantes de servicios BLE para Marklife P15 y compatibles
export const MARKLIFE_PRIMARY_SERVICE = 0xff00;
export const MARKLIFE_PRIMARY_SERVICE_UUID = '0000ff00-0000-1000-8000-00805f9b34fb';
export const MARKLIFE_WRITE_CHAR_UUID = '0000ff02-0000-1000-8000-00805f9b34fb';
export const MARKLIFE_NOTIFY_CHAR_UUID = '0000ff01-0000-1000-8000-00805f9b34fb';

// Fallbacks para otras impresoras térmicas portátiles (ESC/POS, serial BLE)
export const FALLBACK_SERVICES = [
  '0000fee7-0000-1000-8000-00805f9b34fb', // Quin / Xiamen variant
  '0000ffe0-0000-1000-8000-00805f9b34fb', // Standard Serial BLE
  '000018f0-0000-1000-8000-00805f9b34fb', // Generic Thermal
];

export interface MarklifeLabelOptions {
  /**
   * Si es true, imprime ÚNICAMENTE el código de barras ocupando el alto máximo.
   */
  barcodeOnly?: boolean;
  /**
   * Si es true, muestra el texto numérico/alfanumérico del SKU centrado bajo las barras.
   */
  showSkuText?: boolean;
  /**
   * Protocolo de rasterizado: 'escpos' (GS v 0, universal y recomendado para P15) o 'l11' (0x1F nativo).
   */
  protocol?: 'escpos' | 'l11';
  /**
   * Mapa de configuración de columnas del ticket.
   */
  columnsConfig?: Record<string, { show: boolean; bold?: boolean; size?: number }>;
  /**
   * Encabezados de la tabla activa.
   */
  headers?: string[];
}

export interface BluetoothPrinterStatus {
  isSupported: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  isPrinting: boolean;
  deviceName: string | null;
  batteryLevel: number | null;
  error: string | null;
  lastPrintTimestamp: number | null;
}

export type StatusListener = (status: BluetoothPrinterStatus) => void;

class BluetoothPrinterService {
  private device: BluetoothDeviceLike | null = null;
  private server: BluetoothServerLike | null = null;
  private writeCharacteristic: BluetoothCharacteristicLike | null = null;
  private notifyCharacteristic: BluetoothCharacteristicLike | null = null;
  private listeners: Set<StatusListener> = new Set();

  private status: BluetoothPrinterStatus = {
    isSupported: typeof navigator !== 'undefined' && 'bluetooth' in navigator,
    isConnected: false,
    isConnecting: false,
    isPrinting: false,
    deviceName: null,
    batteryLevel: null,
    error: null,
    lastPrintTimestamp: null,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      this.status.isSupported = 'bluetooth' in navigator;
    }
  }

  public getStatus(): BluetoothPrinterStatus {
    return { ...this.status };
  }

  public subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  private updateStatus(patch: Partial<BluetoothPrinterStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach(fn => fn(this.getStatus()));
  }

  /**
   * Solicita al usuario vincular su impresora Marklife P15 u otra impresora térmica BLE.
   */
  public async connect(): Promise<boolean> {
    if (!this.status.isSupported) {
      const msg = 'Web Bluetooth no está soportado en este navegador. Utilice Google Chrome en Android o PC.';
      this.updateStatus({ error: msg });
      throw new Error(msg);
    }

    try {
      this.updateStatus({ isConnecting: true, error: null });

      const navBluetooth = (navigator as Navigator & { bluetooth?: BluetoothNavigator }).bluetooth;
      if (!navBluetooth) {
        throw new Error('Bluetooth no disponible en este dispositivo.');
      }

      // Solicitamos emparejamiento buscando prefijos típicos de Marklife P15 y servicio 0xFF00
      const device = await navBluetooth.requestDevice({
        filters: [
          { namePrefix: 'P15' },
          { namePrefix: 'p15' },
          { namePrefix: 'Marklife' },
          { namePrefix: 'marklife' },
          { namePrefix: 'MARKLIFE' },
          { namePrefix: 'P12' },
          { namePrefix: 'p12' },
          { namePrefix: 'L11' },
          { namePrefix: 'l11' },
          { namePrefix: 'Q30' },
          { namePrefix: 'D30' },
          { namePrefix: 'PRISTAR' },
          { namePrefix: 'P11' },
          { namePrefix: 'M15' },
          { namePrefix: 'B1' },
          { namePrefix: 'B21' },
          { namePrefix: 'Quin' },
        ],
        optionalServices: [
          MARKLIFE_PRIMARY_SERVICE,
          MARKLIFE_PRIMARY_SERVICE_UUID,
          ...FALLBACK_SERVICES,
        ],
      }).catch(async () => {
        // Fallback: si el filtro por nombre no encuentra el dispositivo porque tiene un nombre personalizado,
        // permitimos seleccionar cualquier dispositivo Bluetooth disponible
        return await navBluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: [
            MARKLIFE_PRIMARY_SERVICE,
            MARKLIFE_PRIMARY_SERVICE_UUID,
            ...FALLBACK_SERVICES,
          ],
        });
      });

      if (!device) {
        this.updateStatus({ isConnecting: false });
        return false;
      }

      this.device = device;
      this.device.addEventListener('gattserverdisconnected', this.handleDisconnected.bind(this));

      // Conexión GATT
      if (!device.gatt) throw new Error('El dispositivo no expone el servidor GATT.');
      const server = await device.gatt.connect();
      this.server = server;

      // Buscar servicio primario 0xFF00 o fallbacks
      let service: BluetoothServiceLike | null = null;
      try {
        service = await server.getPrimaryService(MARKLIFE_PRIMARY_SERVICE);
      } catch {
        try {
          service = await server.getPrimaryService(MARKLIFE_PRIMARY_SERVICE_UUID);
        } catch {
          // Intentar fallbacks
          for (const sUuid of FALLBACK_SERVICES) {
            try {
              service = await server.getPrimaryService(sUuid);
              if (service) break;
            } catch {
              // siguiente fallback
            }
          }
        }
      }

      // Buscar característica de escritura
      let writeChar: BluetoothCharacteristicLike | null = null;

      if (service) {
        try {
          writeChar = await service.getCharacteristic(MARKLIFE_WRITE_CHAR_UUID);
        } catch {
          try {
            const characteristics = await service.getCharacteristics();
            writeChar = characteristics.find((c) => c.properties.write || c.properties.writeWithoutResponse) ?? null;
          } catch {
            // Ignorar y continuar a fallback amplio
          }
        }
      }

      // Fallback exhaustivo si no se halló por UUID conocido: escanear todos los servicios GATT disponibles
      if (!writeChar && server.getPrimaryServices) {
        try {
          const allServices = await server.getPrimaryServices();
          for (const s of allServices) {
            try {
              const characteristics = await s.getCharacteristics();
              const found = characteristics.find((c) => c.properties.write || c.properties.writeWithoutResponse);
              if (found) {
                service = s;
                writeChar = found;
                break;
              }
            } catch {
              // siguiente servicio
            }
          }
        } catch {
          // noop
        }
      }

      if (!writeChar) {
        throw new Error('No se encontró el canal de comunicación (característica de escritura) de la impresora.');
      }

      this.writeCharacteristic = writeChar;

      // Intentar suscribirse a notificaciones (batería / estado)
      try {
        const notifyChar = await service?.getCharacteristic(MARKLIFE_NOTIFY_CHAR_UUID);
        if (notifyChar && notifyChar.properties.notify) {
          this.notifyCharacteristic = notifyChar;
          await notifyChar.startNotifications();
          notifyChar.addEventListener('characteristicvaluechanged', (event: Event) => {
            const val = (event.target as { value?: DataView } | null)?.value;
            if (val && val.byteLength > 2) {
              // Decodificar estado de batería si está presente
              const b = val.getUint8(1);
              if (b <= 100) {
                this.updateStatus({ batteryLevel: b });
              }
            }
          });
        }
      } catch {
        // Notificaciones no obligatorias para imprimir
      }

      this.updateStatus({
        isConnected: true,
        isConnecting: false,
        deviceName: device.name || 'Marklife P15',
        error: null,
      });

      return true;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error al conectar con la impresora Bluetooth';
      this.updateStatus({
        isConnected: false,
        isConnecting: false,
        error: errMsg,
      });
      return false;
    }
  }

  private handleDisconnected() {
    this.device = null;
    this.server = null;
    this.writeCharacteristic = null;
    this.notifyCharacteristic = null;
    this.updateStatus({
      isConnected: false,
      isConnecting: false,
      isPrinting: false,
      deviceName: null,
      batteryLevel: null,
      error: 'Impresora Bluetooth desconectada.',
    });
  }

  public async disconnect(): Promise<void> {
    if (this.device && this.device.gatt && this.device.gatt.connected) {
      try {
        await this.device.gatt.disconnect();
      } catch {
        // Ignorar error al desconectar
      }
    }
    this.handleDisconnected();
  }

  /**
   * Genera el bitmap rasterizado de una etiqueta en un Canvas 2D a 203 DPI (8 puntos/mm).
   * Soporta tanto Modo Solo Código de Barras (maximizado para escáner láser)
   * como Modo Responsivo a la selección de columnas del ticket.
   */
  public generateLabelCanvas(
    item: BluetoothLabelItem, 
    roll: LabelMedia,
    options?: MarklifeLabelOptions
  ): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    // Ancho fijo del cabezal (12mm = 96 dots, 15mm = 120 dots)
    const widthDots = Math.round(roll.widthMm * DOTS_PER_MM);
    // Largo de avance de la etiqueta (22mm = 176 dots, 30mm = 240 dots, 40mm = 320 dots)
    const heightDots = Math.round(roll.heightMm * DOTS_PER_MM);

    canvas.width = widthDots;
    canvas.height = heightDots;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return canvas;

    // Fondo blanco nítido
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthDots, heightDots);

    // Si el rollo requiere rotación 90° (para que el código de barras aproveche el largo de la etiqueta):
    if (roll.rotacion === 90) {
      ctx.save();
      // Trasladar y rotar 90 grados
      ctx.translate(widthDots, 0);
      ctx.rotate(Math.PI / 2);

      // En espacio rotado: el ancho disponible es heightDots, y el alto es widthDots
      const rotWidth = heightDots;
      const rotHeight = widthDots;

      this.drawRotatedLabelContent(ctx, item, rotWidth, rotHeight, options);
      ctx.restore();
    } else {
      this.drawStandardLabelContent(ctx, item, widthDots, heightDots, options);
    }

    return canvas;
  }

  private drawRotatedLabelContent(
    ctx: CanvasRenderingContext2D,
    item: BluetoothLabelItem,
    w: number,
    h: number,
    options?: MarklifeLabelOptions
  ) {
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    const barcodeOnly = options?.barcodeOnly !== false; // Predeterminado true
    const showSkuText = options?.showSkuText !== false; // Predeterminado true
    const cleanSku = (item.sku || '').trim() || '000000';

    const codes = encodeCode128(cleanSku);
    if (!codes) {
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`SKU: ${cleanSku}`, 10, Math.floor(h / 2) - 8);
      return;
    }

    const binary = codesToBinaryString(codes);
    const modules = binary.length;
    const margin = 8;
    const usableW = w - margin * 2;
    const modWidth = Math.max(1, Math.floor(usableW / modules));
    const totalBarW = modules * modWidth;
    const startX = margin + Math.floor((usableW - totalBarW) / 2);

    if (barcodeOnly) {
      // MODO SOLO CÓDIGO DE BARRAS (Maximizado para escáner láser / terminal de bodega)
      if (showSkuText) {
        const textH = 14;
        const barHeight = Math.max(28, h - textH - 12);
        const startY = 4;

        for (let i = 0; i < modules; i++) {
          if (binary[i] === '1') {
            ctx.fillRect(startX + i * modWidth, startY, modWidth, barHeight);
          }
        }

        // SKU centrado bajo las barras
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(cleanSku, Math.floor(w / 2), startY + barHeight + 3);
        ctx.textAlign = 'start';
      } else {
        // 100% PURE BARCODE (Sin ningún texto, altura completa)
        const barHeight = Math.max(30, h - 10);
        const startY = 5;

        for (let i = 0; i < modules; i++) {
          if (binary[i] === '1') {
            ctx.fillRect(startX + i * modWidth, startY, modWidth, barHeight);
          }
        }
      }
      return;
    }

    // MODO RESPONSIVO A LA SELECCIÓN DE COLUMNAS DEL TICKET
    const colsConfig = options?.columnsConfig || {};
    
    // Detectar qué columnas están habilitadas por el usuario
    const showSku = Object.entries(colsConfig).some(([k, v]) => /sku|codigo/i.test(k) && v?.show) ?? true;
    const showDesc = Object.entries(colsConfig).some(([k, v]) => /descrip|nombre/i.test(k) && v?.show);
    const showVto = Object.entries(colsConfig).some(([k, v]) => /fecha.*(vc|venc|retiro)|vto|vencimiento/i.test(k) && v?.show);
    const showLote = Object.entries(colsConfig).some(([k, v]) => /lote/i.test(k) && v?.show);
    const showCant = Object.entries(colsConfig).some(([k, v]) => /cant/i.test(k) && v?.show);

    const hasDescLine = Boolean(showDesc && item.descripcion);
    const infoPieces: string[] = [];
    if (showVto && item.fechaVc) infoPieces.push(`VTO:${item.fechaVc}`);
    if (showLote && item.lote) infoPieces.push(`L:${item.lote}`);
    if (showCant && item.cantidad) infoPieces.push(`C:${item.cantidad}`);
    const hasInfoLine = infoPieces.length > 0;

    const extraLines = (hasDescLine ? 1 : 0) + (hasInfoLine ? 1 : 0);

    let curY = 4;
    if (showSku) {
      ctx.font = 'bold 13px monospace';
      ctx.fillText(`SKU: ${cleanSku}`, margin, curY);
      curY += 16;
    }

    // Altura proporcional para código de barras
    const remainingH = h - curY - (extraLines * 13) - 4;
    const barHeight = Math.max(22, remainingH);

    for (let i = 0; i < modules; i++) {
      if (binary[i] === '1') {
        ctx.fillRect(startX + i * modWidth, curY, modWidth, barHeight);
      }
    }
    curY += barHeight + 3;

    if (hasDescLine && curY < h - 10) {
      ctx.font = '10px sans-serif';
      const descCut = item.descripcion!.length > 30 ? item.descripcion!.substring(0, 28) + '..' : item.descripcion!;
      ctx.fillText(descCut, margin, curY);
      curY += 12;
    }

    if (hasInfoLine && curY < h - 8) {
      ctx.font = 'bold 10px monospace';
      ctx.fillText(infoPieces.join(' '), margin, curY);
    }
  }

  private drawStandardLabelContent(
    ctx: CanvasRenderingContext2D,
    item: BluetoothLabelItem,
    w: number,
    h: number,
    options?: MarklifeLabelOptions
  ) {
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    const barcodeOnly = options?.barcodeOnly !== false;
    const showSkuText = options?.showSkuText !== false;
    const cleanSku = (item.sku || '').trim() || '000000';

    const codes = encodeCode128(cleanSku);
    const margin = 6;

    if (codes) {
      const binary = codesToBinaryString(codes);
      const modules = binary.length;
      const usableW = w - margin * 2;
      const modWidth = Math.max(1, Math.floor(usableW / modules));
      const totalBarW = modules * modWidth;
      const startX = margin + Math.floor((usableW - totalBarW) / 2);

      if (barcodeOnly) {
        if (showSkuText) {
          const textH = 12;
          const barHeight = Math.max(26, h - textH - 10);
          for (let i = 0; i < modules; i++) {
            if (binary[i] === '1') {
              ctx.fillRect(startX + i * modWidth, 4, modWidth, barHeight);
            }
          }
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(cleanSku, Math.floor(w / 2), barHeight + 6);
          ctx.textAlign = 'start';
        } else {
          const barHeight = Math.max(26, h - 8);
          for (let i = 0; i < modules; i++) {
            if (binary[i] === '1') {
              ctx.fillRect(startX + i * modWidth, 4, modWidth, barHeight);
            }
          }
        }
        return;
      }
    }

    // Modo responsivo estándar
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`SKU: ${cleanSku}`, margin, 4);

    const colsConfig = options?.columnsConfig || {};
    const showDesc = Object.entries(colsConfig).some(([k, v]) => /descrip|nombre/i.test(k) && v?.show);
    const showVto = Object.entries(colsConfig).some(([k, v]) => /fecha.*(vc|venc)|vto/i.test(k) && v?.show);
    const showLote = Object.entries(colsConfig).some(([k, v]) => /lote/i.test(k) && v?.show);

    let y = 18;
    if (showDesc && item.descripcion) {
      ctx.font = '10px sans-serif';
      ctx.fillText(item.descripcion.substring(0, 18), margin, y);
      y += 14;
    }
    if (showVto && item.fechaVc) {
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`VTO: ${item.fechaVc}`, margin, y);
      y += 14;
    }
    if (showLote && item.lote) {
      ctx.font = '10px monospace';
      ctx.fillText(`L: ${item.lote}`, margin, y);
    }
  }

  /**
   * Convierte un canvas en el paquete de comandos binarios del protocolo térmico (ESC/POS GS v 0 o L11 nativo).
   */
  public canvasToMarklifeBytes(canvas: HTMLCanvasElement, options?: MarklifeLabelOptions): Uint8Array {
    const width = canvas.width;
    const height = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return new Uint8Array();

    const imgData = ctx.getImageData(0, 0, width, height);
    const pixels = imgData.data;

    const bytesPerLine = Math.ceil(width / 8);
    const rasterData: number[] = [];
    const protocol = options?.protocol || 'escpos'; // Default a 'escpos' (GS v 0) por máxima compatibilidad

    if (protocol === 'escpos') {
      // 1. ESC/POS Universal Raster Protocol (GS v 0 - 1D 76 30 00)
      rasterData.push(0x1b, 0x40); // ESC @ (Reset/Init)

      const xL = bytesPerLine & 0xff;
      const xH = (bytesPerLine >> 8) & 0xff;
      const yL = height & 0xff;
      const yH = (height >> 8) & 0xff;
      
      // GS v 0 mode 0 width_bytes_L width_bytes_H height_dots_L height_dots_H
      rasterData.push(0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH);

      for (let y = 0; y < height; y++) {
        const lineBytes = new Uint8Array(bytesPerLine);
        for (let x = 0; x < width; x++) {
          const offset = (y * width + x) * 4;
          const r = pixels[offset];
          const g = pixels[offset + 1];
          const b = pixels[offset + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < 140) {
            const byteIdx = Math.floor(x / 8);
            const bitIdx = 7 - (x % 8);
            lineBytes[byteIdx] |= (1 << bitIdx);
          }
        }
        for (let b = 0; b < bytesPerLine; b++) {
          rasterData.push(lineBytes[b]);
        }
      }

      // 3. Alimentar papel y salto de página/gap
      rasterData.push(0x1b, 0x64, 0x03); // Feed 3 lines
      rasterData.push(0x0c);             // Form feed (Print execute)
    } else {
      // L11 / Marklife Native Protocol (0x1F)
      rasterData.push(0x1f, 0x11, 0x00); // Wake / Init
      rasterData.push(0x1b, 0x40);       // ESC @
      rasterData.push(0x1f, 0x11, 0x02, 0x03); // Density

      for (let y = 0; y < height; y++) {
        const lineBytes = new Uint8Array(bytesPerLine);
        for (let x = 0; x < width; x++) {
          const offset = (y * width + x) * 4;
          const r = pixels[offset];
          const g = pixels[offset + 1];
          const b = pixels[offset + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < 140) {
            const byteIdx = Math.floor(x / 8);
            const bitIdx = 7 - (x % 8);
            lineBytes[byteIdx] |= (1 << bitIdx);
          }
        }
        rasterData.push(0x1f, 0x10, bytesPerLine & 0xff, (bytesPerLine >> 8) & 0xff);
        for (let b = 0; b < bytesPerLine; b++) {
          rasterData.push(lineBytes[b]);
        }
      }

      rasterData.push(0x1f, 0xf0, 0x05, 0x00);
      rasterData.push(0x1b, 0x64, 0x02);
    }

    return new Uint8Array(rasterData);
  }

  /**
   * Envía los bytes al periférico BLE divididos en fragmentos MTU seguros (20 bytes estándar BLE),
   * priorizando writeWithResponse para garantizar el acuse de recibo del microcontrolador.
   */
  private async sendInChunks(data: Uint8Array, chunkSize = 20): Promise<void> {
    if (!this.writeCharacteristic) {
      throw new Error('No hay conexión con la característica de escritura de la impresora.');
    }

    const total = data.length;
    let offset = 0;

    while (offset < total) {
      const chunk = data.slice(offset, offset + chunkSize);
      let sent = false;

      // Intentar writeWithResponse primero (garantiza entrega y previene desbordamiento de búfer)
      try {
        if (this.writeCharacteristic.writeValueWithResponse) {
          await this.writeCharacteristic.writeValueWithResponse(chunk);
          sent = true;
        }
      } catch {
        // Fallback a withoutResponse si el dispositivo lo requiere estrictamente
      }

      if (!sent) {
        try {
          if (this.writeCharacteristic.writeValueWithoutResponse) {
            await this.writeCharacteristic.writeValueWithoutResponse(chunk);
            sent = true;
          }
        } catch (err) {
          throw new Error(`Error al transmitir paquete BLE (offset ${offset}/${total}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      offset += chunkSize;
      // Pausa de 10ms para permitir al microcontrolador de la Marklife P15 procesar el búfer
      await new Promise(r => setTimeout(r, 10));
    }
  }

  /**
   * Imprime una etiqueta individual.
   */
  public async printLabel(
    item: BluetoothLabelItem, 
    rollId = '12x40',
    options?: MarklifeLabelOptions
  ): Promise<boolean> {
    if (!this.status.isConnected) {
      const connected = await this.connect();
      if (!connected) return false;
    }

    try {
      this.updateStatus({ isPrinting: true, error: null });

      const roll = findRoll(rollId) || ROLLOS[2]; // Default 12x40mm
      const canvas = this.generateLabelCanvas(item, roll, options);
      const bytes = this.canvasToMarklifeBytes(canvas);

      await this.sendInChunks(bytes);

      this.updateStatus({
        isPrinting: false,
        lastPrintTimestamp: Date.now(),
      });
      return true;
    } catch (err) {
      this.updateStatus({
        isPrinting: false,
        error: err instanceof Error ? err.message : 'Error durante la transmisión de impresión.',
      });
      return false;
    }
  }

  /**
   * Imprime una etiqueta de prueba para calibración inmediata de la Marklife P15.
   */
  public async printTestLabel(rollId = '12x40', options?: MarklifeLabelOptions): Promise<boolean> {
    const today = new Date();
    const futureDate = new Date(today.getFullYear(), today.getMonth() + 6, today.getDate());
    const displayDate = formatDisplayDate(futureDate.toISOString());

    return this.printLabel({
      sku: '780123456789',
      descripcion: 'TEST MARKLIFE P15 TÉRMICA',
      fechaVc: displayDate,
      lote: 'L-2026A',
      cantidad: '10 UN',
    }, rollId, options);
  }

  /**
   * Imprime un lote de ítems seleccionados con reporte de progreso en tiempo real.
   */
  public async printBatch(
    items: InventoryItem[], 
    rollId = '12x40',
    onProgress?: (current: number, total: number) => void,
    options?: MarklifeLabelOptions
  ): Promise<number> {
    if (items.length === 0) return 0;

    let printedCount = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (onProgress) {
        onProgress(i + 1, items.length);
      }
      const sku = String(item['sku'] || item['SKU'] || item['codigo'] || item['CU_VC'] || item['ID_VC'] || '000000').trim();
      const desc = String(item['descripcion'] || item['DESCRIPCION'] || item['nombre'] || '').trim();
      const rawDate = item['fecha_vc'] || item['FECHA_VC'] || item['vencimiento'] || item['VENCIMIENTO'];
      const fechaVc = rawDate ? formatDisplayDate(rawDate) : '';
      const lote = String(item['lote'] || item['LOTE'] || '').trim();
      const cant = item['cantidad'] || item['CANTIDAD'];

      const ok = await this.printLabel({ sku, descripcion: desc, fechaVc, lote, cantidad: cant, ...item }, rollId, options);
      if (ok) {
        printedCount++;
      }
      // Pequeña pausa entre etiquetas físicas para vaciar el búfer del microcontrolador
      await new Promise(r => setTimeout(r, 350));
    }

    return printedCount;
  }
}

export const bluetoothPrinterService = new BluetoothPrinterService();
