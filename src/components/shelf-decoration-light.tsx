import { ShelfImage as Image } from './shelf-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';

import { shelfDecorationArt, type ShelfDecorationLight } from '@/components/shelf-decoration-art';
import { shelfNodeDragOffset, type ShelfRailDrag } from '@/components/shelf-rail-drag';
import type { ShelfRailCell } from '@/features/library/shelf-rail-layout';

const lightFalloff = require('../../assets/images/shelf-cabinet/light-falloff.png');

type ShelfLightingProps = {
  rail: ShelfRailDrag;
  railWidth: number;
  inset: number;
};

type ShelfLightEmitter = { cell: ShelfRailCell; light: ShelfDecorationLight };

export function getShelfLightEmitters(cells: readonly ShelfRailCell[]): ShelfLightEmitter[] {
  return cells.flatMap((cell) => {
    const light = 'decoration' in cell ? shelfDecorationArt[cell.decoration].light : undefined;
    return light ? [{ cell, light }] : [];
  });
}

export function ShelfLighting({ emitters, rail, railWidth, inset, boardFootprint }: ShelfLightingProps & {
  emitters: readonly ShelfLightEmitter[];
  boardFootprint: number;
}) {
  if (!emitters.length) return null;

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.lighting, { left: -inset, right: -inset, bottom: -boardFootprint }]}>
      {emitters.map(({ cell, light }) => (
        <DecorationLight key={cell.key} cell={cell} light={light} rail={rail} railWidth={railWidth} inset={inset} />
      ))}
    </View>
  );
}

export function ShelfBookReflection({ cell, emitters, rail, railWidth }: Pick<ShelfLightingProps, 'rail' | 'railWidth'> & {
  cell: ShelfRailCell;
  emitters: readonly ShelfLightEmitter[];
}) {
  const { drag, offset } = rail;
  const { key, section, x, y, width, height } = cell;
  const reflectionStyle = useAnimatedStyle(() => {
    const currentDrag = drag.value;
    const scroll = offset.value;
    const movement = shelfNodeDragOffset(currentDrag, scroll, key, section, x, y);
    const bookX = x + movement.x;
    const bookY = y + movement.y;
    let best = { strength: 0, opacity: 0, width: 0, height: 0, left: 0, top: 0, tintColor: 'transparent' };

    for (const { cell: source, light } of emitters) {
      const shift = shelfNodeDragOffset(currentDrag, scroll, source.key, source.section, source.x, source.y);
      const sourceX = source.x + source.width * light.x + shift.x;
      const centerX = sourceX - bookX;
      const centerY = source.y + source.height * light.y + shift.y - bookY;
      const radiusX = source.width * light.spread / 2;
      const radiusY = radiusX * 0.84;
      const dx = Math.max(0, -centerX, centerX - width) / radiusX;
      const dy = Math.max(0, -centerY, centerY - height) / radiusY;
      const offscreen = Math.max(0, scroll - sourceX, sourceX - scroll - railWidth);
      const visibility = Math.max(0, 1 - offscreen / (source.width * 0.55));
      const opacity = Math.min(0.15, light.opacity * 0.44) * visibility;
      const strength = opacity * Math.pow(Math.max(0, 1 - dx * dx - dy * dy), 3);
      if (strength > best.strength) {
        best = {
          strength, opacity, width: radiusX * 2, height: radiusY * 2,
          left: centerX - radiusX, top: centerY - radiusY, tintColor: light.color,
        };
      }
    }

    return {
      opacity: best.opacity, width: best.width, height: best.height, tintColor: best.tintColor,
      transform: [{ translateX: best.left }, { translateY: best.top }],
    };
  });

  return (
    <View pointerEvents="none" style={styles.bookReflection}>
      <Animated.Image source={lightFalloff} resizeMode="stretch" accessible={false} style={[styles.bookLight, reflectionStyle]} />
    </View>
  );
}

function DecorationLight({ cell, light, rail, railWidth, inset }: ShelfLightingProps & { cell: ShelfRailCell; light: ShelfDecorationLight }) {
  const { key, section, x, y, width, height } = cell;
  const { drag, offset } = rail;
  const anchor = width * light.x;
  const glowWidth = width * light.spread;
  const glowHeight = glowWidth * 0.84;
  const reflectionWidth = glowWidth * 0.86;
  const reflectionHeight = width * 0.19;

  const position = useDerivedValue(() => {
    const movement = shelfNodeDragOffset(drag.value, offset.value, key, section, x, y);
    const center = x + anchor + movement.x - offset.value;
    const offscreen = Math.max(0, -center, center - railWidth);
    const visibility = Math.max(0, 1 - offscreen / (width * 0.55));
    return { center: center + inset, lift: movement.y, visibility };
  });
  const ambientStyle = useAnimatedStyle(() => ({
    opacity: light.opacity * position.value.visibility,
    transform: [
      { translateX: position.value.center - glowWidth / 2 },
      { translateY: y + height * light.y + position.value.lift - glowHeight / 2 },
    ],
  }));
  const reflectionStyle = useAnimatedStyle(() => ({
    opacity: light.opacity * (0.3 + light.y * 0.36) * position.value.visibility
      * Math.max(0, 1 - Math.abs(position.value.lift) / height),
    transform: [{ translateX: position.value.center - reflectionWidth / 2 }],
  }));

  return (
    <>
      <Animated.View style={[styles.light, { top: 0, width: glowWidth, height: glowHeight }, ambientStyle]}>
        <Image source={lightFalloff} tintColor={light.color} contentFit="fill" accessible={false} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View style={[
        styles.light,
        { top: y + height - 5 - reflectionHeight / 2, width: reflectionWidth, height: reflectionHeight },
        reflectionStyle,
      ]}>
        <Image source={lightFalloff} tintColor={light.color} contentFit="fill" accessible={false} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  lighting: { position: 'absolute', top: 0, overflow: 'hidden' },
  light: { position: 'absolute', left: 0 },
  bookReflection: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  bookLight: { position: 'absolute', top: 0, left: 0 },
});
