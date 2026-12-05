import { Project, ProjectNotification } from '../types';

const DAY = 24 * 60 * 60 * 1000;

function daysUntil(timestamp: number, now: number): number {
  return Math.ceil((timestamp - now) / DAY);
}

function expiryNotification(
  project: Project,
  kind: 'durc' | 'policy',
  label: string,
  timestamp: number | undefined,
  now: number,
): ProjectNotification | null {
  if (!timestamp) return null;
  const days = daysUntil(timestamp, now);
  if (days > 60) return null;

  const severity = days < 0 ? 'danger' : days <= 15 ? 'danger' : days <= 30 ? 'warning' : 'info';
  return {
    id: `${project.id}:${kind}:${timestamp}`,
    projectId: project.id,
    projectName: project.name,
    kind,
    severity,
    title: days < 0 ? `${label} scaduto` : `${label} in scadenza`,
    detail: days < 0 ? `Scaduto da ${Math.abs(days)} giorni` : `Scade tra ${days} giorni`,
    dueAt: timestamp,
  };
}

/** Raccoglie le scadenze operative dei progetti visibili all'utente. */
export function collectNotifications(projects: Project[], now = Date.now()): ProjectNotification[] {
  const out: ProjectNotification[] = [];

  projects.forEach(project => {
    if (project.deletedAt || project.kind === 'template' || project.kind === 'priceBookLibrary') return;

    (project.suppliers || []).forEach(supplier => {
      const durc = expiryNotification(project, 'durc', `DURC ${supplier.companyName}`, supplier.durcExpiry, now);
      if (durc) out.push(durc);
      const policy = expiryNotification(project, 'policy', `Polizza ${supplier.companyName}`, supplier.policyExpiry, now);
      if (policy) out.push(policy);
    });

    (project.rfqRequests || []).forEach(rfq => {
      if (rfq.status === 'risposta' || !rfq.deadline) return;
      const days = daysUntil(rfq.deadline, now);
      if (days > 30) return;
      out.push({
        id: `${project.id}:rfq:${rfq.id}`,
        projectId: project.id,
        projectName: project.name,
        kind: 'rfq',
        severity: days < 0 ? 'danger' : days <= 7 ? 'warning' : 'info',
        title: days < 0 ? `Richiesta preventivo scaduta: ${rfq.companyName}` : `Richiesta preventivo in scadenza: ${rfq.companyName}`,
        detail: days < 0 ? `Scaduta da ${Math.abs(days)} giorni` : `Scade tra ${days} giorni`,
        dueAt: rfq.deadline,
      });
    });

    (project.sals || []).forEach(sal => {
      if (sal.approvalStatus !== 'submitted' || !sal.submittedAt) return;
      const days = daysUntil(sal.submittedAt + 14 * DAY, now);
      if (days > 0) return;
      out.push({
        id: `${project.id}:sal:${sal.id}`,
        projectId: project.id,
        projectName: project.name,
        kind: 'sal',
        severity: 'warning',
        title: `SAL in attesa di approvazione: ${sal.code}`,
        detail: 'Inviato da più di 14 giorni',
        dueAt: sal.submittedAt + 14 * DAY,
      });
    });

    (project.schedule?.activities || []).forEach(activity => {
      const days = daysUntil(activity.start, now);
      if (days < 0 || days > 7) return;
      out.push({
        id: `${project.id}:schedule:${activity.id}`,
        projectId: project.id,
        projectName: project.name,
        kind: 'schedule',
        severity: days <= 2 ? 'warning' : 'info',
        title: `Attività in avvio: ${activity.name}`,
        detail: days === 0 ? 'Inizia oggi' : `Inizia tra ${days} giorni`,
        dueAt: activity.start,
      });
    });
  });

  const severityOrder = { danger: 0, warning: 1, info: 2 } as const;
  return out.sort((a, b) => {
    const bySeverity = severityOrder[a.severity] - severityOrder[b.severity];
    if (bySeverity !== 0) return bySeverity;
    return (a.dueAt || 0) - (b.dueAt || 0);
  });
}
