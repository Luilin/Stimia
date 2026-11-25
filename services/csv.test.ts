import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from './csv';

describe('csvCell', () => {
  it('racchiude sempre il valore tra virgolette', () => {
    expect(csvCell('ciao')).toBe('"ciao"');
  });

  it('raddoppia le virgolette interne', () => {
    expect(csvCell('tubo "DN 100"')).toBe('"tubo ""DN 100"""');
  });

  it('gestisce valori mancanti', () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell(12.5)).toBe('"12.5"');
  });
});

describe('buildCsv', () => {
  it('usa il punto e virgola, va a capo in CRLF e aggiunge il BOM UTF-8', () => {
    const csv = buildCsv([
      ['Codice', 'Descrizione'],
      ['A.01', 'Scavo "a mano"'],
    ]);

    expect(csv).toBe('\uFEFF"Codice";"Descrizione"\r\n"A.01";"Scavo ""a mano"""\r\n');
  });
});
