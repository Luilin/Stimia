import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { applyPriceReview, buildPriceReview } from './priceReview';

const makeProject = (price: number): Project => ({
  id: 'p1',
  name: 'Test',
  description: '',
  lastModified: 1,
  createdBy: 'test@example.it',
  userId: 'u1',
  rootWBS: {
    id: 'root',
    code: '',
    name: 'Test',
    level: 0,
    items: [],
    children: [{
      id: 'n1',
      code: '1',
      name: 'Categoria',
      level: 1,
      children: [],
      items: [{
        id: 'i1',
        code: '1.01',
        description: 'Scavo',
        uom: 'm3',
        factor: 1,
        length: 1,
        area: 1,
        height: 1,
        weight: 1,
        activeDimensions: { length: false, area: false, height: false, weight: false },
        qty: 2,
        price,
        amount: price * 2,
        sourceBookId: 'book1',
        sourceCode: 'A01',
        materialPrice: 6,
        laborPrice: 4,
      }],
    }],
  },
  priceBooks: [{
    id: 'book1',
    name: 'Prezzario',
    rootCategory: {
      id: 'root',
      code: '',
      name: 'Root',
      children: [],
      items: [{ id: 'pb1', code: 'A01', description: 'Scavo', uom: 'm3', price: 15 }],
    },
  }],
});

describe('revisione prezzi', () => {
  it('trova le differenze rispetto al prezzario', () => {
    const rows = buildPriceReview(makeProject(10));
    expect(rows).toHaveLength(1);
    expect(rows[0].oldPrice).toBe(10);
    expect(rows[0].newPrice).toBe(15);
    expect(rows[0].delta).toBe(5);
  });

  it('applica solo le righe selezionate e registra lo storico', () => {
    const project = makeProject(10);
    const rows = buildPriceReview(project);
    const updated = applyPriceReview(project, rows, new Set(['i1']), 'tecnico@example.it');
    const item = updated.rootWBS.children[0].items[0];
    expect(item.price).toBe(15);
    expect(item.amount).toBe(30);
    expect(item.materialPrice).toBe(9);
    expect(item.laborPrice).toBe(6);
    expect(item.priceHistory?.[0]).toMatchObject({ oldPrice: 10, newPrice: 15 });
  });

  it('non modifica nulla senza selezioni', () => {
    const project = makeProject(10);
    const rows = buildPriceReview(project);
    expect(applyPriceReview(project, rows, new Set(), 'x')).toBe(project);
  });
});
