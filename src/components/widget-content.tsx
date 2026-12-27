import { getAllBooks, getBookCategories, getLibraryShelfDecorations, getLibraryShelfLayouts,
  getLibraryShelfOrders, getLibraryViewPreferences } from '@/features/library/book-repository';
import { getLibraryShelves } from '@/features/library/library-shelves';
import { getCurrentShelfLayout } from '@/features/library/shelf-layout';
import { measureShelfRail } from '@/features/library/shelf-rail-layout';
import { sortLibrary, widgetPages, type SortMode } from '@/features/library/widget-pages';
import { LibraryShelfRow, shelfDimensions } from './library-shelf';

export async function catalog(sort: SortMode) {
  const [books, categories, layouts, decorations, orders, preferences] = await Promise.all([
    getAllBooks(), getBookCategories(), getLibraryShelfLayouts(), getLibraryShelfDecorations(),
    getLibraryShelfOrders(), getLibraryViewPreferences(),
  ]);
  const sorted = sortLibrary(books, sort);
  return (['reading-state', 'category'] as const).flatMap(group =>
    getLibraryShelves(sorted, categories, group).map((shelf, index) => ({
      shelf, index, group, books: shelf.books, cabinetDecorations: preferences.cabinetDecorations,
      layout: getCurrentShelfLayout(layouts[shelf.key], shelf.books, decorations[shelf.key], orders[shelf.key]),
    })));
}

export type Row = Awaited<ReturnType<typeof catalog>>[number];
const noop = () => {};
const readonly = { onAddSection: noop, onOptions: noop, onDecorationOptions: noop, onEdit: noop, onMove: noop, onOpen: noop };

// Render a wider rail so the launcher fits more books without shrinking the library UI.
export const widgetWidth = (width: number) => Math.round(Math.max(540, width * 1.35));

export function pagesFor(row: Row, width: number, compact: boolean) {
  const { railWidth, coverWidth } = shelfDimensions(width, compact);
  const rail = measureShelfRail(row.layout, row.books, row.books, coverWidth, false);
  const pages = widgetPages(rail, railWidth);
  for (const page of pages) {
    const first = page.cells[0];
    const last = page.cells[page.cells.length - 1];
    if (!first || !last) continue;
    const shift = (railWidth - last.columnX - last.columnWidth - first.columnX) / 2;
    for (const cell of page.cells) {
      cell.x += shift;
      cell.columnX += shift;
    }
    for (const series of page.series) series.x += shift;
  }
  return pages;
}

export function readingLink(row?: Row) {
  const book = row && sortLibrary(row.books.filter(b => b.status === 'available'), 'opened')[0];
  return {
    book: book?.id ?? '',
    label: book ? (book.readingProgress > 0 ? Math.round(book.readingProgress * 100) + ' %  ·  ' : 'Leer  ·  ') + book.title : 'Biblioteca',
  };
}

export function WidgetShelf({ row, width, compact, snapshot }: {
  row: Row; width: number; compact: boolean; snapshot: ReturnType<typeof pagesFor>[number];
}) {
  return <LibraryShelfRow {...row} {...readonly} index={1} compact={compact} last={false} viewportWidth={width} snapshot={snapshot} />;
}
