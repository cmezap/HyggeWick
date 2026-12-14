import type { Book } from './book-repository';

type SeriesBook = Pick<Book, 'series' | 'volumeNumber' | 'title' | 'author'>;

export function seriesKey(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

function volumeText(value: string | null): string {
  return (value ?? '').trim().replace(/^(?:vol(?:umen)?|tomo|libro|book)\.?\s*/iu, '');
}

function volumeNumber(value: string): number | null {
  if (/^\d+(?:[.,]\d+)?$/u.test(value)) return Number(value.replace(',', '.'));
  const roman = value.toUpperCase();
  if (!roman || !/^M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(roman)) return null;
  const digits: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  return Array.from(roman).reduce((total, digit, index) => {
    const current = digits[digit] ?? 0;
    return total + (current < (digits[roman[index + 1] ?? ''] ?? 0) ? -current : current);
  }, 0);
}

export function compareShelfVolumes(a: SeriesBook, b: SeriesBook): number {
  const first = volumeText(a.volumeNumber);
  const second = volumeText(b.volumeNumber);
  if (!first || !second) return Number(!first) - Number(!second);
  const numericA = volumeNumber(first);
  const numericB = volumeNumber(second);
  if (numericA !== null && numericB !== null) return numericA - numericB;
  if (numericA !== null || numericB !== null) return numericA === null ? 1 : -1;
  return first.localeCompare(second, 'es', { numeric: true, sensitivity: 'base' });
}

export function spineVolumeLabel(book: Pick<Book, 'volumeNumber'>): string | null {
  const value = volumeText(book.volumeNumber);
  if (/^\d{1,3}$/.test(value)) return value.padStart(2, '0');
  return value || null;
}

export function spineBookTitle(book: Book): string {
  let title = book.title.replace(/\.pdf$/iu, '').trim();
  const author = seriesKey(book.author);
  if (author) {
    for (const separator of title.matchAll(/\s*[-–—·|]\s*/gu)) {
      if (seriesKey(title.slice(separator.index + separator[0].length)) === author) {
        title = title.slice(0, separator.index).trim();
        break;
      }
    }
  }
  const prefix = title.match(/^(\d{1,3})(?:\s*[-–—.:_]\s+|\s+)/u);
  if (prefix && (/^0\d/.test(prefix[1]!) || Number(prefix[1]) === volumeNumber(volumeText(book.volumeNumber)))) {
    title = title.slice(prefix[0].length).trim();
  }
  return title || 'Libro sin título';
}
