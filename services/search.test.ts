import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { searchEverything } from './search';

const project: Project = {
  id: 'p1',
  name: 'Appartamento TBR',
  description: 'Ristrutturazione',
  lastModified: 1,
  createdBy: 'test@example.it',
  rootWBS: {
    id: 'root',
    code: '',
    name: 'TBR',
    level: 0,
    items: [],
    children: [{
      id: 'n1',
      code: '1',
      name: 'Demolizioni',
      level: 1,
      children: [],
      items: [{
        id: 'i1',
        code: '1.01',
        description: 'Demolizione pavimento',
        uom: 'm2',
        factor: 1,
        length: 1,
        area: 1,
        height: 1,
        weight: 1,
        activeDimensions: { length: false, area: true, height: false, weight: false },
        qty: 10,
        price: 8,
        amount: 80,
      }],
    }],
  },
  priceBooks: [{
    id: 'b1',
    name: 'Regionale',
    rootCategory: {
      id: 'root',
      code: '',
      name: 'Root',
      children: [],
      items: [{ id: 'pb1', code: 'A01', description: 'Massetto cementizio', uom: 'm2', price: 12 }],
    },
  }],
  suppliers: [{ id: 's1', companyName: 'Impresa Rossi', type: 'fornitore', vatNumber: 'IT123' }],
};

describe('ricerca globale', () => {
  it('trova progetti, voci, prezzari e fornitori', () => {
    expect(searchEverything([project], 'TBR').some(item => item.type === 'project')).toBe(true);
    expect(searchEverything([project], 'pavimento').some(item => item.type === 'item')).toBe(true);
    expect(searchEverything([project], 'massetto').some(item => item.type === 'price')).toBe(true);
    expect(searchEverything([project], 'rossi').some(item => item.type === 'supplier')).toBe(true);
  });

  it('ignora i progetti nel cestino', () => {
    expect(searchEverything([{ ...project, deletedAt: Date.now() }], 'TBR')).toHaveLength(0);
  });
});
