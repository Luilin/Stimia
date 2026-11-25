import { describe, expect, it } from 'vitest';
import type { ActiveDimensions, Measurement } from '../types';
import { itemQuantity, measurementQuantity } from './costCalc';

const dims = (overrides: Partial<ActiveDimensions> = {}): ActiveDimensions => ({
  length: false,
  area: false,
  height: false,
  weight: false,
  ...overrides,
});

const measurement = (overrides: Partial<Measurement> = {}): Measurement => ({
  id: 'm1',
  name: 'Misura',
  factor: 1,
  length: 1,
  area: 1,
  height: 1,
  weight: 1,
  qty: 0,
  ...overrides,
});

describe('measurementQuantity', () => {
  it('senza dimensioni attive usa solo il numero di parti', () => {
    expect(measurementQuantity(dims(), measurement({ factor: 3, length: 99 }))).toBe(3);
  });

  it('moltiplica solo le dimensioni attive', () => {
    expect(measurementQuantity(dims({ length: true, height: true }), measurement({ factor: 2, length: 3, height: 4, area: 100 })))
      .toBe(24);
  });

  it('considera l\'area come dimensione unica', () => {
    expect(measurementQuantity(dims({ area: true }), measurement({ area: 12.5 }))).toBe(12.5);
  });

  it('tratta un factor mancante come 1', () => {
    expect(measurementQuantity(dims(), measurement({ factor: 0 }))).toBe(1);
  });
});

describe('itemQuantity', () => {
  it('somma tutte le righe di misura', () => {
    const item = {
      activeDimensions: dims({ length: true }),
      factor: 1,
      length: 1,
      area: 1,
      height: 1,
      weight: 1,
      measurements: [
        measurement({ factor: 2, length: 3 }),
        measurement({ id: 'm2', factor: 1, length: 4.5 }),
      ],
    };

    expect(itemQuantity(item)).toBe(10.5);
  });

  it('usa i campi della voce quando non ci sono misure', () => {
    const item = {
      activeDimensions: dims({ length: true, area: true }),
      factor: 2,
      length: 3,
      area: 4,
      height: 1,
      weight: 1,
      measurements: [],
    };

    expect(itemQuantity(item)).toBe(24);
  });

  it('restituisce zero per dati incompleti invece di NaN', () => {
    const item = {
      activeDimensions: dims({ length: true }),
      factor: 1,
      length: undefined as unknown as number,
      area: 1,
      height: 1,
      weight: 1,
      measurements: undefined,
    };

    expect(itemQuantity(item)).toBe(0);
  });
});
