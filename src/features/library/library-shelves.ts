import type { Book, BookCategory, ReadingState } from './book-repository';

const magicalShelfDecorationIds = [
  'fantasma-lector', 'hyggewick-lector', 'dragon-dormilon', 'maceta-bioluminiscente', 'farol-de-estrellas',
] as const;

export const selectableShelfDecorationIds = [
  ...magicalShelfDecorationIds,
  'brass-telescope', 'terrestrial-globe', 'blue-hydrangeas', 'amber-hourglass',
] as const;

export const trophyIds = ['lunar-lantern', 'ghost-hourglass', 'dragon-flowers'] as const;
export const allTrophyIds = [...trophyIds,
  'maple-teacup', 'frost-quill', 'brass-clock', 'sleeping-kitten'] as const;

export const shelfDecorationIds = [
  ...allTrophyIds,
  'brass-telescope', 'terrestrial-globe', 'blue-hydrangeas',
  'amber-hourglass',
  ...magicalShelfDecorationIds,
] as const;
export type ShelfDecorationId = (typeof shelfDecorationIds)[number];
export const cabinetDecorationIds = ['bluebell-vines'] as const;
export type CabinetDecorationId = (typeof cabinetDecorationIds)[number];
export type ShelfGrouping = 'category' | 'reading-state' | 'custom';
export type ShelfPresentation = 'spine' | 'cover' | 'stack';
export type ShelfKey = `category:${number}` | 'uncategorized' | `reading-state:${ReadingState}` | `custom:${number}`;
export type ShelfDecorations = Partial<Record<ShelfKey, ShelfDecorationId[]>>;
export type ShelfItemKey = `book:${string}` | `decor:${ShelfDecorationId}`;
export type ShelfOrders = Partial<Record<ShelfKey, ShelfItemKey[]>>;
export type LibraryShelf = { key: ShelfKey; name: string; books: Book[] };
export const MAX_CUSTOM_SHELVES = 5;
export const MAX_CUSTOM_SHELF_NAME_LENGTH = 60;
export type CustomShelf = { id: number; name: string; bookIds: string[] };
export type ShelfItem =
  | { kind: 'book'; key: `book:${string}`; book: Book }
  | { kind: 'decoration'; key: `decor:${ShelfDecorationId}`; id: ShelfDecorationId };

export function getShelfItems(
  books: readonly Book[],
  decorations: readonly ShelfDecorationId[],
  order?: readonly ShelfItemKey[],
): ShelfItem[] {
  const volumes = books.map((book): ShelfItem => ({ kind: 'book', key: `book:${book.id}`, book }));
  const ornaments = decorations.map((id): ShelfItem => ({ kind: 'decoration', key: `decor:${id}`, id }));
  const entries = [...volumes.slice(0, 2), ...ornaments.slice(0, 1), ...volumes.slice(2), ...ornaments.slice(1)];
  if (!order) return entries;

  const remaining = new Map(entries.map((item) => [item.key, item]));
  const ordered: ShelfItem[] = [];
  for (const key of order) {
    const item = remaining.get(key);
    if (!item) continue;
    ordered.push(item);
    remaining.delete(key);
  }
  return [...ordered, ...remaining.values()];
}

export function getLibraryShelves(
  books: readonly Book[],
  categories: readonly BookCategory[],
  grouping: ShelfGrouping = 'category',
  customShelves: readonly CustomShelf[] = [],
): LibraryShelf[] {
  if (grouping === 'custom') {
    const booksById = new Map(books.map(book => [book.id, book]));
    return customShelves.map(({ id, name, bookIds }) => ({
      key: `custom:${id}`,
      name,
      books: bookIds.flatMap(bookId => {
        const book = booksById.get(bookId);
        return book ? [book] : [];
      }),
    }));
  }
  if (grouping === 'reading-state') {
    const pending: LibraryShelf = { key: 'reading-state:pending', name: 'Pendientes', books: [] };
    const reading: LibraryShelf = { key: 'reading-state:reading', name: 'En lectura', books: [] };
    const finished: LibraryShelf = { key: 'reading-state:finished', name: 'Terminados', books: [] };
    const byState = { pending, reading, finished };
    for (const book of books) byState[book.readingState].books.push(book);
    return [pending, reading, finished].filter((shelf) => shelf.books.length > 0);
  }

  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const shelves = new Map<ShelfKey, LibraryShelf>();
  for (const book of books) {
    const key = book.categoryId === null ? 'uncategorized' : `category:${book.categoryId}` as const;
    const existing = shelves.get(key);
    if (existing) {
      existing.books.push(book);
    } else {
      const name = book.categoryId === null ? 'Sin categoría' : names.get(book.categoryId) ?? 'Categoría';
      shelves.set(key, { key, name, books: [book] });
    }
  }
  return [...shelves.values()].sort((a, b) =>
    Number(a.key === 'uncategorized') - Number(b.key === 'uncategorized') || a.name.localeCompare(b.name, 'es'),
  );
}

