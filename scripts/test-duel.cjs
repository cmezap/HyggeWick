// node --test scripts/test-duel.cjs (Node 22.13+). Use real SQLite, without a device.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');

const sql = new DatabaseSync(':memory:');
const db = {
  withTransactionAsync: async task => {
    sql.exec('BEGIN');
    try { await task(); sql.exec('COMMIT'); }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
  execAsync: async query => sql.exec(query),
  runAsync: async (query, ...args) => sql.prepare(query).run(...args),
  getAllAsync: async (query, ...args) => sql.prepare(query).all(...args),
  getFirstAsync: async (query, ...args) => sql.prepare(query).get(...args),
};

// Transpile local imports with the same database adapter for all Expo repositories.
function app() {
  const cache = new Map();
  function load(name, base = resolve(__dirname, '../src/features')) {
    if (name === 'expo-sqlite') return { openDatabaseAsync: async () => db };
    if (name.startsWith('expo-file-system')) return {};
    const file = resolve(base, name.replace(/^@\//, resolve(__dirname, '../src') + '/')) + '.ts';
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function('exports', 'require', outputText)(exports, id => load(id, dirname(file)));
    return exports;
  }
  return load;
}

const load = app();
const { enter, balance, cast, intent, chapters, testSparks } = load('duel/game');
const empty = { level: 0, battle: null };

test('each guardian reacts to impacts, counters once and falls without a counter on a finishing blow', () => {
  const { turnSounds } = load('duel/sound-events');
  for (const [level, boss] of ['moth', 'ghost', 'dragon'].entries()) {
    for (const [spell, castSound] of [['Llama', 'flame'], ['Destello', 'flash']]) {
      const hit = { spell, grade: 'normal', counter: true, received: 6 };
      const normal = turnSounds(level, hit);
      assert.deepEqual(normal.map(event => event.cue),
        [castSound, 'good', castSound + '-hit', boss + '-hurt', boss + '-attack', 'hurt']);
      assert.deepEqual(normal.map(event => event.at), [.06, .29, .35, .41, .59, .81]);
      const final = turnSounds(level, { ...hit, grade: 'perfect', counter: false, received: 0 });
      assert.deepEqual(final.map(event => event.cue), [castSound, 'perfect', castSound + '-hit', boss + '-fall']);
      const miss = turnSounds(level, { ...hit, grade: 'miss' });
      assert.deepEqual(miss.map(event => event.cue), ['miss', boss + '-attack', 'hurt']);
    }
  }
});

test('the sound of a shield distinguishes full, partial and missed blocks', () => {
  const { turnSounds } = load('duel/sound-events');
  const cues = (grade, received) => turnSounds(2, { spell: 'Escudo', grade, received, counter: true }).map(e => e.cue);
  assert.deepEqual(cues('perfect', 0), ['shield', 'dragon-attack', 'block']);
  assert.deepEqual(cues('normal', 12), ['shield', 'dragon-attack', 'block', 'hurt']);
  assert.deepEqual(cues('miss', 24), ['miss', 'dragon-attack', 'hurt']);
});

test('each projectile travels from the book to the boss within the play area across phone and tablet layouts', () => {
  const { battleLayout, projectileFrame } = load('duel/battle-layout');
  for (const [w, h, top, bottom, side] of [
    [320, 568, 20, 0, 0], [390, 844, 47, 34, 0], [432, 932, 59, 34, 0],
    [568, 320, 0, 0, 0], [844, 390, 0, 21, 47], [768, 1024, 24, 20, 0], [1194, 834, 24, 20, 0],
  ]) {
    const field = battleLayout(w, h, { top, bottom, left: side, right: side });
    const { book, hero, boss } = field;
    assert.ok(field.icon * 3.85 < w - 2 * side);
    for (const actor of [hero, boss]) {
      assert.ok(actor.x - actor.size / 2 >= side && actor.x + actor.size / 2 <= w - side);
      assert.ok(actor.y - actor.size / 2 >= field.top && actor.y + actor.size / 2 <= field.bottom);
    }
    assert.ok(book.x > hero.x && book.x < boss.x && book.y < hero.y);
    for (const spell of ['Llama', 'Destello']) {
      const frameAt = (time, grade) => projectileFrame(time, field, grade, spell);
      for (const grade of ['normal', 'perfect', 'miss']) {
        assert.equal(frameAt(0, grade).opacity, 0);
        assert.equal(frameAt(.5, grade).opacity, 0);
        let previous = 0;
        const end = grade === 'miss' ? .23 : .35;
        for (let i = 0; i <= 20; i++) {
          const t = .09 + (end - .09) * i / 20;
          const frame = frameAt(t, grade);
          assert.ok(frame.opacity > .5 && frame.size > 40);
          const offset = spell === 'Llama' ? .31 * frame.size : 0;
          const x = frame.x + offset * Math.cos(frame.angle);
          const y = frame.y + offset * Math.sin(frame.angle);
          assert.ok(previous < x && field.top <= y && y <= field.bottom);
          if (!i) assert.ok(Math.hypot(x - book.x, y - book.y) < .01);
          if (i === 20 && grade !== 'miss') assert.ok(Math.hypot(x - boss.x, y - boss.y) < .01);
          previous = x;
        }
        if (grade === 'miss') assert.equal(frameAt(.35, grade).opacity, 0);
      }
    }
  }
});

test('both shots stay visible for half a second before impact and Destello blooms before the counterattack', () => {
  const { battleLayout, projectileFrame } = load('duel/battle-layout');
  const { turnDuration } = load('duel/game');
  const field = battleLayout(390, 844, { top: 47, bottom: 34, left: 0, right: 0 });
  for (const spell of ['Llama', 'Destello']) {
    for (const fps of [30, 60]) {
      let visible = 0;
      for (let frame = 0; frame * 1000 / fps < turnDuration * .35; frame++) {
        const action = frame * 1000 / fps / turnDuration;
        if (projectileFrame(action, field, 'normal', spell).opacity > .5) visible++;
      }
      assert.ok(visible >= fps / 2);
    }
  }
  const hit = projectileFrame(.35, field, 'normal', 'Destello');
  const glow = projectileFrame(.4, field, 'normal', 'Destello');
  assert.ok(glow.size > hit.size && glow.opacity > 0 && glow.opacity < hit.opacity);
  assert.ok(Math.hypot(glow.x - field.boss.x, glow.y - field.boss.y) < .01);
  assert.equal(projectileFrame(.59, field, 'normal', 'Destello').opacity, 0);
});

test('runes accept either direction and different sample rates, reject shortcuts and scribbles', () => {
  const { runes, runeGrade } = load('duel/trials');
  for (const rune of runes) {
    const stroke = [rune[0]];
    for (let i = 1; i < rune.length; i++) {
      const a = rune[i - 1], b = rune[i];
      for (let j = 1; j <= 10 * i; j++) {
        const t = j / (10 * i);
        stroke.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      }
    }
    assert.equal(runeGrade(rune, stroke), 'perfect');
    assert.equal(runeGrade(rune, stroke.reverse()), 'perfect');
    assert.equal(runeGrade(rune, rune.map(p => ({ ...p, x: p.x + 9 }))), 'normal');
    assert.equal(runeGrade(rune, rune.map(p => ({ ...p, y: p.y + 20 }))), 'miss');
    for (const bad of [[], [rune[0]], [rune[0], rune[0]], [rune[0], rune.at(-1)], rune.slice(1), [...rune, ...rune]]) {
      assert.equal(runeGrade(rune, bad), 'miss');
    }
  }
});

test('shield timing, damage, charge consumption and a finishing blow', () => {
  const { shieldGrade } = load('duel/trials');
  const start = enter(empty, 5);
  assert.deepEqual([0, .25, .4, .5, .6, .75, 1].map(shieldGrade),
    ['miss', 'normal', 'perfect', 'perfect', 'perfect', 'normal', 'miss']);
  for (const [grade, hp, damage] of [['perfect', 36, 18], ['normal', 33, 12], ['miss', 30, 0]]) {
    const shield = cast(start, 'Escudo', grade);
    assert.deepEqual(shield.battle, { hp, enemy: 48, turn: 1, charged: grade === 'perfect' });
    const attack = cast(start, 'Llama', grade);
    assert.deepEqual(attack.battle, { hp: 30, enemy: 48 - damage, turn: 1, charged: false });
    const charged = cast(start, 'Escudo', 'perfect');
    const flash = cast(charged, 'Destello', grade);
    assert.deepEqual(flash.battle, { hp: 12, enemy: 48 - damage * 2, turn: 2, charged: false });
    assert.equal(balance(5, enter(flash, 5)), 0);
  }
  const charged = cast(cast(start, 'Llama', 'normal'), 'Escudo', 'perfect');
  assert.deepEqual(cast(charged, 'Destello', 'perfect'), { level: 1, battle: null });
});

test('entry, free retry, charge, victory and three rewards', () => {
  assert.equal(enter(empty, 4), empty);
  let quest = enter(empty, 5);
  assert.equal(balance(5, quest), 0);
  assert.equal(enter(quest, 5), quest);
  assert.equal(cast(quest, 'Destello'), quest);
  for (let n = 0; n < 3; n++) quest = cast(quest, 'Llama');
  assert.equal(quest.battle.hp, 0);
  quest = enter(quest, 5);
  assert.equal(quest.battle.hp, 36);
  assert.equal(chapters.length, 3);
  assert.equal(load('library/library-shelves').trophyIds.length, chapters.length);
  assert.equal(balance(testSparks, empty), 500);
  for (let level = 0; level < chapters.length; level++) {
    quest = enter(quest, testSparks);
    for (let i = 0; i < 16 && quest.battle; i++) {
      const { charged, turn } = quest.battle;
      quest = cast(quest, intent(level, turn) >= 20 ? 'Escudo' : charged ? 'Destello' : 'Llama');
    }
    assert.deepEqual(quest, { level: level + 1, battle: null });
    assert.equal(balance(testSparks, quest), 495 - 5 * level);
  }
  assert.equal(enter(quest, 99), quest);
});

test('session migration, daily bonus, annotation counts, stale writes and reload', async () => {
  const books = load('library/book-repository');
  const repo = load('duel/repository');
  assert.equal((await repo.loadProgress()).earned, 0);
  await books.insertBook({ id: 'b', title: 'B', originalFileName: 'b.pdf', filePath: 'b.pdf', fileSize: 1, dateAdded: '2026-01-01' });
  sql.exec(`DROP TRIGGER duel_insert; DROP TRIGGER duel_update; DROP TABLE duel_progress; DROP TABLE duel_days;
    INSERT INTO reading_activity_days VALUES ('2026-01-01', 'a'), ('2026-01-02', 'b');
    INSERT INTO book_reading_sessions VALUES ('legacy','b','2026-01-01',1,2400);
    CREATE TABLE favorite_quotes(book_id TEXT); INSERT INTO favorite_quotes VALUES('b');
    CREATE TABLE reading_highlights(book_id TEXT); INSERT INTO reading_highlights VALUES('b');
    CREATE TABLE reading_notes(book_id TEXT); INSERT INTO reading_notes VALUES('b');`);
  const restart = app();
  const catalog = restart('library/book-repository');
  const game = restart('duel/repository');
  const checkpoint = seconds => catalog.saveBookReadingSession('b', 's', new Date(2026, 0, 2, 10).getTime(), seconds);
  await checkpoint(599);
  assert.equal((await game.loadProgress()).earned, 4);
  await checkpoint(600);
  await checkpoint(600);
  await checkpoint(500);
  const stats = await game.loadProgress();
  assert.equal(stats.seconds, 3000);
  assert.equal(stats.earned, 6);
  assert.deepEqual([stats.phrases, stats.notes, stats.bookmarks], [2, 1, 0]);
  const paused = cast(enter(stats.quest, stats.earned), 'Escudo');
  await game.saveQuest(paused, stats.revision);
  await assert.rejects(game.saveQuest(empty, stats.revision));
  await catalog.deleteBook('b');
  const restored = await app()('duel/repository').loadProgress();
  assert.deepEqual(restored.quest, paused);
  assert.equal(restored.earned, 6);
  assert.equal(restored.phrases, 0);
});

test('reset clears active and completed games without changing reading credit or allowing stale saves', async () => {
  const repo = load('duel/repository');
  for (const quest of [enter({ level: 1, battle: null }, testSparks), { level: chapters.length, battle: null }]) {
    await repo.saveQuest(quest, (await repo.loadQuest()).revision);
    const before = await repo.loadProgress();
    await repo.resetQuest(before.revision);
    await assert.rejects(repo.saveQuest(quest, before.revision));
    const after = await repo.loadProgress();
    assert.deepEqual(after.quest, empty);
    assert.equal(after.unlockedTrophies, 0);
    assert.equal(balance(testSparks + after.earned, after.quest), testSparks + before.earned);
    assert.deepEqual(after.days, before.days);
    assert.deepEqual(after.activity, before.activity);
  }
});

test('daily targets persist, split sessions at midnight and count a reread once per day', async () => {
  const library = load('library/book-repository');
  const profile = load('profile/profile-repository');
  const goals = load('profile/reading-goals');
  const { localDateKey, shiftDateKey } = load('profile/reading-streak');
  const yesterday = shiftDateKey(localDateKey(), -1);
  await library.insertBook({ id: 'daily', title: 'Test', originalFileName: 'daily.pdf', filePath: 'daily.pdf',
    fileSize: 10, dateAdded: '2025-03-01' });
  await profile.getReadingActivitySummary();
  await db.runAsync('INSERT OR IGNORE INTO reading_activity_days VALUES (?, ?)', yesterday, yesterday);
  await db.runAsync('INSERT INTO reading_page_visits(book_id, page, activity_date) VALUES (?, ?, ?)', 'daily', 3, yesterday);
  await profile.recordReadingActivity('daily', [3, 4, 4]);
  await profile.recordReadingActivity('daily', [4]);
  const stats = await profile.getReadingActivitySummary();
  assert.equal(stats.pagesToday, 2);
  assert.equal(stats.pagesRead, 2);
  assert.ok(stats.activeDays.includes(localDateKey()));
  assert.equal((await profile.getBookReadingActivity('daily')).find(day => day.date === yesterday).pages[0], 3);
  const start = new Date(2030, 11, 31, 23, 59);
  for (const seconds of [30, 120, 180, 180, 90]) {
    await library.saveBookReadingSession('daily', 'at-midnight', start.getTime(), seconds);
  }
  assert.equal((await goals.getGoalProgress(start)).minutesToday, 1);
  assert.equal((await goals.getGoalProgress(new Date(2031, 0, 1))).minutesToday, 2);
  assert.equal((await library.getBookById('daily')).readingTimeSeconds, 180);
  const target = { unit: 'pages', pages: 35, minutes: 25, books: 17 };
  await goals.saveReadingGoals(target);
  await assert.rejects(goals.saveReadingGoals({ ...target, minutes: 1441 }));
  await assert.rejects(goals.saveReadingGoals({ ...target, books: 0 }));
  await assert.rejects(goals.saveReadingGoals({ ...target, pages: 0.5 }));
  const saved = await app()('profile/reading-goals').getGoalProgress();
  for (const [key, value] of Object.entries(target)) assert.equal(saved[key], value);
  await library.deleteBook('daily');
});

test('annual goals count automatic and manual finishes once, and migrate only dated last-page visits', async () => {
  const library = load('library/book-repository');
  const goals = load('profile/reading-goals');
  const profile = load('profile/profile-repository');
  await profile.getReadingActivitySummary();
  const current = new Date().getFullYear();
  for (const id of ['auto', 'manual', 'old', 'undated']) {
    await library.insertBook({ id, title: id, originalFileName: id, filePath: id, fileSize: 10, dateAdded: '2025-03-01' });
  }
  await library.updateReadingProgress('auto', 10, 10);
  await library.updateReadingProgress('auto', 8, 10);
  await library.updateReadingProgress('auto', 10, 10);
  await library.setBookReadingState('manual', 'finished');
  await library.setBookReadingState('manual', 'finished');
  assert.equal((await goals.getGoalProgress()).finished, 2);
  await library.setBookReadingState('manual', 'reading');
  assert.equal((await goals.getGoalProgress()).finished, 1);
  assert.equal((await goals.getGoalProgress(new Date(current + 1, 0, 1))).finished, 0);
  const lastYear = (current - 1) + '-12-31';
  await db.runAsync('INSERT OR IGNORE INTO reading_activity_days VALUES (?, ?)', lastYear, lastYear);
  await db.runAsync('INSERT INTO reading_page_visits(book_id, page, activity_date) VALUES (?, ?, ?)', 'old', 5, lastYear);
  sql.exec(`DELETE FROM schema_migrations WHERE migration_id = 'reading_finishes_v1';
    DROP TRIGGER record_book_finish;
    UPDATE books SET current_page=5, total_pages=5 WHERE id IN ('old','undated');`);
  const restored = app()('profile/reading-goals');
  assert.equal((await restored.getGoalProgress(new Date(current - 1, 11, 31))).finished, 1);
  assert.equal((await restored.getGoalProgress()).finished, 1);
  for (const id of ['auto', 'manual', 'old', 'undated']) await library.deleteBook(id);
});

test('retired encounters end the story and preserve earned decorations', async () => {
  const repo = load('duel/repository');
  const { allTrophyIds } = load('library/library-shelves');
  for (const level of [3, 5, 7]) {
    const battle = level === 7 ? null : JSON.stringify(enter(empty, 5).battle);
    await db.runAsync('UPDATE duel_progress SET level = ?, battle = ? WHERE id = 1', level, battle);
    const saved = await repo.loadQuest();
    assert.deepEqual(saved.quest, { level: 3, battle: null });
    assert.equal(allTrophyIds.slice(0, saved.unlockedTrophies).length, level);
  }
});

test('trophies survive shelf layout serialization', () => {
  const { allTrophyIds: trophyIds } = load('library/library-shelves');
  const { addShelfDecorations, getPlacedDecorations, parseShelfLayout } = load('library/shelf-layout');
  const layout = addShelfDecorations({ order: [], sections: [] }, trophyIds);
  assert.deepEqual(getPlacedDecorations(parseShelfLayout(JSON.parse(JSON.stringify(layout)))), trophyIds);
});

test('28-day graph groups five days at a time without dropping the final three', () => {
  const { readingPeriods } = load('duel/reading-periods');
  const { shiftDateKey } = load('profile/reading-streak');
  const today = '2026-01-03';
  const history = Array.from({ length: 29 }, (_, i) => ({
    date: shiftDateKey(today, i - 28), seconds: 120, count: 3,
  }));
  const groups = readingPeriods(today, 28, history, history);
  assert.deepEqual(groups.map(g => g.date), [
    '2025-12-07', '2025-12-12', '2025-12-17', '2025-12-22', '2025-12-27', '2026-01-01',
  ]);
  assert.deepEqual(groups.map(g => g.seconds), [600, 600, 600, 600, 600, 360]);
  assert.equal(groups.at(-1).end, today);
  assert.equal(groups.reduce((sum, g) => sum + g.count, 0), 84);
  const week = readingPeriods(today, 7, history, []);
  assert.equal(week.length, 7);
  assert.ok(week.every(g => g.date === g.end && g.count === 0 && g.seconds === 120));
});

test('widget keeps shelf order, positions, ornaments and complete stacks across pages', () => {
  const { widgetPages, sortLibrary } = load('library/widget-pages');
  const { measureShelfRail } = load('library/shelf-rail-layout');
  const books = Array.from({length: 15}, (_, n) => ({ id: String(n), title: 'Libro ' + n, dateAdded: '2026-01-01' }));
  const layout = {
    order: ['book:0','decor:dragon-dormilon','section:1','decor:fantasma-lector','section:2'],
    sections: [
      {key: 'section:1', kind: 'stack', items: books.slice(1,9).map(b => 'book:' + b.id)},
      {key: 'section:2', kind: 'spine', series: 'Saga', items: books.slice(9).map(b => 'book:' + b.id)},
    ],
  };
  for (const size of [88, 112]) {
    const rail = measureShelfRail(layout, books, books, size, false);
    assert.deepEqual(widgetPages(rail, 2000)[0].cells, rail.cells);
    const pages = widgetPages(rail, 292);
    assert.ok(pages.length > 1);
    assert.deepEqual(pages.flatMap(p => p.cells.map(c => c.key)), rail.cells.map(c => c.key));
    const columns = new Map();
    for (const [i,page] of pages.entries()) {
      for (const cell of page.cells) {
        assert.ok(cell.x >= 0 && cell.x + cell.width <= 292);
        const original = rail.cells.find(c => c.key === cell.key);
        assert.equal(cell.y, original.y);
        if (columns.has(original.columnX)) assert.equal(columns.get(original.columnX), i);
        columns.set(original.columnX, i);
        if (cell.series) assert.ok(page.series.some(label => label.title === cell.series));
      }
    }
  }
  assert.equal(sortLibrary([{...books[0],lastOpenedAt:'2026-02-01'}, {...books[1],lastOpenedAt:'2026-02-04'}], 'opened')[0].id, '1');
});
