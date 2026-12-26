export const chapters = [
  { name: 'La Polilla del Olvido', place: 'El archivo', hp: 48, attacks: [6, 24, 6],
    story: 'Cada noche borra una línea de tu libro. Recupera las palabras perdidas junto a HyggeWick.' },
  { name: 'El Fantasma Lector', place: 'La torre', hp: 60, attacks: [20, 8, 10],
    story: 'Una voz lee el mismo párrafo una y otra vez. Rompe el hechizo antes del amanecer.' },
  { name: 'El Dragón Dormilón', place: 'El refugio', hp: 72, attacks: [8, 24, 8, 20],
    story: 'El dragón duerme sobre el final del cuento. Despiértalo con la luz de tu llama.' },
];
// Temporary playtest credit. Keep it out of the reading ledger.
export const testSparks = 500;
export const cost = 5;
export const health = 36;
export type Spell = 'Llama' | 'Escudo' | 'Destello';
export type Battle = { hp: number; enemy: number; turn: number; charged: boolean };
export type Quest = { level: number; battle: Battle | null };
export type Day = { date: string; seconds: number };

export function balance(earned: number, quest: Quest) {
  return earned - (quest.level + Number(!!quest.battle)) * cost;
}

export function enter(quest: Quest, earned: number): Quest {
  const chapter = chapters[quest.level];
  if (!chapter || (quest.battle ? quest.battle.hp > 0 : balance(earned, quest) < cost)) return quest;
  return { level: quest.level, battle: { hp: health, enemy: chapter.hp, turn: 0, charged: false } };
}

export function intent(level: number, turn: number) {
  const pattern = chapters[level]!.attacks;
  return pattern[turn % pattern.length]!;
}

export function cast(quest: Quest, spell: Spell): Quest {
  const { level, battle } = quest;
  if (!battle?.hp || (spell === 'Destello' && !battle.charged)) return quest;
  const block = spell === 'Escudo';
  const enemy = battle.enemy - (block ? 0 : spell === 'Llama' ? 12 : 24);
  if (enemy <= 0) return { level: level + 1, battle: null };
  return { level, battle: {
    hp: Math.max(0, battle.hp - (block ? 0 : intent(level, battle.turn))),
    enemy, turn: battle.turn + 1, charged: block || (battle.charged && spell !== 'Destello'),
  } };
}
