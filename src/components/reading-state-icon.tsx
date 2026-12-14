import { SymbolView } from 'expo-symbols';

import type { ReadingState } from '@/features/library/book-repository';

export const readingStateOptions = [
  { state: 'pending', label: 'Pendiente', icon: { ios: 'clock', android: 'schedule', web: 'schedule' } },
  { state: 'reading', label: 'Leyendo', icon: { ios: 'book', android: 'menu_book', web: 'menu_book' } },
  { state: 'finished', label: 'Terminado', icon: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' } },
] as const;

export function ReadingStateIcon({ state, color, size = 21 }: { state: ReadingState; color: string; size?: number }) {
  const option = readingStateOptions.find((option) => option.state === state);
  return option ? <SymbolView name={option.icon} size={size} tintColor={color} accessible={false} /> : null;
}
