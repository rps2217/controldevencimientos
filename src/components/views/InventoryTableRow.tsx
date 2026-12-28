import React, { useMemo } from 'react';
import { 
  CheckCircle2, Clock3, Edit2, Plus, Trash2, Building2, MessageSquare, Mail, Copy, ExternalLink 
} from 'lucide-react';
import { useModalsActions } from '../../context/ModalsContext';
import { InventoryItem, EventCategory } from '../../types';
import { 
  getItemStatus, 
  getEventCategory, 
  getItemResolutionStatus, 
  getCategoryFromEventValue, 
  EVENT_CATEGORIES, 
  renderEventIcon,
  formatDisplayDate
} from '../../utils/dateCalculations';
import { ColumnMetadata } from '../../hooks/usePrecomputedColumns';
import { findPhoneColumn, findEmailColumn, findColumnBySemantic } from '../../utils/columnAliases';
import { getEnumStyle } from '../../utils/enumColorHelper';
import { FormatRule } from '../../types';
import { evaluateItemFormatRules, renderFormatRuleIcon, getColumnFormatStyle } from '../../utils/formatRulesEngine';
import { InlineEditCell } from '../views/InlineEditCell';
import { CalculationColumnsContext } from '../../utils/pureCalculations';
import {
  buildGuiaInternaGmailSearchUrl,
  buildGuiaInternaSearchQuery,
  isGuiaInternaHeader
} from '../../utils/gmailSearch';

const NUMERIC_HEADER_RE = /^(cant|cantidad|stock|saldo|dif|diferencia|precio|costo|valor|total|unidades|f[ií]sico|te[oó]rico|monto)/i;

export interface InventoryTableRowProps {
  item: InventoryItem;
  virtualIndex: number;
  headers: string[];
  visibleColumnMeta: ColumnMetadata[];
  columnsContext?: CalculationColumnsContext;
  precomputedPhoneCol?: string | null;
  precomputedEmailCol?: string | null;
  /** Mostrar columna de número de fila (#). Por defecto true. */
  showRowCol?: boolean;
  /** Mostrar columna de acciones fijas. Por defecto true. */
  showActionsCol?: boolean;
  /** La hoja tiene dominio de vencimiento (columna virtual de estado de caducidad). */
  showExpiryCol?: boolean;
  /** La hoja tiene dominio de incidencia (columna virtual de estado de gestion). */
  showResolutionCol?: boolean;
  /** La hoja pertenece al dominio de incidencias FRC (incluso si _res_status está oculta). */
  isIncidenciaModule?: boolean;
  /** La hoja describe productos (capacidad `catalogo`): el SKU se marca como enlace al detalle. */
  isCatalog?: boolean;
  isSelected: boolean;
  /** Registro cuyo detalle se muestra en el panel maestro-detalle. */
  isActiveDetail?: boolean;
  /** Fila enfocada mediante navegación por teclado (flechas). */
  isFocused?: boolean;
  frcBodFilter: string[];
  getColWidth: (headerId: string, label: string) => number;
  measureElementRef?: (node: HTMLElement | null) => void;
  onSelectRow: (rowIndex: number, selected: boolean) => void;
  onClickItem: (item: InventoryItem) => void;
  onDeleteRow: (item: InventoryItem) => void;
  onCopyRow?: (item: InventoryItem) => void;
  onPmRadarFilterClick: (targetFilter: string, isMulti: boolean) => void;
  onEventResolutionFilterClick: (status: 'pending' | 'completed', isMulti: boolean) => void;
  onEventFilterClick: (eventCat: EventCategory, isMulti: boolean) => void;
  onFrcBodFilterClick: (bodVal: string, isMulti: boolean) => void;
  onOpenQuickTraspaso: (item: InventoryItem) => void;
  onOpenWhatsApp?: (item: InventoryItem) => void;
  onOpenEmail?: (item: InventoryItem) => void;
  onInlineSave?: (item: InventoryItem, header: string, value: string) => Promise<void>;
  isWhatsAppEnabled?: boolean;
  isEmailEnabled?: boolean;
  isStickyEnabled?: boolean;
  tableDensity?: 'comfortable' | 'compact' | 'ultra';
  formatRules?: FormatRule[];
  currentTableKey?: string;
  customAliases?: Record<string, string[]>;
  isInlineEditMode?: boolean;
}

export const InventoryTableRow: React.FC<InventoryTableRowProps> = React.memo(({
  item,
  virtualIndex,
  headers,
  visibleColumnMeta,
  columnsContext,
  precomputedPhoneCol,
  precomputedEmailCol,
  showRowCol = true,
  showActionsCol = true,
  showExpiryCol = false,
  showResolutionCol = false,
  isIncidenciaModule,
  isCatalog = false,
  isSelected,
  isActiveDetail = false,
  isFocused = false,
  frcBodFilter,
  getColWidth,
  measureElementRef,
  onSelectRow,
  onClickItem,
  onDeleteRow,
  onCopyRow,
  onPmRadarFilterClick,
  onEventResolutionFilterClick,
  onEventFilterClick,
  onFrcBodFilterClick,
  onOpenQuickTraspaso,
  onOpenWhatsApp,
  onOpenEmail,
  onInlineSave,
  isWhatsAppEnabled = true,
  isEmailEnabled = true,
  isStickyEnabled = false,
  tableDensity = 'compact',
  formatRules = [],
  currentTableKey = '*',
  customAliases,
  isInlineEditMode = false
}) => {
  const modalsActions = useModalsActions();

  // AppSheet Format Rules Evaluation
  const formatResult = useMemo(() => {
    if (!formatRules || formatRules.length === 0) return null;
    return evaluateItemFormatRules(item, headers, formatRules, currentTableKey, customAliases);
  }, [item, headers, formatRules, currentTableKey, customAliases]);

  const eventCategory = getEventCategory(item, headers, columnsContext);
  const eventCategoryDef = eventCategory ? (EVENT_CATEGORIES[eventCategory] || {
    id: eventCategory,
    rawCode: eventCategory,
    name: eventCategory,
    shortLabel: eventCategory,
    description: '',
    badgeBg: 'bg-slate-100 dark:bg-slate-800',
    badgeText: 'text-slate-800 dark:text-slate-200',
    badgeBorder: 'border-slate-200 dark:border-slate-700',
    cardBorder: 'border-slate-300 dark:border-slate-700',
    cardBg: 'bg-slate-600 text-white',
    iconBg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
  }) : null;
  const status = getItemStatus(item, headers, columnsContext);
  const isEventView = showResolutionCol;
  const isIncidenciaDomain = isIncidenciaModule ?? showResolutionCol;
  const eventResStatus = isEventView ? getItemResolutionStatus(item, headers, columnsContext) : null;
  const isProductsView = isCatalog ?? false;

  const phoneCol = precomputedPhoneCol !== undefined ? precomputedPhoneCol : findPhoneColumn(headers);
  const hasPhone = !!phoneCol && !!item[phoneCol];

  const emailCol = precomputedEmailCol !== undefined ? precomputedEmailCol : findEmailColumn(headers);
  const hasEmail = !!emailCol && !!item[emailCol];

  // Extract core semantic columns for the mobile card view (O(1) using precomputed context)
  const skuCol = columnsContext?.skuCol ?? findColumnBySemantic(headers, 'sku', customAliases);
  const descCol = columnsContext?.descCol ?? findColumnBySemantic(headers, 'descripcion');
  const qtyCol = columnsContext?.qtyCol ?? findColumnBySemantic(headers, 'cantidad');
  const dateCol = (columnsContext?.vcCol || columnsContext?.retCol) ?? (findColumnBySemantic(headers, 'fecha_vc') || findColumnBySemantic(headers, 'fecha_retiro'));
  const proveedorCol = useMemo(() => findColumnBySemantic(headers, 'proveedor'), [headers]);

  // Calculate padding class based on table density
  const paddingClass = useMemo(() => {
    if (tableDensity === 'comfortable') return 'p-4';
    if (tableDensity === 'ultra') return 'p-1.5 text-[11px]';
    return 'p-2.5 text-xs'; // default is 'compact'
  }, [tableDensity]);

  // Zebra Striping calculation
  const isOdd = virtualIndex % 2 === 1;
  const zebraBgClass = isOdd 
    ? 'bg-[var(--app-table-alt)]' 
    : 'bg-[var(--app-table-bg)]';

  const stickyBg = isActiveDetail
    ? 'bg-blue-100/90 dark:bg-blue-950/90'
    : isSelected
      ? 'bg-blue-100/80 dark:bg-blue-900/85'
      : isOdd
        ? 'bg-[var(--app-table-alt)]'
        : 'bg-[var(--app-table-bg)]';

  let rowBgClass = `${zebraBgClass} hover:bg-[var(--app-table-hover)]`;
  if (isActiveDetail) {
    rowBgClass = 'bg-blue-100/75 dark:bg-blue-950/75 ring-1 ring-inset ring-blue-500/60 hover:bg-blue-100 dark:hover:bg-blue-900/75';
  } else if (isSelected) {
    rowBgClass = 'bg-blue-100/60 dark:bg-blue-950/55 hover:bg-blue-100/90 dark:hover:bg-blue-900/65';
  } else if (isFocused) {
    rowBgClass = `${zebraBgClass} ring-2 ring-inset ring-blue-500/80 hover:bg-[var(--app-table-hover)]`;
  } else if (isEventView) {
    rowBgClass = eventResStatus?.isResolved
      ? (isOdd ? 'bg-emerald-100/45 dark:bg-emerald-950/40' : 'bg-emerald-50/35 dark:bg-emerald-900/25') + ' hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55'
      : (isOdd ? 'bg-amber-100/50 dark:bg-amber-950/40' : 'bg-amber-50/35 dark:bg-amber-900/25') + ' hover:bg-amber-100/75 dark:hover:bg-amber-950/55';
  }

  return (
    <tr 
      key={`item-${item._rowIndex ?? virtualIndex}-${virtualIndex}`} 
      data-index={virtualIndex} 
      ref={measureElementRef} 
      onClick={() => { if (!isInlineEditMode) onClickItem(item); }}
      style={formatResult?.rowStyle?.textColor && !isActiveDetail && !isSelected ? {
        borderLeft: `4px solid ${formatResult.rowStyle.textColor}`
      } : undefined}
      className={`transition-colors duration-100 group cursor-pointer ${rowBgClass} md:border-b border-transparent md:border-[var(--app-border)] block md:table-row w-full`}
      title="Haz clic para ver detalles del registro"
    >
      {/* 📱 TRUE MOBILE CARD VIEW (iOS Inset Grouped Card with Generous Touch Targets) */}
      <td className="md:hidden p-3 sm:p-4 relative block w-full app-panel mb-3.5 transition-all active:scale-[0.99]" colSpan={visibleColumnMeta.length + 4} onClick={(e) => { e.stopPropagation(); if (!isInlineEditMode) onClickItem(item); }}>
        <div className="flex flex-col gap-2.5 relative">
          
          {/* Header Row: Badges + Checkbox */}
          <div className="flex justify-between items-start gap-2">
            <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
              {showExpiryCol ? (
                <>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${status.color} border shadow-2xs`}>
                    {status.icon} {status.label}
                  </span>
                  {status.actionType === 'CANJE_PROVEEDOR' && (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW' || status.code === 'UPCOMING') && (
                    <span className="text-[10px] uppercase font-black tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                      Canje
                    </span>
                  )}
                  {status.actionType === 'MERMA_DIRECTA' && (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW') && (
                    <span className="text-[10px] uppercase font-black tracking-wider px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800">
                      Merma
                    </span>
                  )}
                </>
              ) : showResolutionCol ? (
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-2xs ${eventCategoryDef ? eventCategoryDef.badgeBg + ' ' + eventCategoryDef.badgeText + ' ' + eventCategoryDef.badgeBorder : 'bg-slate-100 text-slate-700'}`}>
                  {eventCategory && renderEventIcon(eventCategory, 'w-3.5 h-3.5')} {eventCategory || 'Evento'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {isProductsView ? 'Catálogo' : `Fila #${item._rowIndex ?? virtualIndex + 1}`}
                </span>
              )}
            </div>
            
            {/* Generous Checkbox Tap Target */}
            <div 
              className="p-2 -mr-1.5 -mt-1.5 flex items-center justify-center cursor-pointer min-w-[44px] min-h-[44px]" 
              onClick={(e) => {
                e.stopPropagation();
                onSelectRow(item._rowIndex as number, !isSelected);
              }}
            >
              <input
                type="checkbox"
                className="w-5 h-5 text-blue-600 rounded-lg border-slate-300 dark:border-slate-700 dark:bg-slate-800 focus:ring-blue-500 cursor-pointer shadow-2xs"
                checked={isSelected}
                onChange={(e) => onSelectRow(item._rowIndex as number, e.target.checked)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>

          {/* SKU & Title */}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              {(() => {
                const skuStyle = getColumnFormatStyle(formatResult, skuCol || 'SKU', headers, customAliases);
                const activeIcon = skuStyle?.icon || formatResult?.rowStyle?.icon;
                const activeColor = skuStyle?.textColor || formatResult?.rowStyle?.textColor;
                return (
                  <>
                    {activeIcon && (
                      <span 
                        style={{ color: activeColor || '#ef4444' }}
                        className="shrink-0"
                      >
                        {renderFormatRuleIcon(activeIcon, 'w-4 h-4')}
                      </span>
                    )}
                    <span 
                      style={skuStyle ? {
                        color: skuStyle.textColor,
                        backgroundColor: skuStyle.backgroundColor,
                        fontWeight: skuStyle.bold ? 900 : undefined
                      } : undefined}
                      className={`font-mono text-base sm:text-lg font-black tracking-tight ${
                        skuStyle?.badge ? 'px-2 py-0.5 rounded-lg border shadow-2xs' : ''
                      } ${skuStyle?.textColor ? '' : 'text-slate-900 dark:text-slate-100'}`}
                    >
                      {skuCol && item[skuCol] ? String(item[skuCol]) : 'Sin SKU'}
                    </span>
                  </>
                );
              })()}
              {item._isOrphan && (
                <span 
                  className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800 shadow-2xs"
                  title="Este SKU no existe en el Catálogo de Productos actual"
                >
                  ⚠️ Sin Maestro
                </span>
              )}
            </div>
            {descCol && item[descCol] && (() => {
              const descStyle = getColumnFormatStyle(formatResult, descCol, headers, customAliases);
              return (
                <div 
                  style={descStyle ? {
                    color: descStyle.textColor,
                    backgroundColor: descStyle.backgroundColor,
                    fontWeight: descStyle.bold ? 700 : undefined,
                    fontStyle: descStyle.italic ? 'italic' : undefined
                  } : undefined}
                  className={`text-sm leading-snug line-clamp-2 mt-0.5 font-medium ${
                    descStyle?.badge ? 'px-2 py-0.5 rounded-lg border inline-flex items-center gap-1 shadow-2xs' : ''
                  } ${descStyle?.textColor ? '' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  {descStyle?.icon && renderFormatRuleIcon(descStyle.icon, 'w-3.5 h-3.5 shrink-0')}
                  <span>{String(item[descCol])}</span>
                </div>
              );
            })()}
          </div>

          {/* iOS Inset Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 bg-[var(--app-contrast-well)] rounded-2xl border border-[var(--app-border)] text-xs">
            {qtyCol && item[qtyCol] !== undefined && (() => {
              const qtyStyle = getColumnFormatStyle(formatResult, qtyCol, headers, customAliases) ||
                               getColumnFormatStyle(formatResult, 'CANTIDAD', headers, customAliases);
              return (
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Cantidad</span>
                  <span 
                    style={qtyStyle ? {
                      color: qtyStyle.textColor,
                      backgroundColor: qtyStyle.backgroundColor,
                      fontWeight: qtyStyle.bold ? 900 : undefined
                    } : undefined}
                    className={`font-mono text-sm font-extrabold flex items-center gap-1 ${qtyStyle?.badge ? 'px-1.5 py-0.5 rounded border' : ''} ${qtyStyle?.textColor ? '' : 'text-slate-800 dark:text-slate-200'}`}
                  >
                    {qtyStyle?.icon && renderFormatRuleIcon(qtyStyle.icon, 'w-3 h-3')}
                    {String(item[qtyCol])}
                  </span>
                </div>
              );
            })()}
            {dateCol && item[dateCol] && (() => {
              const dateStyle = getColumnFormatStyle(formatResult, dateCol, headers, customAliases) ||
                                getColumnFormatStyle(formatResult, 'FECHA_VC', headers, customAliases);
              return (
                <div className="flex flex-col">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Fecha</span>
                  <span 
                    style={dateStyle ? {
                      color: dateStyle.textColor,
                      backgroundColor: dateStyle.backgroundColor,
                      fontWeight: dateStyle.bold ? 900 : undefined
                    } : undefined}
                    className={`font-mono text-sm font-extrabold flex items-center gap-1 ${dateStyle?.badge ? 'px-1.5 py-0.5 rounded border' : ''} ${dateStyle?.textColor ? '' : 'text-slate-800 dark:text-slate-200'}`}
                  >
                    {dateStyle?.icon && renderFormatRuleIcon(dateStyle.icon, 'w-3 h-3')}
                    {formatDisplayDate(item[dateCol])}
                  </span>
                </div>
              );
            })()}
            {showResolutionCol && eventResStatus && (
              <div className="flex flex-col col-span-2 sm:col-span-1">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Gestión</span>
                <span className={`font-bold text-xs flex items-center gap-1 mt-0.5 ${eventResStatus.isResolved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {eventResStatus.isResolved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock3 className="w-3.5 h-3.5 animate-pulse" />}
                  {eventResStatus.isResolved ? 'Resuelto' : 'Pendiente'}
                </span>
              </div>
            )}
          </div>

          {/* Generous iOS Action Buttons (Minimum 44x44px touch targets) */}
          <div className="flex justify-between items-center pt-1">
            <button 
              onClick={(e) => { e.stopPropagation(); onClickItem(item); }}
              className="h-10 px-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ver Detalle</span>
            </button>
            <div className="flex items-center gap-1">
              {hasEmail && isEmailEnabled && (
                <button 
                  onClick={(e) => { e.stopPropagation(); onOpenEmail?.(item); }} 
                  className="w-10 h-10 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-full transition-all active:scale-95 cursor-pointer"
                  title="Enviar Email"
                >
                  <Mail className="w-4 h-4"/>
                </button>
              )}
              {hasPhone && isWhatsAppEnabled && (
                <button 
                  onClick={(e) => { e.stopPropagation(); onOpenWhatsApp?.(item); }} 
                  className="w-10 h-10 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-full transition-all active:scale-95 cursor-pointer"
                  title="Enviar WhatsApp"
                >
                  <MessageSquare className="w-4 h-4"/>
                </button>
              )}
              <button 
                onClick={(e) => { e.stopPropagation(); onDeleteRow(item); }} 
                className="w-10 h-10 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-slate-800 rounded-full transition-all active:scale-95 cursor-pointer"
                title="Eliminar Registro"
              >
                <Trash2 className="w-4 h-4"/>
              </button>
            </div>
          </div>
        </div>
      </td>

      {/* 💻 DESKTOP TABLE VIEW */}
      {/* Selection Checkbox */}
      <td 
        className={`hidden md:table-cell ${paddingClass} text-center transition-colors border-r border-[var(--app-border)]/65 ${
          isStickyEnabled
            ? `sticky left-0 z-10 ${stickyBg} group-hover:bg-[var(--app-table-hover)] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.16)]`
            : ''
        }`} 
        style={{ width: '48px', minWidth: '48px', maxWidth: '48px', ...(isStickyEnabled ? { left: 0 } : {}) }} 
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-center">
          <input
            type="checkbox"
            className="w-5 h-5 md:w-4 md:h-4 text-blue-600 rounded border-[var(--app-border-strong)] bg-[var(--app-surface-elevated)] focus:ring-blue-500 cursor-pointer shadow-sm md:shadow-none"
            checked={isSelected}
            onChange={(e) => onSelectRow(item._rowIndex as number, e.target.checked)}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      </td>

      {/* Row Index */}
      {showRowCol && (
        <td 
          style={{ width: `${getColWidth('_row', '#')}px`, minWidth: `${getColWidth('_row', '#')}px`, maxWidth: `${getColWidth('_row', '#')}px`, ...(isStickyEnabled ? { left: '48px' } : {}) }}
          className={`hidden md:table-cell ${paddingClass} text-center font-mono text-xs text-[var(--app-ink-muted)] truncate transition-colors border-r border-[var(--app-border)]/65 ${
            isStickyEnabled
              ? `sticky left-[48px] z-10 ${stickyBg} group-hover:bg-[var(--app-table-hover)] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.16)]`
              : ''
          }`}
        >
          {item._rowIndex}
        </td>
      )}

      {/* Expiration Status Badge (Main view) - Unified Single Badge */}
      {showExpiryCol && (
        <td 
          style={{ width: `${getColWidth('_status', 'Estado / Radar PM')}px`, minWidth: `${getColWidth('_status', 'Estado / Radar PM')}px`, maxWidth: `${getColWidth('_status', 'Estado / Radar PM')}px` }}
          className={`hidden md:table-cell ${paddingClass} truncate border-r border-[var(--app-border)]/65`}
        >
          {eventCategory === 'VENCIMIENTO' ? (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                const code = status.code;
                const targetFilter = 
                  (code === 'EXPIRED' || code === 'RETIRE_NOW') ? 'retire_now' :
                  (code === 'UPCOMING') ? 'upcoming' :
                  (code === 'DRAINAGE_PM') ? 'drainage' : 'en_regla';
                onPmRadarFilterClick(targetFilter, e.ctrlKey || e.metaKey);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border truncate cursor-pointer hover:opacity-90 transition-all ${status.color}`}
              title="Clic para filtrar por este estado comercial. Ctrl+Clic: Sumar filtro."
            >
              <span className="shrink-0">{status.icon}</span>
              <span className="truncate font-bold">{status.label}</span>
              {status.actionType === 'CANJE_PROVEEDOR' && (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW' || status.code === 'UPCOMING') && (
                <span 
                  onClick={(e) => {
                    e.stopPropagation();
                    onPmRadarFilterClick('canje_proveedor', e.ctrlKey || e.metaKey);
                  }}
                  className="ml-1 text-[10px] uppercase font-black tracking-wider px-1.5 py-0.2 rounded bg-indigo-200/60 dark:bg-indigo-900/80 text-indigo-900 dark:text-indigo-200 border border-indigo-300/80 dark:border-indigo-700 shrink-0 hover:bg-indigo-300 dark:hover:bg-indigo-800 transition-colors"
                  title="Clic para filtrar por Canje Proveedor. Ctrl+Clic: Sumar filtro."
                >
                  Canje
                </span>
              )}
              {status.actionType === 'MERMA_DIRECTA' && (status.code === 'EXPIRED' || status.code === 'RETIRE_NOW') && (
                <span 
                  onClick={(e) => {
                    e.stopPropagation();
                    onPmRadarFilterClick('merma_directa', e.ctrlKey || e.metaKey);
                  }}
                  className="ml-1 text-[10px] uppercase font-black tracking-wider px-1.5 py-0.2 rounded bg-rose-200/60 dark:bg-rose-900/80 text-rose-900 dark:text-rose-200 border border-rose-300/80 dark:border-rose-700 shrink-0 hover:bg-rose-300 dark:hover:bg-rose-800 transition-colors"
                  title="Clic para filtrar por Merma Directa. Ctrl+Clic: Sumar filtro."
                >
                  Merma
                </span>
              )}
            </button>
          ) : (
            <span className="text-xs text-slate-400 dark:text-slate-500 italic">Incidencia FRC</span>
          )}
        </td>
      )}

      {/* Incident Resolution Status Badge (Events view) */}
      {showResolutionCol && (
        <td 
          style={{ width: `${getColWidth('_res_status', 'Estado Gestión')}px`, minWidth: `${getColWidth('_res_status', 'Estado Gestión')}px`, maxWidth: `${getColWidth('_res_status', 'Estado Gestión')}px` }}
          className={`hidden md:table-cell ${paddingClass} truncate border-r border-[var(--app-border)]/65`}
        >
          {eventResStatus?.isResolved ? (
            <button
              onClick={(e) => { 
                e.stopPropagation(); 
                onEventResolutionFilterClick('completed', e.ctrlKey || e.metaKey); 
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80 shadow-2xs cursor-pointer hover:opacity-80 transition-opacity"
              title="Clic normal: Solo realizados. Ctrl+Clic: Sumar."
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Realizado</span>
            </button>
          ) : (
            <button
              onClick={(e) => { 
                e.stopPropagation(); 
                onEventResolutionFilterClick('pending', e.ctrlKey || e.metaKey); 
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 shadow-2xs cursor-pointer hover:opacity-80 transition-opacity"
              title="Clic normal: Solo pendientes. Ctrl+Clic: Sumar."
            >
              <Clock3 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 animate-pulse" />
              <span>Pendiente</span>
            </button>
          )}
        </td>
      )}

      {/* Cell Values using Precomputed Column Metadata */}
      {visibleColumnMeta.map(({ header, isSku, isEventCol, isTraspasoCol, isBodCol, isDateCol, colSchema }) => {
        const val = item[header];
        const eventCat = isEventCol && val ? getCategoryFromEventValue(val) : null;
        const catDef = eventCat ? (EVENT_CATEGORIES[eventCat] || {
          badgeBg: 'bg-slate-100 dark:bg-slate-800',
          badgeText: 'text-slate-800 dark:text-slate-200',
          badgeBorder: 'border-slate-200 dark:border-slate-700'
        }) : null;
        const colWidth = getColWidth(header, header);
        const isProveedorCol = /proveedor|vendor|supplier/i.test(header) || proveedorCol === header;
        const isNumericCol = colSchema?.type === 'number' || NUMERIC_HEADER_RE.test(header.trim());
        const colFormatStyle = getColumnFormatStyle(formatResult, header, headers, customAliases);
        const isGuiaInternaCol = isIncidenciaDomain && isGuiaInternaHeader(header);
        const skuValForSearch = isGuiaInternaCol && skuCol ? item[skuCol] : undefined;
        const gmailSearchUrl = isGuiaInternaCol ? buildGuiaInternaGmailSearchUrl(val, skuValForSearch) : null;
        const gmailSearchQuery = isGuiaInternaCol && gmailSearchUrl ? buildGuiaInternaSearchQuery(val, skuValForSearch) : null;
        const canInlineEditGuia = Boolean(colSchema?.isEditable && onInlineSave && isInlineEditMode);

        return (
          <td 
            key={header} 
            style={{ 
              width: `${colWidth}px`, 
              minWidth: `${colWidth}px`, 
              maxWidth: `${colWidth}px`,
              ...(colFormatStyle?.backgroundColor && !colFormatStyle.badge ? {
                backgroundColor: `${colFormatStyle.backgroundColor}15`
              } : {})
            }}
            className={`hidden md:table-cell ${paddingClass} truncate border-r border-[var(--app-border)]/65 last:border-r-0 ${
              isNumericCol ? 'text-right tabular-nums' : ''
            } ${
              colFormatStyle?.textColor ? '' : 'text-[var(--app-ink)]'
            }`}
          >
            <div className={`w-full flex items-center overflow-hidden ${isNumericCol ? 'justify-end' : 'justify-start'}`}>
              {isProductsView && isSku ? (
                <button 
                  onClick={() => onClickItem(item)}
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined,
                    fontStyle: colFormatStyle.italic ? 'italic' : undefined
                  } : undefined}
                  className="font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline flex items-center gap-1 truncate text-left"
                  title="Ver detalle del producto y registros relacionados"
                >
                  {colFormatStyle?.icon && (
                    <span style={{ color: colFormatStyle.textColor || 'currentColor' }} className="shrink-0">
                      {renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5')}
                    </span>
                  )}
                  <span className="truncate max-w-[200px]">{String(val ?? '')}</span>
                  <span className="text-[10px] bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 px-1 py-0.2 rounded font-mono shrink-0">
                    DETALLE
                  </span>
                </button>
              ) : isSku && val ? (
                <div className="flex items-center gap-1.5 truncate">
                  {colFormatStyle?.icon ? (
                    <span 
                      title={`Regla: ${colFormatStyle.ruleName || 'Format Rule'}`}
                      style={{ color: colFormatStyle.textColor || '#ef4444' }}
                      className="shrink-0"
                    >
                      {renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5')}
                    </span>
                  ) : formatResult?.rowStyle?.icon ? (
                    <span 
                      title={`Regla: ${formatResult.rowStyle.ruleName || 'Format Rule'}`}
                      style={{ color: formatResult.rowStyle.textColor || '#ef4444' }}
                      className="shrink-0"
                    >
                      {renderFormatRuleIcon(formatResult.rowStyle.icon, 'w-3.5 h-3.5')}
                    </span>
                  ) : null}
                  {colSchema?.isEditable && onInlineSave && isInlineEditMode ? (
                    <InlineEditCell 
                      value={String(val ?? '')} 
                      onSave={(newVal) => onInlineSave(item, header, newVal)}
                    />
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        modalsActions.openRelationalMenu?.('sku', String(val));
                      }}
                      style={colFormatStyle ? {
                        color: colFormatStyle.textColor,
                        backgroundColor: colFormatStyle.backgroundColor,
                        fontWeight: colFormatStyle.bold ? 700 : undefined,
                        fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                        borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                      } : undefined}
                      className={`font-mono font-semibold hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate block text-left cursor-pointer ${
                        colFormatStyle?.badge ? 'px-2 py-0.5 rounded-lg border shadow-2xs' : ''
                      } ${colFormatStyle?.textColor ? '' : 'text-[var(--app-ink)]'}`}
                      title={`SKU: ${String(val)}. Clic para exploración relacional cruzada.`}
                    >
                      {String(val)}
                    </button>
                  )}
                  {item._isOrphan && (
                    <span 
                      className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800 shrink-0 shadow-2xs"
                      title="Este SKU no existe en el Catálogo de Productos actual"
                    >
                      Sin Maestro
                    </span>
                  )}
                </div>
              ) : isProveedorCol && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    modalsActions.openRelationalMenu?.('proveedor', String(val));
                  }}
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined,
                    fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                    borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                  } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer shadow-2xs group/prov truncate ${
                    colFormatStyle?.backgroundColor ? '' : 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60'
                  }`}
                  title={`Proveedor: ${String(val)}. Clic para exploración relacional cruzada entre tablas.`}
                >
                  {colFormatStyle?.icon ? (
                    renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 shrink-0')
                  ) : (
                    <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 group-hover/prov:scale-110 transition-transform" />
                  )}
                  <span className="truncate">{String(val)}</span>
                  <ExternalLink className="w-3 h-3 text-indigo-400 opacity-60 group-hover/prov:opacity-100 transition-opacity shrink-0" />
                </button>
              ) : eventCat && catDef ? (
                <button
                  onClick={(e) => { 
                    e.stopPropagation(); 
                    onEventFilterClick(eventCat, e.ctrlKey || e.metaKey); 
                  }}
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined,
                    fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                    borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                  } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border truncate cursor-pointer hover:opacity-80 transition-opacity ${
                    colFormatStyle?.backgroundColor ? '' : `${catDef.badgeBg} ${catDef.badgeText} ${catDef.badgeBorder}`
                  }`}
                  title="Clic normal: Solo este tipo. Ctrl+Clic: Sumar."
                >
                  {colFormatStyle?.icon ? (
                    renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 shrink-0')
                  ) : (
                    renderEventIcon(eventCat, 'w-3.5 h-3.5 shrink-0')
                  )}
                  <span className="truncate">{String(val)}</span>
                </button>
              ) : isBodCol && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const bodVal = String(val).trim();
                    onFrcBodFilterClick(bodVal, e.ctrlKey || e.metaKey);
                  }}
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined,
                    fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                    borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                  } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border truncate cursor-pointer transition-all shadow-2xs ${
                    frcBodFilter.includes(String(val).trim())
                      ? 'bg-blue-600 text-white border-blue-700 shadow-sm ring-2 ring-blue-300 dark:ring-blue-800'
                      : colFormatStyle?.backgroundColor ? '' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-blue-200 dark:border-blue-800/80 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                  }`}
                  title={`Bodega: ${String(val)}. Clic normal: Filtrar solo esta bodega. Ctrl+Clic: Sumar al filtro.`}
                >
                  {colFormatStyle?.icon ? (
                    renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 shrink-0')
                  ) : (
                    <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="truncate">{String(val)}</span>
                </button>
              ) : isEventView && isTraspasoCol ? (
                val !== undefined && val !== null && String(val).trim() !== '' ? (
                  <div className="flex items-center justify-start gap-1.5 group/traspaso w-full">
                    <span 
                      style={colFormatStyle ? {
                        color: colFormatStyle.textColor,
                        backgroundColor: colFormatStyle.backgroundColor,
                        fontWeight: colFormatStyle.bold ? 700 : undefined
                      } : undefined}
                      className="font-mono font-bold text-xs bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/80 px-2 py-0.5 rounded-md truncate"
                    >
                      {colFormatStyle?.icon && renderFormatRuleIcon(colFormatStyle.icon, 'w-3 h-3 inline mr-1')}
                      {String(val)}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenQuickTraspaso(item);
                      }}
                      className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 opacity-0 group-hover/traspaso:opacity-100 transition-opacity rounded cursor-pointer shrink-0"
                      title="Modificar N° Traspaso"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenQuickTraspaso(item);
                    }}
                    className="inline-flex items-center justify-start gap-1 px-2 py-1 rounded-lg text-xs font-bold border border-dashed border-amber-400 dark:border-amber-600/90 bg-amber-50/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-all cursor-pointer group shrink-0"
                    title="Anotar número de traspaso de su sistema informático"
                  >
                    <Plus className="w-3 h-3 group-hover:scale-125 transition-transform text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="truncate">Anotar Traspaso</span>
                  </button>
                )
              ) : gmailSearchUrl && gmailSearchQuery && !canInlineEditGuia ? (
                <a
                  href={gmailSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined,
                    fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                    borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                  } : undefined}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer group/guia truncate max-w-full ${
                    colFormatStyle?.backgroundColor ? '' : 'border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 hover:border-rose-300'
                  }`}
                  title={`Buscar "${gmailSearchQuery}" en Gmail`}
                >
                  {colFormatStyle?.icon ? (
                    renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 shrink-0')
                  ) : (
                    <Mail className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 group-hover/guia:scale-110 transition-transform" />
                  )}
                  <span className="truncate underline decoration-rose-300 dark:decoration-rose-700 underline-offset-2">{String(val).trim()}</span>
                  <ExternalLink className="w-3 h-3 opacity-60 group-hover/guia:opacity-100 transition-opacity shrink-0" />
                </a>
              ) : colSchema?.type === 'price' && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <span 
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined
                  } : undefined}
                  className={`font-mono font-bold text-slate-900 dark:text-slate-100 truncate ${colFormatStyle?.badge ? 'px-2 py-0.5 rounded-md border shadow-2xs' : ''}`}
                >
                  {colFormatStyle?.icon && renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 inline mr-1')}
                  ${!isNaN(Number(val)) ? Number(val).toLocaleString('es-CL') : String(val)}
                </span>
              ) : colSchema?.type === 'percentage' && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <span 
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor,
                    fontWeight: colFormatStyle.bold ? 700 : undefined
                  } : undefined}
                  className={`font-mono font-bold text-blue-700 dark:text-blue-300 truncate ${colFormatStyle?.badge ? 'px-2 py-0.5 rounded-md border shadow-2xs' : ''}`}
                >
                  {colFormatStyle?.icon && renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5 inline mr-1')}
                  {String(val)}%
                </span>
              ) : colSchema?.type === 'yes_no' && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <span 
                  style={colFormatStyle ? {
                    color: colFormatStyle.textColor,
                    backgroundColor: colFormatStyle.backgroundColor
                  } : undefined}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    colFormatStyle?.backgroundColor ? 'border' :
                    String(val).toUpperCase() === 'SÍ' || String(val).toUpperCase() === 'SI' || String(val) === 'true' || val === true
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-700'
                  }`}
                >
                  {colFormatStyle?.icon && renderFormatRuleIcon(colFormatStyle.icon, 'w-3 h-3')}
                  {String(val).toUpperCase() === 'SÍ' || String(val).toUpperCase() === 'SI' || String(val) === 'true' || val === true ? 'SÍ' : 'NO'}
                </span>
              ) : colSchema?.type === 'color' && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <div className="flex items-center gap-1.5 truncate">
                  <span className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 shadow-2xs" style={{ backgroundColor: String(val) }} />
                  <span className="font-mono text-[11px] truncate">{String(val)}</span>
                </div>
              ) : colSchema?.type === 'enum' && val !== undefined && val !== null && String(val).trim() !== '' && getEnumStyle(String(val), colSchema?.options || '') ? (() => {
                const style = getEnumStyle(String(val), colSchema?.options || '');
                return (
                  <span 
                    style={colFormatStyle ? {
                      color: colFormatStyle.textColor,
                      backgroundColor: colFormatStyle.backgroundColor,
                      borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                    } : undefined}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border transition-colors ${colFormatStyle?.backgroundColor ? '' : style?.badge}`}
                  >
                    {colFormatStyle?.icon ? (
                      renderFormatRuleIcon(colFormatStyle.icon, 'w-3 h-3')
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${style?.dot}`} />
                    )}
                    <span>{String(val)}</span>
                  </span>
                );
              })() : colSchema?.type === 'enumlist' && val !== undefined && val !== null && String(val).trim() !== '' ? (
                <div className="flex flex-wrap gap-1 w-full justify-start">
                  {String(val).split(',').map(s => s.trim()).filter(Boolean).map((subVal, idx) => {
                    const style = getEnumStyle(subVal, colSchema?.options || '');
                    return (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          style?.badge || 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {style && <span className={`w-1 h-1 rounded-full ${style.dot}`} />}
                        <span>{subVal}</span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                (() => {
                  const isCalculatedOrVirtual = Boolean(colSchema?.isVirtual || colSchema?.formula || header.startsWith('_'));
                  const isDefaultEditable = !isCalculatedOrVirtual && (
                    colSchema?.isEditable === true ||
                    (isInlineEditMode && colSchema?.isEditable !== false && (
                      isDateCol ||
                      /cant|stock|unid|observac|nota|coment|lote|batch|fecha|venc|folio|bod|ubicac|precio|costo/i.test(header)
                    ))
                  );

                  if (isDefaultEditable && onInlineSave && isInlineEditMode) {
                    const inputType = (colSchema?.type === 'number' || colSchema?.type === 'price' || /cant|stock|unid|precio|costo/i.test(header)) 
                      ? 'number' 
                      : 'text';
                    return (
                      <InlineEditCell 
                        value={val !== undefined && val !== null ? String(val) : ''} 
                        onSave={(newVal) => onInlineSave(item, header, newVal)}
                        type={inputType}
                      />
                    );
                  }

                  return null;
                })() || (
                  <span 
                    style={colFormatStyle ? {
                      color: colFormatStyle.textColor,
                      backgroundColor: colFormatStyle.backgroundColor,
                      fontWeight: colFormatStyle.bold ? 700 : undefined,
                      fontStyle: colFormatStyle.italic ? 'italic' : undefined,
                      borderColor: colFormatStyle.textColor ? `${colFormatStyle.textColor}40` : undefined
                    } : undefined}
                    className={`truncate block text-left w-full ${
                      colFormatStyle?.badge || (colFormatStyle?.backgroundColor && !colFormatStyle?.badge)
                        ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border shadow-2xs max-w-full'
                        : ''
                    } ${
                      !colFormatStyle?.textColor ? 'text-[var(--app-ink)]' : ''
                    } ${(isDateCol || (val !== null && typeof val === 'number') || (typeof val === 'string' && !isNaN(Number(val)) && val.trim() !== '')) ? 'font-mono tabular-nums' : ''}`}
                    title={colFormatStyle?.ruleName ? `Regla: ${colFormatStyle.ruleName}` : undefined}
                  >
                    {colFormatStyle?.icon && (
                      <span style={{ color: colFormatStyle.textColor || 'currentColor' }} className="shrink-0 inline-flex items-center mr-1">
                        {renderFormatRuleIcon(colFormatStyle.icon, 'w-3.5 h-3.5')}
                      </span>
                    )}
                    <span className="truncate">
                      {val !== undefined && val !== null && String(val).trim() !== ''
                        ? (isDateCol || (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}(T|\s)\d{2}:\d{2}/i.test(val.trim())) || val instanceof Date)
                          ? formatDisplayDate(val)
                          : String(val)
                        : '-'}
                    </span>
                  </span>
                )
              )}
            </div>
          </td>
        );
      })}

      {/* Row Actions */}
      {showActionsCol && (
        <td 
          className={`hidden md:table-cell ${paddingClass} text-right transition-colors border-l border-[var(--app-border)]/65 ${
            isStickyEnabled
              ? `sticky right-0 ${stickyBg} group-hover:bg-[var(--app-table-hover)] shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.18)]`
              : ''
          }`} 
          style={{ width: '110px', minWidth: '110px', maxWidth: '110px' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            {hasEmail && isEmailEnabled && (
              <button 
                onClick={() => onOpenEmail?.(item)} 
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                title="Enviar Correo Electrónico"
              >
                <Mail className="w-4 h-4"/>
              </button>
            )}
            {hasPhone && isWhatsAppEnabled && (
              <button 
                onClick={() => onOpenWhatsApp?.(item)} 
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                title="Enviar mensaje de WhatsApp"
              >
                <MessageSquare className="w-4 h-4"/>
              </button>
            )}
            {onCopyRow && (
              <button 
                onClick={() => onCopyRow(item)} 
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                title="Copia esta fila y edítala"
              >
                <Copy className="w-4 h-4"/>
              </button>
            )}
            <button 
              onClick={() => onDeleteRow(item)} 
              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
              title="Eliminar fila"
            >
              <Trash2 className="w-4 h-4"/>
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}, (prevProps, nextProps) => {
  // Ultra-fast memo comparison for 60fps virtualization scrolling
  if (prevProps.tableDensity !== nextProps.tableDensity) return false;
  if (prevProps.item !== nextProps.item) return false;
  if (prevProps.isSelected !== nextProps.isSelected) return false;
  if (prevProps.isActiveDetail !== nextProps.isActiveDetail) return false;
  if (prevProps.virtualIndex !== nextProps.virtualIndex) return false;
  if (prevProps.showRowCol !== nextProps.showRowCol) return false;
  if (prevProps.showActionsCol !== nextProps.showActionsCol) return false;
  if (prevProps.showExpiryCol !== nextProps.showExpiryCol) return false;
  if (prevProps.showResolutionCol !== nextProps.showResolutionCol) return false;
  if (prevProps.isIncidenciaModule !== nextProps.isIncidenciaModule) return false;
  if (prevProps.isCatalog !== nextProps.isCatalog) return false;
  if (prevProps.visibleColumnMeta !== nextProps.visibleColumnMeta) return false;
  if (prevProps.frcBodFilter !== nextProps.frcBodFilter) return false;
  if (prevProps.getColWidth !== nextProps.getColWidth) return false;
  if (prevProps.isInlineEditMode !== nextProps.isInlineEditMode) return false;
  if (prevProps.formatRules !== nextProps.formatRules) return false;
  if (prevProps.columnsContext !== nextProps.columnsContext) return false;
  if (prevProps.customAliases !== nextProps.customAliases) return false;
  return true;
});
