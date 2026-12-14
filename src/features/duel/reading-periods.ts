import { shiftDateKey } from '../profile/reading-streak';
import type { Day } from './game';

export function readingPeriods(today: string, period: 7 | 28, times: Day[], visits: { date: string; count: number }[]) {
  const step = period === 28 ? 5 : 1;
  const secondsByDate = new Map(times.map(day => [day.date, day.seconds]));
  const pagesByDate = new Map(visits.map(day => [day.date, day.count]));
  return Array.from({ length: Math.ceil(period / step) }, (_, i) => {
    const start = i * step;
    const size = Math.min(step, period - start);
    const date = shiftDateKey(today, start + 1 - period);
    let seconds = 0;
    let count = 0;
    for (let j = 0; j < size; j++) {
      const key = shiftDateKey(date, j);
      seconds += secondsByDate.get(key) ?? 0;
      count += pagesByDate.get(key) ?? 0;
    }
    return { date, end: shiftDateKey(date, size - 1), seconds, count };
  });
}
