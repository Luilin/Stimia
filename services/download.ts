/**
 * Scarica un Blob come file.
 *
 * L'URL temporaneo viene revocato solo dopo qualche secondo: revocarlo subito
 * dopo il click può interrompere il download in alcuni browser (Firefox/Safari).
 * Il link viene aggiunto al DOM perché alcuni browser ignorano il click su un
 * elemento non collegato al documento.
 */
export function downloadBlob(blob: Blob, fileName: string, revokeDelayMs = 5000): void {
  if (typeof document === 'undefined') return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
}
