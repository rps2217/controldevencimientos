/**
 * Autocompletado del formulario de ítem: combina de-referenciación del catálogo,
 * política de retiro, fechas derivadas (FECHA_VC, FECHA_RETIRO) y CU_VC.
 */
import { findColumnBySemantic } from './columnAliases';
import { parseAnyDate, getEndOfMonthDateForYm } from './dateCalculations';
import { extractCuVcFromRow } from './cuVcConsolidator';
import { SheetConfig, SheetRecord } from '../types';
import { applyTableSchemaFormulas } from './appSheetFormulaEngine';
import { findTableSchema } from './virtualColumnsEvaluator';
import { resolveItemPolicyAndRetiro } from './policyResolver';
import { findMasterProduct, dereferenceMasterProduct } from './masterCatalogResolver';

/**
 * Automatically calculates and auto-completes dependent fields for manual product entries:
 * - POLITICA (from master catalog or policy defaults)
 * - PM (Product Manager / Responsable from master catalog)
 * - DIAS_RETIRO_VC (Lead time days from master catalog or policies table)
 * - FECHA_RETIRO (Calculated as FECHA_VC - DIAS_RETIRO_VC days)
 * - FECHA_VC (Calculated from MM & YYYY last day of month)
 * - CU_VC (Unique Expiry Code = SKU + YYYY + MM)
 */
export function autoCalculateItemFormData(
  currentForm: Record<string, string>,
  headers: string[],
  products: SheetRecord[] = [],
  policies: SheetRecord[] = [],
  sheetConfig?: SheetConfig,
  targetSheetTitle?: string
): Record<string, string> {
  const newForm = { ...currentForm };
  if (!headers || headers.length === 0) return newForm;

  const customAliases = sheetConfig?.customAliases;

  // Locate target table schema using SSOT
  const activeTableSchema = sheetConfig ? findTableSchema(targetSheetTitle, sheetConfig) : undefined;

  // Identify columns that have explicit AppSheet formulas in the target table schema
  const columnsWithFormulas = new Set<string>();
  if (activeTableSchema) {
    Object.entries(activeTableSchema).forEach(([colName, colSchema]) => {
      if (colSchema?.formula && colSchema.formula.trim()) {
        columnsWithFormulas.add(colName);
      }
    });
  } else if (sheetConfig?.schema) {
    for (const [_, colSchemas] of Object.entries(sheetConfig.schema)) {
      if (!colSchemas) continue;
      Object.entries(colSchemas).forEach(([colName, colSchema]) => {
        if (headers.includes(colName) && colSchema?.formula && colSchema.formula.trim()) {
          columnsWithFormulas.add(colName);
        }
      });
    }
  }

  // Identify semantic headers
  const skuCol = findColumnBySemantic(headers, 'sku', customAliases) || 
                 headers.find(h => /sku|código|codigo/i.test(h));
  const policyCol = findColumnBySemantic(headers, 'politica', customAliases) || 
                    headers.find(h => /política|politica|regla/i.test(h));
  const pmCol = findColumnBySemantic(headers, 'pm', customAliases) || 
                headers.find(h => /pm|product_manager|responsable|comprador|gestor|jefe_producto/i.test(h));
  const diasRetiroCol = findColumnBySemantic(headers, 'dias_retiro', customAliases) || 
                        findColumnBySemantic(headers, 'dias_anticipacion', customAliases) || 
                        headers.find(h => /dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i.test(h));
  const cuVcCol = findColumnBySemantic(headers, 'id', customAliases) || 
                  headers.find(h => /^cu(_|\s)?(vc|calculado)?$/i.test(h.trim()) || /^id_vc$/i.test(h.trim()) || /^codigo_unico$/i.test(h.trim()));

  const mmCol = findColumnBySemantic(headers, 'mes', customAliases) || 
                headers.find(h => /^(mes|mm)$/i.test(h.trim()));
  const yyyyCol = findColumnBySemantic(headers, 'anio', customAliases) || 
                  headers.find(h => /^(a[nñ]o|yyyy|year)$/i.test(h.trim()));
  const fechaVcCol = findColumnBySemantic(headers, 'fecha_vc', customAliases) || 
                     headers.find(h => /vencimiento|caducidad|expiración|fecha_vc/i.test(h));
  const fechaRetiroCol = findColumnBySemantic(headers, 'fecha_retiro', customAliases) || 
                         headers.find(h => /retiro|canje_retiro|fecha_canje/i.test(h) && !/dias|d[ií]as|cant/i.test(h));

  // 1. Lookup SKU in master catalog (products) if SKU is typed
  const skuVal = skuCol && newForm[skuCol] ? String(newForm[skuCol]).trim() : '';
  let masterProduct: SheetRecord | null = null;
  if (skuVal && products && products.length > 0) {
    masterProduct = findMasterProduct(skuVal, products, customAliases);
    if (masterProduct) {
      // Auto dereference fields (Description, Provider, Category, etc.) if empty or needed
      const dereferenced = dereferenceMasterProduct(masterProduct, headers, customAliases);
      for (const [k, v] of Object.entries(dereferenced)) {
        if (!columnsWithFormulas.has(k) && v !== undefined && v !== null && String(v).trim() !== '') {
          const isPolicyOrDays = /pol[ií]tica|politica|canje|dias(_|\s)?(retiro|anticipacion|canje|limite)|dias_retiro_vc/i.test(k);
          if (isPolicyOrDays || !newForm[k] || newForm[k].trim() === '') {
            newForm[k] = String(v);
          }
        }
      }
    }
  }

  // 2. MM & YYYY <-> FECHA_VC Sync (skip if FECHA_VC, MM, or YYYY are driven by formula)
  let mVal = mmCol && newForm[mmCol] ? newForm[mmCol].trim() : '';
  let yVal = yyyyCol && newForm[yyyyCol] ? newForm[yyyyCol].trim() : '';
  let fechaVcVal = fechaVcCol && newForm[fechaVcCol] ? newForm[fechaVcCol].trim() : '';

  if (mVal && yVal && !isNaN(Number(mVal)) && !isNaN(Number(yVal))) {
    const mNum = parseInt(mVal, 10);
    const yNum = parseInt(yVal, 10);
    const lastDay = mNum >= 1 && mNum <= 12 && yNum >= 2000 && yNum <= 2100 ? getEndOfMonthDateForYm(yNum, mNum) : null;
    if (lastDay) {
      const calcY = lastDay.getFullYear();
      const calcM = String(lastDay.getMonth() + 1).padStart(2, '0');
      const calcD = String(lastDay.getDate()).padStart(2, '0');
      const computedDateStr = `${calcY}-${calcM}-${calcD}`;
      if (fechaVcCol && !columnsWithFormulas.has(fechaVcCol) && (!newForm[fechaVcCol] || newForm[fechaVcCol] !== computedDateStr)) {
        newForm[fechaVcCol] = computedDateStr;
        fechaVcVal = computedDateStr;
      }
    }
  } else if (fechaVcVal) {
    const parsedDate = parseAnyDate(fechaVcVal);
    if (parsedDate) {
      const extractedY = String(parsedDate.getFullYear());
      const extractedM = String(parsedDate.getMonth() + 1).padStart(2, '0');
      if (yyyyCol && !columnsWithFormulas.has(yyyyCol) && !newForm[yyyyCol]) { newForm[yyyyCol] = extractedY; yVal = extractedY; }
      if (mmCol && !columnsWithFormulas.has(mmCol) && !newForm[mmCol]) { newForm[mmCol] = extractedM; mVal = extractedM; }
    }
  }

  // 3. UNIFIED RESOLUTION of Policy, Withdrawal Days, and Withdrawal Date
  const policyRes = resolveItemPolicyAndRetiro(newForm, headers, products, policies, customAliases);

  // 4. Auto-fill POLITICA (skip if column has explicit formula)
  if (policyCol && !columnsWithFormulas.has(policyCol)) {
    const currentPol = String(newForm[policyCol] || '').trim();
    if (
      !currentPol ||
      currentPol === 'Canje Estándar (30 días)' ||
      currentPol === 'Sin política asignada'
    ) {
      newForm[policyCol] = policyRes.policy;
    }
  }
  newForm._politica = policyRes.policy;

  // 5. Auto-fill PM if empty (skip if column has explicit formula)
  if (pmCol && !columnsWithFormulas.has(pmCol) && (!newForm[pmCol] || newForm[pmCol].trim() === '')) {
    if (masterProduct) {
      const masterPmCol = Object.keys(masterProduct).find(k => /pm|product_manager|responsable|comprador|gestor|jefe/i.test(k));
      if (masterPmCol && masterProduct[masterPmCol]) {
        newForm[pmCol] = String(masterProduct[masterPmCol]).trim();
      }
    }
  }

  // 6. Auto-fill DIAS_RETIRO (skip if column has explicit formula)
  if (diasRetiroCol && !columnsWithFormulas.has(diasRetiroCol)) {
    const currentDaysVal = String(newForm[diasRetiroCol] || '').trim();
    if (
      currentDaysVal === '' || 
      isNaN(parseInt(currentDaysVal, 10)) || 
      currentDaysVal.includes('-') || 
      policyRes.source === 'policy_module' || 
      policyRes.source === 'product_catalog'
    ) {
      newForm[diasRetiroCol] = String(policyRes.diasRetiro);
    }
  }
  newForm._diasRetiro = String(policyRes.diasRetiro);

  // 7. FECHA_RETIRO Calculation (skip if column has explicit formula)
  if (policyRes.fechaRetiroDisplay && policyRes.fechaRetiroDisplay !== '-') {
    headers.forEach(h => {
      if (!columnsWithFormulas.has(h)) {
        if (/fecha(_|\s)?retiro/i.test(h) || /retiro(_|\s)?calc/i.test(h) || /^fecha(_|\s)?canje/i.test(h)) {
          newForm[h] = policyRes.fechaRetiroDisplay;
        }
      }
    });
    if (fechaRetiroCol && !columnsWithFormulas.has(fechaRetiroCol)) {
      newForm[fechaRetiroCol] = policyRes.fechaRetiroDisplay;
    }
    if (!columnsWithFormulas.has('FECHA_RETIRO_CALC')) {
      newForm['FECHA_RETIRO_CALC'] = policyRes.fechaRetiroDisplay;
    }
    newForm._fechaRetiroCalc = policyRes.fechaRetiroDisplay;
  } else if (!newForm['FECHA_RETIRO_CALC'] && !columnsWithFormulas.has('FECHA_RETIRO_CALC')) {
    newForm['FECHA_RETIRO_CALC'] = '-';
  }

  newForm._policySource = policyRes.source;
  newForm._policySourceDesc = policyRes.sourceDescription;

  // 8. Auto-calculate CU_VC = SKU + YYYY + MM using extractCuVcFromRow (skip if driven by formula)
  const derivedCuInfo = extractCuVcFromRow(newForm, headers, customAliases);
  if (derivedCuInfo.cuVc) {
    headers.forEach(h => {
      if (!columnsWithFormulas.has(h)) {
        const isCuHeader = /^cu(_|\s)?(vc|calculado)?$/i.test(h.trim()) || 
                           /^id_vc$/i.test(h.trim()) || 
                           /^codigo(_|\s)?unico$/i.test(h.trim()) || 
                           /^cu$/i.test(h.trim());
        if (isCuHeader) {
          newForm[h] = derivedCuInfo.cuVc;
        }
      }
    });
    if (cuVcCol && !columnsWithFormulas.has(cuVcCol)) {
      newForm[cuVcCol] = derivedCuInfo.cuVc;
    }
  }

  // 9. Evaluate Custom Configured Column Formulas (AppSheet-Style Declarative Engine) - SSOT Authority
  if (activeTableSchema) {
    const computed = applyTableSchemaFormulas(newForm, headers, activeTableSchema, {
      products,
      policies,
      customAliases
    });
    Object.assign(newForm, computed);
  } else if (sheetConfig?.schema) {
    for (const [_, colSchemas] of Object.entries(sheetConfig.schema)) {
      if (!colSchemas) continue;
      const hasFormulasForHeaders = Object.keys(colSchemas).some(h => headers.includes(h) && colSchemas[h]?.formula);
      if (hasFormulasForHeaders) {
        const computed = applyTableSchemaFormulas(newForm, headers, colSchemas, {
          products,
          policies,
          customAliases
        });
        Object.assign(newForm, computed);
      }
    }
  }

  return newForm;
}
