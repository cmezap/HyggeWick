import { libraryDatabase } from './book-repository';
import { localDateKey } from '../profile/reading-streak';
import type { BookReadingDay } from '../profile/profile-repository';

export type ManualSession = { id: string; date: string; start: string | null; end: string | null; seconds: number; pages: number | null };

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function readingIntervalMinutes(start: string, end: string): number | null {
  if (!timePattern.test(start) || !timePattern.test(end)) return null;
  const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return toMinutes(end) - toMinutes(start);
}

export function readingIntervalWarning(interval: number | null): string | null {
  if (interval === null || interval > 0) return null;
  return interval < 0 ? 'La hora de inicio es posterior a la hora final.' : 'Elige horas distintas para el inicio y el final.';
}

export function groupBookReadingDays(visits: readonly BookReadingDay[], sessions: readonly ManualSession[]) {
  const byDate = new Map(visits.map(({ date, pages }) => [date,
    { date, pages, count: pages.length, sessions: [] as ManualSession[] }]));
  for (const session of sessions) {
    let day = byDate.get(session.date);
    if (!day) {
      day = { date: session.date, pages: [], count: 0, sessions: [] };
      byDate.set(session.date, day);
    }
    day.count += session.pages ?? 0;
    day.sessions.push(session);
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveManualSession(bookId: string, id: string, input: {
  date: string; start: string; end: string; minutes: string; pages: string;
}) {
  const { date, start, end, minutes, pages } = input;
  const parsed = new Date(date + 'T12:00:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || localDateKey(parsed) !== date || date > localDateKey()) {
    throw new Error('Indica una fecha válida hasta hoy en formato AAAA-MM-DD.');
  }
  if ((start && !timePattern.test(start)) || (end && (!start || !timePattern.test(end)))) {
    throw new Error('Usa HH:MM para las horas. La hora final requiere una hora de inicio.');
  }
  const interval = readingIntervalMinutes(start, end);
  const warning = readingIntervalWarning(interval);
  if (warning) throw new Error(warning);
  const duration = interval ?? Number(minutes);
  if (!Number.isInteger(duration) || duration <= 0 || duration > 1440) throw new Error('Indica entre 1 y 1440 minutos o dos horas distintas.');
  const pageCount = pages ? Number(pages) : null;
  if (pageCount !== null && (!Number.isSafeInteger(pageCount) || pageCount < 1)) throw new Error('Indica una cantidad de páginas entera y positiva.');
  const startedAt = new Date(date + 'T' + (start || '12:00') + ':00').getTime();
  const db = await libraryDatabase();
  await db.runAsync(
    'INSERT INTO book_reading_sessions (id, book_id, session_date, started_at, seconds, manual, start_time, end_time, pages) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    id, bookId, date, startedAt, duration * 60, start || null, end || null, pageCount);
}

export async function getManualSessions(bookId: string): Promise<ManualSession[]> {
  const db = await libraryDatabase();
  return db.getAllAsync<ManualSession>(
    'SELECT id, session_date AS date, start_time AS start, end_time AS end, seconds, pages FROM book_reading_sessions WHERE book_id = ? AND manual = 1 ORDER BY session_date DESC, started_at DESC',
    bookId);
}

export async function deleteManualSession(bookId: string, sessionId: string): Promise<void> {
  const db = await libraryDatabase();
  await db.runAsync('DELETE FROM book_reading_sessions WHERE book_id = ? AND id = ? AND manual = 1', bookId, sessionId);
}
