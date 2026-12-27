/**
 * Parser puro de códigos farmacéuticos GS1 DataMatrix / GS1-128 (Zero-DOM).
 * Extrae:
 * - (01) GTIN-14 y candidato EAN-13 (removiendo el cero inicial si aplica)
 * - (17) Fecha de vencimiento YYMMDD (regla GS1: DD = 00 significa último día del mes)
 * - (10) Lote / Batch
 * - (21) Número de serie
 *
 * Soporta tres representaciones reales de pistolas y cámaras en farmacia:
 * 1. Formato legible con paréntesis: "(01)07801234567890(17)270630(10)LOT123"
 * 2. Formato con separador FNC1 / GS (\u001D): "01078012345678901727063010LOT123\u001D21SER456"
 * 3. Formato plano sin separadores cuando (01) y (17) preceden a (10) o (21).
 */

export interface Gs1ParseResult {
  isGs1: boolean;
  raw: string;
  gtin14?: string;
  ean13Candidate?: string;
  lookupCandidates: string[];
  expiryDate?: Date | null;
  expiryIso?: string;
  expiryDisplay?: string;
  yyyy?: string;
  mm?: string;
  lot?: string;
  serial?: string;
}

const GS_CHAR = '\u001D';

function buildExpiryFromYyMmDd(yyMmDd: string): {
  date: Date;
  iso: string;
  display: string;
  yyyy: string;
  mm: string;
} | null {
  if (!/^\d{6}$/.test(yyMmDd)) return null;
  const yy = parseInt(yyMmDd.slice(0, 2), 10);
  const mmNum = parseInt(yyMmDd.slice(2, 4), 10);
  const ddNum = parseInt(yyMmDd.slice(4, 6), 10);

  if (mmNum < 1 || mmNum > 12) return null;

  // Regla GS1: ventana 2000-2099 para farmacia actual
  const year = 2000 + yy;
  // Regla GS1: día 00 significa último día del mes
  const lastDayOfMonth = new Date(year, mmNum, 0).getDate();
  const day = ddNum === 0 ? lastDayOfMonth : ddNum;

  if (day < 1 || day > lastDayOfMonth) return null;

  const date = new Date(year, mmNum - 1, day);
  date.setHours(0, 0, 0, 0);

  const yyyy = String(year);
  const mm = String(mmNum).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return {
    date,
    iso: `${yyyy}-${mm}-${dd}`,
    display: `${dd}/${mm}/${yyyy}`,
    yyyy,
    mm
  };
}

function finalizeGs1Result(
  raw: string,
  gtin14: string | undefined,
  expiryYyMmDd: string | undefined,
  lot: string | undefined,
  serial: string | undefined
): Gs1ParseResult {
  const cleanGtin = gtin14 && /^\d{14}$/.test(gtin14) ? gtin14 : undefined;
  const ean13Candidate = cleanGtin && cleanGtin.startsWith('0') ? cleanGtin.slice(1) : undefined;

  const lookupCandidates: string[] = [];
  if (ean13Candidate) lookupCandidates.push(ean13Candidate);
  if (cleanGtin) lookupCandidates.push(cleanGtin);
  if (cleanGtin) {
    const trimmedZeros = cleanGtin.replace(/^0+/, '');
    if (trimmedZeros && !lookupCandidates.includes(trimmedZeros)) {
      lookupCandidates.push(trimmedZeros);
    }
  }

  const expiry = expiryYyMmDd ? buildExpiryFromYyMmDd(expiryYyMmDd) : null;
  const cleanLot = lot ? lot.trim().toUpperCase() : undefined;
  const cleanSerial = serial ? serial.trim() : undefined;

  return {
    isGs1: Boolean(cleanGtin || expiry || cleanLot || cleanSerial),
    raw,
    gtin14: cleanGtin,
    ean13Candidate,
    lookupCandidates: lookupCandidates.length > 0 ? lookupCandidates : [raw.trim()],
    expiryDate: expiry?.date || null,
    expiryIso: expiry?.iso,
    expiryDisplay: expiry?.display,
    yyyy: expiry?.yyyy,
    mm: expiry?.mm,
    lot: cleanLot || undefined,
    serial: cleanSerial || undefined
  };
}

function parseParenthesizedGs1(input: string): Gs1ParseResult | null {
  if (!/^\(\d{2,4}\)/.test(input) && !/\(01\)/.test(input)) return null;

  const tokenRegex = /\((\d{2,4})\)([^()]+)/g;
  const fields: Record<string, string> = {};
  let match: RegExpExecArray | null;
  let foundAny = false;

  while ((match = tokenRegex.exec(input)) !== null) {
    foundAny = true;
    fields[match[1]] = match[2].replaceAll(GS_CHAR, '').trim();
  }

  if (!foundAny) return null;
  if (!fields['01'] && !fields['17'] && !fields['10'] && !fields['21']) return null;

  return finalizeGs1Result(input, fields['01'], fields['17'], fields['10'], fields['21']);
}

function parseRawGs1Stream(raw: string): Gs1ParseResult | null {
  // Remove optional GS1 symbology identifier prefix (]d2, ]C1, ]e0, ]Q3)
  let s = raw.replace(/^\](?:d2|C1|e0|Q3)/i, '');
  // Strip leading FNC1/GS separator if present
  if (s.startsWith(GS_CHAR)) s = s.slice(1);

  // Must start with a valid GS1 AI we care about and be longer than a normal EAN-13
  if (s.length <= 16 || !/^(01\d{14}|17\d{6}|10|21)/.test(s)) {
    return null;
  }

  let gtin14: string | undefined;
  let expiryYyMmDd: string | undefined;
  let lot: string | undefined;
  let serial: string | undefined;

  let i = 0;
  let guard = 0;
  while (i < s.length && guard < 12) {
    guard++;
    if (s[i] === GS_CHAR) {
      i++;
      continue;
    }

    const ai2 = s.slice(i, i + 2);
    if (ai2 === '01' && i + 16 <= s.length && /^\d{14}$/.test(s.slice(i + 2, i + 16))) {
      gtin14 = s.slice(i + 2, i + 16);
      i += 16;
      continue;
    }
    if (ai2 === '17' && i + 8 <= s.length && /^\d{6}$/.test(s.slice(i + 2, i + 8))) {
      expiryYyMmDd = s.slice(i + 2, i + 8);
      i += 8;
      continue;
    }
    if (ai2 === '11' && i + 8 <= s.length && /^\d{6}$/.test(s.slice(i + 2, i + 8))) {
      // Manufacturing date (fixed 6 digits) — skip cleanly
      i += 8;
      continue;
    }
    if (ai2 === '30' || ai2 === '37') {
      // Variable-length count — read until GS
      const nextGs = s.indexOf(GS_CHAR, i + 2);
      i = nextGs === -1 ? s.length : nextGs + 1;
      continue;
    }
    if (ai2 === '10' || ai2 === '21') {
      const restStart = i + 2;
      const nextGs = s.indexOf(GS_CHAR, restStart);
      if (nextGs !== -1) {
        const val = s.slice(restStart, nextGs).trim();
        if (ai2 === '10') lot = val;
        else serial = val;
        i = nextGs + 1;
        continue;
      }

      // No GS separator: consume to end (or stop if an explicit GS1 boundary for AI 17 appears after lot)
      const tail = s.slice(restStart).trim();
      if (ai2 === '10') lot = tail;
      else serial = tail;
      break;
    }

    // Unknown AI — abort raw parsing safely to avoid corrupting lot/serial
    break;
  }

  if (!gtin14 && !expiryYyMmDd) return null;
  // Require at least one additional GS1 field beyond a plain 16-char string starting with 01
  if (gtin14 && !expiryYyMmDd && !lot && !serial) return null;

  return finalizeGs1Result(raw, gtin14, expiryYyMmDd, lot, serial);
}

/**
 * Parsea cualquier lectura de escáner (GS1 DataMatrix, GS1-128, EAN-13, UPC o SKU interno).
 * Nunca lanza excepciones: ante un código normal devuelve `isGs1: false` y `lookupCandidates: [code]`.
 */
export function parseGs1Barcode(rawInput: string | null | undefined): Gs1ParseResult {
  const raw = String(rawInput ?? '').trim();
  if (!raw) {
    return { isGs1: false, raw: '', lookupCandidates: [] };
  }

  const parenResult = parseParenthesizedGs1(raw);
  if (parenResult && parenResult.isGs1) {
    return parenResult;
  }

  const rawResult = parseRawGs1Stream(raw);
  if (rawResult && rawResult.isGs1) {
    return rawResult;
  }

  return {
    isGs1: false,
    raw,
    lookupCandidates: [raw]
  };
}

/**
 * Genera una etiqueta legible de resumen para mostrar en pantalla tras leer un GS1 DataMatrix.
 */
export function formatGs1Summary(result: Gs1ParseResult): string {
  if (!result.isGs1) return result.raw;
  const parts: string[] = [];
  if (result.ean13Candidate) parts.push(`EAN ${result.ean13Candidate}`);
  else if (result.gtin14) parts.push(`GTIN ${result.gtin14}`);
  if (result.expiryDisplay) parts.push(`Vto ${result.expiryDisplay}`);
  if (result.lot) parts.push(`Lote ${result.lot}`);
  return parts.join(' • ');
}
