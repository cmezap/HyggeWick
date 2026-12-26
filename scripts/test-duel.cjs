// node --test scripts/test-duel.cjs (Node 22.13+). Use real SQLite, without a device.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');

const sql = new DatabaseSync(':memory:');
const db = {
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
