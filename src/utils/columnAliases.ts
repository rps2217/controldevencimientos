// Column Aliases and Smart Header Detection Engine
// Allows matching sheet headers regardless of accents, case, underscores, or abbreviations

export type KnownFieldSemantic = 
  | 'id'
  | 'sku'
  | 'descripcion'
  | 'fecha_vc'
  | 'fecha_retiro'
  | 'mes'
  | 'anio'
  | 'cantidad'
  | 'lote'
  | 'politica'
  | 'tipo_evento'
  | 'frc_bod'
  | 'observacion'
  | 'proveedor'
  | 'rut_proveedor'
  | 'dias_anticipacion'
  | 'dias_retiro'
  | 'n_traspaso'
  | 'telefono'
  | 'email'
  | 'categoria'
  | 'mundo'
  | 'pm'
  | 'ubicacion'
  | 'local'
  | 'venta'
  | 'ingreso'
  | 'egreso'
  | 'inv_inicial'
  | 'stock_min'
  | 'stock_max'
  | 'stock_critico';

export const FIELD_PATTERNS: Record<KnownFieldSemantic, RegExp[]> = {
  local: [
    /^local$/i,
    /^sucursal$/i,
    /^farmacia$/i,
    /^tienda$/i,
    /^cod(_|\s)?local$/i,
    /^nro(_|\s)?local$/i
  ],
  venta: [
    /^venta(s)?$/i,
    /^ventas(_|\s)?(del(_|\s)?periodo|periodo|turno|dia|d[ií]a)?$/i,
    /^unidades(_|\s)?vendidas$/i,
    /^cant(_|\s)?venta$/i
  ],
  ingreso: [
    /^ingreso(s)?$/i,
    /^recepci[oó]n$/i,
    /^entradas$/i,
    /^cant(_|\s)?ingreso$/i
  ],
  egreso: [
    /^egreso(s)?$/i,
    /^salida(s)?$/i,
    /^merma(s)?$/i,
    /^cant(_|\s)?egreso$/i
  ],
  inv_inicial: [
    // El separador debe incluir guion bajo: `INV_INICIAL` es la cabecera canonica
    // que la propia app documenta para campanas, y antes no se reconocia a si misma.
    /^inv([.\s_])?inicial$/i,
    /^inventario([.\s_])?inicial$/i,
    /^stock([.\s_])?inicial$/i,
    /^saldo([.\s_])?inicial$/i
  ],
  stock_min: [
    /^stock(_|\s)?min(imo)?$/i,
    /^stock_min$/i,
    /^minimo$/i,
    /^rop$/i,
    /^reorder(_|\s)?point$/i,
    /^punto(_|\s)?(de)?(_|\s)?(reorden|reposici[oó]n)$/i
  ],
  stock_max: [
    /^stock(_|\s)?max(imo)?$/i,
    /^stock_max$/i,
    /^maximo$/i
  ],
  stock_critico: [
    /^stock(_|\s)?cr[ií]tico$/i,
    /^stock_critico$/i,
    /^critico$/i
  ],
  ubicacion: [
    /^ubicaci[oó]n(_|\s)?(bod|bodega|almacen|pasillo)?$/i,
    /^pasillo$/i,
    /^estante$/i,
    /^posici[oó]n$/i,
    /^bin$/i,
    /^rack$/i,
    /^locaci[oó]n$/i
  ],
  id: [
    /^id_frc$/i,
    /^n°(_|\s)?frc$/i,
    /^numero(_|\s)?frc$/i,
    /^cu(_|\s)?(vc|calculado)?$/i,
    /^codigo(_|\s)?unico$/i,
    /^clave(_|\s)?unica$/i,
    /^id_vc$/i,
    /^id_evento$/i,
    /^id_incidencia$/i,
    /^id_row$/i,
    /^id$/i,
    /^key$/i,
    /^codigo_id$/i,
    /^registro_id$/i,
    /^id_registro$/i,
    /^folio$/i,
    /^nro_registro$/i
  ],
  sku: [
    /^(^|_|\s)*sku(_|\s)?(vc|calculado)?$/i,
    /^sku$/i,
    /.*_sku$/i,
    /^ean(_|\s)?(13|8|code)?$/i,
    /^c[oó]d(igo)?(_|\s)?(de)?(_|\s)?barra(s)?$/i,
    /^barcode$/i,
    /^c[oó]digo(_|\s)?sku$/i,
    /^cod(_|\s)?sku$/i,
    /^c[oó]digo$/i,
    /^cod$/i,
    /^cod(_|\s)?(prod|producto|art|articulo|item|mat|material)?(_|\s)?(vc|calculado)?$/i,
    /^codigo(_|\s)?(de|del)?(_|\s)?(producto|articulo|item|material)?(_|\s)?(vc|calculado)?$/i,
    /^item(_|\s)?(code|id|num)?(_|\s)?(vc|calculado)?$/i,
    /^product(_|\s)?(id|code)?(_|\s)?(vc|calculado)?$/i,
    /^clave(_|\s)?(prod|producto)?(_|\s)?(vc|calculado)?$/i,
    /^cod_art$/i,
    /^codigo_articulo$/i,
    /^nro(_|\s)?(de)?(_|\s)?(articulo|prod)$/i,
    /^evsku_ev$/i
  ],
  descripcion: [
    /^descripci[oó]n(_|\s)?(de|del)?(_|\s)?(producto|articulo|item|material)?(_|\s)?(vc|calculado)?$/i,
    /^desc(_|\s)?(vc|calculado)?$/i,
    /^descriptor(es)?$/i,
    /^producto(_|\s)?(vc|calculado)?$/i,
    /^articulo(_|\s)?(vc|calculado)?$/i,
    /^art[ií]culo(_|\s)?(vc|calculado)?$/i,
    /^item(_|\s)?(name)?(_|\s)?(vc|calculado)?$/i,
    /^nombre(_|\s)?(de|del)?(_|\s)?(producto|articulo|item)?(_|\s)?(vc|calculado)?$/i,
    /^detalle(_|\s)?(producto)?(_|\s)?(vc|calculado)?$/i,
    /^denominaci[oó]n(_|\s)?(vc|calculado)?$/i,
    /^descripci[oó]n$/i,
    /^producto_ev$/i,
    /.*_desc$/i,
    /^frc_desc$/i
  ],
  fecha_vc: [
    /^fecha(_|\s)?(vc|vencimiento|caducidad|exp|expiracion|expiraci[oó]n|vto|vcto)$/i,
    // "Fecha de Vencimiento" es la cabecera mas comun en espanol y no estaba cubierta.
    /^fecha(_|\s)?(de(_|\s)?)?(vc|vencimiento|caducidad|expiraci[oó]n|vto|vcto)$/i,
    /^vencimiento$/i,
    /^caducidad$/i,
    /^expiraci[oó]n$/i,
    /^f(_|\s)?(venc|vto|vcto|cad|exp)$/i,
    /^vto$/i,
    /^vcto$/i,
    /^fecha(_|\s)?(vto|vcto)$/i,
    /^expiry(_|\s)?date$/i,
    /^exp(_|\s)?date$/i
  ],
  fecha_retiro: [
    /^fecha(_|\s)?retiro(_|\s)?(calc|calculada)?$/i,
    /^fecha(_|\s)?(retiro|canje|limite|l[ií]mite)$/i,
    /^fecha(_|\s)?(de(_|\s)?)?(retiro|canje|limite|l[ií]mite)$/i,
    /^canje$/i,
    /^f(_|\s)?(retiro|canje)$/i,
    /^fecha(_|\s)?(limite|l[ií]mite)(_|\s)?(de)?(_|\s)?(retiro|canje)?$/i,
    /^withdrawal(_|\s)?date$/i,
    /^limit(_|\s)?date$/i
  ],
  mes: [
    /^mm$/i,
    /^mes$/i,
    /^month$/i,
    /^mes(_|\s)?(vc|vencimiento|caducidad)?$/i
  ],
  anio: [
    /^yyyy$/i,
    /^yy$/i,
    /^a[ñn]o$/i,
    /^an?io$/i,
    /^year$/i,
    /^(an?io|a[ñn]o)(_|\s)?(vc|vencimiento|caducidad)?$/i
  ],
  cantidad: [
    /^frc(_|\s)?cant(idad)?$/i,
    /^cantidad$/i,
    /^cant$/i,
    /^unidades$/i,
    /^unid$/i,
    /^qty$/i,
    /^quantity$/i,
    /^stock$/i,
    /^saldo$/i,
    /^saldo(_|\s)?(actual|disponible|stock)?$/i,
    /^existencia(s)?$/i,
    /^stock(_|\s)?(actual|te[oó]rico|sistema|disp|disponible|total)?$/i,
    /^cant(idad)?(_|\s)?(disp|disponible|stock|te[oó]rico|f[ií]sico)?$/i,
    /^total(_|\s)?unidades$/i,
    /^piezas$/i,
    /^pzas$/i,
    /^bultos$/i,
    /^cajas$/i,
    /^cantidad(_|\s)?(afectada|reportada|recibida|faltante|sobrante|averiada)?$/i
  ],
  lote: [
    /^lote$/i,
    /^batch$/i,
    /^n[uú]mero(_|\s)?(de)?(_|\s)?lote$/i,
    /^num(_|\s)?lote$/i,
    /^nro(_|\s)?lote$/i,
    /^n(_|\s)?lote$/i,
    /^no(_|\s)?lote$/i,
    /^lot(_|\s)?(number|no|num)?$/i
  ],
  politica: [
    /^canje(_|\s)?solo(_|\s)?por(_|\s)?vencimiento(s)?(_|\s)?dia(s)?$/i,
    /^canje(_|\s)?solo$/i,
    /^pol[ií]tica$/i,
    /^pol[ií]tica(_|\s)?(de)?(_|\s)?(canje|retiro|devolucion|devoluci[oó]n)?$/i,
    /^tipo(_|\s)?(de)?(_|\s)?(pol[ií]tica|canje)$/i,
    /^regla(_|\s)?(canje|retiro)?$/i,
    /^policy$/i
  ],
  dias_anticipacion: [
    /^retiro$/i,
    /^retiro(_|\s)?\((_|\s)?d[ií]as(_|\s)?\)$/i,
    /^retiro(_|\s)?d[ií]as$/i,
    /^d[ií]as(_|\s)?(de)?(_|\s)?(anticipaci[oó]n|anticipacion|canje|retiro)?$/i,
    /^dias$/i,
    /^d[ií]as$/i,
    /^anticipaci[oó]n$/i,
    /^lead(_|\s)?time$/i,
    /^days$/i
  ],
  dias_retiro: [
    /^retiro$/i,
    /^retiro(_|\s)?\((_|\s)?d[ií]as(_|\s)?\)$/i,
    /^retiro(_|\s)?d[ií]as$/i,
    /^d[ií]as(_|\s)?(de)?(_|\s)?(retiro|canje|limite|l[ií]mite)?(_|\s)?(vc|calculado)?$/i,
    /^retiro(_|\s)?d[ií]as(_|\s)?(vc|calculado)?$/i,
    /^dias(_|\s)?retiro(_|\s)?(vc|calculado)?$/i,
    /^days(_|\s)?withdrawal$/i
  ],
  tipo_evento: [
    /^frc(_|\s)?even(to)?$/i,
    /^frc_even$/i,
    /^even$/i,
    /^tipo(_|\s)?(de)?(_|\s)?(evento|registro|incidencia|fallo|novedad)$/i,
    /^evento$/i,
    /^incidencia$/i,
    // El calificador es obligatorio: "CATEGORIA" pelado es la categoría de producto
    // (semantico `categoria`), no el tipo de evento. Sin esto, una hoja de catalogo
    // con columna CATEGORIA se clasificaba como tabla de incidencias.
    /^categor[ií]a(_|\s)?(evento|incidencia|falla|novedad)$/i,
    /^tipo$/i,
    /^motivo$/i,
    /^concepto$/i,
    /^event(_|\s)?type$/i
  ],
  observacion: [
    /^observaci[oó]n(es)?$/i,
    /^comentario(s)?$/i,
    /^nota(s)?$/i,
    /^detalle(_|\s)?(incidencia|adicional|evento)?$/i,
    /^descripci[oó]n(_|\s)?(falla|problema|incidencia)?$/i,
    /^remarks?$/i,
    /^notes?$/i,
    /^comments?$/i
  ],
  rut_proveedor: [
    /^rut(_|\s)?(del?(_|\s)?)?(proveedor|prov|laboratorio|lab)$/i,
    /^(proveedor|prov)(_|\s)?rut$/i,
    /^rut$/i
  ],
  proveedor: [
    /^proveedor$/i,
    /^prov$/i,
    /^nombre(_|\s)?(del?(_|\s)?)?proveedor$/i,
    /^raz[oó]n(_|\s)?social$/i,
    /^fabricante$/i,
    /^laboratorio$/i,
    /^distribuidor$/i,
    /^vendor$/i,
    /^supplier$/i,
    /^rut(_|\s)?(del?(_|\s)?)?proveedor$/i,
    /^rut$/i
  ],
  n_traspaso: [
    /^n(_|\s)?traspaso$/i,
    /^nro(_|\s)?traspaso$/i,
    /^num(_|\s)?traspaso$/i,
    /^n(_|\s)?de(_|\s)?traspaso$/i,
    /^n°(_|\s)?traspaso$/i,
    /^numero(_|\s)?(de)?(_|\s)?traspaso$/i,
    /^traspaso(_|\s)?(id|num|nro|n)?$/i,
    /^traspaso$/i,
    /^fol(_|\s)?traspaso$/i,
    /^folio(_|\s)?traspaso$/i,
    /^resoluci[oó]n$/i,
    /^nro(_|\s)?resoluci[oó]n$/i,
    /^transfer(_|\s)?(num|no|id)?$/i
  ],
  frc_bod: [
    /^frc(_|\s)?bod(_|\s)?(ega)?$/i,
    /^frc_bod$/i,
    /^bodega$/i,
    /^bod$/i,
    /^destino(_|\s)?traspaso$/i,
    /^destino$/i,
    /^warehouse$/i,
    /frc.*bod/i,
    /bod/i
  ],
  telefono: [
    /^tel[eé]fono$/i,
    /^telefono$/i,
    /^tel$/i,
    /^celular$/i,
    /^cel$/i,
    /^phone$/i,
    /^whatsapp$/i,
    /^wsp$/i,
    /^fono$/i,
    /^m[oó]vil$/i,
    /^movil$/i,
    /^numero(_|\s)?(de)?(_|\s)?contacto$/i,
    /^contacto(_|\s)?tel[eé]fono$/i,
    /^tel[eé]fono(_|\s)?contacto$/i
  ],
  email: [
    /^email$/i,
    /^e-mail$/i,
    /^correo$/i,
    /^correo(_|\s)?electr[oó]nico$/i,
    /^correo(_|\s)?contacto$/i,
    /^mail$/i
  ],
  categoria: [
    /^categor[ií]a$/i,
    /^familia$/i,
    /^rubro$/i,
    /^departamento$/i,
    /^l[ií]nea$/i,
    /^category$/i,
    /^subcategor[ií]a$/i,
    /^grupo$/i
  ],
  mundo: [
    /^mundo$/i,
    /^zona$/i,
    /^division$/i,
    /^segmento$/i,
    /^area$/i
  ],
  pm: [
    /^pm$/i,
    /^product(_|\s)?manager$/i,
    /^responsable$/i,
    /^comprador$/i,
    /^gestor$/i
  ]
};

// Normalize text removing diacritics and special spaces for fuzzy comparisons
export function normalizeHeaderString(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // El punto y los ordinales son separadores/ruido, no parte del nombre: sin esto
    // cabeceras corrientes como "F. Vto", "Cód. Artículo", "Inv. Inicial" o "N° Lote"
    // no se reconocian aunque el diccionario conociera su forma normalizada.
    .replace(/[°º]/g, '')
    .replace(/[\s\-_.]+/g, '_')
    .toLowerCase();
}

// Lightweight memoization cache for header semantics resolution (O(1) after first lookup)
const headerSemanticsCache = new WeakMap<string[], Partial<Record<KnownFieldSemantic, string>>>();

/**
 * Finds the first column in the provided headers array that matches a semantic field
 */
export function findColumnBySemantic(
  headers: string[], 
  semantic: KnownFieldSemantic, 
  customAliases?: Record<string, string[]>
): string | undefined {
  if (!headers || !Array.isArray(headers) || headers.length === 0) return undefined;

  // Check cache for headers array reference when no customAliases are passed (most common case)
  if (!customAliases) {
    const cachedMap = headerSemanticsCache.get(headers);
    if (cachedMap && semantic in cachedMap) {
      return cachedMap[semantic];
    }
  }
  
  const patterns = [...(FIELD_PATTERNS[semantic] || [])];
  
  if (customAliases && customAliases[semantic]) {
    for (const alias of customAliases[semantic]) {
      if (alias && String(alias).trim()) {
        const trimmed = String(alias).trim();
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // 1) Coincidencia exacta literal (rapida, por si el usuario copio la cabecera tal cual).
        patterns.push(new RegExp(`^${escaped}$`, 'i'));
        // 2) Coincidencia alineada a token sobre la cabecera normalizada. Antes se usaba
        //    un substring crudo (`new RegExp(escaped)`) y un alias corto capturaba
        //    cabeceras ajenas ("COD" -> "CODIGO DE BARRAS" o "ZCODIFICADO"). Ademas el
        //    alias se compilaba sin normalizar, asi que "CODIGO INTERNO" no encontraba
        //    la cabecera "CODIGO INTERNO". Normalizando ambos lados y exigiendo frontera
        //    de token se conserva el uso util ("PRODUCTO" encuentra "NOMBRE_PRODUCTO")
        //    sin el desborde.
        const normAlias = normalizeHeaderString(trimmed);
        if (normAlias) {
          const escapedNorm = normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          patterns.push(new RegExp(`(^|_)${escapedNorm}(?=_|$)`, 'i'));
        }
      }
    }
  }

  let matched: string | undefined = undefined;

  // 1. Direct regex match (outer loop by pattern priority so canonical names win over fallbacks)
  for (const pattern of patterns) {
    for (const header of headers) {
      if (header === null || header === undefined) continue;
      const cleanHeader = String(header).trim();
      if (!cleanHeader) continue;
      if (pattern.test(cleanHeader)) {
        matched = header;
        break;
      }
    }
    if (matched) break;
  }

  // 2. Normalized fallback check if not matched
  if (!matched) {
    for (const pattern of patterns) {
      for (const header of headers) {
        if (header === null || header === undefined) continue;
        const norm = normalizeHeaderString(header);
        if (!norm) continue;
        if (pattern.test(norm)) {
          matched = header;
          break;
        }
      }
      if (matched) break;
    }
  }

  // Store in cache for subsequent O(1) lookups
  if (!customAliases && typeof headers === 'object') {
    let cachedMap = headerSemanticsCache.get(headers);
    if (!cachedMap) {
      cachedMap = {};
      headerSemanticsCache.set(headers, cachedMap);
    }
    cachedMap[semantic] = matched;
  }

  return matched;
}
/**
 * Helper to find phone/whatsapp column
 */
export function findPhoneColumn(headers: string[], customAliases?: Record<string, string[]>): string | undefined {
  if (!headers || !Array.isArray(headers) || headers.length === 0) return undefined;
  return findColumnBySemantic(headers, 'telefono', customAliases) 
    || headers.find(h => h && /tel|cel|phone|whatsapp|wsp|m[oó]vil|fono/i.test(String(h)));
}

/**
 * Helper to find email column
 */
export function findEmailColumn(headers: string[], customAliases?: Record<string, string[]>): string | undefined {
  if (!headers || !Array.isArray(headers) || headers.length === 0) return undefined;
  return findColumnBySemantic(headers, 'email', customAliases)
    || headers.find(h => h && /email|e-mail|correo|mail/i.test(String(h)));
}


/**
 * Etiquetas legibles por campo semantico. Las claves crudas de las hojas
 * (`FECHA_VENCIMIENTO`, `FRC_EVEN`) son identificadores de columna, no material
 * de lectura para el operario.
 */
export const FIELD_LABELS: Record<KnownFieldSemantic, string> = {
  id: 'ID', sku: 'SKU', descripcion: 'Descripción', fecha_vc: 'Fecha Vencimiento',
  fecha_retiro: 'Fecha Retiro', mes: 'Mes', anio: 'Año', cantidad: 'Cantidad',
  lote: 'Lote', politica: 'Política', tipo_evento: 'Tipo de Evento', frc_bod: 'Bodega FRC',
  observacion: 'Observación', proveedor: 'Proveedor', rut_proveedor: 'RUT Proveedor', dias_anticipacion: 'Días Anticipación',
  dias_retiro: 'Días Retiro', n_traspaso: 'N° Traspaso', telefono: 'Teléfono', email: 'Email',
  categoria: 'Categoría', mundo: 'Mundo', pm: 'PM', ubicacion: 'Ubicación', local: 'Local',
  venta: 'Venta', ingreso: 'Ingreso', egreso: 'Egreso', inv_inicial: 'Inv. Inicial',
  stock_min: 'Stock Mínimo', stock_max: 'Stock Máximo', stock_critico: 'Stock Crítico',
};

/**
 * Orden de lectura operativo, no el orden de columnas de la hoja: identidad del
 * producto, luego lo que decide una accion (vencimiento/politica), luego el
 * evento, y al final metricas y contacto.
 */
const DISPLAY_ORDER: KnownFieldSemantic[] = [
  'id', 'sku', 'descripcion', 'rut_proveedor', 'proveedor', 'categoria', 'mundo', 'pm', 'local', 'ubicacion',
  'fecha_vc', 'fecha_retiro', 'mes', 'anio', 'cantidad', 'lote', 'politica',
  'tipo_evento', 'frc_bod', 'n_traspaso', 'observacion', 'dias_anticipacion', 'dias_retiro',
  'inv_inicial', 'stock_min', 'stock_max', 'stock_critico', 'ingreso', 'egreso', 'venta',
  'telefono', 'email',
];

/**
 * Campos semanticos en orden de lectura operativo, con su etiqueta legible.
 * Fuente unica para cualquier UI que liste el diccionario (el editor de alias
 * llevaba su propia copia recortada a 14 de 31 y no dejaba personalizar las
 * semanticas de inventario/ERP: `local`, `venta`, `ingreso`, `egreso`,
 * `inv_inicial`, `stock_min/max/critico`).
 */
export const SEMANTIC_FIELD_OPTIONS: Array<{ key: KnownFieldSemantic; label: string }> =
  DISPLAY_ORDER.map(key => ({ key, label: FIELD_LABELS[key] }));


function semanticOf(header: string, customAliases?: Record<string, string[]>): KnownFieldSemantic | undefined {
  if (!header) return undefined;
  return DISPLAY_ORDER.find(s => findColumnBySemantic([header], s, customAliases) === header);
}

function humanizeHeader(header: string): string {
  return String(header).replace(/_/g, ' ').trim()
    .toLowerCase()
    .replace(/(^|\s)([a-záéíóúñ])/g, (_m, sp, c) => sp + c.toUpperCase());
}

/** Etiqueta legible de una columna, cayendo a la clave humanizada si no se reconoce. */
export function getFieldLabel(header: string, customAliases?: Record<string, string[]>): string {
  const semantic = semanticOf(header, customAliases);
  return semantic ? FIELD_LABELS[semantic] : humanizeHeader(header);
}

/** Ordena las claves de un registro para mostrarlas en secuencia operativa. */
export function orderFieldsForDisplay(keys: string[], customAliases?: Record<string, string[]>): string[] {
  const rank = (k: string) => {
    const s = semanticOf(k, customAliases);
    const i = s ? DISPLAY_ORDER.indexOf(s) : -1;
    return i === -1 ? DISPLAY_ORDER.length : i;
  };
  return [...keys].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/**
 * Resuelve el nombre exacto de la columna presente en los encabezados reales de la hoja,
 * tolerando variaciones de mayúsculas/minúsculas, espacios, columnas virtuales del esquema
 * y alias semánticos conocidos (ej. 'proveedor' -> 'RUT PROVEEDOR' o 'PROVEEDOR').
 */
export function resolveColumnInHeaders(
  col: string | undefined | null,
  headers: string[],
  schemaForTable?: Record<string, any>,
  customAliases?: Record<string, string[]>
): string | null {
  if (!col || col === 'none') return null;
  const safeHeaders = Array.isArray(headers) ? headers : [];

  // 1. Coincidencia exacta directa en headers
  if (safeHeaders.includes(col)) return col;

  // 2. Coincidencia exacta en columnas virtuales / calculadas del esquema
  if (schemaForTable && schemaForTable[col]) return col;

  // 3. Coincidencia insensible a mayúsculas/minúsculas y espacios en headers
  const normalized = col.trim().toLowerCase();
  const directHeaderMatch = safeHeaders.find(h => h.trim().toLowerCase() === normalized);
  if (directHeaderMatch) return directHeaderMatch;

  // 4. Coincidencia insensible en columnas del esquema
  if (schemaForTable) {
    const schemaMatch = Object.keys(schemaForTable).find(k => k.trim().toLowerCase() === normalized);
    if (schemaMatch) return schemaMatch;
  }

  // 5. Coincidencia semántica inteligente (si col coincide con una clave semántica conocida)
  if (normalized in FIELD_PATTERNS) {
    const semanticMatch = findColumnBySemantic(safeHeaders, normalized as KnownFieldSemantic, customAliases);
    if (semanticMatch) return semanticMatch;
  }

  // Comprobar si col es semántico de alguna columna existente
  for (const h of safeHeaders) {
    const sem = semanticOf(h, customAliases);
    if (sem && (sem === normalized || FIELD_PATTERNS[sem]?.some(p => p.test(col) || p.test(normalized)))) {
      return h;
    }
  }

  // 6. Normalización sin guiones ni caracteres especiales
  const alphaOnly = normalized.replace(/[^a-z0-9]/g, '');
  if (alphaOnly) {
    const looseMatch = safeHeaders.find(h => h.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === alphaOnly);
    if (looseMatch) return looseMatch;
  }

  return col;
}


