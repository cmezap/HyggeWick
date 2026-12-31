import type { Book, BookReadingTimeDay } from './book-repository';
import type { ReadingBookmark } from './bookmark-repository';
import type { ReadingHighlight } from './highlight-repository';
import type { FavoriteQuote } from './quote-repository';
import type { ReadingNote } from './reading-note-repository';
import type { BookReadingDay } from '../profile/profile-repository';
import type { ManualSession } from './manual-reading-session';

type Details = {
  quotes: FavoriteQuote[];
  bookmarks: ReadingBookmark[];
  notes: ReadingNote[];
  highlights: ReadingHighlight[];
  readingDays: BookReadingDay[];
  manualSessions?: ManualSession[];
  readingTimeDays: BookReadingTimeDay[];
};

// Store only recent snapshots, never PDF bytes. SQLite remains authoritative.
const recent = new Map<string, { book: Book; details?: Details }>();
const limit = 5;

export function cachedBook(id: string) {
  return recent.get(id);
}

export function rememberBook(book: Book, details = recent.get(book.id)?.details) {
  recent.delete(book.id);
  recent.set(book.id, { book, details });
  if (recent.size > limit) recent.delete(recent.keys().next().value!);
}

export function forgetBook(id: string) {
  recent.delete(id);
}
