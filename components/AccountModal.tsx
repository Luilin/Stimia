import React, { useEffect, useState } from 'react';
import { KeyRound, LogOut, MailCheck, ShieldAlert, ShieldCheck, Smartphone, Trash2, X, Loader2, HardDrive, Bug, Download, Copy } from 'lucide-react';
import { SUPABASE_MODE } from '../services/mode';
import { DialogOverlay } from './ui/DialogOverlay';
import { prefetchOfflineDependencies } from '../services/offlinePrefetch';
import { downloadBlob } from '../services/download';
import { clearErrorLog, errorLogText, getRecentErrors } from '../services/errorReporting';
import {
  deleteAccount,
  resendConfirmation,
  signOutEverywhere,
  updatePassword,
} from '../services/auth';
import {
  MfaStatus,
  TotpEnrollment,
  enrollTotp,
  getCurrentSessionInfo,
  getMfaStatus,
  signOutOtherSessions,
  unenrollTotp,
  verifyTotp,
} from '../services/mfa';

interface Props {
  email: string;
  onClose: () => void;
  onSignedOut: () => void;
}

type Message = { type: 'ok' | 'error'; text: string } | null;

export const AccountModal: React.FC<Props> = ({ email, onClose, onSignedOut }) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [storageLabel, setStorageLabel] = useState('');
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null);
  const [mfaSetup, setMfaSetup] = useState<TotpEnrollment | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [sessionInfo, setSessionInfo] = useState<{ lastSignInAt?: number; userAgent?: string } | null>(null);
  const [errorCount, setErrorCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    navigator.storage?.estimate?.()
      .then(({ usage, quota }) => {
        if (cancelled || !quota) return;
        const used = ((usage || 0) / 1024 / 1024).toFixed(1);
        const total = (quota / 1024 / 1024).toFixed(0);
        setStorageLabel(`${used} MB usati su circa ${total} MB disponibili`);
      })
      .catch(() => undefined);

    setErrorCount(getRecentErrors().length);

    if (SUPABASE_MODE) {
      getMfaStatus().then(status => { if (!cancelled) setMfaStatus(status); }).catch(() => undefined);
      getCurrentSessionInfo().then(info => { if (!cancelled) setSessionInfo(info); }).catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const handlePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'La password deve avere almeno 6 caratteri.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'Le due password non coincidono.' });
      return;
    }
    setBusy('password');
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setMessage({ type: 'ok', text: 'Password aggiornata.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Impossibile aggiornare la password.' });
    } finally {
      setBusy(null);
    }
  };

  const handleResend = async () => {
    setMessage(null);
    setBusy('resend');
    try {
      await resendConfirmation(email);
      setMessage({ type: 'ok', text: 'Email di conferma inviata (controlla anche lo spam).' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Invio non riuscito.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSignOutEverywhere = async () => {
    if (!window.confirm('Uscire da tutti i dispositivi collegati?')) return;
    setBusy('logout');
    try {
      await signOutEverywhere();
      onSignedOut();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Uscita non riuscita.' });
      setBusy(null);
    }
  };

  const handleEnrollMfa = async () => {
    setMessage(null);
    setBusy('mfa-enroll');
    try {
      const enrollment = await enrollTotp();
      setMfaSetup(enrollment);
      setMfaCode('');
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Attivazione MFA non riuscita.' });
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!mfaSetup) return;
    setMessage(null);
    setBusy('mfa-verify');
    try {
      await verifyTotp(mfaSetup.factorId, mfaCode);
      setMfaSetup(null);
      setMfaCode('');
      const status = await getMfaStatus();
      setMfaStatus(status);
      setMessage({ type: 'ok', text: 'Autenticazione a due fattori attivata.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Codice non valido.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDisableMfa = async (factorId: string) => {
    if (!window.confirm('Disattivare l’autenticazione a due fattori?')) return;
    setMessage(null);
    setBusy('mfa-disable');
    try {
      await unenrollTotp(factorId);
      setMfaStatus(await getMfaStatus());
      setMessage({ type: 'ok', text: 'Autenticazione a due fattori disattivata.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Disattivazione non riuscita.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSignOutOthers = async () => {
    setMessage(null);
    setBusy('mfa-sessions');
    try {
      await signOutOtherSessions();
      setMessage({ type: 'ok', text: 'Le altre sessioni sono state revocate.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Revoca non riuscita.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadErrors = () => {
    const text = errorLogText() || 'Nessun errore registrato.';
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `stimia_errori_${new Date().toISOString().slice(0, 10)}.txt`);
  };

  const handleClearErrors = () => {
    clearErrorLog();
    setErrorCount(0);
  };

  const copySecret = async () => {
    if (!mfaSetup) return;
    try {
      await navigator.clipboard.writeText(mfaSetup.secret);
      setMessage({ type: 'ok', text: 'Segreto copiato negli appunti.' });
    } catch {
      setMessage({ type: 'error', text: 'Copia non disponibile: seleziona il segreto manualmente.' });
    }
  };

  const handleOfflinePrefetch = async () => {
    setBusy('offline');
    setOfflineMessage(null);
    try {
      const results = await prefetchOfflineDependencies();
      const failed = results.filter(result => !result.ok).map(result => result.label);
      setOfflineMessage(
        failed.length === 0
          ? 'Tutti i componenti sono pronti per l’uso offline.'
          : `Non precaricati: ${failed.join(', ')}. Riprova con una connessione stabile.`,
      );
    } catch {
      setOfflineMessage('Precaricamento offline non riuscito.');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (deleteConfirm.trim().toUpperCase() !== 'ELIMINA') {
      setMessage({ type: 'error', text: 'Scrivi ELIMINA per confermare.' });
      return;
    }
    setBusy('delete');
    try {
      await deleteAccount();
      onSignedOut();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Eliminazione non riuscita.' });
      setBusy(null);
    }
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Account"
      className="fixed inset-0 z-[170] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Account</h2>
            <p className="truncate text-xs text-slate-500">{email || 'Utente locale'}</p>
          </div>
          <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi" title="Chiudi">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {message && (
            <div className={`rounded-lg border p-2.5 text-xs ${
              message.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}>
              {message.text}
            </div>
          )}

          {storageLabel && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <HardDrive size={13} /> {storageLabel}
            </p>
          )}

          <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-800">
              <HardDrive size={15} className="text-emerald-600" /> Uso offline
            </h3>
            <p className="mb-2 text-[11px] text-slate-500">
              Precarica Excel, PDF, backup ZIP e il motore di stampa per usarli anche senza connessione.
            </p>
            <button type="button" onClick={handleOfflinePrefetch} disabled={busy !== null} className="btn btn-neutral w-full">
              {busy === 'offline' ? <Loader2 size={16} className="animate-spin" /> : <HardDrive size={16} />}
              Prepara uso offline
            </button>
            {offlineMessage && (
              <p className="mt-2 text-[11px] text-slate-600">{offlineMessage}</p>
            )}
          </section>

          {!SUPABASE_MODE ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Modalità locale: l’account è simulato e i dati restano in questo browser.
            </p>
          ) : (
            <>
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800">
                  <KeyRound size={15} className="text-emerald-600" /> Cambia password
                </h3>
                <form onSubmit={handlePassword} className="space-y-2">
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="field"
                    placeholder="Nuova password (min. 6 caratteri)"
                    aria-label="Nuova password"
                    minLength={6}
                    autoComplete="new-password"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="field"
                    placeholder="Ripeti la nuova password"
                    aria-label="Ripeti la nuova password"
                    minLength={6}
                    autoComplete="new-password"
                  />
                  <button type="submit" disabled={busy !== null} className="btn btn-primary w-full">
                    {busy === 'password' ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
                    Aggiorna password
                  </button>
                </form>
              </section>

              <section className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800">
                  <MailCheck size={15} className="text-emerald-600" /> Email
                </h3>
                <button type="button" onClick={handleResend} disabled={busy !== null} className="btn btn-neutral w-full">
                  {busy === 'resend' ? <Loader2 size={16} className="animate-spin" /> : <MailCheck size={16} />}
                  Reinvia email di conferma
                </button>
              </section>

              <section className="border-t border-slate-100 pt-4">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800">
                  <ShieldCheck size={15} className="text-emerald-600" /> Autenticazione a due fattori
                </h3>
                {mfaSetup ? (
                  <form onSubmit={handleVerifyMfa} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                    <p className="text-[11px] text-slate-600">
                      Inquadra il QR con Google Authenticator, Authy o 1Password, poi inserisci il codice a 6 cifre.
                    </p>
                    <img src={mfaSetup.qrCode} alt="QR code per autenticazione a due fattori" className="mx-auto h-40 w-40 rounded-lg bg-white p-1" />
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 font-mono text-[11px] text-slate-700">{mfaSetup.secret}</code>
                      <button type="button" onClick={copySecret} className="btn btn-neutral btn-icon" title="Copia segreto" aria-label="Copia segreto">
                        <Copy size={14} />
                      </button>
                    </div>
                    <input
                      value={mfaCode}
                      onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="field text-center font-mono text-lg tracking-[0.4em]"
                      placeholder="000000"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-label="Codice a 6 cifre"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (mfaSetup) void unenrollTotp(mfaSetup.factorId).catch(() => undefined);
                          setMfaSetup(null);
                          setMfaCode('');
                        }}
                        className="btn btn-neutral flex-1"
                      >
                        Annulla
                      </button>
                      <button type="submit" disabled={busy !== null || mfaCode.length !== 6} className="btn btn-primary flex-1">
                        {busy === 'mfa-verify' ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                        Conferma
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2">
                    {(mfaStatus?.factors || []).filter(factor => (factor as any).factor_type === 'totp' || (factor as any).type === 'totp').map(factor => (
                      <div key={factor.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-700">{(factor as any).friendly_name || 'App authenticator'}</div>
                          <div className="text-[10px] uppercase tracking-wide text-emerald-600">{(factor as any).status || 'attivo'}</div>
                        </div>
                        <button type="button" onClick={() => handleDisableMfa(factor.id)} disabled={busy !== null} className="btn btn-ghost text-red-600">
                          Disattiva
                        </button>
                      </div>
                    ))}
                    {!(mfaStatus?.factors || []).some(factor => (factor as any).factor_type === 'totp' && (factor as any).status === 'verified') && (
                      <button type="button" onClick={handleEnrollMfa} disabled={busy !== null} className="btn btn-neutral w-full">
                        {busy === 'mfa-enroll' ? <Loader2 size={16} className="animate-spin" /> : <Smartphone size={16} />}
                        Attiva 2FA con app authenticator
                      </button>
                    )}
                    <p className="text-[11px] text-slate-500">
                      {sessionInfo?.lastSignInAt
                        ? `Ultimo accesso: ${new Date(sessionInfo.lastSignInAt).toLocaleString('it-IT')}`
                        : 'Sessione corrente attiva'}
                    </p>
                    <button type="button" onClick={handleSignOutOthers} disabled={busy !== null} className="btn btn-neutral w-full">
                      {busy === 'mfa-sessions' ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
                      Esci dagli altri dispositivi
                    </button>
                  </div>
                )}
              </section>

              <section className="border-t border-slate-100 pt-4">
                <button type="button" onClick={handleSignOutEverywhere} disabled={busy !== null} className="btn btn-neutral w-full">
                  {busy === 'logout' ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
                  Esci da tutti i dispositivi
                </button>
              </section>

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Bug size={15} className="text-slate-600" /> Diagnostica
                </h3>
                <p className="mb-2 text-[11px] text-slate-500">
                  {errorCount === 0 ? 'Nessun errore registrato di recente.' : `${errorCount} errori registrati di recente.`}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={handleDownloadErrors} className="btn btn-neutral flex-1">
                    <Download size={14} /> Scarica log
                  </button>
                  <button type="button" onClick={handleClearErrors} disabled={errorCount === 0} className="btn btn-neutral">
                    Svuota
                  </button>
                </div>
              </section>

              <section className="rounded-xl border border-red-200 bg-red-50/60 p-3">
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-red-700">
                  <ShieldAlert size={15} /> Elimina account
                </h3>
                <p className="mb-2 text-[11px] text-red-600">
                  Elimina definitivamente account, progetti, allegati e prezzari. L’operazione non può essere annullata.
                </p>
                <input
                  value={deleteConfirm}
                  onChange={(event) => setDeleteConfirm(event.target.value)}
                  className="field mb-2"
                  placeholder="Scrivi ELIMINA per confermare"
                  aria-label="Scrivi ELIMINA per confermare l'eliminazione dell'account"
                />
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={busy !== null || deleteConfirm.trim().toUpperCase() !== 'ELIMINA'}
                  className="btn w-full bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busy === 'delete' ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  Elimina account
                </button>
              </section>
            </>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-4 py-3 sm:px-5">
          <button onClick={onClose} className="btn btn-neutral">Chiudi</button>
        </div>
      </div>
    </DialogOverlay>
  );
};
