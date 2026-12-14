import { StockCountSession, StockCountEntry, InventoryCampaign } from '../types';
import { STORAGE_KEYS } from './appStorage';

/**
 * Copia una entidad descartando las claves con valor `undefined`.
 *
 * La fusión multi-dispositivo aplica `{...remoto, ...local}`. Una clave presente en el
 * local con valor `undefined` (p. ej. `skuScope: config.skuScope` al crear una sesión
 * normal, sin alcance) pisaría el valor que la nube sí tiene, y el operario perdería el
 * alcance de su conteo al sincronizar. Descartar los `undefined` del lado local deja
 * ganar al remoto solo en esos campos: cuando el local trae valor, sigue prefiriéndose.
 */
/** Identificador estable de esta terminal, persistido en localStorage. */
function getOrCreateDeviceId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
    if (stored) return stored;
    const id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? `Terminal-${crypto.randomUUID().slice(0, 8)}`
      : `Terminal-${Date.now().toString(36)}`;
    localStorage.setItem(STORAGE_KEYS.DEVICE_ID, id);
    return id;
  } catch {
    return 'Terminal-Local';
  }
}

const sinIndefinidos = <T extends object>(obj: T): T =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;

/**
 * Motor de Fusión y Consolidación Multi-dispositivo (Merge Engine)
 * Fusiona sin pérdida de datos las campañas y sesiones de conteo locales con las remotas de Google Sheets
 */
export function mergeCampaignsAndSessions(
  localData: { campaigns: InventoryCampaign[]; sessions: StockCountSession[]; activeCampaignId?: string | null; deletedSessionIds?: string[] },
  remoteData: { campaigns?: InventoryCampaign[]; sessions?: StockCountSession[]; activeCampaignId?: string | null; deletedSessionIds?: string[] } | null
): {
  mergedCampaigns: InventoryCampaign[];
  mergedSessions: StockCountSession[];
  activeCampaignId: string | null;
  newRemoteSessionsCount: number;
  deletedSessionIds: string[];
} {
  const localSessions = localData.sessions || [];
  const remoteSessions = (remoteData && Array.isArray(remoteData.sessions)) ? remoteData.sessions : [];
  
  // Combine deleted session IDs from both local and remote data to ensure propagate deletions
  const deletedSet = new Set<string>();
  if (Array.isArray(localData.deletedSessionIds)) {
    localData.deletedSessionIds.forEach(id => { if (id) deletedSet.add(id); });
  }
  if (remoteData && Array.isArray(remoteData.deletedSessionIds)) {
    remoteData.deletedSessionIds.forEach(id => { if (id) deletedSet.add(id); });
  }

  // Also collect any sessions explicitly marked as deleted in either source
  localSessions.forEach(s => {
    if (s && s.id && s.deleted) deletedSet.add(s.id);
  });
  remoteSessions.forEach(s => {
    if (s && s.id && s.deleted) deletedSet.add(s.id);
  });

  // 1. Mapa de sesiones unificadas por ID
  const sessionMap = new Map<string, StockCountSession>();
  
  // Registrar sesiones remotas primero, omitiendo completamente las eliminadas físicamente
  for (const rSess of remoteSessions) {
    if (rSess && rSess.id && !deletedSet.has(rSess.id)) {
      sessionMap.set(rSess.id, { ...rSess, sincronizadoNube: true });
    }
  }

  let newRemoteSessionsCount = 0;
  const localSessionIds = new Set(localSessions.map(s => s.id));
  for (const rSess of remoteSessions) {
    if (rSess && rSess.id && !localSessionIds.has(rSess.id) && !deletedSet.has(rSess.id)) {
      newRemoteSessionsCount++;
    }
  }

  // Fusionar sesiones locales, omitiendo completamente las eliminadas físicamente
  for (const lSess of localSessions) {
    if (!lSess || !lSess.id) continue;
    if (deletedSet.has(lSess.id)) {
      continue; // Skip physical deletion
    }
    const remote = sessionMap.get(lSess.id);
    if (!remote) {
      // Sesión creada localmente que aún no existe en la nube
      sessionMap.set(lSess.id, lSess);
    } else {
      // Existe en ambos: resolver conflicto según timestamps (lastUpdated)
      const entryIdSet = new Set<string>();
      const combinedConteos: StockCountEntry[] = [];
      
      const addEntry = (entry: StockCountEntry) => {
        const uniqueKey = entry.id || `${entry.sku}_${entry.timestamp}_${entry.cantidad}_${entry.cu_vc || ''}`;
        if (!entryIdSet.has(uniqueKey)) {
          entryIdSet.add(uniqueKey);
          combinedConteos.push(entry);
        }
      };

      (remote.conteos || []).forEach(addEntry);
      (lSess.conteos || []).forEach(addEntry);

      const estado = (lSess.estado === 'COMPLETED' || remote.estado === 'COMPLETED') ? 'COMPLETED' : 'IN_PROGRESS';
      
      sessionMap.set(lSess.id, {
        ...remote,
        ...sinIndefinidos(lSess),
        estado,
        conteos: combinedConteos,
        lastUpdated: new Date().toISOString(),
        deviceId: lSess.deviceId || remote.deviceId || getOrCreateDeviceId(),
        sincronizadoNube: true
      });
    }
  }

  const mergedSessions = Array.from(sessionMap.values()).sort((a, b) => 
    new Date(b.fechaInicio || 0).getTime() - new Date(a.fechaInicio || 0).getTime()
  );

  const finalDeletedSessionIds = Array.from(deletedSet);

  // 2. Fusionar Campañas
  const localCampaigns = localData.campaigns || [];
  const remoteCampaigns = (remoteData && Array.isArray(remoteData.campaigns)) ? remoteData.campaigns : [];
  const campaignMap = new Map<string, InventoryCampaign>();

  for (const rCamp of remoteCampaigns) {
    if (rCamp && rCamp.id) {
      campaignMap.set(rCamp.id, rCamp);
    }
  }

  for (const lCamp of localCampaigns) {
    if (!lCamp || !lCamp.id) continue;
    const remote = campaignMap.get(lCamp.id);
    if (!remote) {
      campaignMap.set(lCamp.id, lCamp);
    } else {
      // Unión de sessionIds
      const allSessionIds = Array.from(new Set([...(remote.sessionIds || []), ...(lCamp.sessionIds || [])]));
      
      // Auto-vincular todas las sesiones existentes para asegurar consolidación total
      mergedSessions.forEach(s => {
        if (!allSessionIds.includes(s.id)) {
          allSessionIds.push(s.id);
        }
      });

      // Unión de validaciones cerradas
      const itemsValidadosCerrados = {
        ...(remote.itemsValidadosCerrados || {}),
        ...(lCamp.itemsValidadosCerrados || {})
      };

      // Unión de ajustes de venta
      const ajustesVentaManual = {
        ...(remote.ajustesVentaManual || {}),
        ...(lCamp.ajustesVentaManual || {})
      };

      // Snapshot con más datos
      const remoteSnapCount = Object.keys(remote.snapshotTeoricoActual || {}).length;
      const localSnapCount = Object.keys(lCamp.snapshotTeoricoActual || {}).length;
      const snapshotTeoricoActual = localSnapCount >= remoteSnapCount ? lCamp.snapshotTeoricoActual : remote.snapshotTeoricoActual;

      // Preservar historial de snapshots (Foto ERP) del que tenga datos reales
      const historialSnapshots = (remote.historialSnapshots && remote.historialSnapshots.length >= (lCamp.historialSnapshots?.length || 0))
        ? remote.historialSnapshots
        : (lCamp.historialSnapshots || []);

      // Preservar snapshotInicialBase y movimientosErpDetectados
      const localInitCount = Object.keys(lCamp.snapshotInicialBase || {}).length;
      const remoteInitCount = Object.keys(remote.snapshotInicialBase || {}).length;
      const snapshotInicialBase = localInitCount >= remoteInitCount
        ? (localInitCount > 0 ? lCamp.snapshotInicialBase : undefined)
        : remote.snapshotInicialBase;

      const movimientosErpDetectados = (remote.movimientosErpDetectados || lCamp.movimientosErpDetectados)
        ? { ...(remote.movimientosErpDetectados || {}), ...(lCamp.movimientosErpDetectados || {}) }
        : undefined;

      // Preservar nombre y local si el local era el genérico por defecto
      const nombre = (remote.nombre && remote.nombre !== 'Inventario General Farmacia')
        ? remote.nombre
        : (lCamp.nombre || remote.nombre || 'Inventario General Farmacia');

      const local = remote.local || lCamp.local;

      campaignMap.set(lCamp.id, {
        ...remote,
        ...sinIndefinidos(lCamp),
        nombre,
        local,
        sessionIds: allSessionIds,
        itemsValidadosCerrados,
        ajustesVentaManual,
        snapshotTeoricoActual,
        snapshotInicialBase,
        movimientosErpDetectados,
        historialSnapshots,
        fechaActualizacion: new Date().toISOString()
      });
    }
  }

  // Si no hay campañas pero hay sesiones, crear una campaña contenedor por defecto
  let mergedCampaigns = Array.from(campaignMap.values());

  // Limpiar campañas placeholders vacías si ya existen campañas reales con snapshots o sesiones
  const hasRealCampaigns = mergedCampaigns.some(c => !c.id.startsWith('camp_auto_') || Object.keys(c.snapshotTeoricoActual || {}).length > 0);
  if (hasRealCampaigns) {
    mergedCampaigns = mergedCampaigns.filter(c => 
      !c.id.startsWith('camp_auto_') || 
      Object.keys(c.snapshotTeoricoActual || {}).length > 0 || 
      (c.sessionIds && c.sessionIds.length > 0)
    );
  }

  if (mergedCampaigns.length === 0 && mergedSessions.length > 0) {
    const defaultCamp: InventoryCampaign = {
      id: `camp_auto_${Date.now()}`,
      nombre: 'Inventario General Farmacia',
      local: 'LOCAL PRINCIPAL',
      fechaInicio: new Date().toISOString(),
      fechaActualizacion: new Date().toISOString(),
      estado: 'ACTIVA',
      snapshotTeoricoActual: {},
      historialSnapshots: [],
      sessionIds: mergedSessions.map(s => s.id),
      itemsValidadosCerrados: {},
      ajustesVentaManual: {}
    };
    mergedCampaigns = [defaultCamp];
  }

  // Selección inteligente de la campaña activa para sincronización multidispositivo:
  // Si la oficina cargó una foto ERP en la nube, el dispositivo móvil debe adoptar automáticamente
  // la campaña con el snapshot teórico en lugar de quedarse anclado a una campaña local vacía.
  const campWithSnapshots = mergedCampaigns.find(c => Object.keys(c.snapshotTeoricoActual || {}).length > 0);
  
  let activeCampaignId = localData.activeCampaignId || remoteData?.activeCampaignId || (mergedCampaigns[0]?.id || null);
  const currentActive = mergedCampaigns.find(c => c.id === activeCampaignId);
  const currentHasData = currentActive && Object.keys(currentActive.snapshotTeoricoActual || {}).length > 0;

  if (!currentHasData && campWithSnapshots) {
    activeCampaignId = campWithSnapshots.id;
  } else if (remoteData?.activeCampaignId && !currentHasData) {
    activeCampaignId = remoteData.activeCampaignId;
  }

  return {
    mergedCampaigns,
    mergedSessions,
    activeCampaignId,
    newRemoteSessionsCount,
    deletedSessionIds: finalDeletedSessionIds
  };
}
