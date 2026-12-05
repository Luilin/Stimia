import { supabase } from './supabase';
import { SUPABASE_MODE } from './mode';

export interface AppErrorLog {
  id: string;
  at: number;
  message: string;
  stack?: string;
  context?: string;
  url?: string;
  userAgent?: string;
}

const STORAGE_KEY = 'stimia_error_log';
const MAX_ERRORS = 50;
let initialized = false;

function read(): AppErrorLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(errors: AppErrorLog[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(errors.slice(-MAX_ERRORS)));
  } catch {
    /* quota o storage disabilitato */
  }
}

function toLog(error: unknown, context?: string): AppErrorLog {
  const err = error instanceof Error ? error : new Error(String(error));
  return {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    message: err.message || 'Errore sconosciuto',
    stack: err.stack,
    context,
    url: typeof window === 'undefined' ? undefined : window.location.href,
    userAgent: typeof navigator === 'undefined' ? undefined : navigator.userAgent,
  };
}

/** Registra un errore in locale e, se autenticati, sul database (best effort). */
export function reportError(error: unknown, context?: string): AppErrorLog {
  const entry = toLog(error, context);
  const errors = read();
  errors.push(entry);
  write(errors);

  if (SUPABASE_MODE && supabase) {
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!data.session?.user) return;
        return supabase!.from('app_errors').insert({
          user_id: data.session.user.id,
          email: data.session.user.email || null,
          message: entry.message.slice(0, 1000),
          stack: entry.stack?.slice(0, 4000) || null,
          context: entry.context?.slice(0, 200) || null,
          url: entry.url?.slice(0, 500) || null,
          user_agent: entry.userAgent?.slice(0, 500) || null,
        });
      })
      .catch(() => undefined);
  }

  return entry;
}

export function getRecentErrors(): AppErrorLog[] {
  return read().sort((a, b) => b.at - a.at);
}

export function clearErrorLog(): void {
  write([]);
}

export function errorLogText(): string {
  return getRecentErrors()
    .map(entry => [
      new Date(entry.at).toISOString(),
      entry.context || '-',
      entry.message,
      entry.url || '',
      entry.stack || '',
    ].join('\n'))
    .join('\n\n---\n\n');
}

/** Installa i gestori globali una sola volta. */
export function initErrorReporting(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('error', event => {
    reportError(event.error || event.message, 'window.error');
  });

  window.addEventListener('unhandledrejection', event => {
    reportError(event.reason, 'unhandledrejection');
  });
}
