import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { Radii, Typography } from '@/theme';
import { SkeletonShine } from './skeleton-shine';

type BlockProps = { style?: StyleProp<ViewStyle> };

export function SkeletonGroup({ label, style, children }: BlockProps & { label: string; children: ReactNode }) {
  return (
    <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }} pointerEvents="none" style={style}>
      {children}
    </View>
  );
}

export function Skeleton({ style }: BlockProps) {
  const theme = useTheme();
  return (
    <View accessible={false} pointerEvents="none" style={[styles.block, style, { backgroundColor: theme.skeleton }]}>
      <SkeletonShine />
    </View>
  );
}

// Keep the full line box in the layout, with the gray bar centered on the text.
export function SkeletonLine({ width = '100%', height = Typography.label.lineHeight }: {
  width?: ViewStyle['width']; height?: number;
}) {
  const { fontScale } = useWindowDimensions();
  return <View style={{ width, height: Math.round(height * fontScale), justifyContent: 'center' }}>
    <Skeleton style={styles.line} />
  </View>;
}

const styles = StyleSheet.create({
  block: { overflow: 'hidden', borderRadius: Radii.medium },
  line: { height: '62%', borderRadius: Radii.small },
});
