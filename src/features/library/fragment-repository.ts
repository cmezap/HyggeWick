import { getLatestAvailableHighlight, type ReadingHighlight } from './highlight-repository';
import { getLatestAvailableQuote, type FavoriteQuote } from './quote-repository';

export type ReadingFragment =
  | (ReadingHighlight & { source: 'pdf' })
  | (FavoriteQuote & { source: 'legacy' });

export function combineReadingFragments(highlights: readonly ReadingHighlight[], quotes: readonly FavoriteQuote[]): ReadingFragment[] {
  const fragments: ReadingFragment[] = [
    ...highlights.map((highlight) => ({ ...highlight, source: 'pdf' as const })),
    ...quotes.map((quote) => ({ ...quote, source: 'legacy' as const })),
  ];
  return fragments.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export async function getLatestAvailableFragment(): Promise<ReadingFragment | null> {
  const highlight = await getLatestAvailableHighlight();
  const quote = await getLatestAvailableQuote();
  return combineReadingFragments(highlight ? [highlight] : [], quote ? [quote] : [])[0] ?? null;
}
