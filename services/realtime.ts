import { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from './supabase';

export interface PresenceUser {
  uid: string;
  displayName: string;
}

/** Notifica quando la riga del progetto cambia sul cloud (UPDATE/DELETE). */
export function subscribeProjectRow(
  projectId: string,
  onChange: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void,
): () => void {
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`stimia-project-row-${projectId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'projects', filter: `id=eq.${projectId}` },
      onChange,
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

/** Notifica quando l'elenco progetti cambia (creazione, modifica, eliminazione). */
export function subscribeProjectList(onChange: () => void): () => void {
  if (!supabase) return () => {};

  let timer: number | null = null;
  const schedule = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      onChange();
    }, 600);
  };

  const channel = supabase
    .channel('stimia-project-list')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'projects' },
      schedule,
    )
    .subscribe();

  return () => {
    if (timer !== null) window.clearTimeout(timer);
    void supabase?.removeChannel(channel);
  };
}

/** Presenza "chi sta guardando il progetto" tramite Supabase Realtime. */
export function subscribeProjectPresence(
  projectId: string,
  user: { uid: string; email: string; displayName?: string | null },
  onUsers: (users: PresenceUser[]) => void,
): () => void {
  if (!supabase || !user.uid) return () => {};

  const self: PresenceUser = {
    uid: user.uid,
    displayName: user.displayName || user.email.split('@')[0] || 'Collaboratore',
  };

  const channel = supabase.channel(`stimia-presence-${projectId}`, {
    config: { presence: { key: user.uid } },
  });

  const emit = () => {
    const state = channel.presenceState<PresenceUser>();
    const users = new Map<string, PresenceUser>();
    Object.values(state).forEach(entries => {
      entries.forEach(entry => {
        const value = entry as unknown as PresenceUser;
        if (value.uid) users.set(value.uid, value);
      });
    });
    onUsers([...users.values()]);
  };

  channel
    .on('presence', { event: 'sync' }, emit)
    .on('presence', { event: 'join' }, emit)
    .on('presence', { event: 'leave' }, emit)
    .subscribe(status => {
      if (status === 'SUBSCRIBED') {
        void channel.track(self);
      }
    });

  return () => {
    void supabase?.removeChannel(channel);
  };
}
