import React from 'react';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { InventoryItem } from '../../../types';

export interface SessionCaptureEntry {
  sessionId: string;
  item: InventoryItem;
  sku: string;
  mm: string;
  yyyy: string;
  cuVc: string;
  descripcion: string;
  savedAtLabel: string;
  consolidated?: boolean;
}

interface MobileSessionCaptureListProps {
  entries: SessionCaptureEntry[];
  editingSessionId: string | null;
  deletingSessionId: string | null;
  isSaving: boolean;
  hasDeleteHandler: boolean;
  onEditEntry: (entry: SessionCaptureEntry) => void;
  onDeleteEntry: (entry: SessionCaptureEntry) => void;
}

export const MobileSessionCaptureList: React.FC<MobileSessionCaptureListProps> = React.memo(({
  entries,
  editingSessionId,
  deletingSessionId,
  isSaving,
  hasDeleteHandler,
  onEditEntry,
  onDeleteEntry,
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
          Cada producto que guardes aparecerá aquí para editarlo o eliminarlo al instante.
        </p>
      ) : (
        <ul
          data-testid="mobile-session-capture-list"
          className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] divide-y divide-[var(--app-border)] overflow-hidden"
        >
          {entries.map(entry => {
            const isEditingThis = editingSessionId === entry.sessionId;
            const isDeletingThis = deletingSessionId === entry.sessionId;

            return (
              <li
                key={entry.sessionId}
                className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                  isEditingThis ? 'bg-sky-500/10 ring-1 ring-inset ring-sky-500/35' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5 text-sm font-mono font-semibold tabular-nums text-[var(--app-ink)]">
                    <span className="truncate">{entry.sku}</span>
                    <span className="text-[var(--app-ink-muted)]" aria-hidden="true">·</span>
                    <span className="shrink-0 text-sky-700 dark:text-sky-300">
                      {entry.mm}/{entry.yyyy}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--app-ink-muted)] truncate mt-0.5">
                    {entry.descripcion || 'Sin descripción en catálogo'}
                    {entry.consolidated ? ' · consolidado' : ''}
                    {` · ${entry.savedAtLabel}`}
                  </p>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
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
