import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { isDeleted, isPriceBookLibrary, isRegularProject, isTemplate, restoreProject, softDeleteProject } from './projectKinds';

const base: Project = {
  id: 'p1',
  name: 'Test',
  description: '',
  lastModified: 1,
  createdBy: 'test@example.it',
  rootWBS: { id: 'root', code: '', name: 'Test', level: 0, children: [], items: [] },
};

describe('tipi di progetto e cestino', () => {
  it('riconosce computi, modelli e librerie', () => {
    expect(isRegularProject(base)).toBe(true);
    expect(isTemplate({ ...base, kind: 'template' })).toBe(true);
    expect(isPriceBookLibrary({ ...base, kind: 'priceBookLibrary' })).toBe(true);
  });

  it('sposta nel cestino e ripristina senza perdere i dati', () => {
    const deleted = softDeleteProject(base, 1234);
    expect(isDeleted(deleted)).toBe(true);
    expect(deleted.deletedAt).toBe(1234);

    const restored = restoreProject(deleted, 5678);
    expect(isDeleted(restored)).toBe(false);
    expect(restored.deletedAt).toBeUndefined();
    expect(restored.lastModified).toBe(5678);
    expect(restored.name).toBe(base.name);
  });
});
