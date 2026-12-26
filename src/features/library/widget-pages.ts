import type { Book } from './book-repository';
import type { ShelfRailGeometry } from './shelf-rail-layout';

export type SortMode = 'recent' | 'title-asc' | 'title-desc' | 'opened';

export function sortLibrary(books: readonly Book[], sort: SortMode) {
  return [...books].sort((a, b) => {
    if (sort === 'title-asc') return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
    if (sort === 'title-desc') return b.title.localeCompare(a.title, 'es', { sensitivity: 'base' });
    if (sort === 'opened') return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || b.dateAdded.localeCompare(a.dateAdded);
    return b.dateAdded.localeCompare(a.dateAdded);
  });
}

// Slice the measured rail at column boundaries. Never split a horizontal stack.
export function widgetPages(rail: ShelfRailGeometry, width: number): ShelfRailGeometry[] {
  const pages: ShelfRailGeometry[] = [];
  let offset = 0;
  for (const cell of rail.cells) {
    if (!pages.length || cell.columnX + cell.columnWidth - offset > width - 6) {
      if (pages.length) offset = cell.columnX - 6;
      pages.push({ ...rail, root: [], panels: [], width, cells: [], series: [] });
    }
    const page = pages[pages.length - 1]!;
    page.cells.push({ ...cell, x: cell.x - offset, columnX: cell.columnX - offset });
    if ('book' in cell && cell.section && cell.series) {
      const title = page.series.find(entry => entry.key === cell.section);
      if (title) title.width = cell.x - offset + cell.width - title.x;
      else if (rail.series.some(entry => entry.key === cell.section)) {
        page.series.push({ key: cell.section, title: cell.series, x: cell.x - offset, width: cell.width });
      }
    }
  }
  return pages.length ? pages : [rail];
}
