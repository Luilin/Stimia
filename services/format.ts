/** Formattazioni condivise per interfaccia, stampe e documenti. */

const amountFormatter = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Importo con simbolo euro: "€ 1.234,56". */
export const currency = (value: number): string => `€ ${amountFormatter.format(value)}`;

/** Numero con due decimali e separatori italiani, senza simbolo: "1.234,56". */
export const decimal = (value: number): string => amountFormatter.format(value);

/** Arrotonda a due decimali (evita errori di virgola mobile nelle somme). */
export const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Data breve in italiano: "31/12/2026". */
export const formatDate = (timestamp: number): string => new Date(timestamp).toLocaleDateString('it-IT');

/** Data breve con trattino per i valori mancanti: "31/12/2026" oppure "—". */
export const dateLabel = (timestamp?: number): string => (timestamp ? formatDate(timestamp) : '—');
