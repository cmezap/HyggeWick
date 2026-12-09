/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { createContext, useContext } from 'react';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export const SurfaceScheme = createContext<'light' | 'dark' | null>(null);

export function useTheme() {
  const scheme = useColorScheme();
  const surface = useContext(SurfaceScheme);
  const theme = surface ?? (scheme === 'dark' ? 'dark' : 'light');

  return Colors[theme];
}
