import { describe, expect, it } from 'vitest';
import { currency, dateLabel, decimal, formatDate, round2 } from './format';

describe('formattazione importi', () => {
  it('formatta gli importi in euro con due decimali', () => {
    expect(currency(12345.5)).toBe('€ 12.345,50');
    expect(currency(0)).toBe('€ 0,00');
  });

  it('formatta i numeri senza simbolo', () => {
    expect(decimal(12345.5)).toBe('12.345,50');
  });

  it('arrotonda a due decimali', () => {
    expect(round2(10.005)).toBe(10.01);
    expect(round2(2.675)).toBe(2.68);
  });
});

describe('formattazione date', () => {
  it('usa il formato italiano', () => {
    const timestamp = new Date(2026, 0, 5, 12, 0, 0).getTime();
    expect(formatDate(timestamp)).toBe('05/01/2026');
    expect(dateLabel(timestamp)).toBe('05/01/2026');
  });

  it('mostra un trattino per i valori mancanti', () => {
    expect(dateLabel(undefined)).toBe('—');
    expect(dateLabel(0)).toBe('—');
  });
});
