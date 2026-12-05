import { Factor } from '@supabase/supabase-js';
import { supabase } from './supabase';

export interface MfaStatus {
  factors: Factor[];
  currentLevel: string | null;
  nextLevel: string | null;
  required: boolean;
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

/** Stato MFA dell'utente e fattori TOTP verificati. */
export async function getMfaStatus(): Promise<MfaStatus> {
  if (!supabase) {
    return { factors: [], currentLevel: null, nextLevel: null, required: false };
  }

  const [factorsResult, levelResult] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (factorsResult.error) throw new Error(factorsResult.error.message);
  if (levelResult.error) throw new Error(levelResult.error.message);

  const factors = factorsResult.data?.all || [];
  const currentLevel = levelResult.data?.currentLevel || null;
  const nextLevel = levelResult.data?.nextLevel || null;

  return {
    factors,
    currentLevel,
    nextLevel,
    required: nextLevel === 'aal2' && currentLevel !== 'aal2',
  };
}

/** Avvia l'iscrizione TOTP e restituisce QR, segreto e URI otpauth. */
export async function enrollTotp(friendlyName = 'Stimia'): Promise<TotpEnrollment> {
  if (!supabase) throw new Error('Supabase non configurato.');
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName });
  if (error || !data) throw new Error(error?.message || 'Iscrizione MFA non riuscita.');
  if (data.type !== 'totp' || !data.totp) throw new Error('Il provider non ha restituito un fattore TOTP.');

  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

/** Verifica un codice TOTP (iscription o login). */
export async function verifyTotp(factorId: string, code: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configurato.');
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) throw new Error('Inserisci il codice a 6 cifre.');

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
  if (error) throw new Error(error.message);
}

/** Disattiva un fattore MFA verificato. */
export async function unenrollTotp(factorId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configurato.');
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw new Error(error.message);
}

/** Revoca tutte le altre sessioni dell'utente. */
export async function signOutOtherSessions(): Promise<void> {
  if (!supabase) throw new Error('Supabase non configurato.');
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  if (error) throw new Error(error.message);
}

export interface CurrentSessionInfo {
  email?: string;
  createdAt?: number;
  lastSignInAt?: number;
  userAgent?: string;
}

/** Metadati della sessione corrente (Supabase non espone l'elenco di tutte le sessioni). */
export async function getCurrentSessionInfo(): Promise<CurrentSessionInfo | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;

  const user = data.session.user;
  return {
    email: user.email || undefined,
    createdAt: user.created_at ? new Date(user.created_at).getTime() : undefined,
    lastSignInAt: user.last_sign_in_at ? new Date(user.last_sign_in_at).getTime() : undefined,
    userAgent: typeof navigator === 'undefined' ? undefined : navigator.userAgent,
  };
}
