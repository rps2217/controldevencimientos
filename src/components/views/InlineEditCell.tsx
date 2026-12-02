import React, { useState, useEffect, useRef } from 'react';
import { Check, X, Pencil, Loader2 } from 'lucide-react';

interface InlineEditCellProps {
  value: string | number;
  onSave: (newValue: string) => Promise<void> | void;
  type?: 'text' | 'number' | 'date';
  placeholder?: string;
  className?: string;
}

export const InlineEditCell: React.FC<InlineEditCellProps> = ({ 
  value, 
  onSave, 
  type = 'text',
  placeholder = 'Vacío',
  className = ''
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [tempValue, setTempValue] = useState(String(value ?? ''));
  const [isSavingLocal, setIsSavingLocal] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync temp value if external value changes while not editing
  useEffect(() => {
    if (!isEditing) {
      setTempValue(String(value ?? ''));
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleCommit = async () => {
    const trimmed = tempValue.trim();
    if (trimmed === String(value ?? '').trim()) {
      setIsEditing(false);
      return;
    }

    try {
      setIsSavingLocal(true);
      await onSave(tempValue);
    } catch (err) {
      console.error('Error saving inline cell:', err);
    } finally {
      setIsSavingLocal(false);
      setIsEditing(false);
    }
  };

  const handleCancel = () => {
    setTempValue(String(value ?? ''));
    setIsEditing(false);
  };

  if (!isEditing) {
    const displayVal = String(value ?? '').trim();
    return (
      <div 
        onClick={(e) => {
          e.stopPropagation();
          setIsEditing(true);
        }}
        className={`group/inline-cell relative flex items-center justify-between gap-1 w-full min-h-[26px] px-2 py-1 rounded cursor-pointer transition-all border border-dashed border-blue-300/60 dark:border-blue-700/60 bg-blue-50/30 dark:bg-blue-950/20 hover:bg-blue-100/60 dark:hover:bg-blue-900/40 hover:border-blue-400 dark:hover:border-blue-500 ${className}`}
        title="Clic para editar este dato en celda"
      >
        <span className={`truncate text-xs ${!displayVal ? 'text-slate-400 dark:text-slate-500 italic font-normal' : 'font-medium text-slate-800 dark:text-slate-100'}`}>
          {displayVal || placeholder}
        </span>
        <Pencil className="w-3 h-3 text-blue-500 opacity-0 group-hover/inline-cell:opacity-100 transition-opacity shrink-0" />
      </div>
    );
  }

  return (
    <div 
      className="flex items-center gap-1 w-full min-w-[120px] max-w-full"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        type={type}
        value={tempValue}
        disabled={isSavingLocal}
        onChange={(e) => setTempValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleCommit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            handleCancel();
          } else if (e.key === 'Tab') {
            handleCommit();
          }
        }}
        onBlur={() => {
          // Auto-save on blur if changed
          handleCommit();
        }}
        className="w-full px-2 py-1 rounded bg-white dark:bg-slate-900 border-2 border-blue-500 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-400/50 shadow-xs"
      />
      {isSavingLocal ? (
        <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
      ) : (
        <>
          <button 
            type="button"
            onMouseDown={(e) => {
              // use onMouseDown to fire before input onBlur
              e.preventDefault();
              handleCommit();
            }}
            className="p-1 rounded bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/90 transition-colors shrink-0 cursor-pointer"
            title="Guardar cambio (Enter)"
            aria-label="Guardar"
          >
            <Check size={13} />
          </button>
          <button 
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleCancel();
            }}
            className="p-1 rounded bg-red-50 dark:bg-red-950/80 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/90 transition-colors shrink-0 cursor-pointer"
            title="Cancelar (Esc)"
            aria-label="Cancelar"
          >
            <X size={13} />
          </button>
        </>
      )}
    </div>
  );
};
