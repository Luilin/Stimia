import { supabase } from './supabase';

/** Versione minima dello schema attesa dal client. */
export const EXPECTED_SCHEMA_VERSION = 5;

export type SchemaVersionCheck =
  | { status: 'ok'; version: number }
  /** La funzione non esiste: mancano le migrazioni. */
  | { status: 'missing' }
  /** Errore di rete o permessi: non è detto che lo schema sia vecchio. */
  | { status: 'error' };

/**
 * Riconosce l'errore PostgREST relativo a una funzione RPC inesistente
 * (migrazione non applicata) e lo distingue da un errore di rete/permessi.
 */
export function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === 'PGRST202') return true;
  return /could not find the function|function .* does not exist/i.test(error.message || '');
}

/** Legge la versione dello schema distinguendo migrazione assente ed errore. */
export async function checkRemoteSchemaVersion(): Promise<SchemaVersionCheck> {
  if (!supabase) return { status: 'missing' };
  try {
    const { data, error } = await supabase.rpc('stimia_schema_version');
    if (error) {
      return isMissingRpcError(error) ? { status: 'missing' } : { status: 'error' };
    }
    return typeof data === 'number' ? { status: 'ok', version: data } : { status: 'missing' };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Lettura semplificata: null se la funzione non esiste o il database non è
 * raggiungibile. Preferire `checkRemoteSchemaVersion` quando serve distinguere
 * i due casi.
 */
export async function getRemoteSchemaVersion(): Promise<number | null> {
  const check = await checkRemoteSchemaVersion();
  return check.status === 'ok' ? check.version : null;
}
