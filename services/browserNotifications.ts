import { ProjectNotification } from '../types';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/** Mostra notifiche locali per le scadenze più urgenti (app aperta o in background). */
export function showDueNotifications(notifications: ProjectNotification[]): number {
  if (!notificationsSupported() || Notification.permission !== 'granted') return 0;
  const urgent = notifications
    .filter(item => item.severity !== 'info')
    .slice(0, 3);

  urgent.forEach(item => {
    try {
      new Notification(item.title, {
        body: `${item.projectName} · ${item.detail}`,
        tag: item.id,
        icon: `${import.meta.env.BASE_URL}icon-192.png`,
      });
    } catch {
      /* il browser può bloccare le notifiche */
    }
  });

  return urgent.length;
}
