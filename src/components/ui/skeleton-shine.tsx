import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

// Reanimated's CSS keyframes run on the native UI thread.
const shimmer = {
  from: { transform: [{ translateX: '-100%' as const }] },
  to: { transform: [{ translateX: '100%' as const }] },
};

export function SkeletonShine() {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, {
      animationName: shimmer,
      animationDuration: '1.4s',
      animationTimingFunction: 'linear',
      animationIterationCount: 'infinite',
    }]}>
      <LinearGradient style={StyleSheet.absoluteFill} colors={['#FFFFFF00', '#FFFFFF5C', '#FFFFFF00']}
        locations={[0.15, 0.5, 0.85]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} />
    </Animated.View>
  );
}
