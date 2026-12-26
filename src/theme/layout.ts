import { Platform } from 'react-native';

import { Spacing } from './spacing';

export const Layout = {
  contentMaxWidth: 800,
  readingMaxWidth: 680,
  phoneHorizontalMargin: Spacing.four,
  tabletHorizontalMargin: Spacing.seven,
  sectionGap: Spacing.five,
  tabletBreakpoint: 840,
  tabletLandscapeBreakpoint: 1024,
  tabletNavigationWidth: 240,
  tabletContentGap: Spacing.six,
  minimumTouchTarget: 44,
  standardTouchTarget: 48,
} as const;

export const LibraryContentPadding = 27;

export function getLibraryGridLayout(width: number, androidPortrait = false) {
  const wide = width >= 600;
  const gridPadding = wide ? LibraryContentPadding : Spacing.three;
  const cellHorizontalPadding = wide ? Spacing.three : Spacing.one + 2;
  const availableWidth = Math.max(0, width - gridPadding * 2);
  // Leave room for four actions below each portrait cover.
  const columns = androidPortrait
    ? Math.max(2, Math.min(5, Math.floor(availableWidth / (134 + 2 * cellHorizontalPadding))))
    : width >= 700 ? 5 : width >= 500 ? 4 : 3;
  const cellWidth = Math.floor((availableWidth / columns) * (wide && !androidPortrait ? 0.9 : 1));
  const gridHorizontalMargin = Math.max(gridPadding, Math.floor((width - cellWidth * columns) / 2));

  return { columns, cellWidth, cellHorizontalPadding, gridHorizontalMargin };
}

/** Kept for compatibility with existing starter screens. */
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = Layout.contentMaxWidth;
