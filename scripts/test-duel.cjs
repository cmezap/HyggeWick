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
function app(fileSystem = {}) {
  const cache = new Map();
  function load(name, base = resolve(__dirname, '../src/features')) {
    if (name === 'expo-sqlite') return { openDatabaseAsync: async () => db };
    if (name.startsWith('expo-file-system')) return fileSystem;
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
    INSERT INTO book_reading_sessions (id, book_id, session_date, started_at, seconds) VALUES ('legacy','b','2026-01-01',1,2400);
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

test('manual books survive file reconciliation and their sessions count once toward activity', async () => {
  const manualApp = app({ Directory: class { exists = true; list() { return []; } }, File: class {}, Paths: {} });
  const library = manualApp('library/book-repository');
  const storage = manualApp('library/document-storage');
  const { localDateKey } = manualApp('profile/reading-streak');
  const { deleteManualSession, getManualSessions, saveManualSession, groupBookReadingDays } = manualApp('library/manual-reading-session');
  const profile = manualApp('profile/profile-repository');
  const before = await profile.getReadingActivitySummary();
  const book = await library.insertBook({ id: 'manual-log', title: 'Libro físico', originalFileName: '', filePath: '', fileSize: 0, dateAdded: new Date().toISOString() });
  try {
    assert.equal((await storage.getLibraryBooks()).find(item => item.id === book.id).status, 'available');
    await library.updateBookMetadata(book.id, { totalPages: 40 });
    const input = { date: localDateKey(), start: '09:00', end: '09:20', minutes: '', pages: '8' };
    await assert.rejects(saveManualSession(book.id, 'invalid', { ...input, date: '2025-02-30' }));
    await assert.rejects(saveManualSession(book.id, 'reversed', { ...input, end: '08:00', minutes: '20' }), /posterior/);
    await assert.rejects(saveManualSession(book.id, 'same', { ...input, end: input.start }), /distintas/);
    await saveManualSession(book.id, 'manual-log-session', { ...input, minutes: '15' });
    await saveManualSession(book.id, 'manual-log-session', input);
    const sessions = await getManualSessions(book.id);
    assert.equal(sessions[0].pages, 8);
    const diary = groupBookReadingDays([{ date: input.date, pages: [2, 3] }], sessions);
    assert.equal(diary[0].count, 10);
    assert.deepEqual(diary[0].pages, [2, 3]);
    assert.equal(diary[0].sessions.length, 1);
    const timeOnly = groupBookReadingDays([], [{ ...sessions[0], pages: null }]);
    assert.equal(timeOnly[0].count, 0);
    assert.equal(timeOnly[0].sessions[0].seconds, 1200);
    assert.equal((await library.getBookById(book.id)).readingTimeSeconds, 1200);
    assert.equal((await library.getBookById(book.id)).readingProgress, 0.2);
    assert.equal((await profile.getReadingActivitySummary()).pagesToday, before.pagesToday + 8);
    await deleteManualSession('another-book', sessions[0].id);
    assert.equal((await getManualSessions(book.id)).length, 1);
    await deleteManualSession(book.id, sessions[0].id);
    await deleteManualSession(book.id, sessions[0].id);
    assert.equal((await getManualSessions(book.id)).length, 0);
    assert.equal((await library.getBookById(book.id)).readingTimeSeconds, 0);
    assert.equal((await library.getBookById(book.id)).readingProgress, 0);
    assert.equal((await profile.getReadingActivitySummary()).pagesToday, before.pagesToday);
  } finally {
    await db.runAsync('DELETE FROM book_reading_sessions WHERE book_id = ?', book.id);
    await db.runAsync('UPDATE duel_days SET seconds = seconds - 1200 WHERE date = ?', localDateKey());
    await storage.removeImportedDocument(book);
  }
});

test('import metadata saves the category with the cover and preserves it on later edits', async () => {
  const library = load('library/book-repository');
  const book = await library.insertBook({ id: 'import-wizard', title: 'Archivo.pdf', originalFileName: 'Archivo.pdf',
    filePath: 'Archivo.pdf', fileSize: 10, dateAdded: '2025-03-01' });
  const category = await library.createBookCategory('Categoría de prueba del asistente');
  try {
    await library.updateBookMetadata(book.id, { title: 'Archivo', author: 'Usuario', coverPath: 'cover.png',
      series: 'Saga de prueba', categoryId: category.id });
    await library.updateBookMetadata(book.id, { language: 'es' });
    const saved = await library.getBookById(book.id);
    assert.equal(saved.author, 'Usuario');
    assert.equal(saved.coverPath, 'cover.png');
    assert.equal(saved.series, 'Saga de prueba');
    assert.equal(saved.categoryId, category.id);
    await library.updateBookMetadata(book.id, { categoryId: null });
    assert.equal((await library.getBookById(book.id)).categoryId, null);
    const { countWords, limitWordEdit, MAX_SYNOPSIS_WORDS } = load('library/book-text-limits');
    const synopsis = 'palabra '.repeat(MAX_SYNOPSIS_WORDS).trim();
    const longSynopsis = 'Una historia.\n\n' + synopsis;
    await assert.rejects(library.updateBookMetadata(book.id, { description: longSynopsis }), /250 palabras/);
    assert.equal((await library.updateBookMetadata(book.id, { description: longSynopsis }, { catalogSynopsis: longSynopsis })).description, longSynopsis);
    assert.equal(limitWordEdit(synopsis, longSynopsis, MAX_SYNOPSIS_WORDS), synopsis);
    assert.equal(limitWordEdit(longSynopsis, synopsis + ' Una.', MAX_SYNOPSIS_WORDS), synopsis + ' Una.');
    assert.equal(limitWordEdit(longSynopsis, longSynopsis + ' extra', MAX_SYNOPSIS_WORDS), longSynopsis);
    assert.equal(countWords(synopsis), MAX_SYNOPSIS_WORDS);
    assert.equal((await library.updateBookMetadata(book.id, { description: synopsis })).description, synopsis);
  } finally {
    await library.deleteBook(book.id);
    await db.runAsync('DELETE FROM book_categories WHERE id = ?', category.id);
  }
});

test('reopening a book preserves its details, updates progress and evicts deleted or old entries', async () => {
  const library = load('library/book-repository');
  const { cachedBook, rememberBook } = load('library/book-detail-cache');
  const book = await library.insertBook({ id: 'cached', title: 'Test', originalFileName: 'test.pdf',
    filePath: 'test.pdf', fileSize: 10, dateAdded: '2025-03-01' });
  const details = { quotes: [], bookmarks: [], notes: [{ id: 'note' }], highlights: [], readingDays: [], readingTimeDays: [] };
  rememberBook(book, details);
  for (let i = 0; i < 4; i++) rememberBook({ ...book, id: String(i) });
  await library.updateReadingProgress(book.id, 7, 20);
  rememberBook({ ...book, id: 'new' });
  assert.equal(cachedBook('0'), undefined);
  assert.equal(cachedBook(book.id).details, details);
  assert.equal(cachedBook(book.id).book.currentPage, 7);
  assert.equal(cachedBook(book.id).book.readingProgress, 0.35);
  await library.deleteBook(book.id);
  assert.equal(cachedBook(book.id), undefined);
});

test('tabs share the PDF scan, retry failures and check again after backgrounding', async () => {
  let scans = 0;
  class Directory {
    exists = true;
    list() {
      if (++scans === 1) throw new Error('offline');
      return [];
    }
  }
  const storage = app({ Directory, File: class {}, Paths: { document: 'test' } })('library/document-storage');
  await assert.rejects(storage.getLibraryBooks(), /offline/);
  await Promise.all([storage.getLibraryBooks(), storage.getLibraryBooks()]);
  await storage.getLibraryBooks();
  assert.equal(scans, 2);
  storage.invalidateLibraryFiles();
  await storage.getLibraryBooks();
  assert.equal(scans, 3);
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
  await profile.deleteBookReadingDay('daily', { date: yesterday, pages: [3, 4] });
  assert.deepEqual(await profile.getBookReadingActivity('daily'), [{ date: localDateKey(), pages: [4] }]);
  assert.equal((await library.getBookById('daily')).readingTimeSeconds, 180);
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

test('blank spaces retain their width and order after saving a shelf', () => {
  const { addShelfSection, moveShelfNode, deleteShelfSection, parseShelfLayout } = load('library/shelf-layout');
  const { measureShelfRail, findShelfDrop } = load('library/shelf-rail-layout');
  const book = { id: 'one' };
  const base = { order: ['book:one'], sections: [] };
  const { key, layout } = addShelfSection(base, 'spacer');
  const moved = moveShelfNode(layout, key, { section: null, before: 'book:one' });
  const saved = parseShelfLayout(JSON.parse(JSON.stringify(moved)));
  assert.deepEqual(saved, moved);
  const normal = measureShelfRail(base, [book], [book], 88, false);
  const spaced = measureShelfRail(saved, [book], [book], 88, false);
  assert.equal(spaced.cells.length, 1);
  assert.equal(spaced.cells[0].x - normal.cells[0].x, Math.round(88 * 1.1) + 6);
  const editing = measureShelfRail(saved, [book], [book], 88, true);
  assert.equal(findShelfDrop(editing, 'book:one', editing.panels[0].x + 4, 50).section, null);
  assert.deepEqual(moveShelfNode(saved, 'book:one', { section: key }), saved);
  assert.deepEqual(deleteShelfSection(saved, key), base);
});

test('individual ornament sizes survive editing and scale with the shelf', () => {
  const { selectableShelfDecorationIds } = load('library/library-shelves');
  const { addShelfDecorations, addShelfSection, parseShelfLayout, getCurrentShelfLayout } = load('library/shelf-layout');
  const { measureShelfRail } = load('library/shelf-rail-layout');
  const id = selectableShelfDecorationIds[0];
  const layout = addShelfDecorations({ order: [], sections: [] }, [id]);
  for (const size of [50, 75, 100]) {
    const draft = addShelfSection({ ...layout, objectSizes: { [id]: size } }, 'spacer').layout;
    const saved = getCurrentShelfLayout(parseShelfLayout(JSON.parse(JSON.stringify(draft))), []);
    assert.equal(saved.objectSizes[id], size);
    for (const scale of [0.8, 1, 1.25]) {
      const rail = measureShelfRail(saved, [], [], 88 * scale, false, scale);
      assert.equal(rail.cells[0].height, Math.round(88 * scale * 1.1 * 1.5 * size / 100));
    }
  }
});

test('catalog worker returns at most two results per provider and keeps Open Library if Google fails', async () => {
  const { default: worker, CatalogUsage } = app()('../../worker/index');
  const metricsDb = new DatabaseSync(':memory:');
  const usage = new CatalogUsage({ storage: { sql: { exec: (sql, ...args) => metricsDb.prepare(sql).all(...args) } } });
  const originalFetch = global.fetch;
  let googleFails = false;
  let googleCalls = 0;
  global.fetch = async (url, options) => {
    if (url.startsWith('https://www.googleapis.com/')) {
      googleCalls++;
      assert.equal(options.headers['X-Goog-Api-Key'], 'mock-key');
      if (googleFails) return new Response(null, { status: 429 });
      return Response.json({ items: [1, 2, 3].map(id => ({ id: String(id), volumeInfo: { title: 'Libro ' + id, pageCount: 230 } })) });
    }
    return Response.json({ docs: [1, 2, 3].map(id => ({ key: '/works/OL' + id + 'W', title: 'Obra ' + id })) });
  };
  try {
    const env = { GOOGLE_API_KEY: 'mock-key', GOOGLE_DAILY_LIMIT: '2', CATALOG_METRICS_TOKEN: 'test-token',
      SEARCH_RATE_LIMIT: { limit: async () => ({ success: true }) },
      CATALOG_USAGE: { idFromName: name => name, get: () => ({ fetch: (url, init) => usage.fetch(new Request(url, init)) }) } };
    const query = new Request('https://worker.example/books/search?title=Ciudades');
    const both = await (await worker.fetch(query, env)).json();
    assert.equal(both.google.length, 2);
    assert.equal(both.google[0].google.pageCount, 230);
    assert.equal(both.openLibrary.length, 2);
    googleFails = true;
    const fallback = await (await worker.fetch(query, env)).json();
    assert.equal(fallback.google, null);
    assert.equal(fallback.openLibrary.length, 2);
    const exhausted = await (await worker.fetch(query, env)).json();
    assert.equal(exhausted.google, null);
    assert.equal(exhausted.openLibrary.length, 2);
    assert.equal(googleCalls, 2);
    const metricsUrl = 'https://worker.example/books/metrics';
    assert.equal((await worker.fetch(new Request(metricsUrl), env)).status, 404);
    const metrics = await (await worker.fetch(new Request(metricsUrl, { headers: { Authorization: 'Bearer test-token' } }), env)).json();
    assert.deepEqual(metrics.days[0], { day: metrics.today, google_attempts: 2, google_blocked: 1,
      google_success: 1, google_failure: 1, open_library_success: 3, open_library_failure: 0 });
    assert.equal((await worker.fetch(query, { ...env, SEARCH_RATE_LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
  } finally {
    global.fetch = originalFetch;
    metricsDb.close();
  }
});

test('PDF totals take priority over catalog or manual totals and only reader updates move progress', async () => {
  const books = load('library/book-repository');
  const id = 'edit-page-total';
  await books.insertBook({ id, title: 'Libro', originalFileName: 'libro.pdf',
    filePath: 'libro.pdf', fileSize: 1, dateAdded: new Date().toISOString() });
  try {
    const estimate = await books.updateBookMetadata(id, { totalPages: 60 });
    assert.equal(estimate.totalPages, 60);
    assert.equal(estimate.readingProgress, 0);
    await books.recordPdfPageCount(id, 100);
    const detected = await books.getBookById(id);
    assert.equal(detected.totalPages, 100);
    assert.equal(detected.readingProgress, 0);
    await books.updateReadingProgress(id, 25, 100);
    await db.runAsync(`INSERT INTO book_reading_sessions (id, book_id, session_date, started_at, seconds, manual, pages)
      VALUES ('pdf-manual-session', ?, '2020-01-01', 0, 60, 1, 12)`, id);
    const edited = await books.updateBookMetadata(id, { totalPages: 50, series: 'Saga' });
    assert.equal(edited.totalPages, 100);
    assert.equal(edited.readingProgress, 0.25);
    assert.equal(edited.series, 'Saga');
  } finally {
    await db.runAsync("DELETE FROM book_reading_sessions WHERE id = 'pdf-manual-session'");
    await db.runAsync("UPDATE duel_days SET seconds = seconds - 60 WHERE date = '2020-01-01'");
    await books.deleteBook(id);
  }
});

test('a complete catalog edition skips supplementary ISBN lookups', async () => {
  const { lookupCatalogResult } = app()('library/book-catalog');
  const google = { title: 'Libro', author: 'Autor', description: 'Reseña', genre: 'Novela', language: 'Español',
    publisher: 'Editorial', publicationDate: '2020', coverUrl: 'https://books.google.com/books/content?id=test',
    isbn: '9781101873175', authorId: null, workKey: null, pageCount: 300 };
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('Unexpected fetch'); };
  try {
    const result = await lookupCatalogResult({ workKey: 'google:test', google });
    assert.deepEqual(result, google);
    assert.equal(calls, 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('catalog search combines providers and fills only missing fields from matching ISBN and title', async () => {
  const previousUrl = process.env.EXPO_PUBLIC_BOOK_CATALOG_URL;
  const originalFetch = global.fetch;
  process.env.EXPO_PUBLIC_BOOK_CATALOG_URL = 'https://catalog.example';
  try {
    const { searchBookCatalog, lookupCatalogResult } = app()('library/book-catalog');
    const { lookupOpenLibraryResult } = app()('library/open-library');
    const primary = { isbn: '9781101873175', title: 'Un libro', author: 'Autora', publisher: 'Editorial original',
      description: '', genre: '', language: '', publicationDate: '', coverUrl: null, authorId: null, workKey: null };
    const google = { workKey: 'google:1', title: primary.title, google: primary };
    const open = { workKey: '/works/OL1W', title: 'Otro libro' };
    let extra = { ...primary, title: 'UN LIBRO!', description: 'Sinopsis', publisher: 'Otra editorial', pageCount: 240 };
    let openResults = [open];
    global.fetch = async input => {
      const query = new URL(input).searchParams;
      if (new URL(input).pathname === '/books/OL1M.json') return Response.json({ title: 'Otro libro', number_of_pages: 190 });
      return Response.json({ google: [google], openLibrary: openResults, googleEnabled: true,
        openLibraryEdition: query.get('supplement') === 'openLibrary' ? extra : null });
    };
    assert.deepEqual(await searchBookCatalog('libro', ''), [google, open]);
    assert.equal((await lookupOpenLibraryResult({ ...open, editionKey: '/books/OL1M' })).pageCount, 190);
    openResults = null;
    assert.deepEqual(await searchBookCatalog('libro', ''), [google]);
    const result = await lookupCatalogResult(google);
    assert.equal(result.description, 'Sinopsis');
    assert.equal(result.pageCount, 240);
    assert.equal(result.publisher, primary.publisher);
    assert.equal(result.title, primary.title);
    extra = { ...extra, title: 'Otro libro' };
    assert.deepEqual(await lookupCatalogResult(google), primary);
    extra = { ...extra, title: primary.title, isbn: '9780140328721' };
    assert.deepEqual(await lookupCatalogResult(google), primary);
  } finally {
    global.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_BOOK_CATALOG_URL;
    else process.env.EXPO_PUBLIC_BOOK_CATALOG_URL = previousUrl;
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

test('custom shelves preserve older view settings and persist up to five ordered rows', async () => {
  sql.exec(`
    DROP TABLE IF EXISTS library_view_preferences;
    CREATE TABLE library_view_preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      view_mode TEXT NOT NULL CHECK (view_mode IN ('grid', 'shelves')),
      shelf_grouping TEXT NOT NULL CHECK (shelf_grouping IN ('category', 'reading-state')),
      cabinet_decorations_json TEXT NOT NULL DEFAULT '[]'
    );
    INSERT INTO library_view_preferences VALUES (1, 'shelves', 'reading-state', '["bluebell-vines"]');
  `);
  const repository = app();
  const books = repository('library/book-repository');
  const { getLibraryShelves } = repository('library/library-shelves');
  const added = { id: 'custom-book', title: 'Libro', originalFileName: '', filePath: '', fileSize: 0, dateAdded: new Date().toISOString() };
  const book = await books.insertBook(added);
  try {
    assert.deepEqual(await books.getLibraryViewPreferences(), {
      viewMode: 'shelves', shelfGrouping: 'reading-state', cabinetDecorations: ['bluebell-vines'],
    });
    await assert.rejects(books.saveCustomShelf(null, '', []), /nombre para el primer/);
    const first = await books.saveCustomShelf(null, 'Mis favoritos', [book.id, book.id]);
    assert.deepEqual(first.bookIds, [book.id]);
    const second = await books.saveCustomShelf(null, '', []);
    await books.saveCustomShelf(second.id, '', [book.id]);
    await books.saveLibraryViewPreferences({ shelfGrouping: 'custom' });
    const shelves = await app()('library/book-repository').getCustomShelves();
    assert.deepEqual(getLibraryShelves([book], [], 'custom', shelves).map(({ key, name, books }) => [key, name, books.length]),
      [['custom:1', 'Mis favoritos', 1], ['custom:2', '', 1]]);
    assert.deepEqual(getLibraryShelves([], [], 'custom', shelves).map(({ books }) => books.length), [0, 0]);
    assert.equal((await books.getLibraryViewPreferences()).shelfGrouping, 'custom');
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => books.saveCustomShelf(null, '', [])));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 3);
    assert.equal((await books.getCustomShelves()).length, 5);
    await books.saveLibraryShelfLayout('custom:2', { order: [], sections: [] });
    await books.saveLibraryShelfLayout('custom:3', { order: [], sections: [] });
    await books.deleteCustomShelf(second.id);
    assert.deepEqual((await books.getCustomShelves()).map(shelf => shelf.id), [1, 3, 4, 5]);
    assert.equal((await books.getLibraryShelfLayouts())['custom:2'], undefined);
    assert.ok((await books.getLibraryShelfLayouts())['custom:3']);
    assert.ok(await books.getBookById(book.id));
    assert.equal((await books.getCustomShelves())[0].bookIds[0], book.id);
    assert.ok((await books.saveCustomShelf(null, 'Nueva fila', [])).id > 5);
  } finally {
    sql.exec('DELETE FROM library_shelf_custom; DELETE FROM library_view_preferences;');
    await books.deleteBook(book.id);
  }
});

test('notes created from the book summary have no page and legacy notes keep theirs', async () => {
  const repository = app();
  const books = repository('library/book-repository');
  const notes = repository('library/reading-note-repository');
  const id = 'summary-note-test';
  await books.insertBook({ id, title: 'Libro', originalFileName: '', filePath: '', fileSize: 0, dateAdded: new Date().toISOString() });
  // Earlier tests use a minimal table for counting annotations.
  sql.exec(`DROP TABLE IF EXISTS reading_notes;
    CREATE TABLE reading_notes (id TEXT PRIMARY KEY, book_id TEXT NOT NULL, page INTEGER NOT NULL,
      title TEXT, content TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    INSERT INTO reading_notes VALUES ('legacy-note','summary-note-test',12,NULL,'Antes','2025-01-01','2025-01-01');`);
  try {
    const created = await notes.createReadingNote({ bookId: id, page: null, content: 'Reflexión' });
    assert.equal(created.page, null);
    const longNote = 'palabra '.repeat(501);
    await assert.rejects(notes.createReadingNote({ bookId: id, page: null, content: longNote }), /500 palabras/);
    await assert.rejects(notes.updateReadingNote(created.id, id, { title: null, content: longNote }), /500 palabras/);
    assert.equal((await notes.getReadingNotesAtPage(id, 12))[0].id, 'legacy-note');
    assert.equal((await notes.getReadingNotes(id)).length, 2);
    assert.equal((await notes.updateReadingNote(created.id, id, { title: null, content: 'Editada' })).page, null);
  } finally {
    await books.deleteBook(id);
  }
});
