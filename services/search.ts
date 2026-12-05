import { GlobalSearchResult, Project, WBSNode } from '../types';

function flatten(node: WBSNode, out: Array<{ node: WBSNode; item: Project['rootWBS']['items'][number] }> = []) {
  node.items.forEach(item => out.push({ node, item }));
  node.children.forEach(child => flatten(child, out));
  return out;
}

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function matches(haystack: string, terms: string[]): boolean {
  const value = normalize(haystack);
  return terms.every(term => value.includes(term));
}

/** Ricerca globale client-side su progetti, voci, prezzari, fornitori e modelli. */
export function searchEverything(
  projects: Project[],
  query: string,
  limitPerType = 8,
): GlobalSearchResult[] {
  const terms = normalize(query).split(/\s+/).map(term => term.trim()).filter(Boolean);
  if (terms.length === 0) return [];

  const results: GlobalSearchResult[] = [];
  let projectCount = 0;
  let itemCount = 0;
  let priceCount = 0;
  let supplierCount = 0;
  let templateCount = 0;

  for (const project of projects) {
    if (project.deletedAt) continue;

    if (project.kind === 'template') {
      if (templateCount < limitPerType && matches(`${project.name} ${project.description || ''}`, terms)) {
        templateCount += 1;
        results.push({
          id: `template:${project.id}`,
          type: 'template',
          projectId: project.id,
          projectName: project.name,
          title: project.name,
          subtitle: project.description || 'Modello di computo',
        });
      }
      continue;
    }

    if (project.kind === 'priceBookLibrary') continue;

    if (projectCount < limitPerType && matches(`${project.name} ${project.description || ''}`, terms)) {
      projectCount += 1;
      results.push({
        id: `project:${project.id}`,
        type: 'project',
        projectId: project.id,
        projectName: project.name,
        title: project.name,
        subtitle: project.description || 'Computo',
      });
    }

    for (const { node, item } of flatten(project.rootWBS)) {
      if (itemCount >= limitPerType) break;
      if (!matches(`${item.code} ${item.description} ${item.uom}`, terms)) continue;
      itemCount += 1;
      results.push({
        id: `item:${project.id}:${item.id}`,
        type: 'item',
        projectId: project.id,
        projectName: project.name,
        nodeId: node.id,
        itemId: item.id,
        title: item.description,
        subtitle: `${node.code} ${node.name} · ${item.uom}`,
        code: item.code,
      });
    }

    for (const book of project.priceBooks || []) {
      if (priceCount >= limitPerType) break;
      const stack = [book.rootCategory];
      while (stack.length > 0 && priceCount < limitPerType) {
        const category = stack.pop()!;
        for (const item of category.items) {
          if (priceCount >= limitPerType) break;
          if (!matches(`${item.code} ${item.description} ${item.uom}`, terms)) continue;
          priceCount += 1;
          results.push({
            id: `price:${project.id}:${book.id}:${item.id}`,
            type: 'price',
            projectId: project.id,
            projectName: project.name,
            title: item.description,
            subtitle: `${book.name} · € ${item.price.toLocaleString('it-IT', { minimumFractionDigits: 2 })}`,
            code: item.code,
          });
        }
        stack.push(...category.children);
      }
    }

    for (const supplier of project.suppliers || []) {
      if (supplierCount >= limitPerType) break;
      if (!matches(`${supplier.companyName} ${supplier.vatNumber || ''} ${supplier.email || ''}`, terms)) continue;
      supplierCount += 1;
      results.push({
        id: `supplier:${project.id}:${supplier.id}`,
        type: 'supplier',
        projectId: project.id,
        projectName: project.name,
        title: supplier.companyName,
        subtitle: `${supplier.type === 'subappaltatore' ? 'Subappaltatore' : 'Fornitore'}${supplier.vatNumber ? ` · ${supplier.vatNumber}` : ''}`,
      });
    }
  }

  return results;
}
