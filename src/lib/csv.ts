/** Aides pour les exports CSV destinés à un tableur français (Excel / LibreOffice) : séparateur « ; », virgule décimale, UTF-8 avec BOM. */

/** Entoure de guillemets et neutralise l'injection de formules (=, +, -, @) à l'ouverture dans un tableur. */
export function csvCell(v: string | number): string {
  const s = String(v);
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** 1234 centimes → « 12,34 » (virgule décimale, deux décimales, jamais de notation exponentielle). */
export function csvEuros(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  return sign + Math.floor(abs / 100) + ',' + String(abs % 100).padStart(2, '0');
}

export const CSV_BOM = '﻿';

export function csvResponse(body: string, filename: string): Response {
  return new Response(CSV_BOM + body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + filename + '"',
      'Cache-Control': 'no-store',
    },
  });
}
