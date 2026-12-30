import { isLoaded } from 'expo-font';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import regularSymbolsFont from 'expo-symbols/androidWeights/regular';
import { Platform, Text, View } from 'react-native';

const ANDROID_GLYPHS: Record<string, string> = {
  add: '\ue145',
  search: '\ue8b6',
  close: '\ue5cd',
  folder: '\ue2c7',
  folder_open: '\ue2c8',
  sort: '\ue164',
  grid_view: '\ue9b0',
  shelves: '\uf86e',
  widgets: '\ue1bd',
  auto_awesome: '\ue65f',
};

const DEFAULT_SYMBOL_COLOR = '#7d9bd4';

/**
 * Renders SymbolView synchronously on Android/Web when the Material Symbols font is already loaded,
 * avoiding SymbolView's initial empty-View frame on mount.
 */
export function StableSymbol({
  name,
  size = 24,
  tintColor,
  style,
  weight,
  type,
  colors,
  animationSpec,
  ...viewProps
}: SymbolViewProps) {
  if (
    Platform.OS !== 'ios' &&
    typeof name === 'object' &&
    name !== null &&
    !weight &&
    !type &&
    !colors &&
    !animationSpec &&
    isLoaded(regularSymbolsFont.name)
  ) {
    const key = name[Platform.OS === 'android' ? 'android' : 'web'];
    const glyph = key ? ANDROID_GLYPHS[key] : undefined;
    if (glyph) {
      return (
        <View collapsable={false} {...viewProps} style={[{ width: size, height: size }, style]}>
          <Text
            aria-hidden
            style={{
              fontFamily: regularSymbolsFont.name,
              color: tintColor ?? DEFAULT_SYMBOL_COLOR,
              fontSize: size,
              lineHeight: size,
            }}
          >
            {glyph}
          </Text>
        </View>
      );
    }
  }

  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={tintColor}
      style={style}
      weight={weight}
      type={type}
      colors={colors}
      animationSpec={animationSpec}
      {...viewProps}
    />
  );
}
