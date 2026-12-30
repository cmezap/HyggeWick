import type { Effect } from './arena';

export const guardians = ['moth', 'ghost', 'dragon'] as const;
type Guardian = typeof guardians[number];
export type Cue = `${Guardian}-${'attack' | 'hurt' | 'fall'}`
  | 'flame' | 'shield' | 'flash' | 'flame-hit' | 'flash-hit' | 'block' | 'hurt'
  | 'draw' | 'tick' | 'button' | 'open' | 'perfect' | 'good' | 'miss'
  | 'reward' | 'victory' | 'defeat';

type Event = { at: number; cue: Cue };

// Use the same normalized clock as the projectile, hit reaction and counterattack.
export function turnSounds(level: number, effect: Effect): Event[] {
  const boss = guardians[level];
  const { spell, grade, counter, received } = effect;
  const events: Event[] = [];
  if (grade === 'miss') {
    events.push({ at: .18, cue: 'miss' });
  } else if (spell === 'Escudo') {
    events.push({ at: .04, cue: 'shield' });
  } else {
    events.push(
      { at: .06, cue: spell === 'Llama' ? 'flame' : 'flash' },
      { at: .29, cue: grade === 'perfect' ? 'perfect' : 'good' },
      { at: .35, cue: spell === 'Llama' ? 'flame-hit' : 'flash-hit' },
      { at: .41, cue: counter ? `${boss}-hurt` : `${boss}-fall` },
    );
  }
  if (counter) {
    events.push({ at: .59, cue: `${boss}-attack` });
    if (spell === 'Escudo' && grade !== 'miss') events.push({ at: .81, cue: 'block' });
    if (received > 0) events.push({ at: .81, cue: 'hurt' });
  }
  return events;
}
