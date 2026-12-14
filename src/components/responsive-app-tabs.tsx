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
import { Pressable, StyleSheet, View, type PressableInstance } from 'react-native';
import type { ReactNode, Ref } from 'react';
import { usePathname, type Href } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Borders, Colors, Layout, Radii, Spacing } from '@/theme';
import { useTheme } from '@/hooks/use-theme';
import { sidebarWidth, useAppViewport } from '@/components/app-viewport';

type Destination = 'home' | 'library' | 'activity' | 'profile';

const sidebarRunes = require('../../assets/images/sidebar-runes.png');

const destinationIcons = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  library: { ios: 'books.vertical.fill', android: 'library_books', web: 'menu_book' },
  activity: { ios: 'chart.bar.fill', android: 'auto_graph', web: 'insights' },
  profile: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
} as const;

export function ResponsiveAppTabs() {
  const { sidebar: isWide, padding } = useAppViewport();
  const pathname = usePathname();
  const isImmersiveScreen = pathname === '/pdf-poc' || pathname === '/reader' || pathname.startsWith('/metadata/') || pathname.startsWith('/book/');
  const theme = useTheme();

  return (
    <Tabs asChild>
      <View
        style={[
          styles.safeArea,
          isWide && styles.wideLayout,
          padding,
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
            <TabTrigger name="metadata" href={'/metadata/[id]' as Href} style={styles.hiddenTrigger} />
            <TabTrigger name="book-detail" href={'/book/[id]' as Href} style={styles.hiddenTrigger} />
          </ResponsiveTabList>
        </TabList>
      </View>
    </Tabs>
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
      <SymbolView
        name={destinationIcons[destination]}
        size={22}
        tintColor={selected ? theme.accent : theme.textMuted}
      />
      <ThemedText
        type="small"
        numberOfLines={1}
        style={{ color: selected ? theme.accent : theme.textSecondary, fontWeight: selected ? '700' : '500' }}>
        {label || children}
      </ThemedText>
      {selected && !wide && (
        <View style={[styles.activeIndicator, { backgroundColor: theme.accent }]} />
      )}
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

  return (
    <View
      {...props}
      style={[
        style,
        styles.tabList,
        wide ? styles.sidebar : styles.bottomBar,
        hidden && styles.hidden,
        { backgroundColor: wide ? theme.sidebar : theme.navigation },
        wide && { borderRightColor: theme.divider },
        !wide && { borderTopColor: theme.divider },
      ]}>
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
  bottomBar: {
    width: '100%',
    flexDirection: 'row',
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.one,
    borderTopWidth: Borders.subtle,
  },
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
  compactTabButton: {
    flex: 1,
    flexDirection: 'column',
    gap: 2,
    paddingHorizontal: Spacing.one,
    paddingBottom: 4,
    position: 'relative',
  },
  wideTabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radii.large,
    minHeight: 46,
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    left: '20%',
    right: '20%',
    height: 2,
    borderRadius: Radii.pill,
  },
  pressed: { opacity: 0.78 },
  hidden: { display: 'none' },
  hiddenTrigger: { display: 'none' },
});
