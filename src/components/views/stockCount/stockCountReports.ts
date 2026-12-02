import { StockCountReconciliationItem, StockCountSession } from '../../../types';
import { ReconciliationMetrics } from '../../../utils/countAggregation';
import { formatLocaleNumber } from '../../../utils/pureCalculations';

/**
 * Pure report text generators extracted from StockCountTerminal so the main
 * component focuses on orchestration without embedding multi-line formatting templates.
 */
export function buildReconciliationSummaryText(
  currentSession: StockCountSession | null,
  reconciliation: StockCountReconciliationItem[],
  metrics: ReconciliationMetrics
): string {
  if (!currentSession) return '';
  const dateStr = new Date().toLocaleDateString('es-CL');
  const timeStr = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  const coveragePct = metrics.totalTeorico > 0
    ? Math.round((metrics.cuadrados / Math.max(1, reconciliation.length)) * 100)
    : 100;

  let text = `📋 *RESUMEN DE CUADRATURA DE INVENTARIO*\n`;
  text += `━━━━━━━━━━━━━━━━━━━━\n`;
  text += `🏷️ *Sesión:* ${currentSession.nombre}\n`;
  text += `📍 *Ubicación:* ${currentSession.ubicacion || 'General / Sala'}\n`;
  text += `📅 *Fecha:* ${dateStr} ${timeStr}\n`;
  text += `⚙️ *Modalidad:* ${currentSession.modo === 'BLIND' ? 'Conteo a Ciegas' : 'Contra Documento'}\n\n`;

  text += `📊 *MÉTRICAS CLAVE*\n`;
  text += `• Total Físico: ${formatLocaleNumber(metrics.totalContado)} unids\n`;
  text += `• Total Teórico: ${formatLocaleNumber(metrics.totalTeorico)} unids\n`;
  text += `• Dif. Neta: ${metrics.diferenciaNeta > 0 ? '+' : ''}${formatLocaleNumber(metrics.diferenciaNeta)} unids\n`;
  text += `• Exactitud (SKUs Cuadrados): ${metrics.cuadrados} (${coveragePct}%)\n`;
  text += `• SKUs con Faltante: ${metrics.faltantes}\n`;
  text += `• SKUs con Sobrante: ${metrics.sobrantes}\n`;
  if (metrics.noCatalogados > 0) {
    text += `• SKUs No Catalogados: ${metrics.noCatalogados}\n`;
  }

  const discrepantItems = reconciliation.filter(r => r.diferencia !== 0);
  if (discrepantItems.length > 0) {
    text += `\n⚠️ *PRINCIPALES DIFERENCIAS (${discrepantItems.length} ítems)*\n`;
    discrepantItems.slice(0, 15).forEach((item, idx) => {
      const sign = item.diferencia > 0 ? '+' : '';
      const mmYyyy = item.mm && item.yyyy ? ` [${item.mm}/${item.yyyy}]` : '';
      text += `${idx + 1}. *SKU ${item.sku}*${mmYyyy}: ${item.descripcion.slice(0, 30)}... | Físico: ${item.contado} vs Teo: ${item.teorico} (*${sign}${item.diferencia}*)\n`;
    });
    if (discrepantItems.length > 15) {
      text += `...y ${discrepantItems.length - 15} ítems más con diferencias.\n`;
    }
  }

  text += `\n_Generado automáticamente desde Gestor de Vencimientos e Incidencias_`;
  return text;
}

export function buildDiscrepanciesReportText(
  currentSession: StockCountSession | null,
  discrepancies: StockCountReconciliationItem[]
): string {
  let report = `ACTA DE DIFERENCIAS DE INVENTARIO - ${(currentSession?.nombre || 'SESION').toUpperCase()}\n`;
  report += `Fecha: ${new Date().toLocaleDateString('es-CL')} | Total Ítems con Diferencia: ${discrepancies.length}\n`;
  report += `--------------------------------------------------------------------------------\n`;
  report += `SKU\tDESCRIPCION\tMES_ANO\tTEORICO\tFISICO\tDIFERENCIA\tTIPO_INCIDENCIA\n`;

  discrepancies.forEach(d => {
    const mesAno = d.mm && d.yyyy ? `${d.mm}/${d.yyyy}` : '';
    const tipo = d.diferencia < 0 ? 'FALTANTE_STOCK' : 'SOBRANTE_STOCK';
    report += `${d.sku}\t${d.descripcion}\t${mesAno}\t${d.teorico}\t${d.contado}\t${d.diferencia}\t${tipo}\n`;
  });

  return report;
}
