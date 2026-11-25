import type { ActiveDimensions, CostItem, Measurement } from '../types';

type DimensionValues = Pick<Measurement, 'factor' | 'length' | 'area' | 'height' | 'weight'>;

/**
 * Quantità di una singola misura: moltiplica solo le dimensioni attive per la
 * voce (lunghezza, area, altezza, peso) e applica il numero di parti (factor).
 * Senza dimensioni attive il risultato è il solo factor.
 */
export function measurementQuantity(activeDimensions: ActiveDimensions, measurement: DimensionValues): number {
  const factor = measurement.factor || 1;
  if (!activeDimensions.length && !activeDimensions.area && !activeDimensions.height && !activeDimensions.weight) {
    return factor;
  }

  let dimensions = 1;
  if (activeDimensions.length) dimensions *= measurement.length;
  if (activeDimensions.area) dimensions *= measurement.area;
  if (activeDimensions.height) dimensions *= measurement.height;
  if (activeDimensions.weight) dimensions *= measurement.weight;
  return factor * dimensions;
}

/**
 * Quantità complessiva di una voce di costo: somma le righe di misura oppure,
 * se non ci sono misure, usa i campi dimensionali della voce stessa.
 * Restituisce sempre un numero finito (0 per dati incompleti).
 */
export function itemQuantity(
  item: Pick<CostItem, 'measurements' | 'activeDimensions' | 'factor' | 'length' | 'area' | 'height' | 'weight'>,
): number {
  const total = item.measurements && item.measurements.length > 0
    ? item.measurements.reduce((sum, measurement) => sum + measurementQuantity(item.activeDimensions, measurement), 0)
    : measurementQuantity(item.activeDimensions, item);

  return Number.isFinite(total) ? total : 0;
}
