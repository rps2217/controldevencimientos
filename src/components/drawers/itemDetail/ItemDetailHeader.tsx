import React, { useState, useRef, useEffect } from 'react';
import {
  X, Edit2, Trash2, Copy, Barcode as BarcodeIcon, ChevronLeft, ChevronRight, Maximize2, Minimize2, Bluetooth, MoreHorizontal,
  PanelRight, PanelBottom, AppWindow, Rows, GripHorizontal, Minus, Check
} from 'lucide-react';
import { InventoryItem } from '../../../types';
import { DetailDrawerPosition } from '../../../utils/appStorage';

interface ItemDetailHeaderProps {
  product: InventoryItem;
  title: string;
  sku: string;
  detailMode: 'vencimiento' | 'incidencia' | 'catalogo' | 'politica';
  onEdit: (product: InventoryItem) => void;
  onCopy?: (product: InventoryItem) => void;
  onDeleteRow?: (product: InventoryItem) => void;
  onPrintBarcode?: (product: InventoryItem) => void;
  onPrintBluetooth?: (product: InventoryItem) => void;
  onClose: () => void;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  currentIndex?: number;
  totalCount?: number;
  isExpandedHorizontal?: boolean;
  onToggleExpand?: () => void;
  position?: DetailDrawerPosition;
  onChangePosition?: (pos: DetailDrawerPosition) => void;
  onToggleMinimize?: () => void;
  dragHandleProps?: any;
}

/**
 * Cabecera de la ficha de detalle, despejada:
 * - Visible: SKU, navegación entre registros (compacta), Editar, Eliminar
 *   y Cerrar (botón grande y notorio).
 * - En el menú "Más acciones": imprimir Bluetooth/código de barras, copiar,
 *   minimizar, expandir y ubicación de la ficha. El modo (vencimiento /
 *   incidencia) ya lo muestra el banner de estado del cuerpo.
 */
export const ItemDetailHeader: React.FC<ItemDetailHeaderProps> = ({
  product,
  title,
  sku,
  onEdit,
  onCopy,
  onDeleteRow,
  onPrintBarcode,
  onPrintBluetooth,
  onClose,
  onNavigatePrev,
  onNavigateNext,
  currentIndex,
  totalCount,
  isExpandedHorizontal,
  onToggleExpand,
  position = 'right',
  onChangePosition,
  onToggleMinimize,
  dragHandleProps
}) => {
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsMenuOpen(false);
      }
    };
    if (isActionsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isActionsMenuOpen]);

  const closeMenu = () => setIsActionsMenuOpen(false);

  const menuItemClass =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700';

  const positionOptions: { id: DetailDrawerPosition; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'right', label: 'Panel Lateral', desc: 'Predeterminado', icon: <PanelRight className="h-4 w-4 shrink-0 text-blue-500" /> },
    { id: 'bottom', label: 'Muelle Inferior', desc: 'Dock en 3 columnas', icon: <PanelBottom className="h-4 w-4 shrink-0 text-indigo-500" /> },
    { id: 'floating', label: 'Ventana Flotante', desc: 'Arrastrable (PiP)', icon: <AppWindow className="h-4 w-4 shrink-0 text-amber-500" /> },
    { id: 'inline', label: 'En Fila (Acordeón)', desc: 'Dentro de la tabla', icon: <Rows className="h-4 w-4 shrink-0 text-emerald-500" /> },
  ];

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-slate-200 bg-slate-50/50 px-4 pb-3.5 pt-3 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex flex-wrap items-center gap-2">
        {dragHandleProps && (
          <div
            {...dragHandleProps}
            className="-ml-1 cursor-grab select-none rounded p-1 text-slate-400 hover:text-slate-600 active:cursor-grabbing dark:hover:text-slate-200"
            title="Arrastrar ventana flotante"
          >
            <GripHorizontal className="h-4 w-4" />
          </div>
        )}

        {sku && sku !== '-' && (
          <span className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 font-mono text-xs font-bold text-blue-600 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-400">
            SKU: {sku}
          </span>
        )}

        {totalCount !== undefined && totalCount > 0 && (
          <div className="flex items-center text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={onNavigatePrev}
              disabled={!onNavigatePrev}
              className="rounded-lg p-2 transition-colors hover:bg-slate-200/70 hover:text-blue-600 disabled:opacity-30 dark:hover:bg-slate-700 dark:hover:text-blue-400"
              title="Registro anterior (Flecha Arriba / Izquierda)"
              aria-label="Registro anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="whitespace-nowrap px-0.5 font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
              {currentIndex || 1} / {totalCount}
            </span>
            <button
              type="button"
              onClick={onNavigateNext}
              disabled={!onNavigateNext}
              className="rounded-lg p-2 transition-colors hover:bg-slate-200/70 hover:text-blue-600 disabled:opacity-30 dark:hover:bg-slate-700 dark:hover:text-blue-400"
              title="Siguiente registro (Flecha Abajo / Derecha)"
              aria-label="Siguiente registro"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(product)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
            title="Editar registro"
          >
            <Edit2 className="h-3.5 w-3.5" />
            <span>Editar</span>
          </button>

          {onDeleteRow && (
            <button
              type="button"
              onClick={() => {
                onDeleteRow(product);
                onClose();
              }}
              className="rounded-lg p-2.5 text-rose-500 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60"
              title="Eliminar registro"
              aria-label="Eliminar registro"
            >
              <Trash2 className="h-4.5 w-4.5" />
            </button>
          )}

          <div className="relative" ref={actionsMenuRef}>
            <button
              type="button"
              onClick={() => setIsActionsMenuOpen(!isActionsMenuOpen)}
              className="rounded-lg p-2.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
              title="Más acciones"
              aria-label="Más acciones"
              aria-expanded={isActionsMenuOpen}
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>

            {isActionsMenuOpen && (
              <div className="animate-in fade-in zoom-in-95 absolute right-0 top-full z-50 mt-1.5 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl duration-150 dark:border-slate-700 dark:bg-slate-800">
                {onPrintBluetooth && (
                  <button
                    type="button"
                    className={menuItemClass}
                    title="Imprimir etiqueta en Marklife P15 (Bluetooth BLE)"
                    onClick={() => { onPrintBluetooth(product); closeMenu(); }}
                  >
                    <Bluetooth className="h-4 w-4 shrink-0 text-indigo-500" />
                    <span>Imprimir etiqueta (Bluetooth)</span>
                  </button>
                )}
                {onPrintBarcode && sku && sku !== '-' && (
                  <button
                    type="button"
                    className={menuItemClass}
                    title="Imprimir código de barras del SKU en formato ticket"
                    onClick={() => { onPrintBarcode(product); closeMenu(); }}
                  >
                    <BarcodeIcon className="h-4 w-4 shrink-0 text-slate-500" />
                    <span>Imprimir código de barras</span>
                  </button>
                )}
                {onCopy && (
                  <button
                    type="button"
                    className={menuItemClass}
                    title="Copiar y editar registro"
                    onClick={() => { onCopy(product); closeMenu(); }}
                  >
                    <Copy className="h-4 w-4 shrink-0 text-blue-500" />
                    <span>Copiar y editar</span>
                  </button>
                )}
                {onToggleExpand && (
                  <button
                    type="button"
                    className={menuItemClass}
                    title={isExpandedHorizontal ? 'Cambiar a panel acoplado' : 'Expandir a pantalla completa (Ficha Técnica en 3 columnas)'}
                    onClick={() => { onToggleExpand(); closeMenu(); }}
                  >
                    {isExpandedHorizontal
                      ? <Minimize2 className="h-4 w-4 shrink-0 text-slate-500" />
                      : <Maximize2 className="h-4 w-4 shrink-0 text-slate-500" />}
                    <span>{isExpandedHorizontal ? 'Cambiar a panel acoplado' : 'Expandir a pantalla completa'}</span>
                  </button>
                )}
                {onToggleMinimize && (
                  <button
                    type="button"
                    className={menuItemClass}
                    title="Minimizar a píldora flotante"
                    aria-label="Minimizar"
                    onClick={() => { onToggleMinimize(); closeMenu(); }}
                  >
                    <Minus className="h-4 w-4 shrink-0 text-slate-500" />
                    <span>Minimizar</span>
                  </button>
                )}

                {onChangePosition && !isExpandedHorizontal && (
                  <>
                    <div className="mx-1 my-1.5 h-px bg-slate-100 dark:bg-slate-700" />
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Ubicación de Ficha
                    </div>
                    {positionOptions.map((option) => {
                      const isActive = position === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          className={menuItemClass + (isActive ? ' bg-blue-50 dark:bg-blue-950/70' : '')}
                          title="Cambiar disposición de la ficha (Lateral, Muelle, Flotante, En Fila)"
                          aria-label="Cambiar modo de vista de detalle"
                          onClick={() => { onChangePosition(option.id); closeMenu(); }}
                        >
                          {option.icon}
                          <span className="flex flex-col">
                            <span className={isActive ? 'font-bold text-blue-600 dark:text-blue-400' : ''}>{option.label}</span>
                            <span className="text-[10px] font-normal text-slate-400">{option.desc}</span>
                          </span>
                          {isActive && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-blue-500" />}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white shadow-md transition-colors hover:bg-rose-600 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-rose-600 dark:hover:text-white"
            title="Cerrar (Esc)"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      <h3 className="break-words text-base font-extrabold leading-snug text-slate-900 dark:text-slate-100 sm:text-lg" title={title}>
        {title}
      </h3>
    </div>
  );
};
