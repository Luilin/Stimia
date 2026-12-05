import { Project, PriceBook, PriceBookCategory } from '../types';
import { newId } from './ids';

/** Un progetto è visibile nella dashboard solo se non è un archivio speciale. */
export function isRegularProject(project: Project): boolean {
  return !project.kind || project.kind === 'project';
}

export function isTemplate(project: Project): boolean {
  return project.kind === 'template';
}

export function isPriceBookLibrary(project: Project): boolean {
  return project.kind === 'priceBookLibrary';
}

export function isDeleted(project: Project): boolean {
  return typeof project.deletedAt === 'number' && project.deletedAt > 0;
}

export function softDeleteProject(project: Project, now = Date.now()): Project {
  return { ...project, deletedAt: now, lastModified: now };
}

export function restoreProject(project: Project, now = Date.now()): Project {
  const { deletedAt: _deletedAt, ...rest } = project;
  return { ...rest, lastModified: now };
}

/** Clona un prezzario assegnando nuovi id a libro, categorie e voci. */
export function clonePriceBook(book: PriceBook): PriceBook {
  const cloneCategory = (category: PriceBookCategory): PriceBookCategory => ({
    ...category,
    id: newId('cat'),
    items: category.items.map(item => ({ ...item, id: newId('pb') })),
    children: category.children.map(cloneCategory),
  });

  return {
    ...book,
    id: newId('book'),
    updatedAt: Date.now(),
    rootCategory: cloneCategory(book.rootCategory),
  };
}

/** Contenuto minimo di una libreria prezzari condivisa. */
export function createPriceBookLibraryProject(
  user: { uid: string; email: string },
  name = 'Libreria prezzari',
): Project {
  return {
    id: newId('library'),
    kind: 'priceBookLibrary',
    name,
    description: 'Prezzari condivisi con il team',
    lastModified: Date.now(),
    createdBy: user.email,
    userId: user.uid,
    rootWBS: {
      id: 'root',
      code: '',
      name,
      level: 0,
      children: [],
      items: [],
    },
    priceBooks: [],
  };
}
