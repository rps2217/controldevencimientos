import React, { useMemo } from 'react';
import { ArrowLeft, AlertCircle, CalendarDays, Check, Loader2, X } from 'lucide-react';
import { QUICK_MONTH_OPTIONS, QUICK_YEAR_OPTIONS } from './mobileQuickCaptureUtils';

export type ExpirySheetStep = 'month' | 'year';

interface MobileExpiryBottomSheetProps {
  isOpen: boolean;
  step: ExpirySheetStep;
  onStepChange: (step: ExpirySheetStep) => void;
  onClose: () => void;
  sku: string;
  descriptor?: string;
  selectedMm: string;
  selectedYyyy: string;
  onSelectMonth: (mmCode: string) => void;
  onSelectYear: (yearCode: string) => void;
  autoSaveOnYear: boolean;
  confirmingYear?: string | null;
  isEditing?: boolean;
  isSaving?: boolean;
  duplicateYears?: string[];
  hasQuantityColumn?: boolean;
}

export const MobileExpiryBottomSheet: React.FC<MobileExpiryBottomSheetProps> = React.memo(({
  isOpen,
  step,
  onStepChange,
  onClose,
  sku,
  descriptor,
  selectedMm,
  selectedYyyy,
  onSelectMonth,
  onSelectYear,
  autoSaveOnYear,
  confirmingYear = null,
  isEditing = false,
  isSaving = false,
  duplicateYears = [],
  hasQuantityColumn = false,
}) => {
  const selectedMonthMeta = useMemo(
    () => QUICK_MONTH_OPTIONS.find(m => m.code === selectedMm),
    [selectedMm]
  );

  if (!isOpen) return null;

  const isCustomYear = Boolean(
    selectedYyyy && !QUICK_YEAR_OPTIONS.includes(selectedYyyy as '2027' | '2028')
  );

  return (
    <div
      data-testid="mobile-expiry-bottom-sheet"
      className="fixed inset-0 z-[60] flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Selector de fecha de vencimiento"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Cerrar selector de vencimiento"
        onClick={onClose}
        className="animate-app-fade flex-1 w-full bg-black/45 backdrop-blur-[1px] cursor-pointer"
      />

      {/* Slide-up Sheet Panel */}
      <div className="animate-app-sheet relative w-full rounded-t-2xl border-t border-[var(--app-border-strong)] bg-[var(--app-surface)] text-[var(--app-ink)] shadow-2xl px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Grab Handle */}
        <div className="w-10 h-1 rounded-full bg-[var(--app-border-strong)] mx-auto mb-2.5" aria-hidden="true" />

        {/* Sheet Header */}
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--app-border)]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                {step === 'month' ? 'Paso 1 de 2 · Mes' : 'Paso 2 de 2 · Año'}
              </span>
            </div>
            <p className="text-sm font-semibold text-[var(--app-ink)] truncate mt-0.5">
              {descriptor || (sku ? `SKU ${sku}` : 'Selecciona fecha de vencimiento')}
            </p>
            {descriptor && sku && (
              <p className="text-xs font-mono text-[var(--app-ink-muted)] tabular-nums truncate">
                {sku}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="touch-compact min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Content */}
        {step === 'month' ? (
          <div className="pt-3 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--app-ink)]">
                ¿Qué mes vence?
              </h3>
              {selectedMonthMeta && (
                <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                  Actual: {selectedMonthMeta.code} · {selectedMonthMeta.name}
                </span>
              )}
            </div>

            <div
              className="grid grid-cols-4 gap-2"
              role="group"
              aria-label="Mes de vencimiento"
            >
              {QUICK_MONTH_OPTIONS.map(month => {
                const isSelected = selectedMm === month.code;
                return (
                  <button
                    key={month.code}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={isSaving}
                    onClick={() => onSelectMonth(month.code)}
                    className={`min-h-[56px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer select-none disabled:opacity-50 ${
                      isSelected
                        ? 'bg-sky-600 dark:bg-sky-500 border-sky-700 dark:border-sky-300 text-white shadow-sm ring-2 ring-sky-500/30'
                        : 'bg-[var(--app-surface-elevated)] border-[var(--app-border-strong)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)]'
                    }`}
                  >
                    <span className="text-lg font-mono font-bold leading-none tabular-nums">
                      {month.code}
                    </span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide leading-none ${
                        isSelected ? 'text-sky-100' : 'text-[var(--app-ink-muted)]'
                      }`}
                    >
                      {month.name.slice(0, 3)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="pt-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onStepChange('month')}
                className="touch-compact min-h-[38px] px-2.5 -ml-1 rounded-lg text-xs font-semibold text-[var(--app-ink-muted)] hover:text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Mes: <strong className="font-mono text-[var(--app-ink)]">{selectedMm}</strong>
                  {selectedMonthMeta ? ` · ${selectedMonthMeta.name}` : ''}
                </span>
              </button>

              {isCustomYear && (
                <span className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                  Actual: {selectedYyyy}
                </span>
              )}
            </div>

            <h3 className="text-base font-bold text-[var(--app-ink)]">
              ¿Qué año vence?
            </h3>

            <div
              className="grid grid-cols-2 gap-3"
              role="group"
              aria-label="Año de vencimiento"
            >
              {QUICK_YEAR_OPTIONS.map(year => {
                const isConfirming = confirmingYear === year;
                const isSelected = isConfirming || (!confirmingYear && selectedYyyy === year);
                const isBlocked = Boolean(isSaving || confirmingYear);
                const alreadyExists = duplicateYears.includes(year);
                return (
                  <button
                    key={year}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={isBlocked}
                    onClick={() => onSelectYear(year)}
                    className={`min-h-[72px] rounded-xl border font-mono font-bold tabular-nums flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer select-none ${
                      isSelected
                        ? `bg-sky-600 dark:bg-sky-500 border-sky-700 dark:border-sky-300 text-white shadow-sm ring-2 ring-sky-500/40 ${isConfirming ? 'scale-[0.98]' : ''}`
                        : alreadyExists
                          ? `bg-amber-50 dark:bg-amber-950/40 border-amber-400/80 dark:border-amber-700 text-[var(--app-ink)] hover:bg-amber-100/70 dark:hover:bg-amber-900/40 active:scale-95 ${isBlocked ? 'opacity-45 cursor-not-allowed' : ''}`
                          : `bg-[var(--app-surface-elevated)] border-[var(--app-border-strong)] text-[var(--app-ink)] hover:bg-[var(--app-chrome-hover)] active:scale-95 ${isBlocked ? 'opacity-45 cursor-not-allowed' : ''}`
                    }`}
                  >
                    <span className="flex items-center justify-center gap-2 text-2xl leading-none">
                      <span>{year}</span>
                      {isSelected && <Check className="w-5 h-5 shrink-0" />}
                    </span>
                    {alreadyExists && (
                      <span
                        className={`text-[11px] font-sans font-semibold leading-none flex items-center gap-1 ${
                          isSelected ? 'text-sky-100' : 'text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{hasQuantityColumn ? 'Ya existe · suma' : 'Ya existe · actualiza'}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {confirmingYear ? (
              <p
                role="status"
                className="flex items-center justify-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {isEditing
                    ? `Actualizando ${selectedMm}/${confirmingYear}...`
                    : `Guardando ${selectedMm}/${confirmingYear}...`}
                </span>
              </p>
            ) : (
              <p className="text-xs text-[var(--app-ink-muted)] text-center">
                {autoSaveOnYear
                  ? isEditing
                    ? 'Al tocar el año se actualizará automáticamente'
                    : 'Al tocar el año se guardará automáticamente'
                  : 'Al tocar el año volverás al formulario para ingresar el SKU'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

MobileExpiryBottomSheet.displayName = 'MobileExpiryBottomSheet';
