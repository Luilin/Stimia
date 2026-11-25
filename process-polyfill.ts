/*
 * Polyfill minimo di `process` richiesto da alcune librerie browser.
 *
 * È un modulo separato (non uno script inline) per mantenere la
 * Content-Security-Policy senza `unsafe-inline` sugli script. Viene caricato
 * prima dell'app: i moduli vengono eseguiti nell'ordine in cui compaiono.
 */
const scope = window as unknown as { process?: unknown };

if (!scope.process) {
  scope.process = {
    env: { NODE_ENV: 'production' },
    version: '',
    nextTick: (callback: () => void) => {
      window.setTimeout(callback, 0);
    },
  };
}

export {};
