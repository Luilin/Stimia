import { describe, expect, it } from 'vitest';
import { isMissingRpcError } from './schemaVersion';

describe('isMissingRpcError', () => {
  it('riconosce la funzione RPC assente dal codice PostgREST', () => {
    expect(isMissingRpcError({ code: 'PGRST202', message: 'qualcosa' })).toBe(true);
  });

  it('riconosce il messaggio di funzione inesistente', () => {
    expect(isMissingRpcError({ message: "Could not find the function public.stimia_schema_version" })).toBe(true);
    expect(isMissingRpcError({ message: 'function public.stimia_schema_version does not exist' })).toBe(true);
  });

  it('non confonde errori di rete o permessi con una migrazione mancante', () => {
    expect(isMissingRpcError({ message: 'Failed to fetch' })).toBe(false);
    expect(isMissingRpcError({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(isMissingRpcError(null)).toBe(false);
    expect(isMissingRpcError(undefined)).toBe(false);
  });
});
