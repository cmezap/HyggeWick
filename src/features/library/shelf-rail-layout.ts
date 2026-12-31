import type { Book } from './book-repository';
import type { ShelfDecorationId, ShelfItemKey, ShelfPresentation } from './library-shelves';
import { shelfScale } from '../../theme/shelf-art';
import {
  isSectionKey, sectionPresentation, shelfSeriesCoverIndex, shelfStackLimit,
  type ShelfDrop, type ShelfLayout, type ShelfNodeKey, type ShelfSection, type ShelfSectionKey,
} from './shelf-layout';

export type ShelfRailCell = {
  key: ShelfItemKey;
  section: ShelfSectionKey | null;
  x: number; y: number; width: number; height: number;
  columnX: number; columnWidth: number;
} & ({ book: Book; presentation: ShelfPresentation; series?: string } | { decoration: ShelfDecorationId });
type RailPosition = { key: ShelfNodeKey; x: number; width: number };
export type ShelfRailPanel = RailPosition & { key: ShelfSectionKey; kind: ShelfSection['kind']; series?: string };
type ShelfRailSeries = RailPosition & { title: string };
export type ShelfRailGeometry = { cells: ShelfRailCell[]; panels: ShelfRailPanel[]; root: RailPosition[]; series: ShelfRailSeries[]; width: number; height: number };
type HitCell = Pick<ShelfRailCell, 'key' | 'section' | 'x' | 'y' | 'width' | 'height' | 'columnX' | 'columnWidth'> & { stacked: boolean };
export type ShelfRailHitboxes = Omit<ShelfRailGeometry, 'cells' | 'series'> & { cells: HitCell[] };

const gap = 6;
const bookDecorationGap = gap * 0.85;
const inset = 8;
const stackHeight = 36 * shelfScale;
const stackWidthStep = gap * shelfScale;
export const shelfSectionHeaderHeight = 40;
export const shelfDecorationOffset = 8;

function hash(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) result = (result * 31 + value.charCodeAt(index)) | 0;
  return Math.abs(result);
}

export function measureShelfRail(
  layout: ShelfLayout, books: readonly Book[], visibleBooks: readonly Book[], baseCoverWidth: number, editing: boolean, sizeScale = 1,
): ShelfRailGeometry {
  const allBooks = new Map(books.map((book) => [`book:${book.id}`, book]));
  const visible = new Set(visibleBooks.map(({ id }) => id));
  const grouped = new Map<ShelfSectionKey, Set<ShelfItemKey>>();
  if (!editing) {
    for (const section of layout.sections) {
      if (!section.series) continue;
      const members = section.items.filter((key) => {
        const book = allBooks.get(key);
        return book && visible.has(book.id);
      });
      if (members.length > 1) grouped.set(section.key, new Set(members));
    }
  }
  const coverWidth = baseCoverWidth * shelfScale;
  const bottom = (editing ? shelfSectionHeaderHeight : grouped.size ? 24 : 0) + Math.round(coverWidth * 1.65);
  const height = bottom + gap + shelfDecorationOffset;
  const stackWidth = Math.round((Math.round(baseCoverWidth * 1.15) + inset * 2) * 1.08 * shelfScale);
  const cells: ShelfRailCell[] = [];
  const panels: ShelfRailPanel[] = [];
  const root: RailPosition[] = [];
  const series: ShelfRailSeries[] = [];
  const firstBook = layout.order.find((key) => allBooks.has(key));
  const sections = new Map(layout.sections.map((section) => [section.key, section]));
  let x = inset;
  let afterSpacer = false;

  function spaceAfterPreviousCell(decoration?: ShelfDecorationId) {
    const previous = cells.at(-1);
    const previousDecoration = previous && 'decoration' in previous ? previous.decoration : undefined;
    if (!afterSpacer && previous && Boolean(previousDecoration) !== Boolean(decoration)) {
      const ornament = decoration ?? previousDecoration;
      const fullSize = ornament && layout.objectSizes?.[ornament] === 100;
      x -= gap - bookDecorationGap * (fullSize ? 0.6 : 0.8);
    }
    afterSpacer = false;
  }

  function addCell(key: ShelfItemKey, section: ShelfSectionKey | null, presentation: ShelfPresentation, series?: string): number {
    const book = allBooks.get(key);
    if (!book) {
      if (!key.startsWith('decor:')) return 0;
      const decoration = key.slice(6) as ShelfDecorationId;
      const size = layout.objectSizes?.[decoration] ?? 75;
      const decorationWidth = Math.round(coverWidth * 1.5 * size / 100);
      spaceAfterPreviousCell(decoration);
      cells.push({
        key, section, decoration, x, y: bottom + shelfDecorationOffset - decorationWidth,
        width: decorationWidth, height: decorationWidth, columnX: x, columnWidth: decorationWidth,
      });
      return decorationWidth;
    }
    if (!visible.has(book.id)) return 0;
    spaceAfterPreviousCell();
    const seed = hash(book.id);
    const width = Math.round(presentation === 'cover' ? coverWidth : (36 + (seed % 5) * 3) * shelfScale * sizeScale);
    const bookHeight = presentation === 'cover'
      ? Math.round(coverWidth * 1.5)
      : Math.round(coverWidth * (1.40 + ((seed >>> 3) % 5) * 0.03));
    cells.push({ key, section, book, presentation, series, x, y: bottom - bookHeight, width, height: bookHeight, columnX: x, columnWidth: width });
    return width;
  }

  for (const key of layout.order) {
    const start = x;
    if (!isSectionKey(key)) {
      const width = addCell(key, null, key === firstBook ? 'cover' : 'spine');
      if (!width) continue;
      root.push({ key, x, width });
      x += width + gap;
      continue;
    }
    const section = sections.get(key);
    if (!section) continue;
    if (section.kind === 'spacer') {
      const width = Math.round(coverWidth);
      if (editing) {
        root.push({ key, x, width });
        panels.push({ key, kind: section.kind, x, width });
      }
      x += width + gap;
      afterSpacer = true;
      continue;
    }
    const source = section.items.filter((item) => !item.startsWith('book:') || visible.has(item.slice(5)));
    if (!editing && source.length === 0) continue;
    const seriesBooks = section.series ? section.items.filter((item) => allBooks.has(item)) : [];
    const seriesCover = seriesBooks[shelfSeriesCoverIndex(seriesBooks.length)];
    if (editing) x += inset;
    const firstCell = cells.length;
    for (let index = 0; index < source.length;) {
      const item = source[index]!;
      if (item !== seriesCover && (section.kind === 'stack' || section.series) && item.startsWith('book:')) {
        const pile: { key: ShelfItemKey; book: Book }[] = [];
        while (index < source.length && pile.length < shelfStackLimit && source[index] !== seriesCover && source[index]!.startsWith('book:')) {
          const bookKey = source[index++]!;
          const book = allBooks.get(bookKey);
          if (book) pile.push({ key: bookKey, book });
        }
        if (!pile.length) continue;
        spaceAfterPreviousCell();
        const columnWidth = stackWidth + Math.round((pile.length - 1) * stackWidthStep);
        pile.forEach(({ key: bookKey, book }, level) => {
          const width = stackWidth + Math.round(level * stackWidthStep);
          const y = bottom - (pile.length - level) * stackHeight;
          cells.push({
            key: bookKey, section: key, book, presentation: 'stack', series: section.series, x: x + (columnWidth - width) / 2,
            y, width, height: stackHeight - 2, columnX: x, columnWidth,
          });
        });
        x += columnWidth + gap;
      } else {
        const presentation = item === seriesCover ? 'cover' : sectionPresentation(section.kind);
        const width = addCell(item, key, presentation, section.series);
        if (width) x += width + gap;
        index += 1;
      }
    }
    if (!editing) {
      const members = grouped.get(key);
      if (members && section.series) {
        const shown = cells.slice(firstCell).filter((cell) => members.has(cell.key));
        const first = shown[0];
        const last = shown.at(-1);
        if (first && last) series.push({ key, title: section.series, x: first.x, width: last.x + last.width - first.x });
      }
      continue;
    }
    const width = Math.max(section.kind === 'decoration' ? 164 : 144, x - start + inset - gap);
    root.push({ key, x: start, width });
    panels.push({ key, kind: section.kind, series: section.series, x: start, width });
    x = start + width + gap * 2;
  }
  return { cells, panels, root, series, width: x + inset, height };
}

export function findShelfDrop(
  geometry: ShelfRailHitboxes, key: ShelfNodeKey, x: number, y: number,
): ShelfDrop | null {
  'worklet';
  if (y < -12 || y > geometry.height + 12 || x < 0) return null;
  const movingSection = key.startsWith('section:');
  if (!movingSection) {
    for (const panel of geometry.panels) {
      if (x < panel.x || x > panel.x + panel.width) continue;
      // A spacer is a position in the rail, never a container for other items.
      if (panel.kind === 'spacer') break;
      if (panel.kind === 'decoration' && key.startsWith('book:')) return null;
      for (const cell of geometry.cells) {
        if (cell.section !== panel.key || cell.key === key) continue;
        if (panel.kind === 'stack' || cell.stacked) {
          if (x < cell.columnX || (x <= cell.columnX + cell.columnWidth && y < cell.y + cell.height / 2)) {
            return { section: panel.key, before: cell.key };
          }
        } else if (x < cell.x + cell.width / 2) {
          return { section: panel.key, before: cell.key };
        }
      }
      return { section: panel.key };
    }
  }
  for (const entry of geometry.root) {
    if (entry.key !== key && x < entry.x + entry.width / 2) return { section: null, before: entry.key };
  }
  return { section: null };
}
