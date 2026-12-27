import type { Grade, Spell } from './game';

export type Point = { x: number; y: number };
export type Challenge = {
  spell: Spell;
  rune: Point[];
  resolve: (grade: Grade) => void;
};

export const trialDuration = 3000;
export const shieldCenter = .1;
export const shieldEdge = .25;

export function shieldGrade(position: number): Grade {
  'worklet';
  const distance = Math.abs(position - .5);
  return distance <= shieldCenter ? 'perfect' : distance <= shieldEdge ? 'normal' : 'miss';
}

// The guide and the player's ink use the same 100 × 100 square.
export const runes: Point[][] = [
  [[15, 78], [50, 16], [85, 78]],
  [[70, 12], [27, 51], [70, 51], [30, 88]],
  [[17, 23], [17, 76], [50, 44], [83, 76], [83, 23]],
  [[16, 60], [50, 17], [84, 60], [50, 84], [50, 45]],
].map(points => points.map(([x, y]) => ({ x, y })));

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Compare equal distances along each stroke, independent of the device's sampling rate.
function sample(points: Point[]) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  }
  const length = lengths[lengths.length - 1];
  const samples: Point[] = [];
  let segment = 1;
  for (let i = 0; i <= 32; i++) {
    const target = length * (i / 32);
    while (lengths[segment] < target) segment++;
    const a = points[segment - 1], b = points[segment];
    const t = (target - lengths[segment - 1]) / (lengths[segment] - lengths[segment - 1] || 1);
    samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return { length, samples };
}

export function runeGrade(guide: Point[], stroke: Point[]): Grade {
  if (stroke.length < 2) return 'miss';
  const target = sample(guide);
  const ink = sample(stroke);
  const ratio = ink.length / target.length;
  if (ratio < .7 || ratio > 1.55) return 'miss';
  function error(points: Point[]) {
    const distances = points.map((p, i) => distance(p, target.samples[i]));
    const mean = distances.reduce((sum, d) => sum + d, 0) / points.length;
    return Math.max(mean, distances[0] / 2, distances[distances.length - 1] / 2);
  }
  const score = Math.min(error(ink.samples), error(ink.samples.reverse()));
  return score <= 6 ? 'perfect' : score <= 13 ? 'normal' : 'miss';
}
