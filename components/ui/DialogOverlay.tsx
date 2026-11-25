import React, { useEffect, useRef } from 'react';

/**
 * Overlay per finestre modali con il comportamento atteso da mouse e tastiera:
 * ruolo dialog, chiusura con Esc, focus trap e ripristino del focus alla chiusura.
 *
 * Va usato al posto del div `fixed inset-0 ...` che avvolge il pannello.
 * I modali annidati funzionano: solo quello in cima risponde a Esc e Tab.
 */
interface Props {
  onClose: () => void;
  children: React.ReactNode;
  className: string;
  /** Nome accessibile del dialogo (se non si usa aria-labelledby). */
  label?: string;
  /** Id dell'elemento che intitola il dialogo. */
  labelledBy?: string;
  /** Id dell'elemento che descrive il dialogo. */
  describedBy?: string;
  /** Chiude il dialogo quando si clicca sullo sfondo (non sul pannello). */
  closeOnBackdropClick?: boolean;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let dialogCounter = 0;
let openDialogs: number[] = [];

function focusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    element =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.getClientRects().length > 0,
  );
}

export const DialogOverlay: React.FC<Props> = ({
  onClose,
  children,
  className,
  label,
  labelledBy,
  describedBy,
  closeOnBackdropClick = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const idRef = useRef(0);
  if (!idRef.current) idRef.current = ++dialogCounter;

  useEffect(() => {
    const dialogId = idRef.current;
    const container = containerRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    openDialogs.push(dialogId);

    // Se un campo ha già autoFocus non lo spostiamo; altrimenti entriamo nel dialogo.
    const focusFrame = window.requestAnimationFrame(() => {
      if (!container || container.contains(document.activeElement)) return;
      const focusable = focusableElements(container);
      (focusable[0] || container).focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== dialogId) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !container) return;

      const focusable = focusableElements(container);
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && container.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown, true);
      openDialogs = openDialogs.filter(id => id !== dialogId);

      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={className}
      role="dialog"
      aria-modal="true"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={-1}
      onClick={
        closeOnBackdropClick
          ? event => {
              if (event.target === event.currentTarget) onCloseRef.current();
            }
          : undefined
      }
    >
      {children}
    </div>
  );
};
