const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Converte un valore in testo sicuro per l'inserimento in HTML.
 * Accetta anche null/undefined (restituisce stringa vuota) così i documenti
 * generati (stampa, XML, email) non falliscono su campi opzionali.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => HTML_ESCAPES[char]);
}
