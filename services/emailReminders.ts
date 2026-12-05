import { ProjectNotification } from '../types';

export interface EmailReminderSettings {
  serviceId: string;
  templateId: string;
  publicKey: string;
  enabled: boolean;
}

export function readEmailReminderSettings(): EmailReminderSettings {
  if (typeof window === 'undefined') {
    return { serviceId: '', templateId: '', publicKey: '', enabled: false };
  }
  return {
    serviceId: window.localStorage.getItem('stimia_emailjs_service_id') || '',
    templateId: window.localStorage.getItem('stimia_emailjs_template_id') || '',
    publicKey: window.localStorage.getItem('stimia_emailjs_public_key') || '',
    enabled: window.localStorage.getItem('stimia_emailjs_enabled') === 'true',
  };
}

export function isEmailReminderConfigured(): boolean {
  const settings = readEmailReminderSettings();
  return Boolean(settings.serviceId && settings.templateId && settings.publicKey);
}

function buildMessage(notifications: ProjectNotification[]): string {
  return notifications.map(item => {
    const due = item.dueAt ? ` (${new Date(item.dueAt).toLocaleDateString('it-IT')})` : '';
    return `• ${item.projectName} — ${item.title}: ${item.detail}${due}`;
  }).join('\n');
}

/**
 * Invia un riepilogo scadenze con EmailJS, riusando le chiavi configurate
 * nel pannello Team. Il template deve accettare {{subject}} e {{message}}.
 */
export async function sendDeadlineDigest(
  toEmail: string,
  notifications: ProjectNotification[],
): Promise<void> {
  const settings = readEmailReminderSettings();
  if (!settings.serviceId || !settings.templateId || !settings.publicKey) {
    throw new Error('Configura prima EmailJS dal pannello Team.');
  }
  if (!toEmail) throw new Error('Email destinatario mancante.');
  if (notifications.length === 0) throw new Error('Nessuna scadenza da inviare.');

  const subject = `Stimia — ${notifications.length} scadenze da controllare`;
  const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: settings.serviceId,
      template_id: settings.templateId,
      user_id: settings.publicKey,
      template_params: {
        to_email: toEmail,
        subject,
        message: buildMessage(notifications),
        project_name: 'Stimia',
        from_name: 'Stimia',
        reply_to: toEmail,
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || 'Invio email non riuscito.');
  }
}
