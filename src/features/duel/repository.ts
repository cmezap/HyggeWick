import { libraryDatabase } from '../library/book-repository';
import { getReadingActivitySummary } from '../profile/profile-repository';
import { getGoalProgress } from '../profile/reading-goals';
import { shiftDateKey } from '../profile/reading-streak';
import { chapters, type Day, type Quest } from './game';

export async function loadQuest() {
  const db = await libraryDatabase();
  const row = await db.getFirstAsync<{ level: number; battle: string | null; revision: number }>(
    'SELECT level, battle, revision FROM duel_progress WHERE id = 1');
  if (!row) throw Error('Falta el registro de la aventura');
  // Keep old rewards without resuming encounters outside the current story.
  const quest: Quest = row.level >= chapters.length
    ? { level: chapters.length, battle: null }
    : { level: row.level, battle: row.battle ? JSON.parse(row.battle) : null };
  return { quest, revision: row.revision, unlockedTrophies: row.level };
}

export async function saveQuest(quest: Quest, revision: number) {
  const db = await libraryDatabase();
  const result = await db.runAsync(
    'UPDATE duel_progress SET level = ?, battle = ?, revision = revision + 1 WHERE id = 1 AND revision = ?',
    quest.level, quest.battle ? JSON.stringify(quest.battle) : null, revision);
  if (!result.changes) throw Error('La partida cambió');
}

export function resetQuest(revision: number) {
  return saveQuest({ level: 0, battle: null }, revision);
}

export async function loadProgress() {
  const db = await libraryDatabase();
  const activity = await getReadingActivitySummary();
  const days = await db.getAllAsync<Day>('SELECT date, seconds FROM duel_days ORDER BY date');
  const visits = await db.getAllAsync<{ date: string; count: number }>(
    'SELECT activity_date AS date, COUNT(*) AS count FROM reading_page_visits GROUP BY activity_date ORDER BY activity_date DESC LIMIT 28');
  const active = new Set(activity.activeDays);
  const seconds = days.reduce((sum, day) => sum + day.seconds, 0);
  const bonuses = days.filter(day => day.seconds >= 600 && active.has(shiftDateKey(day.date, -1))).length;
  // Annotation tables are created lazily, including on existing installations.
  const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'");
  const counts = await Promise.all(['favorite_quotes', 'reading_highlights', 'reading_notes', 'reading_bookmarks']
    .map(async table => tables.some(t => t.name === table)
      ? (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} JOIN books ON books.id = ${table}.book_id`))!.n
      : 0));
  return {
    ...await loadQuest(), goals: await getGoalProgress(), activity, visits, days, seconds, earned: Math.floor(seconds / 600) + bonuses,
    phrases: counts[0]! + counts[1]!, notes: counts[2]!, bookmarks: counts[3]!,
  };
}

export type Progress = Awaited<ReturnType<typeof loadProgress>>;
