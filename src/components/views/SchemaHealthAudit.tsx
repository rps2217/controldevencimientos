import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Wand2, Download, Upload, Activity } from 'lucide-react';
import { SheetConfig, SpreadsheetMetadata, ColumnSchema, SheetRecord, InventoryItem } from '../../types';
import { validateFormulaDetailed, normalizeToken } from '../../utils/appSheetFormulaEngine';
import { validatePharmacyDataHealth } from '../../utils/pharmacyDataHealth';
import { PolicySimulatorPanel } from './PolicySimulatorPanel';

interface SchemaHealthAuditProps {
  sheetConfig: SheetConfig;
  metadata: SpreadsheetMetadata | null;
  saveConfig: (newConfig: SheetConfig) => void;
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  products?: SheetRecord[];
  policies?: SheetRecord[];
  sampleItems?: InventoryItem[];
}

export interface HealthIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  sheetName: string;
  message: string;
  autoFix?: () => void;
  autoFixLabel?: string;
}

export const SchemaHealthAudit: React.FC<SchemaHealthAuditProps> = ({
  sheetConfig,
  metadata,
  saveConfig,
  showToast,
  products = [],
  policies = [],
  sampleItems = []
}) => {
  // Analyze current schema health
  const { score, issues, checkedSheetsCount } = useMemo(() => {
    // Collect unique valid sheet names from metadata and sheetConfig.schema
    const nameSet = new Set<string>();
    if (metadata?.sheets) {
      metadata.sheets.forEach(s => {
        const title = s.properties?.title || s.title;
        if (title && typeof title === 'string') nameSet.add(title);
      });
    }
    if (sheetConfig.schema) {
      Object.keys(sheetConfig.schema).forEach(k => {
        if (k && typeof k === 'string') nameSet.add(k);
      });
    }

    const sheetNames = Array.from(nameSet);
    const issuesList: HealthIssue[] = [];
    let passedChecks = 0;
    let totalChecks = 0;

    sheetNames.forEach((sheetName, index) => {
      const schemaMap = sheetConfig.schema?.[sheetName] || {};
      const columns = Object.keys(schemaMap);

      totalChecks += 3;

      // 1. Primary Key check
      const keyCols = Object.entries(schemaMap).filter(([_, col]) => col.isKey).map(([name]) => name);
      if (keyCols.length === 0) {
        // Auto fix candidate: find SKU, ID, or first column
        const candidateKey = columns.find(c => /sku|id|codigo|folio|cu_vc/i.test(c)) || columns[0];
        issuesList.push({
          id: `no-key-${sheetName}-${index}`,
          severity: 'warning',
          sheetName,
          message: `La tabla "${sheetName}" no tiene definida una Clave Primaria (ID Key).`,
          autoFixLabel: candidateKey ? `Fijar "${candidateKey}" como Clave` : undefined,
          autoFix: candidateKey ? () => {
            const updatedSchema = { ...(sheetConfig.schema || {}) };
            const currentSheetSchema = { ...(updatedSchema[sheetName] || {}) };
            
            // Clear keys
            Object.keys(currentSheetSchema).forEach(k => {
              currentSheetSchema[k] = { ...currentSheetSchema[k], isKey: k === candidateKey };
            });

            updatedSchema[sheetName] = currentSheetSchema;
            saveConfig({ ...sheetConfig, schema: updatedSchema });
            showToast?.(`Clave primaria fijada en "${candidateKey}" para ${sheetName}`, 'success');
          } : undefined
        });
      } else if (keyCols.length > 1) {
        issuesList.push({
          id: `multi-key-${sheetName}-${index}`,
          severity: 'info',
          sheetName,
          message: `La tabla "${sheetName}" tiene ${keyCols.length} claves primarias marcadas (${keyCols.join(', ')}). Recomendamos una sola clave o clave compuesta única.`,
          autoFixLabel: `Dejar solo "${keyCols[0]}"`,
          autoFix: () => {
            const updatedSchema = { ...(sheetConfig.schema || {}) };
            const currentSheetSchema = { ...(updatedSchema[sheetName] || {}) };
            Object.keys(currentSheetSchema).forEach(k => {
              currentSheetSchema[k] = { ...currentSheetSchema[k], isKey: k === keyCols[0] };
            });
            updatedSchema[sheetName] = currentSheetSchema;
            saveConfig({ ...sheetConfig, schema: updatedSchema });
            showToast?.(`Clave única fijada en "${keyCols[0]}"`, 'success');
          }
        });
        passedChecks++;
      } else {
        passedChecks++;
      }

      // 2. Column Types Check (check if everything is default text)
      const nonTextTypes = Object.values(schemaMap).filter(col => col.type && col.type !== 'text');
      if (columns.length > 0 && nonTextTypes.length === 0) {
        issuesList.push({
          id: `all-text-${sheetName}-${index}`,
          severity: 'info',
          sheetName,
          message: `Todas las columnas de "${sheetName}" están con tipo genérico "text". Puedes precisar fechas, números o relaciones.`,
          autoFixLabel: 'Auto-detectar Tipos',
          autoFix: () => {
            const updatedSchema = { ...(sheetConfig.schema || {}) };
            const currentSheetSchema = { ...(updatedSchema[sheetName] || {}) };

            Object.keys(currentSheetSchema).forEach(col => {
              const lower = col.toLowerCase();
              let inferredType: ColumnSchema['type'] = 'text';
              if (/fecha|date|vto|venc|retiro/i.test(lower)) inferredType = 'date';
              else if (/cantidad|cant|monto|precio|stock|total|dias|unidades/i.test(lower)) inferredType = 'number';
              else if (/sku|codigo|ean|barcode/i.test(lower)) inferredType = 'text';

              currentSheetSchema[col] = { ...currentSheetSchema[col], type: inferredType };
            });

            updatedSchema[sheetName] = currentSheetSchema;
            saveConfig({ ...sheetConfig, schema: updatedSchema });
            showToast?.(`Tipos de datos inferidos para la tabla ${sheetName}`, 'success');
          }
        });
      } else {
        passedChecks++;
      }

      // 3. Virtual Columns & Formulas Check
      const virtualCols = Object.entries(schemaMap).filter(([_, col]) => col.isVirtual || col.type === 'calculated');
      
      // Map for circular dependency check: colName -> referencedCols[]
      const formulaRefs: Record<string, string[]> = {};

      virtualCols.forEach(([colName, col]) => {
        totalChecks++;
        const rawFormula = col.formula?.trim() || '';

        if (!rawFormula) {
          issuesList.push({
            id: `empty-formula-${sheetName}-${colName}`,
            severity: 'warning',
            sheetName,
            message: `La columna virtual "${colName}" en "${sheetName}" no tiene una fórmula AppSheet definida.`,
          });
        } else {
          // Perform deep syntax and reference validation
          const valResult = validateFormulaDetailed(rawFormula, columns);
          
          // Record references for circular check
          formulaRefs[colName] = valResult.referencedColumns.map(r => r.name);

          if (!valResult.isValid) {
            issuesList.push({
              id: `syntax-error-${sheetName}-${colName}`,
              severity: 'critical',
              sheetName,
              message: `Error de sintaxis en columna "${colName}": ${valResult.message}`,
            });
          } else {
            // Check missing columns in current sheet
            const missing = valResult.referencedColumns.filter(r => !r.exists && !r.isSpecial && !r.name.includes('.'));
            if (missing.length > 0) {
              issuesList.push({
                id: `missing-col-ref-${sheetName}-${colName}`,
                severity: 'warning',
                sheetName,
                message: `La fórmula de "${colName}" referencia columnas no encontradas en "${sheetName}": ${missing.map(m => `[${m.name}]`).join(', ')}.`,
              });
            } else {
              passedChecks++;
            }
          }
        }
      });

      // 3b. Circular Dependency Check across virtual columns
      Object.entries(formulaRefs).forEach(([colA, refsA]) => {
        refsA.forEach(refCol => {
          const normRef = normalizeToken(refCol);
          // If refCol is another virtual column that references colA
          const matchingColB = Object.keys(formulaRefs).find(b => normalizeToken(b) === normRef && b !== colA);
          if (matchingColB) {
            const refsB = formulaRefs[matchingColB] || [];
            const normColA = normalizeToken(colA);
            if (refsB.some(r => normalizeToken(r) === normColA)) {
              issuesList.push({
                id: `circular-ref-${sheetName}-${colA}-${matchingColB}`,
                severity: 'critical',
                sheetName,
                message: `Referencia circular detectada entre columnas virtuales: "${colA}" y "${matchingColB}".`,
              });
            }
          }
        });
      });

      // 4. Relational Ref Integrity Check
      const refCols = Object.entries(schemaMap).filter(([_, col]) => col.type === 'ref');
      refCols.forEach(([colName, col]) => {
        totalChecks++;
        const targetTable = col.refTable?.trim();
        if (!targetTable) {
          issuesList.push({
            id: `missing-ref-table-${sheetName}-${colName}`,
            severity: 'warning',
            sheetName,
            message: `La columna Ref "${colName}" en "${sheetName}" no tiene especificada la tabla relacionada.`,
          });
        } else if (!sheetNames.includes(targetTable)) {
          issuesList.push({
            id: `broken-ref-${sheetName}-${colName}`,
            severity: 'warning',
            sheetName,
            message: `La columna "${colName}" apunta a una tabla referenciada inexistente ("${targetTable}").`,
          });
        } else {
          // Check if target table has a primary key
          const targetSchema = sheetConfig.schema?.[targetTable] || {};
          const targetHasKey = Object.values(targetSchema).some(c => c.isKey);
          if (!targetHasKey && Object.keys(targetSchema).length > 0) {
            issuesList.push({
              id: `ref-target-no-key-${sheetName}-${colName}`,
              severity: 'info',
              sheetName,
              message: `La tabla destino "${targetTable}" de la relación Ref en "${colName}" no tiene una clave primaria definida.`,
            });
          }
          passedChecks++;
        }
      });
    });

    const calculatedScore = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 100;

    return {
      score: calculatedScore,
      issues: issuesList,
      checkedSheetsCount: sheetNames.length
    };
  }, [sheetConfig, metadata, saveConfig, showToast]);

  const pharmacyHealth = useMemo(() => {
    if (products.length === 0 && policies.length === 0 && sampleItems.length === 0) {
      return null;
    }
    const inferredHeaders = sampleItems.length > 0
      ? Object.keys(sampleItems[0]).filter(k => !k.startsWith('_'))
      : [];
    return validatePharmacyDataHealth({
      products,
      policies,
      items: sampleItems,
      headers: inferredHeaders,
      customAliases: sheetConfig.customAliases
    });
  }, [products, policies, sampleItems, sheetConfig.customAliases]);

  // Export Schema JSON Backup
  const handleExportSchemaJson = () => {
    const blob = new Blob([JSON.stringify(sheetConfig, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esquema_relacional_config_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast?.('Esquema relacional exportado correctamente en formato JSON', 'success');
  };

  // Import Schema JSON Backup
  const handleImportSchemaJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed && typeof parsed === 'object') {
          saveConfig(parsed);
          showToast?.('Esquema relacional importado y aplicado con éxito', 'success');
        } else {
          showToast?.('El archivo JSON no contiene un esquema válido', 'error');
        }
      } catch {
        showToast?.('Error al leer el archivo JSON de esquema', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 sm:p-5 mb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl text-white shadow-xs ${
            score >= 90 ? 'bg-emerald-600' : score >= 70 ? 'bg-amber-500' : 'bg-rose-600'
          }`}>
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Auditoría de Salud del Esquema
              </h4>
              <span className={`px-2 py-0.5 rounded-full text-xs font-black ${
                score >= 90 
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' 
                  : score >= 70 
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' 
                  : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
              }`}>
                {score}% Saludable
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Análisis automático sobre {checkedSheetsCount} tabla(s) del modelo de datos.
            </p>
          </div>
        </div>

        {/* Quick Schema Export & Import Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportSchemaJson}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
            title="Exportar archivo JSON con toda la estructura relacional"
          >
            <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Exportar JSON</span>
          </button>

          <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Cargar JSON</span>
            <input
              type="file"
              accept=".json"
              onChange={handleImportSchemaJson}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Issues List & Quick Auto-Fix Actions */}
      {issues.length > 0 ? (
        <div className="pt-3.5 flex flex-col gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
            Recomendaciones de Estructura ({issues.length})
          </span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {issues.map(issue => (
              <div
                key={issue.id}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 flex items-start justify-between gap-2 shadow-2xs"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${
                    issue.severity === 'critical' ? 'text-rose-500' : issue.severity === 'warning' ? 'text-amber-500' : 'text-blue-500'
                  }`} />
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">
                      {issue.sheetName}
                    </span>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                      {issue.message}
                    </p>
                  </div>
                </div>

                {issue.autoFix && (
                  <button
                    type="button"
                    onClick={issue.autoFix}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950 hover:bg-blue-100 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900 text-[11px] font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1"
                  >
                    <Wand2 className="w-3 h-3 text-blue-600" />
                    <span>{issue.autoFixLabel || 'Solucionar'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="pt-3 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-4 h-4" />
          <span>¡Excelente! Tu estructura de datos relacional no presenta observaciones críticas.</span>
        </div>
      )}

      {/* Pharmacy Cross-Table Data Integrity Audit */}
      {pharmacyHealth && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Integridad de Datos de Farmacia
              </h5>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cruce automático entre Proveedores, Políticas de Canje, Catálogo Maestro y Vencimientos.
              </p>
            </div>
            <span className={`px-2 py-0.5 rounded-full text-xs font-black ${
              pharmacyHealth.healthScore >= 90
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                : pharmacyHealth.healthScore >= 70
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                  : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
            }`}>
              {pharmacyHealth.healthScore}% Integridad
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Proveedores</span>
              <span className="font-black text-slate-800 dark:text-slate-100 font-mono text-sm">{pharmacyHealth.stats.totalSuppliers}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">RUT Inválidos</span>
              <span className={`font-black font-mono text-sm ${pharmacyHealth.stats.invalidRutCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {pharmacyHealth.stats.invalidRutCount}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Prov. sin Política</span>
              <span className={`font-black font-mono text-sm ${pharmacyHealth.stats.suppliersWithoutPolicy > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {pharmacyHealth.stats.suppliersWithoutPolicy}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">RUT Duplicados</span>
              <span className={`font-black font-mono text-sm ${pharmacyHealth.stats.duplicatePolicyRuts > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {pharmacyHealth.stats.duplicatePolicyRuts}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">SKUs Huérfanos</span>
              <span className={`font-black font-mono text-sm ${pharmacyHealth.stats.orphanSkuCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {pharmacyHealth.stats.orphanSkuCount}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Ítems sin Política</span>
              <span className={`font-black font-mono text-sm ${pharmacyHealth.stats.itemsWithoutPolicy > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {pharmacyHealth.stats.itemsWithoutPolicy}
              </span>
            </div>
          </div>

          {pharmacyHealth.issues.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {pharmacyHealth.issues.slice(0, 12).map(issue => (
                <div
                  key={issue.id}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 flex items-start gap-2 shadow-2xs"
                >
                  <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${
                    issue.severity === 'critical' ? 'text-rose-500' : issue.severity === 'warning' ? 'text-amber-500' : 'text-blue-500'
                  }`} />
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">
                      {issue.table}
                    </span>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                      {issue.message}
                    </p>
                  </div>
                </div>
              ))}
              {pharmacyHealth.issues.length > 12 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 md:col-span-2">
                  Mostrando 12 de {pharmacyHealth.issues.length} observaciones de integridad de datos.
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>Sin inconsistencias detectadas en RUTs, políticas ni referencias de catálogo.</span>
            </div>
          )}

          <PolicySimulatorPanel
            products={products}
            policies={policies}
            sampleItems={sampleItems}
            customAliases={sheetConfig.customAliases}
          />
        </div>
      )}
    </div>
  );
};
