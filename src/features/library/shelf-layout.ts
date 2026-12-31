import { getShelfItems, allTrophyIds, selectableShelfDecorationIds, shelfDecorationIds, type ShelfDecorationId, type ShelfItemKey, type ShelfPresentation } from './library-shelves';
import type { Book } from './book-repository';
import { compareShelfVolumes, seriesKey } from './shelf-series';

export const shelfSectionKinds = ['stack', 'spine', 'cover', 'decoration', 'spacer'] as const;
export type ShelfSectionKind = typeof shelfSectionKinds[number];
export type ShelfSectionKey = `section:${number}`;
export type ShelfNodeKey = ShelfItemKey | ShelfSectionKey;
export type ShelfSection = {
  key: ShelfSectionKey; kind: ShelfSectionKind; items: ShelfItemKey[]; series?: string; seriesLayout?: 'right-stack';
};
export const shelfObjectSizes = [50, 75, 100] as const;
export type ShelfObjectSize = typeof shelfObjectSizes[number];
export type ShelfLayout = { order: ShelfNodeKey[]; sections: ShelfSection[]; objectSizes?: Partial<Record<ShelfDecorationId, ShelfObjectSize>> };
export type ShelfDrop = { section: ShelfSectionKey | null; before?: ShelfNodeKey };

export const shelfSectionLabels: Record<ShelfSectionKind, string> = {
  stack: 'Apilados', spine: 'De lomo', cover: 'Portada', decoration: 'Decoración', spacer: 'Espacio en blanco',
};
export const shelfStackLimit = 4;

export function isSectionKey(key: ShelfNodeKey | undefined): key is ShelfSectionKey {
  return key?.startsWith('section:') === true;
}

function isItemKey(value: unknown): value is ShelfItemKey {
  return typeof value === 'string' && (
    (value.startsWith('book:') && value.length > 5) ||
    shelfDecorationIds.some((id) => value === `decor:${id}`)
  );
}

function moveLegacySeriesCover(items: ShelfItemKey[]): ShelfItemKey[] {
  const books = items.filter((item) => item.startsWith('book:'));
  const [cover] = books.splice(Math.floor((books.length - 1) / 2), 1);
  if (!cover) return items;
  books.splice(shelfSeriesCoverIndex(books.length + 1), 0, cover);
  let index = 0;
  return items.map((item) => item.startsWith('book:') ? books[index++]! : item);
}

export function parseShelfLayout(value: unknown): ShelfLayout | null {
  if (!value || typeof value !== 'object' || !('order' in value) || !('sections' in value) ||
    !Array.isArray(value.order) || !Array.isArray(value.sections)) return null;

  const sections = new Map<ShelfSectionKey, ShelfSection>();
  const used = new Set<ShelfNodeKey>();
  for (const entry of value.sections) {
    if (!entry || typeof entry.key !== 'string' || !/^section:[1-9]\d*$/.test(entry.key) ||
      !shelfSectionKinds.includes(entry.kind) || !Array.isArray(entry.items)) continue;
    const key = entry.key as ShelfSectionKey;
    if (sections.has(key)) continue;
    if (entry.kind === 'spacer') {
      sections.set(key, { key, kind: 'spacer', items: [] });
      continue;
    }
    const items = (entry.items as unknown[]).filter((item): item is ShelfItemKey => {
      if (!isItemKey(item) || used.has(item) || (entry.kind === 'decoration' && item.startsWith('book:'))) return false;
      used.add(item);
      return true;
    });
    if (entry.kind === 'decoration' && items.length === 0) continue;
    const series = entry.kind === 'spine' && typeof entry.series === 'string' ? entry.series.trim() : '';
    const seriesItems = series && entry.seriesLayout !== 'right-stack' ? moveLegacySeriesCover(items) : items;
    sections.set(key, series
      ? { key, kind: entry.kind, series, seriesLayout: 'right-stack', items: seriesItems }
      : { key, kind: entry.kind, items });
  }

  const order = (value.order as unknown[]).filter((item): item is ShelfNodeKey => {
    if (typeof item !== 'string' || (!isItemKey(item) && !sections.has(item as ShelfSectionKey))) return false;
    if (used.has(item as ShelfNodeKey)) return false;
    used.add(item as ShelfNodeKey);
    return true;
  });
  for (const key of sections.keys()) if (!used.has(key)) order.push(key);
  const objectSizes: NonNullable<ShelfLayout['objectSizes']> = {};
  if ('objectSizes' in value && value.objectSizes && typeof value.objectSizes === 'object') {
    const sizes = value.objectSizes as Record<string, unknown>;
    for (const id of shelfDecorationIds) {
      const size = sizes[id];
      if (size === 50 || size === 75 || size === 100) objectSizes[id] = size;
      else if (size === 25) objectSizes[id] = 50;
    }
  }
  return { order, sections: [...sections.values()], ...(Object.keys(objectSizes).length && { objectSizes }) };
}

export function getCurrentShelfLayout(
  saved: ShelfLayout | undefined, books: readonly Book[],
  legacyDecorations: readonly ShelfDecorationId[] = [], legacyOrder?: readonly ShelfItemKey[],
): ShelfLayout {
  if (!saved) return { order: getShelfItems(books, legacyDecorations, legacyOrder).map(({ key }) => key), sections: [] };
  const bookKeys = new Set(books.map(({ id }): ShelfNodeKey => `book:${id}`));
  const originalKeys = new Set<ShelfNodeKey>([...saved.order, ...saved.sections.flatMap(({ items }) => items)]);
  const visible = (key: ShelfNodeKey) => !key.startsWith('book:') || bookKeys.has(key);
  return {
    ...saved,
    order: [...saved.order.filter(visible), ...[...bookKeys].filter((key) => !originalKeys.has(key))],
    sections: saved.sections.map((section) => ({ ...section, items: section.items.filter(visible) })),
  };
}

function insert<T>(items: readonly T[], value: T, before?: T): T[] {
  const result = items.filter((item) => item !== value);
  const index = before === undefined ? -1 : result.indexOf(before);
  result.splice(index < 0 ? result.length : index, 0, value);
  return result;
}

function removeEmptyDecorationSections(layout: ShelfLayout): ShelfLayout {
  const sections = layout.sections.filter(({ kind, items }) => kind !== 'decoration' || items.length > 0);
  if (sections.length === layout.sections.length) return layout;
  const sectionKeys = new Set(sections.map(({ key }) => key));
  return { ...layout, order: layout.order.filter((key) => !isSectionKey(key) || sectionKeys.has(key)), sections };
}

export function moveShelfNode(layout: ShelfLayout, key: ShelfNodeKey, drop: ShelfDrop): ShelfLayout {
  if (drop.before === key) return layout;
  const { order, sections } = layout;
  if (isSectionKey(key)) {
    if (drop.section || !order.includes(key)) return layout;
    return { ...layout, order: insert(order, key, drop.before) };
  }
  const destination = sections.find((section) => section.key === drop.section);
  if (drop.section && (!destination || destination.kind === 'spacer' ||
    (destination.kind === 'decoration' && key.startsWith('book:')))) return layout;
  if (!order.includes(key) && !sections.some(({ items }) => items.includes(key))) return layout;
  return removeEmptyDecorationSections({
    ...layout,
    order: destination ? order.filter((item) => item !== key) : insert(order, key, drop.before),
    sections: sections.map((section) => ({
      ...section,
      items: section === destination
        ? insert(section.items, key, isSectionKey(drop.before) ? undefined : drop.before)
        : section.items.filter((item) => item !== key),
    })),
  });
}

export function addShelfSection(layout: ShelfLayout, kind: ShelfSectionKind): { layout: ShelfLayout; key: ShelfSectionKey } {
  const next = layout.sections.reduce((max, section) => Math.max(max, Number(section.key.slice(8))), 0) + 1;
  const key: ShelfSectionKey = `section:${next}`;
  return { key, layout: { ...layout, order: [...layout.order, key], sections: [...layout.sections, { key, kind, items: [] }] } };
}

export function shelfSeriesCoverIndex(bookCount: number): number {
  return Math.max(0, bookCount - 1 - shelfStackLimit);
}

export function groupShelfSeries(
  layout: ShelfLayout, books: readonly Book[], series: string, sectionKey?: ShelfSectionKey,
): ShelfLayout {
  const seriesId = seriesKey(series);
  if (!seriesId) return layout;
  const members = [...books].sort(compareShelfVolumes);
  if (members.length < 2) return layout;

  const [cover, ...items] = members.map(({ id }): ShelfItemKey => `book:${id}`);
  items.splice(shelfSeriesCoverIndex(members.length), 0, cover!);
  const membersByKey = new Set<ShelfNodeKey>(items);
  const current = layout.sections.find((section) => section.key === sectionKey && section.series);
  const updated = current ? { layout, key: current.key } : addShelfSection(layout, 'spine');
  const sources = new Set(layout.sections.filter((section) => section.items.some((item) => membersByKey.has(item))).map(({ key }) => key));
  const position = layout.order.findIndex((key) => membersByKey.has(key) || (isSectionKey(key) && sources.has(key)));
  const order = layout.order.filter((key) => !membersByKey.has(key));
  if (!current) order.splice(position < 0 ? order.length : position, 0, updated.key);
  else order.push(...current.items.filter((item) => item.startsWith('book:') && !membersByKey.has(item)));

  return {
    ...layout,
    order,
    sections: updated.layout.sections.map((section) => {
      const remaining = section.items.filter((item) => !membersByKey.has(item));
      return section.key === updated.key
        ? { ...section, series: series.trim(), seriesLayout: 'right-stack', items: [...items, ...remaining.filter((item) => !item.startsWith('book:'))] }
        : { ...section, items: remaining };
    }),
  };
}

export function deleteShelfSection(layout: ShelfLayout, key: ShelfSectionKey): ShelfLayout {
  const section = layout.sections.find((item) => item.key === key);
  if (!section) return layout;
  return {
    ...layout,
    order: [...layout.order.filter((item) => item !== key), ...section.items],
    sections: layout.sections.filter((item) => item !== section),
  };
}

export function getPlacedDecorations(layout: ShelfLayout): ShelfDecorationId[] {
  const keys = new Set([...layout.order, ...layout.sections.flatMap(({ items }) => items)]);
  return shelfDecorationIds.filter((id) => keys.has(`decor:${id}`));
}

export function addShelfDecorations(layout: ShelfLayout, ids: readonly ShelfDecorationId[]): ShelfLayout {
  const placed = getPlacedDecorations(layout);
  const items = [...selectableShelfDecorationIds, ...allTrophyIds].filter((id) => ids.includes(id) && !placed.includes(id)).map((id): ShelfItemKey => `decor:${id}`);
  if (!items.length) return layout;
  const next = addShelfSection(layout, 'decoration');
  return {
    ...next.layout,
    sections: next.layout.sections.map((section) => section.key === next.key ? { ...section, items } : section),
  };
}

export function removeShelfDecoration(layout: ShelfLayout, id: ShelfDecorationId): ShelfLayout {
  const key: ShelfItemKey = `decor:${id}`;
  const objectSizes = { ...layout.objectSizes };
  delete objectSizes[id];
  return removeEmptyDecorationSections({
    ...layout, objectSizes,
    order: layout.order.filter((item) => item !== key),
    sections: layout.sections.map((section) => ({ ...section, items: section.items.filter((item) => item !== key) })),
  });
}

export function sectionPresentation(kind: Exclude<ShelfSectionKind, 'spacer'>): ShelfPresentation {
  return kind === 'decoration' ? 'spine' : kind;
}
