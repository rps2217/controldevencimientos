import type { OfflineMutation, AuditLogEntry } from '../db/indexedDbService';
import { isFailedMutation } from './offlineQueueUtils';

/** Lógica pura del modal de conciliación/sincronización/auditoría. */
export type QueueFilter = 'all' | 'conflicts' | 'pending';
export type AuditStatusFilter = 'all' | 'pending' | 'synced' | 'failed' | 'discard';

/** Cola de mutaciones según el filtro: todas, conflictos o pendientes sanas. */
export function filterMutationQueue(queue: OfflineMutation[], filter: QueueFilter): OfflineMutation[] {
  if (filter === 'conflicts') return queue.filter(isFailedMutation);
  if (filter === 'pending') return queue.filter((m) => !isFailedMutation(m));
  return queue;
}

/** Auditoría por estado/acción y búsqueda libre (descripción, hoja, clave o error). */
export function filterAuditLog(
  entries: AuditLogEntry[],
  statusFilter: AuditStatusFilter,
  searchTerm: string
): AuditLogEntry[] {
  const hasSearch = searchTerm.trim() !== '';
  const q = searchTerm.toLowerCase();
  return entries.filter((entry) => {
    if (statusFilter !== 'all') {
      if (statusFilter === 'discard' && entry.action !== 'discard') return false;
      if (statusFilter !== 'discard' && entry.status !== statusFilter) return false;
    }
    if (!hasSearch) return true;
    return (
      entry.description.toLowerCase().includes(q) ||
      entry.sheetTitle.toLowerCase().includes(q) ||
      Boolean(entry.entityKey && entry.entityKey.toLowerCase().includes(q)) ||
      Boolean(entry.errorMessage && entry.errorMessage.toLowerCase().includes(q))
    );
  });
}

/** Payload legible que se copia al portapapeles desde una mutación de la cola. */
export function buildMutationCopyPayload(item: OfflineMutation): Record<string, unknown> {
  return {
    id: item.id,
    tipoOperacion: item.type,
    hoja: item.sheetTitle,
    identificadorClave: item.entityKey || item.keyValue,
    filaIndice: item.rowIndex,
    creadoEl: new Date(item.createdAt).toISOString(),
    reintentos: item.attempts,
    ultimoError: item.lastError,
    datosRegistro: item.values,
  };
}
