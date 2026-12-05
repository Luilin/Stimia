import { CostItem, Project, WBSNode, PriceBook, PriceBookItem, PriceHistoryEntry } from '../types';

export interface PriceReviewRow {
  itemId: string;
  nodeId: string;
  code: string;
  description: string;
  uom: string;
  qty: number;
  oldPrice: number;
  newPrice: number;
  delta: number;
  deltaPercent: number;
  bookId: string;
  bookName: string;
  priceBookItemId: string;
  priceBookCode: string;
}

function flattenItems(node: WBSNode, out: Array<{ node: WBSNode; item: CostItem }> = []) {
  node.items.forEach(item => out.push({ node, item }));
  node.children.forEach(child => flattenItems(child, out));
  return out;
}

function findPriceBookItem(book: PriceBook, item: CostItem): PriceBookItem | null {
  const targetCode = (item.sourceCode || item.code || '').trim();
  if (!targetCode) return null;

  const stack = [book.rootCategory];
  while (stack.length > 0) {
    const category = stack.pop()!;
    const found = category.items.find(pb => pb.code.trim() === targetCode);
    if (found) return found;
    stack.push(...category.children);
  }
  return null;
}

/**
 * Confronta le voci del computo con i prezzi attuali dei prezzari collegati.
 * Non modifica nulla: restituisce solo le differenze da revisionare.
 */
export function buildPriceReview(project: Project): PriceReviewRow[] {
  const books = project.priceBooks || [];
  if (books.length === 0) return [];

  const rows: PriceReviewRow[] = [];
  flattenItems(project.rootWBS).forEach(({ node, item }) => {
    const sourceBooks = item.sourceBookId
      ? books.filter(book => book.id === item.sourceBookId)
      : [];
    // Dopo una duplicazione gli id dei prezzari cambiano: si ricade sul codice.
    const candidates = sourceBooks.length > 0 ? sourceBooks : books;

    let match: { book: PriceBook; pbItem: PriceBookItem } | null = null;
    for (const book of candidates) {
      const pbItem = findPriceBookItem(book, item);
      if (pbItem) {
        match = { book, pbItem };
        break;
      }
    }
    if (!match) return;

    const oldPrice = Number(item.price) || 0;
    const newPrice = Number(match.pbItem.price) || 0;
    const delta = newPrice - oldPrice;
    if (Math.abs(delta) < 0.005) return;

    rows.push({
      itemId: item.id,
      nodeId: node.id,
      code: item.code,
      description: item.description,
      uom: item.uom,
      qty: item.qty,
      oldPrice,
      newPrice,
      delta,
      deltaPercent: oldPrice > 0 ? (delta / oldPrice) * 100 : 0,
      bookId: match.book.id,
      bookName: match.book.name,
      priceBookItemId: match.pbItem.id,
      priceBookCode: match.pbItem.code,
    });
  });

  return rows.sort((a, b) => Math.abs(b.deltaPercent) - Math.abs(a.deltaPercent));
}

function updateItemInTree(node: WBSNode, rows: Map<string, PriceReviewRow>, actorEmail: string): WBSNode {
  let changed = false;
  const items = node.items.map(item => {
    const row = rows.get(item.id);
    if (!row) return item;

    changed = true;
    const historyEntry: PriceHistoryEntry = {
      at: Date.now(),
      oldPrice: row.oldPrice,
      newPrice: row.newPrice,
      source: 'price-review',
      actorEmail,
      note: `Prezzario: ${row.bookName}`,
    };

    const ratio = row.oldPrice > 0 ? row.newPrice / row.oldPrice : 1;
    const materialPrice = typeof item.materialPrice === 'number' ? item.materialPrice * ratio : item.materialPrice;
    const laborPrice = typeof item.laborPrice === 'number' ? item.laborPrice * ratio : item.laborPrice;

    return {
      ...item,
      price: row.newPrice,
      amount: item.qty * row.newPrice,
      materialPrice,
      laborPrice,
      priceHistory: [...(item.priceHistory || []), historyEntry].slice(-50),
    };
  });

  const children = node.children.map(child => updateItemInTree(child, rows, actorEmail));
  if (children.some((child, index) => child !== node.children[index])) changed = true;

  return changed ? { ...node, items, children } : node;
}

/** Applica solo le righe selezionate e registra lo storico prezzi nella voce. */
export function applyPriceReview(
  project: Project,
  reviewRows: PriceReviewRow[],
  selectedItemIds: Set<string>,
  actorEmail: string,
): Project {
  const selected = new Map(
    reviewRows.filter(row => selectedItemIds.has(row.itemId)).map(row => [row.itemId, row]),
  );
  if (selected.size === 0) return project;

  return {
    ...project,
    rootWBS: updateItemInTree(project.rootWBS, selected, actorEmail),
  };
}
