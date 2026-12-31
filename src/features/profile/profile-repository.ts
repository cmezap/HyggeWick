import * as SQLite from 'expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { calculateBestStreak, calculateCurrentStreak, localDateKey } from './reading-streak';

const DATABASE_NAME = 'hyggewick.db';
let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;
let readingActivityQueue: Promise<void> = Promise.resolve();

export type ReaderProfile = {
  name: string;
  tagline: string;
  avatarUri: string | null;
  bestStreak: number;
  bestStreakDate: string | null;
};

export type ReadingActivitySummary = {
  activeDays: string[];
  pagesRead: number;
  pagesToday: number;
  currentStreak: number;
  bestStreak: number;
  bestStreakDate: string | null;
};

export type BookReadingDay = { date: string; pages: number[] };

async function database() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS reader_profile (
          profile_id INTEGER PRIMARY KEY CHECK (profile_id = 1),
          name TEXT NOT NULL DEFAULT '',
          tagline TEXT NOT NULL DEFAULT '',
          avatar_uri TEXT,
          best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
          best_streak_date TEXT,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reading_activity_days (
          activity_date TEXT PRIMARY KEY NOT NULL,
          first_seen_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reading_page_visits (
          book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
          page INTEGER NOT NULL CHECK (page >= 1),
          activity_date TEXT NOT NULL REFERENCES reading_activity_days(activity_date) ON DELETE CASCADE,
          PRIMARY KEY (book_id, page)
        );
        CREATE INDEX IF NOT EXISTS reading_activity_days_date_idx ON reading_activity_days(activity_date DESC);
      `);
      await db.runAsync(
        'INSERT OR IGNORE INTO reader_profile (profile_id, name, tagline, updated_at) VALUES (1, ?, ?, ?)',
        '', '', new Date().toISOString(),
      );
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(reading_page_visits)');
      if (!columns.some(column => column.name === 'last_visit_date')) {
        await db.execAsync('ALTER TABLE reading_page_visits ADD COLUMN last_visit_date TEXT');
      }
      return db;
    })().catch((error) => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

function profileFromRow(row: Record<string, unknown>): ReaderProfile {
  return {
    name: String(row.name ?? ''),
    tagline: String(row.tagline ?? ''),
    avatarUri: row.avatar_uri == null ? null : String(row.avatar_uri),
    bestStreak: Number(row.best_streak ?? 0),
    bestStreakDate: row.best_streak_date == null ? null : String(row.best_streak_date),
  };
}

export async function getReaderProfile(): Promise<ReaderProfile> {
  const db = await database();
  const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM reader_profile WHERE profile_id = 1');
  if (!row) throw new Error('No se pudo cargar el perfil del lector.');
  return profileFromRow(row);
}

export async function saveReaderProfile(changes: Pick<ReaderProfile, 'name' | 'tagline'>): Promise<ReaderProfile> {
  const name = changes.name.trim().slice(0, 48);
  const tagline = changes.tagline.trim().slice(0, 100);
  const db = await database();
  await db.runAsync('UPDATE reader_profile SET name = ?, tagline = ?, updated_at = ? WHERE profile_id = 1', name, tagline, new Date().toISOString());
  return getReaderProfile();
}

function avatarDirectory() {
  return new Directory(Paths.document, 'hyggewick-profile');
}

export async function storeProfileAvatar(sourceUri: string, fileName: string) {
  const avatarDir = avatarDirectory();
  if (!avatarDir.exists) avatarDir.create({ intermediates: true });
  const extension = /\.(jpe?g|png|webp|gif|heic)$/i.exec(fileName)?.[0]?.toLowerCase() ?? '.img';
  const destination = new File(avatarDir, `avatar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${extension}`);
  await LegacyFileSystem.copyAsync({ from: sourceUri, to: destination.uri });
  if (!destination.exists || destination.size <= 0) {
    if (destination.exists) destination.delete();
    throw new Error('No se pudo guardar la imagen elegida.');
  }
  const db = await database();
  const previous = await db.getFirstAsync<{ avatar_uri: string | null }>('SELECT avatar_uri FROM reader_profile WHERE profile_id = 1');
  await db.runAsync('UPDATE reader_profile SET avatar_uri = ?, updated_at = ? WHERE profile_id = 1', destination.uri, new Date().toISOString());
  if (previous?.avatar_uri?.startsWith(avatarDir.uri)) {
    try { const oldFile = new File(previous.avatar_uri); if (oldFile.exists) oldFile.delete(); } catch { /* Keep a profile update if old media cleanup fails. */ }
  }
  return destination.uri;
}

export function recordReadingActivity(bookId: string, pages: readonly number[]): Promise<void> {
  const operation = readingActivityQueue.then(async () => {
    const day = localDateKey();
    // A page is counted once per book and local calendar day, even if the reader
    // revisits it or this write is retried.
    const validPages = [...new Set(pages.filter((page) => Number.isInteger(page) && page >= 1))];
    if (validPages.length === 0) return;
    const db = await database();
    await db.withTransactionAsync(async () => {
      await db.runAsync('INSERT OR IGNORE INTO reading_activity_days (activity_date, first_seen_at) VALUES (?, ?)', day, new Date().toISOString());
      for (const page of validPages) {
        await db.runAsync(
          `INSERT INTO reading_page_visits (book_id, page, activity_date, last_visit_date) VALUES (?, ?, ?, ?)
           ON CONFLICT(book_id, page) DO UPDATE SET last_visit_date = excluded.last_visit_date
           WHERE last_visit_date IS NOT excluded.last_visit_date`, bookId, page, day, day);
      }
      const dayRows = await db.getAllAsync<{ activity_date: string }>('SELECT activity_date FROM reading_activity_days ORDER BY activity_date');
      const dates = dayRows.map((row) => row.activity_date);
      const best = calculateBestStreak(dates);
      const profile = await db.getFirstAsync<{ best_streak: number }>('SELECT best_streak FROM reader_profile WHERE profile_id = 1');
      if (best.length > Number(profile?.best_streak ?? 0)) {
        await db.runAsync('UPDATE reader_profile SET best_streak = ?, best_streak_date = ?, updated_at = ? WHERE profile_id = 1', best.length, best.endDate, new Date().toISOString());
      }
    });
  });

  // Keep the queue usable after a failed write while returning this operation's
  // rejection to the caller so Reader can report the actual persistence error.
  readingActivityQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

export async function getReadingActivitySummary(): Promise<ReadingActivitySummary> {
  await readingActivityQueue;
  const db = await database();
  const today = localDateKey();
  const [dayRows, countRow, profileRow] = await Promise.all([
    db.getAllAsync<{ activity_date: string }>('SELECT activity_date FROM reading_activity_days UNION SELECT session_date FROM book_reading_sessions WHERE manual = 1 ORDER BY activity_date DESC LIMIT 3660'),
    db.getFirstAsync<{ pages_read: number; pages_today: number }>(
      `SELECT COUNT(*) + COALESCE((SELECT SUM(pages) FROM book_reading_sessions WHERE manual = 1), 0) AS pages_read,
        COUNT(CASE WHEN COALESCE(last_visit_date, activity_date) = ? THEN 1 END) +
        COALESCE((SELECT SUM(pages) FROM book_reading_sessions WHERE manual = 1 AND session_date = ?), 0) AS pages_today
       FROM reading_page_visits`, today, today),
    db.getFirstAsync<Record<string, unknown>>('SELECT * FROM reader_profile WHERE profile_id = 1'),
  ]);
  const activeDays = dayRows.map((row) => row.activity_date);
  const best = calculateBestStreak(activeDays);
  const profile = profileRow ? profileFromRow(profileRow) : { name: '', tagline: '', avatarUri: null, bestStreak: 0, bestStreakDate: null };
  return {
    activeDays,
    pagesRead: Number(countRow?.pages_read ?? 0),
    pagesToday: Number(countRow?.pages_today ?? 0),
    currentStreak: calculateCurrentStreak(activeDays, today),
    bestStreak: Math.max(best.length, profile.bestStreak),
    bestStreakDate: best.length > profile.bestStreak ? best.endDate : profile.bestStreakDate,
  };
}

/** Returns only pages genuinely visited for this book, grouped by local activity date. */
export async function getBookReadingActivity(bookId: string): Promise<BookReadingDay[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ activity_date: string; page: number }>(
    `SELECT activity_date, page FROM reading_page_visits
     WHERE book_id = ? ORDER BY activity_date DESC, page ASC`, bookId,
  );
  const days = new Map<string, number[]>();
  for (const row of rows) {
    const pages = days.get(row.activity_date) ?? [];
    pages.push(Number(row.page));
    days.set(row.activity_date, pages);
  }
  return [...days].map(([date, pages]) => ({ date, pages }));
}

export async function deleteBookReadingDay(bookId: string, day: BookReadingDay): Promise<void> {
  const operation = readingActivityQueue.then(async () => {
    const db = await database();
    await db.runAsync(
      'DELETE FROM reading_page_visits WHERE book_id = ? AND activity_date = ? AND page IN (SELECT value FROM json_each(?))',
      bookId, day.date, JSON.stringify(day.pages),
    );
  });
  readingActivityQueue = operation.then(() => undefined, () => undefined);
  await operation;
}

export function todayLocalDate() { return localDateKey(); }
