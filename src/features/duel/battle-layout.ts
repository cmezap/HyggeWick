import type { Grade, Spell } from './game';

// One coordinate system for the cast, projectiles, shadows and combat feedback.
export function battleLayout(width: number, height: number, insets: {
  top: number; bottom: number; left: number; right: number;
}) {
  const w = width - insets.left - insets.right;
  const h = height - insets.top - insets.bottom;
  const compact = h < 490;
  const tall = h > w * 1.15;
  const icon = Math.max(48, Math.min(104, w * .235, h * (compact ? .163 : .132)));
  const inline = compact && w >= 480;
  const top = insets.top + (inline ? 59 : 96);
  const bottom = height - insets.bottom - icon - (compact ? 22 : 42);
  const field = Math.max(1, bottom - top);
  const hero = {
    x: insets.left + w * (tall ? .265 : .235),
    y: top + field * (tall ? .705 : .585),
    size: Math.min(w * (tall ? .49 : .405), field * (tall ? .53 : .79)),
  };
  const boss = {
    x: insets.left + w * (tall ? .735 : .765),
    y: top + field * (tall ? .325 : .455),
    size: Math.min(w * (tall ? .495 : .415), field * (tall ? .55 : .8)),
  };
  // The casting sprite holds its book just above the right shoulder.
  const book = { x: hero.x + hero.size * .405, y: hero.y - hero.size * .248 };
  return { hero, boss, book, top, bottom, icon, compact, inline };
}

export type Field = ReturnType<typeof battleLayout>;

function flightAt(t: number, dx: number, dy: number, bend: number) {
  'worklet';
  return {
    x: dx * t,
    y: dy * t - bend * 4 * t * (1 - t),
    angle: Math.atan2(dy - 4 * bend * (1 - 2 * t), dx),
  };
}

export type Attack = Exclude<Spell, 'Escudo'>;

export function projectileFrame(action: number, field: Field, grade: Grade, spell: Attack) {
  'worklet';
  const { book, boss, hero } = field;
  const missed = grade === 'miss';
  const dx = boss.x - book.x;
  const dy = boss.y - book.y;
  const radius = Math.max(14, Math.min(hero.size, boss.size) * .115) * (grade === 'perfect' ? 1.2 : 1);
  const t = Math.max(0, Math.min(1, (action - .09) / .26));
  const point = flightAt(t * (missed ? .64 : 1), dx, dy, Math.min(radius * 2, Math.hypot(dx, dy) * .16));
  const appear = Math.max(0, Math.min(1, (action - .06) / .055));
  const fadeDuration = missed ? .09 : spell === 'Destello' ? .12 : .035;
  const fade = Math.max(0, Math.min(1, ((missed ? .335 : .35 + fadeDuration) - action) / fadeDuration));
  const opacity = Math.min(appear, fade);
  if (spell === 'Destello') {
    // The star stays centered on the impact and blooms before the counterattack.
    const bloom = !missed && action > .35 ? 1 + (1 - fade) * 1.35 : 1;
    return {
      x: book.x + point.x, y: book.y + point.y,
      angle: action * 15, size: radius * 5.6 * appear * bloom, opacity,
    };
  }
  const size = radius * 4.7 * (.32 + .68 * opacity);
  // The bright core sits 81% across the sprite. Rotate its tail around that point.
  return {
    x: book.x + point.x - .31 * size * Math.cos(point.angle),
    y: book.y + point.y - .31 * size * Math.sin(point.angle),
    angle: point.angle, size, opacity,
  };
}
