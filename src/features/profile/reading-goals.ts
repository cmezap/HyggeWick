import { libraryDatabase } from '../library/book-repository';
import { localDateKey, shiftDateKey } from './reading-streak';

export type ReadingGoals = {
  unit: 'minutes' | 'pages';
  minutes: number;
  pages: number;
  books: number;
};

export type GoalProgress = ReadingGoals & {
  year: number;
  minutesToday: number;
  weeklyMinutes: number;
  finished: number;
};

export async function getGoalProgress(now = new Date()): Promise<GoalProgress> {
  const db = await libraryDatabase();
  const today = localDateKey(now);
  const monday = shiftDateKey(today, -((now.getDay() + 6) % 7));
  const year = now.getFullYear();
  const row = await db.getFirstAsync<Omit<GoalProgress, 'year'>>(
    `SELECT unit, minutes, pages, books,
       COALESCE((SELECT seconds FROM duel_days WHERE date = ?), 0) / 60 AS minutesToday,
       COALESCE((SELECT SUM(seconds) FROM duel_days WHERE date BETWEEN ? AND ?), 0) / 60 AS weeklyMinutes,
       (SELECT COUNT(*) FROM reading_finishes WHERE finished_on BETWEEN ? AND ?) AS finished
     FROM reading_goals WHERE id = 1`, today, monday, today, year + '-01-01', today);
  if (!row) throw new Error('No se encontraron las metas de lectura.');
  return { ...row, year };
}

export function validTarget(value: number, unit: ReadingGoals['unit'] | 'books') {
  return Number.isInteger(value) && value > 0 && value <= (unit === 'minutes' ? 1440 : 9999);
}

export async function saveReadingGoals({ unit, minutes, pages, books }: ReadingGoals) {
  if (!validTarget(minutes, 'minutes') || !validTarget(pages, 'pages') || !validTarget(books, 'books')) {
    throw new Error('Revisa los valores de las metas.');
  }
  const db = await libraryDatabase();
  await db.runAsync('UPDATE reading_goals SET unit = ?, minutes = ?, pages = ?, books = ? WHERE id = 1',
    unit, minutes, pages, books);
}
