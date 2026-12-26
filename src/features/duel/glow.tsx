import { Circle, RadialGradient, vec } from '@shopify/react-native-skia';

export function Glow({ x, y, radius, color }: { x: number; y: number; radius: number; color: string }) {
  return <Circle cx={x} cy={y} r={radius}>
    <RadialGradient c={vec(x,y)} r={radius} colors={['#fffcead0', color + '99', color + '00']} />
  </Circle>;
}
