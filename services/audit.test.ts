import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { appendAuditEvent, sortedAuditTrail } from './audit';

const project: Project = {
  id: 'p1',
  name: 'Test',
  description: '',
  lastModified: 1,
  createdBy: 'test@example.it',
  rootWBS: { id: 'root', code: '', name: 'Test', level: 0, children: [], items: [] },
};

describe('registro attività', () => {
  it('aggiunge eventi senza mutare il progetto originale', () => {
    const updated = appendAuditEvent(project, 'utente@example.it', 'project.updated', 'Test');
    expect(project.auditTrail).toBeUndefined();
    expect(updated.auditTrail).toHaveLength(1);
    expect(updated.auditTrail?.[0].action).toBe('project.updated');
  });

  it('mantiene al massimo 200 eventi e ordina dal più recente', () => {
    let current = project;
    for (let index = 0; index < 205; index += 1) {
      current = appendAuditEvent(current, 'utente@example.it', `event.${index}`);
    }
    const trail = sortedAuditTrail(current);
    expect(trail).toHaveLength(200);
    expect(trail[0].action).toBe('event.204');
  });
});
