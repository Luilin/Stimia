import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { collectNotifications } from './notifications';

const DAY = 24 * 60 * 60 * 1000;

const makeProject = (): Project => ({
  id: 'p1',
  name: 'Cantiere',
  description: '',
  lastModified: 1,
  createdBy: 'test@example.it',
  rootWBS: { id: 'root', code: '', name: 'Cantiere', level: 0, children: [], items: [] },
  suppliers: [{
    id: 's1',
    companyName: 'Rossi',
    type: 'fornitore',
    durcExpiry: Date.now() + 5 * DAY,
    policyExpiry: Date.now() - DAY,
  }],
  rfqRequests: [{
    id: 'r1',
    companyName: 'Bianchi',
    status: 'inviata',
    deadline: Date.now() + 2 * DAY,
  }],
  sals: [{
    id: 'sal1',
    code: 'SAL 1',
    name: 'SAL',
    date: Date.now(),
    status: 'OPEN',
    rows: [],
    approvalStatus: 'submitted',
    submittedAt: Date.now() - 20 * DAY,
  }],
});

describe('notifiche scadenze', () => {
  it('segnala DURC, polizza, RFQ e SAL fermi', () => {
    const notifications = collectNotifications([makeProject()]);
    const kinds = notifications.map(item => item.kind);
    expect(kinds).toContain('durc');
    expect(kinds).toContain('policy');
    expect(kinds).toContain('rfq');
    expect(kinds).toContain('sal');
    expect(notifications.find(item => item.kind === 'policy')?.severity).toBe('danger');
  });

  it('ignora modelli, cestino e scadenze lontane', () => {
    const project = makeProject();
    project.kind = 'template';
    expect(collectNotifications([project])).toHaveLength(0);

    const trashed = makeProject();
    trashed.deletedAt = Date.now();
    expect(collectNotifications([trashed])).toHaveLength(0);
  });
});
