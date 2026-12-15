import React, { useCallback, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Barcode as BarcodeIcon, CheckCircle2, Clock, FileText, Plus, Play, Scan, Search, Keyboard, MoreHorizontal, Settings2, Trash2, X } from 'lucide-react';
import { useDashboardData } from '../../context/DashboardDataProvider';
import { useDashboardUI } from '../../context/DashboardUIProvider';
import { InventoryItem } from '../../types';
import { getItemStatus } from '../../utils/dateCalculations';
import { findColumnBySemantic } from '../../utils/columnAliases';

export interface MobileCountViewProps {
  onClose?: () => void;
  sheetTitle?: string;
}

export const MobileCountView: React.FC<MobileCountViewProps> = ({
  onClose,
  sheetTitle = 'Vencimientos'
}) => {
  const { items, headers, setItems } = useDashboardData();
  const { showToast } = useDashboardUI();

  const [scannedSku, setScannedSku] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'conteo' | 'lecturas' | 'cuadratura' | 'sesion'>('conteo');

  const [currentItem, setCurrentItem] = useState<InventoryItem | null>(null);
  const [quantity, setQuantity] = useState<number>(1);

  const skuCol = useMemo(() => findColumnBySemantic(headers, 'sku'), [headers]);
  const descCol = useMemo(() => findColumnBySemantic(headers, 'descripcion'), [headers]);
  const qtyCol = useMemo(() => findColumnBySemantic(headers, 'cantidad'), [headers]);

  const findItemBySku = (sku: string): InventoryItem | undefined => {
    if (!skuCol) return undefined;
    return items.find((item) => String(item[skuCol] ?? '').trim() === sku.trim());
  };

  const handleScan = (scanned: string) => {
    setScannedSku(scanned);
    const item = findItemBySku(scanned);
    if (item) {
      setCurrentItem(item);
      setQuantity(1);
      showToast?.(`SKU encontrado: ${scanned}`, 'success', 'Escaneo');
    } else {
      showToast?.(`SKU no encontrado: ${scanned}`, 'error', 'Escaneo');
    }
  };

  const handleSearch = (text: string) => {
    setSearchTerm(text);
    const trimmed = text.trim();
    if (!trimmed) {
      setCurrentItem(null);
      setQuantity(1);
      return;
    }
    const item = findItemBySku(trimmed);
    if (item) {
      setCurrentItem(item);
      setQuantity(1);
    } else {
      setCurrentItem(null);
    }
  };

  const incrementQty = () => setQuantity((q) => q + 1);
  const decrementQty = () => setQuantity((q) => Math.max(1, q - 1));

  const handleSaveCount = () => {
    if (!currentItem || !qtyCol) {
      showToast?.('No hay producto seleccionado o columna de cantidad no definida', 'error');
      return;
    }

    const currentItemSku = String(currentItem[skuCol ?? 'SKU'] ?? '').trim();

    setItems((prevItems) => {
      const newItems = prevItems.map((item) => {
        if (String(item[skuCol ?? 'SKU'] ?? '').trim() === currentItemSku) {
          return { ...item, [qtyCol]: String(quantity) };
        }
        return item;
      });

      return newItems;
    });

    showToast?.(`Cantidad guardada: ${quantity} unidades para ${currentItemSku}`, 'success', 'Conteo');
    setCurrentItem(null);
    setQuantity(1);
    setScannedSku('');
  };

  const currentItemSku = currentItem ? String(currentItem[skuCol ?? 'SKU'] ?? '') : '-';
  const currentItemDesc = currentItem ? String(currentItem[descCol ?? 'descripcion'] ?? '') : '';
  const status = currentItem ? getItemStatus(currentItem, headers) : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-900 text-slate-100">
      {/* Header */}
      <div className="flex-shrink-0 px-4 py-3.5 border-b border-slate-800 bg-slate-950">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onClose || (() => {})} className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-slate-400 hover:bg-slate-700 transition-colors" aria-label="Cerrar">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0 pl-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Conteo</span>
              <span className="flex h-6 items-center px-2 rounded-full bg-blue-900/30 text-blue-400 text-xs font-bold">#DEMOB2</span>
            </div>
            <h1 className="text-lg font-bold text-slate-100 leading-tight truncate">{sheetTitle}</h1>
          </div>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-colors" aria-label="Escáner">
            <Scan className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Cámara placeholder */}
      <div className="flex-1 bg-slate-950 relative">
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/50">
          <div className="w-full max-w-md mx-auto text-center">
            <div className="flex h-40 w-full items-center justify-center rounded-xl border border-slate-700 bg-black">
              <div className="flex flex-col items-center justify-center">
                <div className="flex items-center gap-2 text-yellow-500 mb-2">
                  <div className="text-3xl font-mono">00</div>
                  <div className="text-xl font-mono">00</div>
                </div>
                <p className="text-sm text-slate-400">Cámara en pausa</p>
                <button type="button" className="mt-4 flex h-10 items-center justify-center rounded-full bg-emerald-500 px-6 text-white text-sm font-medium hover:bg-emerald-600 transition-colors">
                  <Play className="w-5 h-5 mr-2" />
                  Activar cámara
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Barra rápida */}
      <div className="flex-shrink-0 px-4 py-3 border-b border-slate-800 bg-slate-950">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button type="button" className="flex h-11 items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700 transition-colors">
            <Search className="w-4 h-4 text-slate-400" />
            <span className="hidden sm:inline">Buscar</span>
          </button>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-600 hover:bg-slate-700 transition-colors" aria-label="Teclado">
            <Keyboard className="w-5 h-5" />
          </button>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 px-3 py-2 text-white text-sm font-medium hover:bg-emerald-600 transition-colors" aria-label="Cantidad">
            <div className="text-lg font-bold"># Cant.</div>
          </button>
          <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-600 hover:bg-slate-700 transition-colors" aria-label="Más opciones">
            <MoreHorizontal className="w-5 h-5" />
          </button>
          <div className="flex-1"></div>
          <div className="flex items-center gap-1 text-sm font-semibold text-slate-300">
            <span className="px-2 py-1 rounded bg-slate-800 text-white">Total:</span>
            <span className="text-lg font-bold text-slate-100">(7)</span>
          </div>
        </div>
      </div>

      {/* Contenido */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {!currentItem ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-500">
            <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center mx-auto mb-4">
              <Scan className="w-8 h-8 text-slate-400" />
            </div>
            <h3 className="text-lg font-bold text-slate-200 mb-2">Escanea un SKU</h3>
            <p className="text-sm text-slate-500 text-center max-w-xs mx-auto">Escanea el código de barras o escribe el SKU para comenzar el conteo.</p>
          </div>
        ) : (
          <>
            {/* Tarjeta producto */}
            <div className="rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-lg shadow-slate-900/50 relative overflow-hidden">
              <div className="absolute inset-0 bg-blue-600/5 opacity-20"></div>
              <div className="relative z-10 flex items-center gap-3 mb-4">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">SKU</span>
                <span className="text-2xl font-mono font-bold text-white">{currentItemSku}</span>
              </div>
              <h3 className="text-xl font-semibold text-slate-200 mb-1">{currentItemDesc}</h3>
              <div className="mt-6 flex items-center gap-4">
                <button type="button" onClick={decrementQty} className="flex h-16 w-20 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 transition-colors">
                  <X className="w-5 h-5" />
                </button>
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-4xl font-mono font-bold text-white">{quantity}</span>
                </div>
                <button type="button" onClick={incrementQty} className="flex h-20 w-20 items-center justify-center rounded-xl bg-emerald-500 text-white text-2xl font-bold shadow-lg hover:bg-emerald-600 transition-colors">
                  <Plus className="w-6 h-6" />
                </button>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">SKU</span>
                  <div className="text-sm text-slate-200">{currentItemSku}</div>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Estado</span>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600/20 text-blue-600">
                      <CheckCircle2 className="w-3 h-3" />
                    </span>
                    {status?.code === 'EXPIRED' ? 'Vencido' : status?.code === 'RETIRE_NOW' ? 'Retirar ahora' : 'En regla'}
                  </div>
                </div>
              </div>
              <button type="button" onClick={handleSaveCount} className="mt-8 flex w-full items-center justify-center rounded-xl bg-emerald-600 px-6 py-3 text-white text-xl font-bold shadow-lg shadow-emerald-500/30 hover:bg-emerald-700 transition-colors">
                <span className="flex items-center gap-2">
                  <Plus className="w-5 h-5" />
                  Guardar conteo
                </span>
              </button>
            </div>

            {/* Últimos escaneos */}
            <div className="mt-6">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Últimos escaneos</h3>
              <div className="flex flex-col gap-2">
                {items.slice(0, 5).map((item) => (
                  <div key={item._entityKey ?? item._rowIndex} onClick={() => setCurrentItem(item as InventoryItem)} className="flex items-center gap-3 px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/50 cursor-pointer hover:bg-slate-800 transition-colors">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center text-blue-400 font-mono text-sm">
                      {String(item[skuCol ?? 'SKU'] ?? '').slice(0, 4)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-200 truncate">{String(descCol ? item[descCol] ?? '' : item[skuCol ?? 'SKU'] ?? '')}</div>
                      <div className="text-xs text-slate-500 truncate">SKU: {String(item[skuCol ?? 'SKU'] ?? '')}</div>
                    </div>
                    <div className="text-sm font-bold text-slate-200">{String(item[qtyCol ?? 'cantidad'] ?? '')}</div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Navegación inferior */}
      <div className="flex-shrink-0 border-t border-slate-800 bg-slate-950">
        <div className="flex items-center justify-between px-4 py-3">
          {[
            { key: 'conteo', label: 'Conteo', icon: <Scan className="w-5 h-5" /> },
            { key: 'lecturas', label: 'Lecturas', icon: <FileText className="w-5 h-5" /> },
            { key: 'cuadratura', label: 'Cuadratura', icon: <Clock className="w-5 h-5" /> },
            { key: 'sesion', label: 'Sesión', icon: <FileText className="w-5 h-5" /> },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as 'conteo' | 'lecturas' | 'cuadratura' | 'sesion')}
              className={`flex flex-col items-center gap-1 px-3 py-2 text-xs font-bold transition-colors ${
                activeTab === tab.key ? 'text-emerald-500' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};