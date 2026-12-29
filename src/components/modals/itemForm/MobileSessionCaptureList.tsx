import React from 'react';
import { AlertCircle, Check, Clock, Loader2, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { InventoryItem } from '../../../types';

export type SessionEntrySyncStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'local';

export interface SessionCaptureEntry {
  sessionId: string;
  mutationId?: string;
  item: InventoryItem;
  sku: string;
  mm: string;
  yyyy: string;
  cuVc: string;
  descripcion: string;
  savedAtLabel: string;
  consolidated?: boolean;
  syncStatus?: SessionEntrySyncStatus;
  syncError?: string;
}

interface MobileSessionCaptureListProps {
  entries: SessionCaptureEntry[];
  editingSessionId: string | null;
  deletingSessionId: string | null;
  isSaving: boolean;
  hasDeleteHandler: boolean;
  onEditEntry: (entry: SessionCaptureEntry) => void;
  onDeleteEntry: (entry: SessionCaptureEntry) => void;
  onRetryEntry?: (entry: SessionCaptureEntry) => void;
}

const SYNC_STATUS_META: Record<
  SessionEntrySyncStatus,
  { label: string; className: string }
> = {
  synced: {
    label: 'Guardado',
    className: 'text-emerald-700 dark:text-emerald-300',
  },
  local: {
    label: 'Local',
    className: 'text-emerald-700 dark:text-emerald-300',
  },
  syncing: {
    label: 'Sincronizando',
    className: 'text-sky-700 dark:text-sky-300',
  },
  pending: {
    label: 'En cola',
    className: 'text-amber-700 dark:text-amber-300',
  },
  failed: {
    label: 'Error',
    className: 'text-rose-700 dark:text-rose-300',
  },
};

export const MobileSessionCaptureList: React.FC<MobileSessionCaptureListProps> = React.memo(({
  entries,
  editingSessionId,
  deletingSessionId,
  isSaving,
  hasDeleteHandler,
  onEditEntry,
  onDeleteEntry,
  onRetryEntry,
}) => {
  return (
    <section className="space-y-2 pt-2.5 border-t border-[var(--app-border)]">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--app-ink-muted)]">
          Registros en esta sesión
        </h3>
        <span className="text-xs font-mono font-semibold tabular-nums text-[var(--app-ink-muted)]">
          {entries.length}
        </span>
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-[var(--app-ink-muted)] py-2.5 px-3 rounded-lg bg-[var(--app-surface)] border border-dashed border-[var(--app-border)]">
          Cada producto que guardes aparecerá aquí al instante mientras se sincroniza en segundo plano.
        </p>
      ) : (
        <ul
          data-testid="mobile-session-capture-list"
          className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] divide-y divide-[var(--app-border)] overflow-hidden"
        >
          {entries.map(entry => {
            const isEditingThis = editingSessionId === entry.sessionId;
            const isDeletingThis = deletingSessionId === entry.sessionId;
            const status = entry.syncStatus || 'synced';
            const statusMeta = SYNC_STATUS_META[status];

            return (
              <li
                key={entry.sessionId}
                className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                  isEditingThis ? 'bg-sky-500/10 ring-1 ring-inset ring-sky-500/35' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-mono font-semibold tabular-nums text-[var(--app-ink)]">
                    <span className="truncate">{entry.sku}</span>
                    <span className="text-[var(--app-ink-muted)]" aria-hidden="true">·</span>
                    <span className="shrink-0 text-sky-700 dark:text-sky-300">
                      {entry.mm}/{entry.yyyy}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--app-ink-muted)] truncate mt-0.5">
                    {entry.descripcion || 'Sin descripción en catálogo'}
                    {entry.consolidated ? ' · consolidado' : ''}
                  </p>
                  <div
                    className={`flex items-center gap-1 text-[11px] font-semibold mt-0.5 ${statusMeta.className}`}
                    title={entry.syncError || statusMeta.label}
                  >
                    {status === 'syncing' && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                    {status === 'pending' && <Clock className="w-3 h-3 shrink-0" />}
                    {status === 'failed' && <AlertCircle className="w-3 h-3 shrink-0" />}
                    {(status === 'synced' || status === 'local') && <Check className="w-3 h-3 shrink-0" />}
                    <span>{statusMeta.label}</span>
                    <span className="text-[var(--app-ink-muted)] font-normal tabular-nums">
                      · {entry.savedAtLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {status === 'failed' && entry.mutationId && onRetryEntry && (
                    <button
                      type="button"
                      disabled={isSaving || isDeletingThis}
                      onClick={() => onRetryEntry(entry)}
                      aria-label={`Reintentar ${entry.sku}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSaving || isDeletingThis}
                    onClick={() => onEditEntry(entry)}
                    aria-label={`Editar ${entry.sku}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--app-ink-muted)] hover:text-sky-700 dark:hover:text-sky-300 hover:bg-[var(--app-chrome-hover)] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  {hasDeleteHandler && (
                    <button
                      type="button"
                      disabled={isSaving || isDeletingThis}
                      onClick={() => onDeleteEntry(entry)}
                      aria-label={`Eliminar ${entry.sku}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[var(--app-ink-muted)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      {isDeletingThis ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});

MobileSessionCaptureList.displayName = 'MobileSessionCaptureList';
