import { createContext, useContext, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Keyboard, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Layout } from '@/theme';

export const sidebarWidth = 196;
const settleDelay = 48;
const fadeDuration = 140;
const fadeEasing = Easing.bezier(0.23, 1, 0.32, 1);

function makeViewport(width: number, landscape: boolean, fontScale: number, top: number, right: number, bottom: number, left: number) {
  const safeWidth = Math.max(1, width - left - right);
  const sidebar = safeWidth >= Layout.tabletLandscapeBreakpoint || (landscape && safeWidth >= 600);
  const androidPortrait = Platform.OS === 'android' && !landscape;
  return {
    androidPortrait, compactPortrait: androidPortrait && safeWidth < 600,
    width: safeWidth, landscape, fontScale, sidebar,
    tabContentWidth: Math.max(1, safeWidth - (sidebar ? sidebarWidth : 0)),
    padding: { paddingTop: top, paddingRight: right, paddingBottom: bottom, paddingLeft: left },
  };
}

const ViewportContext = createContext<ReturnType<typeof makeViewport> | null>(null);

export function useAppViewport() {
  const viewport = useContext(ViewportContext);
  if (!viewport) throw new Error('AppViewportProvider is required.');
  return viewport;
}

export function useLayoutFade(layout: string | boolean) {
  const previous = useRef(layout);
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  useLayoutEffect(() => {
    if (previous.current === layout) return;
    previous.current = layout;
    if (reduceMotion) return;
    opacity.value = withSequence(
      ReduceMotion.System,
      withTiming(0.78, { duration: 0 }),
      withTiming(1, { duration: fadeDuration, easing: fadeEasing }),
    );
  }, [layout, opacity, reduceMotion]);

  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

export function AppViewportProvider({ children }: PropsWithChildren) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, right, bottom, left } = useSafeAreaInsets();
  const [viewport, setViewport] = useState(() => makeViewport(width, width > height, fontScale, top, right, bottom, left));
  const fade = useLayoutFade(`${viewport.landscape}:${viewport.sidebar}`);

  useLayoutEffect(() => {
    if (width <= 0 || height <= 0) return;
    const timer = setTimeout(() => {
      const keyboardOpen = Platform.OS !== 'web' && Keyboard.isVisible();
      setViewport((current) => {
        const landscape = keyboardOpen && current.width === width - left - right ? current.landscape : width > height;
        const next = makeViewport(width, landscape, fontScale, top, right, bottom, left);
        return next.width === current.width && next.landscape === current.landscape && next.fontScale === current.fontScale
          && top === current.padding.paddingTop && bottom === current.padding.paddingBottom
          && left === current.padding.paddingLeft && right === current.padding.paddingRight
          ? current : next;
      });
    }, settleDelay);
    return () => clearTimeout(timer);
  }, [width, height, fontScale, top, right, bottom, left]);

  return <ViewportContext.Provider value={viewport}>
    <Animated.View style={[styles.root, fade]}>{children}</Animated.View>
  </ViewportContext.Provider>;
}

const styles = StyleSheet.create({ root: { flex: 1 } });
