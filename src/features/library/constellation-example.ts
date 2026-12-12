import type { BookReadingTimeDay } from '@/features/library/book-repository';
import type { BookReadingDay } from '@/features/profile/profile-repository';

const exampleDays = [
  { date: '2026-12-02', pages: [1], seconds: 122 },
  { date: '2026-12-03', pages: [2, 3], seconds: 357 },
  { date: '2026-12-05', pages: [4], seconds: 94 },
  { date: '2026-12-07', pages: [5, 6, 7], seconds: 213 },
  { date: '2026-12-08', pages: [], seconds: 347 },
  { date: '2026-12-10', pages: [8, 9], seconds: 158 },
];

export const constellationExample: { days: BookReadingDay[]; timeDays: BookReadingTimeDay[] } = {
  days: exampleDays.filter(({ pages }) => pages.length > 0).map(({ date, pages }) => ({ date, pages })),
  timeDays: exampleDays.map(({ date, seconds }) => ({ date, seconds })),
};
