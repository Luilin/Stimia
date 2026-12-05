import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { createProjectFromTemplate, createTemplateFromProject } from './templates';

const source: Project = {
  id: 'p1',
  name: 'Computo',
  description: 'Descrizione',
  lastModified: 1,
  createdBy: 'test@example.it',
  userId: 'u1',
  rootWBS: {
    id: 'root',
    code: '',
    name: 'Computo',
    level: 0,
    items: [],
    children: [{
      id: 'n1',
      code: '1',
      name: 'Categoria',
      level: 1,
      children: [],
      items: [],
    }],
  },
  sals: [{ id: 'sal1', code: 'SAL 1', name: 'SAL', date: 1, status: 'OPEN', rows: [] }],
  suppliers: [{ id: 's1', companyName: 'Rossi', type: 'fornitore' }],
  rfqRequests: [{ id: 'r1', companyName: 'Bianchi', status: 'inviata' }],
  offers: [{ id: 'o1', companyName: 'Verdi', date: 1, items: {} }],
  auditTrail: [{ id: 'a1', at: 1, actorEmail: 'x', action: 'test' }],
};

const user = { uid: 'u2', email: 'nuovo@example.it' };

describe('modelli di computo', () => {
  it('crea un modello pulito dai dati contabili', () => {
    const template = createTemplateFromProject(source, user);
    expect(template.kind).toBe('template');
    expect(template.name).toContain('(modello)');
    expect(template.sals).toEqual([]);
    expect(template.suppliers).toEqual([]);
    expect(template.rfqRequests).toEqual([]);
    expect(template.offers).toEqual([]);
    expect(template.auditTrail).toEqual([]);
    expect(template.rootWBS.children).toHaveLength(1);
  });

  it('crea un nuovo computo dal modello con nome e proprietario corretti', () => {
    const template = createTemplateFromProject(source, user);
    const project = createProjectFromTemplate(template, user, 'Nuovo cantiere', []);
    expect(project.kind).toBe('project');
    expect(project.id).not.toBe(template.id);
    expect(project.name).toBe('Nuovo cantiere');
    expect(project.rootWBS.name).toBe('Nuovo cantiere');
    expect(project.userId).toBe('u2');
    expect(project.sals).toEqual([]);
  });
});
