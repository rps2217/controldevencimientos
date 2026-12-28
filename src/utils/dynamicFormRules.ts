import { ColumnSchema, EventCategory, SheetConfig, TableFormConfig } from '../types';
import { evaluateBooleanCondition } from './appSheetFormulaEngine';

export interface ShowIfEvaluation {
  isVisible: boolean;
  isCoreField: boolean;
  reason?: string;
  isCustomHidden?: boolean;
}

/**
 * Universal fields that are always relevant regardless of event category
 */
const CORE_FIELD_REGEX = /^(sku|c[oó]digo|cod_prod)$|^desc|producto|art[ií]culo|nombre|cant|unidades|stock|prov|laboratorio/i;

/**
 * Detects fields that belong strictly to the Incidences module (FRC)
 * and should not appear in the Expiration (Vencimiento) module.
 */
export function isIncidenceOnlyField(header: string): boolean {
  return /^(frc(_|\s)?even|tipo(_|\s)?evento|^evento$|n(_|\s)?traspaso|traspaso|folio_traspaso|observaci[oó]n|observaciones|observ|motivo|detalle_incidencia|frc_bod|responsable_frc|lote|batch|partida)$/i.test(header.trim());
}

/**
 * Category-specific relevance patterns
 */
const CATEGORY_FIELD_PATTERNS: Record<EventCategory, { relevant: RegExp[]; secondaryExcluded: RegExp[] }> = {
  TRANSPORTE: {
    relevant: [/transporte|cami[oó]n|patente|chofer|conductor|gu[ií]a|despacho|flete|bulto|recepci[oó]n|da[ñn]o|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/pol[ií]tica|canje|d[ií]as_retiro|d[ií]as_anticipaci[oó]n|cuarentena/i]
  },
  DIFERENCIA: {
    relevant: [/diferencia|sobrante|faltante|ajuste|f[ií]sico|sistema|inventario|conteo|factura|bulto|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/pol[ií]tica|canje|d[ií]as_retiro|d[ií]as_anticipaci[oó]n|cuarentena/i]
  },
  AVERIA: {
    relevant: [/sobrante|inventario|cuadratura|conteo|ajuste|f[ií]sico|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/pol[ií]tica|canje|d[ií]as_retiro|d[ií]as_anticipaci[oó]n|cami[oó]n|patente/i]
  },
  CAL_INTERNA: {
    relevant: [/calidad|cuarentena|inspecci[oó]n|rechazo|no_conformidad|temperatura|norma|motivo|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/cami[oó]n|patente|chofer|flete/i]
  },
  CAL_EXTERNA: {
    relevant: [/calidad|reclamo|cliente|devoluci[oó]n|rechazo|inspecci[oó]n|cuarentena|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/cami[oó]n|patente|chofer|flete/i]
  },
  CANJES: {
    relevant: [/canje|retiro|proveedor|cr[eé]dito|nota|fecha_vc|vencimiento|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/cami[oó]n|patente|chofer|temperatura/i]
  },
  DEVOLUCION: {
    relevant: [/faltante|inventario|p[eé]rdida|merma|ajuste|conteo|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/cami[oó]n|patente|chofer|temperatura/i]
  },
  VENCIMIENTO_CERCANO: {
    relevant: [/vencimiento|caducidad|expiraci[oó]n|retiro|pol[ií]tica|d[ií]as|mm|yyyy|mes|a[ñn]o/i],
    secondaryExcluded: [/frc(_|\s)?even|tipo(_|\s)?evento|^evento$|traspaso|observ|nota|motivo|detalle|lote|batch|partida|cami[oó]n|patente|chofer|flete|cuarentena/i]
  },
  VENCIMIENTO: {
    relevant: [/vencimiento|caducidad|expiraci[oó]n|retiro|pol[ií]tica|d[ií]as|mm|yyyy|mes|a[ñn]o/i],
    secondaryExcluded: [/frc(_|\s)?even|tipo(_|\s)?evento|^evento$|traspaso|observ|nota|motivo|detalle|lote|batch|partida|cami[oó]n|patente|chofer|flete|cuarentena/i]
  },
  MERMAS: {
    relevant: [/merma|p[eé]rdida|deterioro|inventario|ajuste|conteo|observ|traspaso|lote|batch/i],
    secondaryExcluded: [/cami[oó]n|patente|chofer|temperatura/i]
  }
};

/**
 * Evaluates conditional visibility (Show_If) for a given header
 */
export function evaluateShowIf(
  header: string,
  selectedCategory: EventCategory,
  formData: Record<string, string>,
  isKey?: boolean,
  showAllFields?: boolean,
  isRequired?: boolean,
  showIfRule?: string
): ShowIfEvaluation {
  // 1. If explicit "show all" is active
  if (showAllFields) {
    return { isVisible: true, isCoreField: true, reason: 'Modo expandido' };
  }

  // 2. Custom AppSheet Show_If rule takes top priority if configured
  if (showIfRule && showIfRule.trim()) {
    const isSatisfied = evaluateBooleanCondition(showIfRule, { row: formData });
    return {
      isVisible: isSatisfied,
      isCoreField: isKey || isRequired || false,
      reason: isSatisfied ? 'Visible por regla Show_If' : 'Oculto por regla Show_If'
    };
  }

  // 3. Primary keys and required fields are never hidden
  if (isKey || isRequired) {
    return { isVisible: true, isCoreField: true, reason: isKey ? 'Identificador Clave' : 'Campo Requerido' };
  }

  // 3.5. Incidence-only fields (FRC:EVEN, N:TRASPASO, OBSERVACION) belong strictly to incidences, not to Vencimiento
  if (selectedCategory === 'VENCIMIENTO' && isIncidenceOnlyField(header)) {
    return { isVisible: false, isCoreField: false, reason: 'Corresponde al módulo de incidencias, no al de vencimiento' };
  }

  // 4. If field already contains user data, never hide it
  const val = String(formData[header] || '').trim();
  if (val !== '') {
    return { isVisible: true, isCoreField: false, reason: 'Contiene datos ingresados' };
  }

  // 4. Core universal fields are always visible
  if (CORE_FIELD_REGEX.test(header)) {
    return { isVisible: true, isCoreField: true, reason: 'Campo esencial' };
  }

  const catRules = CATEGORY_FIELD_PATTERNS[selectedCategory];
  if (!catRules) {
    return { isVisible: true, isCoreField: false };
  }

  // 5. If matches category relevant pattern -> visible
  for (const relPattern of catRules.relevant) {
    if (relPattern.test(header)) {
      return { isVisible: true, isCoreField: false, reason: 'Específico de categoría' };
    }
  }

  // 6. If matches secondary excluded pattern for this category -> hide
  for (const exclPattern of catRules.secondaryExcluded) {
    if (exclPattern.test(header)) {
      return { isVisible: false, isCoreField: false, reason: 'No aplica a esta categoría' };
    }
  }

  // Default: visible
  return { isVisible: true, isCoreField: false };
}

/**
 * Operational suggestions for comments/observations (Valid_If assistance)
 */
export function getOperationalSuggestions(category: EventCategory): string[] {
  switch (category) {
    case 'TRANSPORTE':
      return [
        'Cajas aplastadas en estiba de camión',
        'Chofer se retira sin esperar conteo físico',
        'Pallet volteado / roto durante descarga',
        'Diferencia de bultos vs Guía de Despacho',
        'Mercadería mojada por lluvia / lona rota'
      ];
    case 'DIFERENCIA':
      return [
        'Faltante físico en recepción vs factura',
        'Sobrante físico no facturado en pallet',
        'Cruce de código: vino SKU incorrecto dentro de bulto',
        'Caja máster incompleta de fábrica',
        'Ajuste de inventario por conteo cíclico'
      ];
    case 'AVERIA':
      return [
        'Sobrante físico detectado en cuadratura',
        'Sobrante de mercadería no ingresada',
        'Sobrante hallado en mueble de bodega',
        'Unidades sobrantes en auditoría interna'
      ];
    case 'CAL_INTERNA':
      return [
        'No conformidad en control de calidad interno',
        'Sello de seguridad vulnerado en recepción',
        'Rango de temperatura de frío fuera de especificación',
        'Fecha de lote o vencimiento ilegible en envase'
      ];
    case 'CAL_EXTERNA':
      return [
        'Devolución de cliente por producto en mal estado',
        'Reclamo formal de local por embalaje defectuoso',
        'Producto observado por auditoría externa'
      ];
    case 'CANJES':
      return [
        'Canje acordado y aprobado con proveedor / laboratorio',
        'En espera de retiro físico por móvil de proveedor',
        'Canje comercial 1x1 respaldado con Nota de Crédito'
      ];
    case 'DEVOLUCION':
      return [
        'Faltante de stock físico en auditoría',
        'Faltante no justificado en conteo cíclico',
        'Merma o merma física por pérdida',
        'Faltante detectado al preparar pedido'
      ];
    case 'VENCIMIENTO_CERCANO':
    case 'VENCIMIENTO':
    default:
      return [
        'Próximo a retiro comercial por política de días',
        'Alerta crítica: Retiro urgente para liquidación PM',
        'Lote canjeable con proveedor según contrato',
        'Traspaso preventivo para liquidación comercial rápida'
      ];
  }
}

/**
 * Quick quantity presets for fast warehouse operations
 */
export const QUICK_QUANTITY_PRESETS = [1, 5, 10, 25, 50, 100];

/**
 * Resolves saved form layout config (hidden fields & field order) for a sheet title.
 */
export function getTableFormConfig(
  sheetTitle: string | undefined,
  sheetConfig?: SheetConfig
): TableFormConfig | undefined {
  if (!sheetTitle || !sheetConfig?.formConfigs) return undefined;
  if (sheetConfig.formConfigs[sheetTitle]) {
    return sheetConfig.formConfigs[sheetTitle];
  }
  const lower = sheetTitle.toLowerCase();
  const entry = Object.entries(sheetConfig.formConfigs).find(([k]) => k.toLowerCase() === lower);
  return entry?.[1];
}

/**
 * Orders headers according to a saved custom order, appending any new/unlisted columns at the end.
 */
export function orderFormHeaders(headers: string[], fieldOrder?: string[]): string[] {
  if (!fieldOrder || fieldOrder.length === 0) return headers;
  const headerSet = new Set(headers);
  const ordered: string[] = [];
  const added = new Set<string>();

  fieldOrder.forEach(h => {
    if (headerSet.has(h) && !added.has(h)) {
      ordered.push(h);
      added.add(h);
    }
  });

  headers.forEach(h => {
    if (!added.has(h)) {
      ordered.push(h);
      added.add(h);
    }
  });

  return ordered;
}

/**
 * Detects whether a field is automatically populated/calculated so it can be hidden safely in forms.
 */
export function isFormFieldAutoCalculated(
  header: string,
  colSchema?: ColumnSchema,
  canExpire?: boolean
): boolean {
  const trimmed = String(header).trim();
  return Boolean(
    (colSchema?.formula && colSchema.formula.trim()) ||
    colSchema?.editable === false ||
    colSchema?.isVirtual ||
    (colSchema?.behavior === 'calc_fecha_vc' && canExpire) ||
    (colSchema?.behavior === 'calc_retiro' && canExpire) ||
    colSchema?.behavior === 'auto_id' ||
    colSchema?.type === 'calculated' ||
    colSchema?.type === 'datetime' ||
    /^ID_VC$/i.test(trimmed) ||
    /^ID_FRC$/i.test(trimmed) ||
    /^CU_VC$/i.test(trimmed) ||
    /^CU$/i.test(trimmed) ||
    /^CODIGO_UNICO$/i.test(trimmed) ||
    /FECHA_RETIRO_CALC/i.test(trimmed) ||
    /timestamp|created_at|fecha_creaci[oó]n|fecha_registro/i.test(trimmed)
  );
}

/**
 * Identifies core operational fields for quick FRC minimal form preset.
 */
export function isFrcEssentialField(header: string): boolean {
  return /^((frc(_|\s)?)?(even|sku|desc|lote|cant(idad)?)|tipo(_|\s)?evento|^evento$|sku|c[oó]digo|cod_prod|desc|producto|art[ií]culo|cant|unidades|stock|n(_|\s)?traspaso|traspaso|folio_traspaso|frc_bod|responsable|observ|motivo|detalle)/i.test(
    String(header).trim()
  );
}

/**
 * Evaluates form field visibility combining explicit user form layout customization
 * (AppSheet-style column visibility) with dynamic Show_If rules.
 */
export function evaluateFormFieldVisibility(params: {
  header: string;
  selectedCategory: EventCategory;
  formData: Record<string, string>;
  colSchema?: ColumnSchema;
  canExpire?: boolean;
  showAllFields?: boolean;
  customHiddenSet?: Set<string>;
}): ShowIfEvaluation {
  const { header, selectedCategory, formData, colSchema, canExpire, showAllFields, customHiddenSet } = params;
  const isKey = colSchema?.isKey;
  const isRequired = colSchema?.required;
  const showIfRule = colSchema?.showIfRule;
  const isAutoCalc = isFormFieldAutoCalculated(header, colSchema, canExpire);
  const isLockedRequired = Boolean((isKey || isRequired) && !isAutoCalc);

  if (showAllFields) {
    return { isVisible: true, isCoreField: true, reason: 'Modo expandido' };
  }

  // Explicit per-form hidden override takes precedence over auto-filled values (e.g. ID_FRC, TIMESTAMP)
  if (customHiddenSet?.has(header) && !isLockedRequired) {
    return {
      isVisible: false,
      isCoreField: false,
      reason: 'Oculto por configuración de este formulario',
      isCustomHidden: true
    };
  }

  return evaluateShowIf(header, selectedCategory, formData, isKey, showAllFields, isRequired, showIfRule);
}

