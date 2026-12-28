import React, { useState, useEffect, useRef } from 'react';
import { Check, X, Loader2 } from 'lucide-react';

export interface InlineEditCellProps {
  value: string;
  onSave: (newValue: string) => Promise<void>;
  type?: 'text' | 'number';
}

export const InlineEditCell: React.FC<InlineEditCellProps> = ({
  value,
  onSave,
  type = 'text',
}) => {
  const [draft, setDraft] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleCommit = async () => {
    if (isSaving || draft === value) return;
    setIsSaving(true);
    try {
      await onSave(draft);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(value);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleCommit();
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    }
  };

  return (
    <div
      className="flex items-center gap-1 w-full min-w-[80px]"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={draft}
        disabled={isSaving}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          void handleCommit();
        }}
        onKeyDown={handleKeyDown}
        className="w-full min-w-0 px-2 py-1 text-xs rounded-md border border-blue-400 dark:border-blue-600 bg-[var(--app-surface-elevated)] text-[var(--app-ink)] focus:outline-none focus:ring-2 focus:ring-blue-500/40 font-mono tabular-nums"
      />
      {isSaving ? (
        <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
      ) : draft !== value ? (
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              void handleCommit();
            }}
            className="p-0.5 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
            title="Guardar"
            aria-label="Guardar cambio"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleCancel();
            }}
            className="p-0.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Cancelar"
            aria-label="Cancelar cambio"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
};
