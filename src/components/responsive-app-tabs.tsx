import {
  TabList,
  TabSlot,
  TabTrigger,
  Tabs,
  type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useWindowDimensions, Pressable, StyleSheet, View, type PressableInstance } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, useReducedMotion, withTiming } from 'react-native-reanimated';
import type { ReactNode, Ref } from 'react';
import { usePathname, type Href } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Borders, Colors, Layout, Radii, Spacing, Typography } from '@/theme';
import { useTheme } from '@/hooks/use-theme';
import { sidebarWidth, useAppViewport } from '@/components/app-viewport';

type Destination = 'home' | 'library' | 'activity' | 'profile';

export function ResponsiveAppTabs() {
  const { sidebar: isWide, padding } = useAppViewport();
  const pathname = usePathname();
  const isImmersiveScreen = pathname === '/duel' || pathname === '/pdf-poc' || pathname === '/reader' || pathname.startsWith('/metadata/') || pathname.startsWith('/book/');
  const theme = useTheme();

  return (
    <Tabs asChild>
      <View
        style={[
          styles.safeArea,
          isWide && styles.wideLayout,
          pathname !== '/duel' && padding,
          !isWide && !isImmersiveScreen && { paddingBottom: 0 },
          { backgroundColor: theme.background },
        ]}>
        <TabSlot style={styles.content} />
        <TabList asChild>
          <ResponsiveTabList wide={isWide} hidden={isImmersiveScreen}>
            <TabTrigger name="home" href="/" asChild>
              <TabButton destination="home" label="Inicio" wide={isWide} />
            </TabTrigger>
            <TabTrigger name="library" href="/library" asChild>
              <TabButton destination="library" label="Biblioteca" wide={isWide} />
            </TabTrigger>
            <TabTrigger name="activity" href="/activity" asChild>
              <TabButton destination="activity" label="Progreso" wide={isWide} />
            </TabTrigger>
            <TabTrigger name="profile" href={'/profile' as Href} asChild>
              <TabButton destination="profile" label="Perfil" wide={isWide} />
            </TabTrigger>
            <TabTrigger name="pdf-poc" href={'/pdf-poc' as Href} style={styles.hiddenTrigger} />
            <TabTrigger name="reader" href={'/reader' as Href} style={styles.hiddenTrigger} />
            <TabTrigger name="duel" href={'/duel' as Href} style={styles.hiddenTrigger} />
            <TabTrigger name="metadata" href={'/metadata/[id]' as Href} style={styles.hiddenTrigger} />
            <TabTrigger name="book-detail" href={'/book/[id]' as Href} style={styles.hiddenTrigger} />
          </ResponsiveTabList>
        </TabList>
      </View>
    </Tabs>
  );
}

const sidebarRunes = require('../../assets/images/sidebar-runes.png');

const destinationIcons = {
  home: { ios: 'house', android: 'home', web: 'home' },
  library: { ios: 'books.vertical', android: 'local_library', web: 'local_library' },
  activity: { ios: 'chart.bar.fill', android: 'auto_graph', web: 'insights' },
  profile: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
} as const;

function TabContent({ destination, selected, label, wide }: {
  wide: boolean;
  destination: Destination;
  selected: boolean;
  label: string;
}) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const phone = Math.min(width, height) < 600;
  const reduced = useReducedMotion();
  const light = useDerivedValue(() => withTiming(selected ? 1 : 0, {
    duration: reduced ? 0 : selected ? 155 : 90,
  }));
  const fade = useAnimatedStyle(() => ({ opacity: light.value }));
  const lift = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + light.value * 0.08 }, { translateY: -light.value }],
  }));
  const name = destinationIcons[destination];

  return (
    <>
      {!wide && (
        <Animated.View pointerEvents="none" style={[styles.highlight, fade]}>
          <LinearGradient colors={['#402858', '#281B40']} style={StyleSheet.absoluteFill} />
          <ThemedText accessible={false} style={styles.spark}>✦</ThemedText>
        </Animated.View>
      )}
      <Animated.View style={[styles.icon, lift]}>
        <SymbolView name={name} size={25} tintColor="#BEA2DE" />
        <Animated.View style={[styles.litIcon, fade]}>
          <View style={styles.halo} />
          <SymbolView name={name} size={25} tintColor="#FFDC88" />
        </Animated.View>
      </Animated.View>
      {wide ? (
        <ThemedText type="small" numberOfLines={1}
          style={{ color: selected ? theme.accent : theme.textSecondary, fontWeight: selected ? '700' : '500' }}>
          {label}
        </ThemedText>
      ) : (
        <ThemedText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
          style={[styles.tabLabel, phone && styles.phoneLabel, selected && styles.selectedLabel]}>
          {label}
        </ThemedText>
      )}
    </>
  );
}

function TabButton({
  children,
  destination,
  label,
  wide,
  isFocused,
  ...props
}: TabTriggerSlotProps & {
  destination: Destination;
  label: string;
  wide: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const { ref, style, accessibilityState, ...pressableProps } = props;
  const selected = Boolean(isFocused);

  return (
    <Pressable
      {...pressableProps}
      ref={ref as Ref<PressableInstance>}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ ...accessibilityState, selected }}
      style={(state) => [
        typeof style === 'function' ? style(state) : style,
        styles.tabButton,
        wide ? styles.wideTabButton : styles.compactTabButton,
        selected && wide && { backgroundColor: theme.surfaceSelected },
        selected && wide && { borderLeftColor: theme.accent, borderLeftWidth: Borders.selected },
        state.pressed && styles.pressed,
      ]}>
      <TabContent wide={wide} destination={destination} selected={selected} label={label} />
    </Pressable>
  );
}

function ResponsiveTabList({
  children,
  style,
  wide,
  hidden,
  ...props
}: TabListProps & { wide: boolean; hidden: boolean }) {
  const theme = useTheme();
  const { padding } = useAppViewport();
  const background = usePathname() === '/' ? Colors.light.background : theme.background;

  return (
    <View
      {...props}
      style={[
        style,
        styles.tabList,
        wide ? styles.sidebar : styles.bottomBar,
        hidden && styles.hidden,
        { backgroundColor: wide ? theme.sidebar : background },
        wide && { borderRightColor: theme.divider },
        !wide && { paddingBottom: padding.paddingBottom + 8 },
      ]}>
      {!wide && !hidden && (
        <View pointerEvents="none" style={[styles.barSurface, styles.bottomCorners]}>
          <LinearGradient colors={['#1D1332', '#130D23']} style={StyleSheet.absoluteFill} />
        </View>
      )}
      {wide && !hidden ? (
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
          <Image
            source={sidebarRunes}
            contentFit="cover"
            contentPosition="bottom"
            accessible={false}
            style={[StyleSheet.absoluteFill, { opacity: theme === Colors.dark ? 1 : 0.17 }]}
          />
          <LinearGradient
            colors={[theme.sidebar, theme.sidebar, `${theme.sidebar}30`]}
            locations={[0, 0.28, 0.62]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
      {wide ? (
        <View style={styles.sidebarTop}>
          <View style={styles.brandRow}>
            <ThemedText style={[styles.brandStar, { color: theme.accent }]}>✦</ThemedText>
            <ThemedText type="subtitle" style={[styles.brand, { color: theme.text }]}>
              HyggeWick
            </ThemedText>
          </View>
          <View style={styles.wideDestinations}>{children}</View>
        </View>
      ) : (
        <View style={styles.destinations}>{children}</View>
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, minWidth: 0, flexDirection: 'column' },
  wideLayout: { flexDirection: 'row-reverse' },
  content: { flex: 1, minWidth: 0 },
  tabList: { justifyContent: 'center' },
  bottomBar: { width: '100%', flexDirection: 'row', paddingHorizontal: 10, paddingTop: 8 },
  barSurface: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  bottomCorners: { borderTopLeftRadius: 25, borderTopRightRadius: 25 },
  highlight: { ...StyleSheet.absoluteFill, borderRadius: 20, overflow: 'hidden' },
  spark: { position: 'absolute', top: 6, right: '17%', fontSize: 9, lineHeight: 12, color: '#FFD992AC' },
  icon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  litIcon: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 15, height: 15, borderRadius: 8, backgroundColor: '#FFBC5438',
    boxShadow: '0 0 13px 5px #FFB45270' },
  phoneLabel: { fontSize: 11, lineHeight: 15 },
  tabLabel: { ...Typography.literary, color: '#D2B8ED', fontSize: 13, lineHeight: 19, maxWidth: '100%' },
  selectedLabel: { color: '#FFDC88', textShadowColor: '#FFBA5644', textShadowRadius: 6 },
  sidebar: {
    width: sidebarWidth,
    height: '100%',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.four,
    borderRightWidth: Borders.subtle,
  },
  sidebarTop: {
    flex: 1,
    gap: Spacing.one,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    marginBottom: Spacing.two,
  },
  brandStar: {
    fontSize: 18,
    fontWeight: '700',
  },
  brand: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  destinations: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  wideDestinations: { flexDirection: 'column', alignItems: 'stretch', gap: 2 },
  tabButton: {
    minHeight: Layout.standardTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: Radii.medium,
  },
  compactTabButton: { flex: 1, minWidth: 0, minHeight: 58, paddingVertical: 5, gap: 3 },
  wideTabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radii.large,
    minHeight: 46,
  },
  pressed: { opacity: 0.78 },
  hidden: { display: 'none' },
  hiddenTrigger: { display: 'none' },
});
