import { Project, AuditEvent } from '../types';
import { newId } from './ids';

const MAX_AUDIT_EVENTS = 200;

/** Aggiunge un evento al registro attività del progetto, mantenendo gli ultimi 200. */
export function appendAuditEvent(
  project: Project,
  actorEmail: string,
  action: string,
  details?: string,
): Project {
  const event: AuditEvent = {
    id: newId('audit'),
    at: Date.now(),
    actorEmail: actorEmail || 'sistema',
    action,
    details,
  };
  const trail = [...(project.auditTrail || []), event].slice(-MAX_AUDIT_EVENTS);
  return { ...project, auditTrail: trail };
}

/** Eventi dal più recente al più vecchio (a parità di timestamp vince l'ultimo). */
export function sortedAuditTrail(project: Project): AuditEvent[] {
  return (project.auditTrail || [])
    .map((event, index) => ({ event, index }))
    .sort((a, b) => (b.event.at - a.event.at) || (b.index - a.index))
    .map(entry => entry.event);
}
