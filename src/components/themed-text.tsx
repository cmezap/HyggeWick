import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { useContext } from 'react';

import { Fonts, ThemeColor, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { EditorialFontsReady } from '@/theme/typography';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const fontsReady = useContext(EditorialFontsReady);
  const resolved: TextStyle | null | undefined = fontsReady ? StyleSheet.flatten([styles[type], style]) : undefined;
  const family = resolved?.fontFamily;
  const weight = resolved?.fontWeight;
  const semibold = weight === 'bold' || Number(weight) >= 600;
  const fontFamily = family === Fonts?.serif ? 'Literata'
    : !family || family === Fonts?.sans ? (semibold ? 'DMSansSemibold' : 'DMSans')
    : undefined;

  return <Text style={[
    { color: theme[themeColor ?? 'text'] },
    styles[type],
    style,
    fontsReady && fontFamily ? { fontFamily, fontWeight: 'normal' } : undefined,
  ]} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    ...Typography.label,
    fontWeight: 500,
  },
  smallBold: {
    ...Typography.label,
    fontWeight: 700,
  },
  default: {
    ...Typography.body,
    fontWeight: 500,
  },
  title: {
    ...Typography.display,
    fontFamily: Fonts?.serif,
    fontWeight: 600,
  },
  subtitle: {
    ...Typography.title,
    fontFamily: Fonts?.serif,
    fontWeight: 600,
  },
  link: {
    ...Typography.label,
  },
  linkPrimary: {
    ...Typography.label,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    ...Typography.caption,
  },
});
