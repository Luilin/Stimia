import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bell, BellRing, CalendarClock, Check, Loader2, Mail, X } from 'lucide-react';
import { Project } from '../types';
import { collectNotifications } from '../services/notifications';
import { notificationPermission, requestNotificationPermission, showDueNotifications } from '../services/browserNotifications';
import { isEmailReminderConfigured, sendDeadlineDigest } from '../services/emailReminders';
import { DialogOverlay } from './ui/DialogOverlay';

interface Props {
  projects: Project[];
  userEmail: string;
  onClose: () => void;
  onOpenProject: (projectId: string) => void;
}

function dismissKey(email: string): string {
  return `stimia_notifications_dismissed_${(email || 'locale').toLowerCase()}`;
}

function readDismissed(email: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(dismissKey(email)) || '[]');
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(email: string, ids: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(dismissKey(email), JSON.stringify([...ids].slice(-300)));
  } catch {
    /* storage non disponibile */
  }
}

export const NotificationCenter: React.FC<Props> = ({ projects, userEmail, onClose, onOpenProject }) => {
  const [dismissed, setDismissed] = useState<Set<string>>(() => readDismissed(userEmail));
  const [permission, setPermission] = useState(notificationPermission());
  const [busy, setBusy] = useState<string | null>(null);
  const [systemMessage, setSystemMessage] = useState<string | null>(null);
  const all = useMemo(() => collectNotifications(projects), [projects]);
  const visible = all.filter(item => !dismissed.has(item.id));

  const dismiss = (ids: string[]) => {
    const next = new Set(dismissed);
    ids.forEach(id => next.add(id));
    setDismissed(next);
    writeDismissed(userEmail, next);
  };

  const open = (projectId: string) => {
    onOpenProject(projectId);
    onClose();
  };

  const enableBrowserNotifications = async () => {
    setBusy('browser');
    setSystemMessage(null);
    try {
      const result = await requestNotificationPermission();
      setPermission(result);
      if (result === 'granted') {
        const shown = showDueNotifications(visible);
        setSystemMessage(shown > 0 ? `Mostrate ${shown} notifiche di sistema.` : 'Notifiche attive: nessuna scadenza urgente.');
      } else if (result === 'unsupported') {
        setSystemMessage('Questo browser non supporta le notifiche di sistema.');
      } else {
        setSystemMessage('Permesso notifiche non concesso.');
      }
    } catch (error) {
      setSystemMessage(error instanceof Error ? error.message : 'Notifiche non disponibili.');
    } finally {
      setBusy(null);
    }
  };

  const sendEmail = async () => {
    setBusy('email');
    setSystemMessage(null);
    try {
      await sendDeadlineDigest(userEmail, visible);
      setSystemMessage(`Riepilogo inviato a ${userEmail}.`);
    } catch (error) {
      setSystemMessage(error instanceof Error ? error.message : 'Invio email non riuscito.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Notifiche e scadenze"
      className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Notifiche e scadenze</h2>
              <p className="text-[11px] text-slate-500">{visible.length} elementi da controllare</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {visible.length > 0 && (
              <button onClick={() => dismiss(visible.map(item => item.id))} className="btn btn-neutral" title="Segna tutte come lette">
                <Check size={15} /> <span className="hidden sm:inline">Lette</span>
              </button>
            )}
            <button onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Chiudi notifiche"><X size={18} /></button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <button onClick={enableBrowserNotifications} disabled={busy !== null || permission === 'denied'} className="btn btn-neutral h-8">
            {busy === 'browser' ? <Loader2 size={14} className="animate-spin" /> : <BellRing size={14} />}
            {permission === 'granted' ? 'Mostra notifiche' : 'Attiva notifiche browser'}
          </button>
          {isEmailReminderConfigured() && (
            <button onClick={sendEmail} disabled={busy !== null || visible.length === 0} className="btn btn-neutral h-8">
              {busy === 'email' ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
              Invia email di riepilogo
            </button>
          )}
          {!isEmailReminderConfigured() && (
            <span className="text-[10px] text-slate-400">Email: configura EmailJS dal pannello Team.</span>
          )}
          {systemMessage && <span className="text-[11px] text-slate-600">{systemMessage}</span>}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-slate-500">
              <Bell size={32} className="text-slate-300" />
              Nessuna scadenza imminente.
            </div>
          ) : visible.map(item => (
            <div
              key={item.id}
              className={`rounded-xl border p-3 ${
                item.severity === 'danger'
                  ? 'border-red-200 bg-red-50'
                  : item.severity === 'warning'
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className={`mt-0.5 ${item.severity === 'danger' ? 'text-red-600' : item.severity === 'warning' ? 'text-amber-600' : 'text-slate-500'}`}>
                  {item.kind === 'schedule' ? <CalendarClock size={18} /> : <AlertTriangle size={18} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-600">{item.projectName} · {item.detail}</div>
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => open(item.projectId)} className="btn btn-neutral h-8">
                      Apri computo
                    </button>
                    <button onClick={() => dismiss([item.id])} className="btn btn-ghost h-8 text-slate-500">
                      Ignora
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-200 px-4 py-2 text-[10px] text-slate-400">
          Le notifiche sono calcolate dai dati locali dei progetti e restano disponibili offline.
        </div>
      </div>
    </DialogOverlay>
  );
};
