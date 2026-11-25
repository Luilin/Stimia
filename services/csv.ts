/**
 * Costruisce file CSV compatibili con Excel italiano.
 *
 * - delimiter: punto e virgola (separatore decimale italiano)
 * - BOM UTF-8: senza di esso Excel può mostrare accenti e simboli corrotti
 * - le virgolette nei valori vengono raddoppiate secondo RFC 4180
 */

export function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsv(rows: unknown[][], delimiter = ';'): string {
  const lines = rows.map(row => row.map(csvCell).join(delimiter));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function csvBlob(rows: unknown[][], delimiter = ';'): Blob {
  return new Blob([buildCsv(rows, delimiter)], { type: 'text/csv;charset=utf-8;' });
}
