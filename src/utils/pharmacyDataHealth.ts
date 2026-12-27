/**
 * Auditoría pura de integridad de datos farmacéuticos sobre el cruce:
 * Proveedores (virtual o dedicado) ↔ Catálogo de Productos ↔ Políticas de Canje ↔ Inventario.
 */
import type { InventoryItem, SheetRecord } from '../types';
import { normalizeCleanText, normalizeRut, isValidChileanRut, formatChileanRut } from './textNormalization';
import { findMasterProduct } from './masterCatalogResolver';
import { getMasterPoliciesIndex, resolveItemPolicyAndRetiro } from './policyResolver';
import { classifyPolicyAction, getEventCategory, isExpiryDomainItem } from './pureCalculations';
import { findColumnBySemantic, type KnownFieldSemantic } from './columnAliases';
import { extractCuVcFromRow } from './cuVcConsolidator';

export interface SupplierEntity {
  rut: string;
  formattedRut: string;
  rutValid: boolean;
  name: string;
  altNames: string[];
  productCount: number;
  policyCount: number;
  hasPolicy: boolean;
  sources: ('products' | 'policies')[];
}

export type PharmacyIssueCode =
  | 'INVALID_RUT'
  | 'CONFLICTING_SUPPLIER_NAME'
  | 'DUPLICATE_POLICY_RUT'
  | 'POLICY_MISSING_DAYS'
  | 'SUPPLIER_WITHOUT_POLICY'
  | 'ORPHAN_SKU'
  | 'ITEM_WITHOUT_POLICY'
  | 'DUPLICATE_LOT_IN_MONTH';

export interface PharmacyHealthIssue {
  id: string;
  code: PharmacyIssueCode;
  severity: 'critical' | 'warning' | 'info';
  table: 'Proveedores' | 'Politicas_Canje' | 'Catalogo_Productos' | 'Vencimientos';
  message: string;
}

export interface PharmacyDataHealthReport {
  healthScore: number;
  suppliers: SupplierEntity[];
  issues: PharmacyHealthIssue[];
  stats: {
    totalSuppliers: number;
    invalidRutCount: number;
    suppliersWithoutPolicy: number;
    duplicatePolicyRuts: number;
    orphanSkuCount: number;
    itemsWithoutPolicy: number;
    productsCount: number;
    policiesCount: number;
    itemsCount: number;
  };
}

function pickField(
  record: SheetRecord,
  candidates: string[],
  semantic?: KnownFieldSemantic,
  customAliases?: Record<string, string[]>
): string {
  if (semantic && customAliases) {
    const semCol = findColumnBySemantic(Object.keys(record), semantic, customAliases);
    if (semCol && record[semCol] !== undefined && record[semCol] !== null && String(record[semCol]).trim() !== '') {
      return String(record[semCol]).trim();
    }
  }
  for (const key of candidates) {
    const val = record[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export function validatePharmacyDataHealth(params: {
  products?: SheetRecord[];
  policies?: SheetRecord[];
  items?: InventoryItem[];
  headers?: string[];
  customAliases?: Record<string, string[]>;
}): PharmacyDataHealthReport {
  const { products = [], policies = [], items = [], headers = [], customAliases } = params;
  const issues: PharmacyHealthIssue[] = [];
  const supplierMap = new Map<string, SupplierEntity>();

  const registerSupplier = (rawRut: string, rawName: string, source: 'products' | 'policies') => {
    const cleanRut = normalizeRut(rawRut);
    const normName = normalizeCleanText(rawName);
    const mapKey = cleanRut || (normName ? `NAME::${normName}` : '');
    if (!mapKey) return;

    const existing = supplierMap.get(mapKey);
    if (existing) {
      if (source === 'products') existing.productCount++;
      if (source === 'policies') existing.policyCount++;
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (rawName) {
        const cleanExistingName = normalizeCleanText(existing.name);
        if (!existing.name) {
          existing.name = rawName;
        } else if (normName && normName !== cleanExistingName && !existing.altNames.includes(rawName)) {
          existing.altNames.push(rawName);
        }
      }
      return;
    }

    supplierMap.set(mapKey, {
      rut: cleanRut,
      formattedRut: cleanRut ? formatChileanRut(cleanRut) : '',
      rutValid: cleanRut ? isValidChileanRut(cleanRut) : false,
      name: rawName,
      altNames: [],
      productCount: source === 'products' ? 1 : 0,
      policyCount: source === 'policies' ? 1 : 0,
      hasPolicy: false,
      sources: [source]
    });
  };

  // 1. Inspect Policies table
  const seenPolicyRutScopes = new Set<string>();
  const duplicatePolicyRutSet = new Set<string>();

  for (let i = 0; i < policies.length; i++) {
    const p = policies[i];
    if (!p) continue;
    const rawRut = pickField(p, ['RUT', 'RUT PROVEEDOR', 'RUT_PROVEEDOR'], 'rut_proveedor', customAliases);
    const rawName = pickField(p, ['PROVEEDOR', 'NOMBRE PROVEEDOR', 'RAZON SOCIAL', 'LABORATORIO', 'NOMBRE'], 'proveedor', customAliases);
    const rawFam = pickField(p, ['FAMILIA', 'CATEGORIA', 'RUBRO', 'MUNDO'], 'categoria', customAliases);
    const rawSku = pickField(p, ['SKU', 'sku', 'COD PRODUCTO', 'CODIGO_PRODUCTO'], 'sku', customAliases);
    const rawPol = pickField(p, ['POLITICA', 'ACCION', 'CANJE', 'CONDICION'], 'politica', customAliases);
    const rawDays = pickField(p, ['RETIRO (DÍAS)', 'RETIRO DÍAS', 'DIAS_RETIRO', 'DIAS_RETIRO_VC', 'DIAS_ANTICIPACION', 'DIAS'], 'dias_retiro', customAliases);

    registerSupplier(rawRut, rawName, 'policies');

    const cleanRut = normalizeRut(rawRut);
    if (cleanRut) {
      const scopeKey = `${cleanRut}::${normalizeCleanText(rawFam)}::${rawSku.toLowerCase()}`;
      if (seenPolicyRutScopes.has(scopeKey)) {
        duplicatePolicyRutSet.add(cleanRut);
      } else {
        seenPolicyRutScopes.add(scopeKey);
      }
    }

    const action = classifyPolicyAction(rawPol);
    if (action === 'CANJE') {
      const parsedDays = rawDays !== '' ? parseInt(rawDays, 10) : NaN;
      const hasDaysInText = /\b[1-9]\d{0,2}\s*(?:d|d[ií]as?)\b/i.test(rawPol);
      if ((isNaN(parsedDays) || parsedDays <= 0) && !hasDaysInText) {
        issues.push({
          id: `pol-missing-days-${i}`,
          code: 'POLICY_MISSING_DAYS',
          severity: 'warning',
          table: 'Politicas_Canje',
          message: `Política "${rawPol || rawName || `Fila ${i + 2}`}" marcada como canje pero sin días de retiro válidos.`
        });
      }
    }
  }

  duplicatePolicyRutSet.forEach((rut) => {
    issues.push({
      id: `dup-pol-rut-${rut}`,
      code: 'DUPLICATE_POLICY_RUT',
      severity: 'critical',
      table: 'Politicas_Canje',
      message: `Existen políticas duplicadas para el mismo RUT (${formatChileanRut(rut)}) sin diferenciación de familia o SKU.`
    });
  });

  // 2. Inspect Products table
  for (let i = 0; i < products.length; i++) {
    const prod = products[i];
    if (!prod) continue;
    const rawRut = pickField(prod, ['RUT PROVEEDOR', 'RUT_PROVEEDOR', 'RUT'], 'rut_proveedor', customAliases);
    const rawName = pickField(prod, ['PROVEEDOR', 'NOMBRE PROVEEDOR', 'LABORATORIO', 'FABRICANTE'], 'proveedor', customAliases);
    registerSupplier(rawRut, rawName, 'products');
  }

  // 3. Evaluate consolidated Supplier entities
  const policiesIndex = getMasterPoliciesIndex(policies, customAliases);
  const suppliers = Array.from(supplierMap.values());
  let invalidRutCount = 0;
  let suppliersWithoutPolicy = 0;

  for (const s of suppliers) {
    if (s.rut && !s.rutValid) {
      invalidRutCount++;
      issues.push({
        id: `bad-rut-${s.rut}`,
        code: 'INVALID_RUT',
        severity: 'warning',
        table: 'Proveedores',
        message: `RUT inválido según Módulo 11: ${s.formattedRut} (${s.name || 'Sin nombre'}).`
      });
    }

    if (s.altNames.length > 0 && s.rut) {
      issues.push({
        id: `conflict-name-${s.rut}`,
        code: 'CONFLICTING_SUPPLIER_NAME',
        severity: 'info',
        table: 'Proveedores',
        message: `El RUT ${s.formattedRut} aparece con nombres distintos: "${s.name}" y "${s.altNames.join('", "')}".`
      });
    }

    const match = policiesIndex.findMatchWithReason(s.rut, s.name, '', '');
    s.hasPolicy = Boolean(match.record) || s.policyCount > 0;

    if (s.productCount > 0 && !s.hasPolicy && policies.length > 0) {
      suppliersWithoutPolicy++;
      issues.push({
        id: `no-pol-sup-${s.rut || s.name}`,
        code: 'SUPPLIER_WITHOUT_POLICY',
        severity: 'warning',
        table: 'Proveedores',
        message: `Proveedor "${s.name || s.formattedRut}" tiene ${s.productCount} producto(s) sin política de retiro.`
      });
    }
  }

  // 4. Inspect active Inventory rows (sample or full)
  let orphanSkuCount = 0;
  let itemsWithoutPolicy = 0;
  const cuVcLotTracker = new Map<string, Set<string>>();

  const itemHeaders = headers.length > 0
    ? headers
    : (items[0] ? Object.keys(items[0]).filter(k => !k.startsWith('_')) : []);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;

    const extract = extractCuVcFromRow(item, itemHeaders, customAliases);
    if (extract.sku && products.length > 0) {
      const found = findMasterProduct(extract.sku, products, customAliases);
      if (!found) {
        orphanSkuCount++;
      }
    }

    if (extract.isValidComposite && extract.cuVc) {
      const lots = cuVcLotTracker.get(extract.cuVc) || new Set<string>();
      lots.add(extract.lot || '__SIN_LOTE__');
      cuVcLotTracker.set(extract.cuVc, lots);
    }

    if (policies.length > 0) {
      const cat = getEventCategory(item, itemHeaders);
      if (isExpiryDomainItem(cat)) {
        const polInfo = resolveItemPolicyAndRetiro(item, itemHeaders, products, policies, customAliases);
        if (!polInfo.hasExplicitPolicy) {
          itemsWithoutPolicy++;
        }
      }
    }
  }

  if (orphanSkuCount > 0) {
    issues.push({
      id: 'summary-orphan-skus',
      code: 'ORPHAN_SKU',
      severity: 'warning',
      table: 'Vencimientos',
      message: `${orphanSkuCount} registro(s) tienen SKU no encontrado en el Catálogo Maestro.`
    });
  }

  if (itemsWithoutPolicy > 0) {
    issues.push({
      id: 'summary-items-no-policy',
      code: 'ITEM_WITHOUT_POLICY',
      severity: 'warning',
      table: 'Vencimientos',
      message: `${itemsWithoutPolicy} registro(s) no coinciden con ninguna política de retiro configurada.`
    });
  }

  let multiLotCount = 0;
  cuVcLotTracker.forEach((lots) => {
    if (lots.size > 1) multiLotCount++;
  });
  if (multiLotCount > 0) {
    issues.push({
      id: 'summary-multi-lot',
      code: 'DUPLICATE_LOT_IN_MONTH',
      severity: 'info',
      table: 'Vencimientos',
      message: `${multiLotCount} producto(s) presentan múltiples lotes venciendo en el mismo mes (se mantienen separados para trazabilidad).`
    });
  }

  // Score calculation: critical = -12, warning = -5, info = -1
  let penalty = 0;
  for (const issue of issues) {
    if (issue.severity === 'critical') penalty += 12;
    else if (issue.severity === 'warning') penalty += 5;
    else penalty += 1;
  }
  const healthScore = Math.max(0, Math.min(100, 100 - penalty));

  return {
    healthScore,
    suppliers,
    issues,
    stats: {
      totalSuppliers: suppliers.length,
      invalidRutCount,
      suppliersWithoutPolicy,
      duplicatePolicyRuts: duplicatePolicyRutSet.size,
      orphanSkuCount,
      itemsWithoutPolicy,
      productsCount: products.length,
      policiesCount: policies.length,
      itemsCount: items.length
    }
  };
}
