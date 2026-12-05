import { Project, PriceBook } from '../types';
import { newId } from './ids';

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function clearProjectSpecificData(project: Project): Project {
  return {
    ...project,
    sals: [],
    offers: [],
    offerComparisonSettings: undefined,
    rfqRequests: [],
    suppliers: [],
    signatures: [],
    invoiceSettings: undefined,
    contractorDetails: undefined,
    variants: [],
    schedule: undefined,
    deletedAt: undefined,
    auditTrail: [],
  };
}

/** Crea un modello riutilizzabile a partire da un computo. */
export function createTemplateFromProject(
  source: Project,
  user: { uid: string; email: string },
  name?: string,
  priceBooks?: PriceBook[],
): Project {
  const template = clearProjectSpecificData(deepClone(source));
  return {
    ...template,
    id: newId('template'),
    kind: 'template',
    name: name?.trim() || `${source.name} (modello)`,
    description: source.description,
    lastModified: Date.now(),
    createdBy: user.email,
    userId: user.uid,
    priceBooks: priceBooks || template.priceBooks || [],
    collaborators: undefined,
    memberPermissions: undefined,
    sharedWithEmails: undefined,
  };
}

/** Crea un nuovo computo da un modello, senza dati contabili del modello. */
export function createProjectFromTemplate(
  template: Project,
  user: { uid: string; email: string },
  name: string,
  priceBooks?: PriceBook[],
): Project {
  const project = clearProjectSpecificData(deepClone(template));
  const projectName = name.trim() || `${template.name.replace(/\s*\(modello\)$/i, '')} (copia)`;

  return {
    ...project,
    id: newId('project'),
    kind: 'project',
    name: projectName,
    lastModified: Date.now(),
    createdBy: user.email,
    userId: user.uid,
    rootWBS: {
      ...project.rootWBS,
      name: projectName,
    },
    priceBooks: priceBooks || project.priceBooks || [],
    collaborators: undefined,
    memberPermissions: undefined,
    sharedWithEmails: undefined,
  };
}
