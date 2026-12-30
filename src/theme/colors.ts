/** HyggeWick semantic colors. Dark is the brand direction; light remains supported. */
const dark = {
  background: '#01010B',
  backgroundSecondary: '#211D2B',
  navigation: '#191624',
  sidebar: '#13101C',
  surface: '#2A2535',
  surfaceElevated: '#332D40',
  surfaceSelected: '#40384D',
  surfaceInteractive: '#4A4157',
  illustrationPlaceholder: '#40344E',
  skeleton: '#55555C',
  readingWeekSurface: '#362E3F',
  homeActionSurface: '#453B45',
  text: '#F2EEF8',
  textSecondary: '#C4BDCF',
  textMuted: '#A69DB6',
  textDisabled: '#777183',
  accent: '#D8B96E',
  accentSoft: '#B79B62',
  accentLavender: '#C4AAEE',
  textOnAccent: '#1A1206',
  selected: '#D8B96E',
  border: '#463D51',
  borderEmphasized: '#61566D',
  borderSelected: '#8E7547',
  divider: '#332B40',
  success: '#91AA91',
  warning: '#D6B875',
  error: '#C88787',
  progressTrack: '#463D51',
  progress: '#9EBAA3',
} as const;

const light = {
  background: '#F8F4EC',
  backgroundSecondary: '#F0EBE2',
  navigation: '#EEE8DE',
  sidebar: '#E8E1D7',
  surface: '#F1EBE0',
  surfaceElevated: '#FFFDF8',
  surfaceSelected: '#E9DFCF',
  surfaceInteractive: '#E7DFD3',
  illustrationPlaceholder: '#E9E0F1',
  skeleton: '#D9D9DD',
  readingWeekSurface: '#DED8E3',
  homeActionSurface: '#EFE3D0',
  text: '#292532',
  textSecondary: '#514B5D',
  textMuted: '#6D6678',
  textDisabled: '#908A99',
  accent: '#755B27',
  accentSoft: '#92763F',
  accentLavender: '#6F5C8B',
  textOnAccent: '#FFFFFF',
  selected: '#755B27',
  border: '#D8CFC1',
  borderEmphasized: '#AFA496',
  borderSelected: '#92763F',
  divider: '#E3DBCF',
  success: '#416B4B',
  warning: '#755B27',
  error: '#9B4F54',
  progressTrack: '#E4DCD0',
  progress: '#55765F',
} as const;

type SemanticColors = { [Key in keyof typeof dark]: string };
type LegacyColors = {
  backgroundElement: string;
  backgroundSelected: string;
};

function withLegacyAliases(colors: SemanticColors): SemanticColors & LegacyColors {
  return {
    ...colors,
    backgroundElement: colors.surface,
    backgroundSelected: colors.surfaceSelected,
  };
}

export const Colors = {
  light: withLegacyAliases(light),
  dark: withLegacyAliases(dark),
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
