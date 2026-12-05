/**
 * Lecture d'un fichier tableur exporté en CSV (Excel français : séparateur « ; », LibreOffice / Google Sheets : « , »).
 * Sans dépendance, avec des limites strictes (un fichier ne peut pas faire tomber le serveur) et une protection contre
 * l'injection de formule (voir `isFormulaLike`).
 */

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 Mo
export const MAX_CSV_ROWS = 5000;
export const MAX_CSV_COLUMNS = 40;
export const MAX_CELL_LENGTH = 2000;

export type CsvTable = {
  delimiter: ';' | ',' | '\t';
  /** lignes de données (en-tête comprise) */
  rows: string[][];
  /** numéro de ligne du fichier (à partir de 1) où commence chaque ligne de `rows` */
  lines: number[];
};

export type CsvResult = { ok: true; table: CsvTable } | { ok: false; error: string };

/** Choisit le séparateur le plus fréquent dans la première ligne non vide (hors guillemets). */
function detectDelimiter(text: string): ';' | ',' | '\t' {
  let inQuotes = false;
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let seenContent = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (seenContent) break;
    } else if (!inQuotes) {
      seenContent = seenContent || ch.trim() !== '';
      if (ch in counts) counts[ch]!++;
    }
  }
  if (counts[';']! >= counts[',']! && counts[';']! >= counts['\t']! && counts[';']! > 0) return ';';
  if (counts['\t']! > counts[',']!) return '\t';
  if (counts[',']! > 0) return ',';
  return ';';
}

export function parseCsv(input: string): CsvResult {
  if (typeof input !== 'string') return { ok: false, error: 'Fichier illisible.' };
  if (new TextEncoder().encode(input).length > MAX_CSV_BYTES) return { ok: false, error: `Fichier trop lourd (${MAX_CSV_BYTES / 1024 / 1024} Mo maximum).` };
  const text = input.replace(/^﻿/, ''); // BOM d'Excel
  if (text.includes('\u0000')) return { ok: false, error: 'Ce fichier n’est pas un fichier texte CSV.' };
  if (text.trim() === '') return { ok: false, error: 'Le fichier est vide.' };

  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  const lines: number[] = [];

  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let fieldWasQuoted = false;

  const endField = () => {
    row.push(field);
    field = '';
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    // une ligne entièrement vide est ignorée
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row);
      lines.push(rowLine);
    }
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
    } else if (ch === '"' && field === '' && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
    } else if (ch === delimiter) {
      endField();
      if (row.length > MAX_CSV_COLUMNS) return { ok: false, error: `Trop de colonnes (${MAX_CSV_COLUMNS} au maximum), à la ligne ${line}.` };
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      field += ch;
    }
    if (field.length > MAX_CELL_LENGTH) return { ok: false, error: `Une cellule dépasse ${MAX_CELL_LENGTH} caractères, à la ligne ${line}.` };
    if (rows.length > MAX_CSV_ROWS) return { ok: false, error: `Trop de lignes (${MAX_CSV_ROWS} au maximum).` };
  }
  if (inQuotes) return { ok: false, error: `Guillemets non fermés : la cellule commencée à la ligne ${rowLine} ne se termine jamais.` };
  if (field !== '' || row.length > 0) endRow();
  if (row.length > MAX_CSV_COLUMNS) return { ok: false, error: `Trop de colonnes (${MAX_CSV_COLUMNS} au maximum).` };
  if (rows.length === 0) return { ok: false, error: 'Le fichier ne contient aucune ligne.' };
  if (rows.length > MAX_CSV_ROWS) return { ok: false, error: `Trop de lignes (${MAX_CSV_ROWS} au maximum).` };
  return { ok: true, table: { delimiter, rows, lines } };
}

/**
 * Injection de formule : une cellule qui commence par = + - @ (ou une tabulation / un retour chariot) est interprétée
 * comme une FORMULE quand quelqu'un rouvre un export dans Excel ou LibreOffice (ex. =CMD|…, =HYPERLINK(…)).
 * On refuse ces valeurs dans les champs de texte à l'import, pour qu'aucun export futur (commandes, carte) ne les propage.
 */
export const isFormulaLike = (value: string): boolean => /^[\t\r ]*[=+\-@]/.test(value) || /^[\t\r]/.test(value);

/** Écrit une cellule dans un CSV (guillemets si besoin) en neutralisant toute valeur qui ressemble à une formule. */
export function csvCell(value: string, delimiter: ';' | ',' = ';'): string {
  const safe = isFormulaLike(value) ? `'${value}` : value;
  return /["\r\n]/.test(safe) || safe.includes(delimiter) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
