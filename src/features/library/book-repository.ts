import * as SQLite from 'expo-sqlite';
import { validateSynopsis } from './book-text-limits';
import { cachedBook, forgetBook, rememberBook } from './book-detail-cache';
import { localDateKey } from '@/features/profile/reading-streak';
import {
  cabinetDecorationIds, MAX_CUSTOM_SHELF_NAME_LENGTH, MAX_CUSTOM_SHELVES, shelfDecorationIds,
  type CabinetDecorationId, type CustomShelf, type ShelfDecorationId, type ShelfDecorations,
  type ShelfGrouping, type ShelfItemKey, type ShelfKey, type ShelfOrders, type ShelfPresentation,
} from './library-shelves';
import { parseShelfLayout, type ShelfLayout } from './shelf-layout';

export type BookReadingTimeDay = { date: string; seconds: number };

export type BookStatus = 'available' | 'missing';
export type ReadingState = 'pending' | 'reading' | 'finished';
export type BookCategory = { id: number; name: string };
export const MAX_BOOK_CATEGORY_NAME_LENGTH = 60;

export type LibraryViewPreferences = {
  viewMode: 'grid' | 'shelves';
  shelfGrouping: ShelfGrouping;
  cabinetDecorations: readonly CabinetDecorationId[];
};
export const DEFAULT_LIBRARY_VIEW_PREFERENCES: LibraryViewPreferences = {
  viewMode: 'grid',
  shelfGrouping: 'category',
  cabinetDecorations: [],
};

export type Book = {
  id: string;
  title: string;
  originalFileName: string;
  filePath: string;
  fileSize: number;
  contentHash: string | null;
  fileType: 'pdf';
  dateAdded: string;
  lastOpenedAt: string | null;
  currentPage: number;
  totalPages: number | null;
  pdfPageCountVerified?: boolean;
  readingProgress: number;
  readingState: ReadingState;
  isFavorite: boolean;
  categoryId: number | null;
  shelfPresentation: ShelfPresentation | null;
  status: BookStatus;
  author: string | null;
  description: string | null;
  genre: string | null;
  series: string | null;
  volumeNumber: string | null;
  language: string | null;
  coverPath: string | null;
  isbn?: string | null;
  openLibraryAuthor?: string | null;
  openLibraryWork?: string | null;
  hideCoverDetails?: boolean;
  readingTimeSeconds: number;
  rating?: number | null;
  review?: string;
  updatedAt: string;
};

export type ReadingOverview = {
  totalBooks: number;
  pendingBooks: number;
  readingBooks: number;
  finishedBooks: number;
  pagesRead: number;
  knownTotalPages: number;
  booksWithoutPageCount: number;
  globalProgress: number | null;
  totalReadingTimeSeconds: number;
};

/** Formats accumulated reading seconds into a concise, human-friendly label. */
export function formatReadingTime(totalSeconds: number, compact = false): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return compact ? '0 min' : 'Sin tiempo registrado';
  if (safe < 60) return compact ? `${safe} s` : `${safe} s`;
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${totalMinutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

/** Summarizes persisted page progress; unknown page totals are excluded from the global ratio. */
export function summarizeReadingProgress(books: readonly Book[]): ReadingOverview {
  const pageCountKnownBooks = books.filter((book) => book.totalPages != null && book.totalPages > 0);
  const knownTotalPages = pageCountKnownBooks.reduce((sum, book) => sum + book.totalPages!, 0);
  const pagesRead = Math.round(pageCountKnownBooks.reduce(
    (sum, book) => sum + book.readingProgress * book.totalPages!, 0,
  ));
  const totalReadingTimeSeconds = books.reduce((sum, book) => sum + (book.readingTimeSeconds ?? 0), 0);

  return {
    totalBooks: books.length,
    pendingBooks: books.filter((book) => book.readingState === 'pending').length,
    readingBooks: books.filter((book) => book.readingState === 'reading').length,
    finishedBooks: books.filter((book) => book.readingState === 'finished').length,
    pagesRead,
    knownTotalPages,
    booksWithoutPageCount: books.length - pageCountKnownBooks.length,
    globalProgress: knownTotalPages > 0 ? pagesRead / knownTotalPages : null,
    totalReadingTimeSeconds,
  };
}

export type NewBook = Pick<Book, 'id' | 'title' | 'originalFileName' | 'filePath' | 'fileSize' | 'dateAdded'> &
  Partial<Omit<Book, 'id' | 'title' | 'originalFileName' | 'filePath' | 'fileSize' | 'dateAdded'>>;

type LegacyDocument = {
  id: string;
  originalName: string;
  internalFileName: string;
  sizeBytes: number;
  importedAt: string;
};

const DATABASE_NAME = 'hyggewick.db';
const CATALOG_MIGRATION = 'legacy_documents_json_v1';
let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;
let libraryViewWrite = Promise.resolve();

async function database() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME, { enableChangeListener: true });
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS book_categories (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          name_key TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS library_shelf_decorations (
          shelf_key TEXT PRIMARY KEY NOT NULL,
          decorations_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS library_shelf_orders (
          shelf_key TEXT PRIMARY KEY NOT NULL,
          item_order_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS library_shelf_layouts (
          shelf_key TEXT PRIMARY KEY NOT NULL,
          layout_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS library_view_preferences (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          view_mode TEXT NOT NULL CHECK (view_mode IN ('grid', 'shelves')),
          shelf_grouping TEXT NOT NULL CHECK (shelf_grouping IN ('category', 'reading-state', 'custom')),
          cabinet_decorations_json TEXT NOT NULL DEFAULT '[]'
        );
        CREATE TABLE IF NOT EXISTS library_shelf_custom (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          book_ids_json TEXT NOT NULL DEFAULT '[]'
        );
        CREATE TABLE IF NOT EXISTS books (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          original_file_name TEXT NOT NULL,
          file_path TEXT NOT NULL,
          file_size INTEGER NOT NULL CHECK (file_size >= 0),
          content_hash TEXT,
          file_type TEXT NOT NULL DEFAULT 'pdf' CHECK (file_type = 'pdf'),
          date_added TEXT NOT NULL,
          last_opened_at TEXT,
          current_page INTEGER NOT NULL DEFAULT 1 CHECK (current_page >= 1),
          total_pages INTEGER CHECK (total_pages IS NULL OR total_pages >= 1),
          reading_progress REAL NOT NULL DEFAULT 0 CHECK (reading_progress >= 0 AND reading_progress <= 1),
          reading_state_override TEXT CHECK (reading_state_override IN ('pending', 'reading', 'finished')),
          is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
          category_id INTEGER REFERENCES book_categories(id) ON DELETE SET NULL,
          shelf_presentation TEXT CHECK (shelf_presentation IN ('spine', 'cover', 'stack')),
          status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'missing')),
          author TEXT,
          description TEXT,
          genre TEXT,
          series TEXT,
          volume_number TEXT,
          language TEXT,
          cover_path TEXT,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS books_date_added_idx ON books(date_added DESC);
        CREATE TABLE IF NOT EXISTS schema_migrations (
          migration_id TEXT PRIMARY KEY NOT NULL,
          completed_at TEXT NOT NULL
        );
      `);
      const viewColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(library_view_preferences)');
      if (!viewColumns.some(({ name }) => name === 'cabinet_decorations_json')) {
        await db.execAsync("ALTER TABLE library_view_preferences ADD COLUMN cabinet_decorations_json TEXT NOT NULL DEFAULT '[]'");
      }
      const viewSchema = await db.getFirstAsync<{ sql: string }>("SELECT sql FROM sqlite_master WHERE name = 'library_view_preferences'");
      if (viewSchema && !viewSchema.sql.includes("'custom'")) {
        await db.withTransactionAsync(async () => {
          await db.execAsync(`
            CREATE TABLE library_view_preferences_next (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              view_mode TEXT NOT NULL CHECK (view_mode IN ('grid', 'shelves')),
              shelf_grouping TEXT NOT NULL CHECK (shelf_grouping IN ('category', 'reading-state', 'custom')),
              cabinet_decorations_json TEXT NOT NULL DEFAULT '[]'
            );
            INSERT INTO library_view_preferences_next SELECT id, view_mode, shelf_grouping, cabinet_decorations_json FROM library_view_preferences;
            DROP TABLE library_view_preferences;
            ALTER TABLE library_view_preferences_next RENAME TO library_view_preferences;
          `);
        });
      }
      const customShelfSchema = await db.getFirstAsync<{ sql: string }>("SELECT sql FROM sqlite_master WHERE name = 'library_shelf_custom'");
      if (customShelfSchema && !customShelfSchema.sql.includes('AUTOINCREMENT')) {
        await db.withTransactionAsync(async () => {
          await db.execAsync(`
            CREATE TABLE library_shelf_custom_next (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              book_ids_json TEXT NOT NULL DEFAULT '[]'
            );
            INSERT INTO library_shelf_custom_next (id, name, book_ids_json)
              SELECT id, name, book_ids_json FROM library_shelf_custom;
            DROP TABLE library_shelf_custom;
            ALTER TABLE library_shelf_custom_next RENAME TO library_shelf_custom;
          `);
        });
      }
      await db.execAsync(`
        CREATE TRIGGER IF NOT EXISTS delete_custom_shelf_layout
        AFTER DELETE ON library_shelf_custom
        BEGIN
          DELETE FROM library_shelf_layouts WHERE shelf_key = 'custom:' || OLD.id;
          DELETE FROM library_shelf_decorations WHERE shelf_key = 'custom:' || OLD.id;
          DELETE FROM library_shelf_orders WHERE shelf_key = 'custom:' || OLD.id;
        END;
      `);
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(books)');
      if (!columns.some((column) => column.name === 'content_hash')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN content_hash TEXT');
      }
      const existingColumns = new Set(columns.map((column) => column.name));
      if (!existingColumns.has('category_id')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN category_id INTEGER REFERENCES book_categories(id) ON DELETE SET NULL');
      }
      if (!existingColumns.has('shelf_presentation')) {
        await db.execAsync("ALTER TABLE books ADD COLUMN shelf_presentation TEXT CHECK (shelf_presentation IN ('spine', 'cover', 'stack'))");
      }
      for (const name of ['description', 'genre', 'series', 'volume_number', 'language', 'isbn', 'open_library_author', 'open_library_work']) {
        if (!existingColumns.has(name)) await db.execAsync(`ALTER TABLE books ADD COLUMN ${name} TEXT`);
      }
      if (!existingColumns.has('hide_cover_details')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN hide_cover_details INTEGER NOT NULL DEFAULT 0');
      }
      if (!existingColumns.has('pdf_page_count_verified')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN pdf_page_count_verified INTEGER NOT NULL DEFAULT 0');
      }
      if (!existingColumns.has('reading_time_seconds')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN reading_time_seconds INTEGER NOT NULL DEFAULT 0');
      }
      if (!existingColumns.has('reading_state_override')) {
        await db.execAsync("ALTER TABLE books ADD COLUMN reading_state_override TEXT CHECK (reading_state_override IN ('pending', 'reading', 'finished'))");
      }
      if (!existingColumns.has('rating')) {
        await db.execAsync('ALTER TABLE books ADD COLUMN rating INTEGER CHECK (rating BETWEEN 1 AND 5)');
      }
      if (!existingColumns.has('review')) {
        await db.execAsync("ALTER TABLE books ADD COLUMN review TEXT NOT NULL DEFAULT ''");
      }
      await db.execAsync('CREATE UNIQUE INDEX IF NOT EXISTS books_content_hash_idx ON books(content_hash) WHERE content_hash IS NOT NULL');
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS books_category_idx ON books(category_id);
        CREATE TABLE IF NOT EXISTS reading_goals (
          id INTEGER PRIMARY KEY CHECK(id = 1),
          unit TEXT NOT NULL CHECK(unit IN ('minutes', 'pages')),
          minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
          pages INTEGER NOT NULL CHECK(pages > 0),
          books INTEGER NOT NULL CHECK(books > 0)
        );
        INSERT OR IGNORE INTO reading_goals VALUES(1, 'minutes', 20, 10, 12);
        CREATE TABLE IF NOT EXISTS reading_finishes (
          book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
          finished_on TEXT NOT NULL,
          PRIMARY KEY(book_id, finished_on)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS one_finish_per_year
          ON reading_finishes(book_id, substr(finished_on, 1, 4));
        DROP TRIGGER IF EXISTS record_book_finish;
        CREATE TRIGGER record_book_finish
        AFTER UPDATE OF reading_state_override, current_page, total_pages, reading_progress ON books
        WHEN COALESCE(NEW.reading_state_override = 'finished', NEW.reading_progress >= 1, 0)
          AND NOT COALESCE(OLD.reading_state_override = 'finished', OLD.reading_progress >= 1, 0)
        BEGIN
          INSERT OR IGNORE INTO reading_finishes VALUES(NEW.id, date(NEW.updated_at, 'localtime'));
        END;
        CREATE TRIGGER IF NOT EXISTS undo_manual_finish
        AFTER UPDATE OF reading_state_override ON books
        WHEN NEW.reading_state_override IN ('pending', 'reading')
        BEGIN
          DELETE FROM reading_finishes WHERE book_id = NEW.id
            AND substr(finished_on, 1, 4) = strftime('%Y', NEW.updated_at, 'localtime');
        END;
        CREATE TABLE IF NOT EXISTS book_reading_sessions (
          id TEXT PRIMARY KEY NOT NULL,
          book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
          session_date TEXT NOT NULL,
          started_at INTEGER NOT NULL,
          seconds INTEGER NOT NULL CHECK (seconds > 0)
        );
        CREATE INDEX IF NOT EXISTS book_reading_sessions_recent_idx
          ON book_reading_sessions(book_id, started_at DESC);
        CREATE TRIGGER IF NOT EXISTS book_session_insert_total AFTER INSERT ON book_reading_sessions
        BEGIN
          UPDATE books SET reading_time_seconds = reading_time_seconds + NEW.seconds WHERE id = NEW.book_id;
        END;
        CREATE TRIGGER IF NOT EXISTS book_session_update_total AFTER UPDATE OF seconds ON book_reading_sessions
        BEGIN
          UPDATE books SET reading_time_seconds = reading_time_seconds + NEW.seconds - OLD.seconds WHERE id = NEW.book_id;
        END;
        CREATE TRIGGER IF NOT EXISTS book_session_delete_total AFTER DELETE ON book_reading_sessions
        BEGIN
          UPDATE books SET reading_time_seconds = MAX(0, reading_time_seconds - OLD.seconds) WHERE id = OLD.book_id;
        END;
        CREATE TABLE IF NOT EXISTS duel_days (date TEXT PRIMARY KEY, seconds INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS duel_progress (
          id INTEGER PRIMARY KEY CHECK(id = 1), level INTEGER NOT NULL DEFAULT 0,
          battle TEXT, revision INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO duel_days
          SELECT session_date, SUM(seconds) FROM book_reading_sessions
          WHERE NOT EXISTS (SELECT 1 FROM duel_progress) GROUP BY session_date;
        INSERT OR IGNORE INTO duel_progress(id) VALUES(1);
        -- Preserve earned time when a book is removed. Session checkpoints are cumulative.
        CREATE TRIGGER IF NOT EXISTS duel_insert AFTER INSERT ON book_reading_sessions BEGIN
          INSERT INTO duel_days VALUES(NEW.session_date, NEW.seconds)
            ON CONFLICT(date) DO UPDATE SET seconds = seconds + NEW.seconds;
        END;
        CREATE TRIGGER IF NOT EXISTS duel_update AFTER UPDATE OF seconds ON book_reading_sessions BEGIN
          UPDATE duel_days SET seconds = seconds + NEW.seconds - OLD.seconds WHERE date = NEW.session_date;
        END;
      `);
      // Older catalogs have no finish timestamp. Only use a recorded visit to the last page.
      const sessionColumns = new Set((await db.getAllAsync<{ name: string }>('PRAGMA table_info(book_reading_sessions)')).map(column => column.name));
      if (!sessionColumns.has('manual')) await db.execAsync('ALTER TABLE book_reading_sessions ADD COLUMN manual INTEGER NOT NULL DEFAULT 0');
      if (!sessionColumns.has('start_time')) await db.execAsync('ALTER TABLE book_reading_sessions ADD COLUMN start_time TEXT');
      if (!sessionColumns.has('end_time')) await db.execAsync('ALTER TABLE book_reading_sessions ADD COLUMN end_time TEXT');
      if (!sessionColumns.has('pages')) await db.execAsync('ALTER TABLE book_reading_sessions ADD COLUMN pages INTEGER');
      const migrated = await db.getFirstAsync("SELECT 1 FROM schema_migrations WHERE migration_id = 'reading_finishes_v1'");
      if (!migrated) {
        const visits = await db.getFirstAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'reading_page_visits'");
        if (visits) {
          await db.execAsync(`INSERT OR IGNORE INTO reading_finishes(book_id, finished_on)
            SELECT b.id, v.activity_date FROM books b JOIN reading_page_visits v ON v.book_id = b.id
            WHERE v.page = b.total_pages
              AND COALESCE(b.reading_state_override = 'finished', b.current_page >= b.total_pages, 0)`);
        }
        await db.runAsync("INSERT OR IGNORE INTO schema_migrations VALUES ('reading_finishes_v1', ?)", new Date().toISOString());
      }
      return db;
    })().catch((error) => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

export { database as libraryDatabase };

function fromRow(row: Record<string, unknown>): Book {
  const manualState = row.reading_state_override;
  const presentation = row.shelf_presentation;
  const totalPages = row.total_pages == null ? null : Number(row.total_pages);
  const manualPages = Number(row.manual_pages ?? 0);
  const automaticState = Number(row.reading_progress) >= 1
    ? 'finished' : row.last_opened_at != null || Number(row.current_page) > 1 || manualPages > 0 ? 'reading' : 'pending';
  const progress = !row.file_path && totalPages
    ? manualState === 'finished' ? 1 : Math.min(manualPages / totalPages, 1)
    : Number(row.reading_progress);
  return {
    id: String(row.id), title: String(row.title), originalFileName: String(row.original_file_name),
    filePath: String(row.file_path), fileSize: Number(row.file_size), contentHash: row.content_hash == null ? null : String(row.content_hash), fileType: 'pdf',
    dateAdded: String(row.date_added), lastOpenedAt: row.last_opened_at == null ? null : String(row.last_opened_at),
    currentPage: Number(row.current_page), totalPages,
    pdfPageCountVerified: Number(row.pdf_page_count_verified) === 1,
    readingProgress: progress,
    readingState: manualState === 'pending' || manualState === 'reading' || manualState === 'finished' ? manualState : automaticState,
    isFavorite: Number(row.is_favorite) === 1,
    categoryId: row.category_id == null ? null : Number(row.category_id),
    shelfPresentation: presentation === 'spine' || presentation === 'cover' || presentation === 'stack' ? presentation : null,
    status: row.status === 'missing' ? 'missing' : 'available', author: row.author == null ? null : String(row.author),
    description: row.description == null ? null : String(row.description), genre: row.genre == null ? null : String(row.genre),
    series: row.series == null ? null : String(row.series), volumeNumber: row.volume_number == null ? null : String(row.volume_number),
    language: row.language == null ? null : String(row.language),
    coverPath: row.cover_path == null ? null : String(row.cover_path),
    isbn: row.isbn == null ? null : String(row.isbn),
    openLibraryAuthor: row.open_library_author == null ? null : String(row.open_library_author),
    openLibraryWork: row.open_library_work == null ? null : String(row.open_library_work),
    hideCoverDetails: Number(row.hide_cover_details) === 1,
    readingTimeSeconds: row.reading_time_seconds == null ? 0 : Math.max(0, Number(row.reading_time_seconds)),
    rating: row.rating == null ? null : Number(row.rating),
    review: String(row.review ?? ''),
    updatedAt: String(row.updated_at),
  };
}

function values(book: Book) {
  return [book.id, book.title, book.originalFileName, book.filePath, book.fileSize, book.contentHash, book.fileType,
    book.dateAdded, book.lastOpenedAt, book.currentPage, book.totalPages, book.readingProgress,
    book.isFavorite ? 1 : 0, book.categoryId, book.shelfPresentation, book.status, book.author, book.description, book.genre, book.series, book.volumeNumber, book.language, book.coverPath, book.updatedAt] as const;
}

const INSERT_SQL = `INSERT OR IGNORE INTO books
  (id,title,original_file_name,file_path,file_size,content_hash,file_type,date_added,last_opened_at,current_page,total_pages,reading_progress,is_favorite,category_id,shelf_presentation,status,author,description,genre,series,volume_number,language,cover_path,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

const selectBooksWithManualPages = `SELECT books.*, CASE WHEN file_path = '' AND total_pages > 0 THEN (
  SELECT SUM(pages) FROM book_reading_sessions WHERE book_id = books.id AND manual = 1
) END AS manual_pages FROM books`;

export async function getAllBooks(): Promise<Book[]> {
  const db = await database();
  const rows = await db.getAllAsync<Record<string, unknown>>(`${selectBooksWithManualPages} ORDER BY date_added DESC, id`);
  return rows.map(fromRow);
}

export async function getBookCategories(): Promise<BookCategory[]> {
  const db = await database();
  const categories = await db.getAllAsync<BookCategory>('SELECT id, name FROM book_categories');
  return categories.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

let cachedViewPreferences: LibraryViewPreferences | null = null;

export function getCachedLibraryViewPreferences(): LibraryViewPreferences | null {
  return cachedViewPreferences;
}

export async function getLibraryViewPreferences(): Promise<LibraryViewPreferences> {
  await libraryViewWrite;
  const db = await database();
  const preferences = await db.getFirstAsync<Omit<LibraryViewPreferences, 'cabinetDecorations'> & { cabinetDecorationsJson: string }>(
    `SELECT view_mode AS viewMode, shelf_grouping AS shelfGrouping, cabinet_decorations_json AS cabinetDecorationsJson
     FROM library_view_preferences WHERE id = 1`,
  );
  if (!preferences) {
    cachedViewPreferences = DEFAULT_LIBRARY_VIEW_PREFERENCES;
    return DEFAULT_LIBRARY_VIEW_PREFERENCES;
  }
  const { viewMode, shelfGrouping, cabinetDecorationsJson } = preferences;
  let cabinetDecorations: CabinetDecorationId[] = [];
  try {
    const values: unknown = JSON.parse(cabinetDecorationsJson);
    if (Array.isArray(values)) cabinetDecorations = cabinetDecorationIds.filter((id) => values.includes(id));
  } catch {
    // Keep the saved view when the cabinet decorations are unreadable.
  }
  const resolved = { viewMode, shelfGrouping, cabinetDecorations };
  cachedViewPreferences = resolved;
  return resolved;
}

export function saveLibraryViewPreferences({ viewMode, shelfGrouping, cabinetDecorations }: Partial<LibraryViewPreferences>): Promise<void> {
  cachedViewPreferences = {
    ...(cachedViewPreferences ?? DEFAULT_LIBRARY_VIEW_PREFERENCES),
    ...(viewMode !== undefined ? { viewMode } : {}),
    ...(shelfGrouping !== undefined ? { shelfGrouping } : {}),
    ...(cabinetDecorations !== undefined ? { cabinetDecorations } : {}),
  };
  const write = libraryViewWrite.then(async () => {
    const db = await database();
    await db.runAsync(
      `INSERT INTO library_view_preferences (id, view_mode, shelf_grouping, cabinet_decorations_json) VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         view_mode = COALESCE(?, view_mode),
         shelf_grouping = COALESCE(?, shelf_grouping),
         cabinet_decorations_json = COALESCE(?, cabinet_decorations_json)`,
      viewMode ?? DEFAULT_LIBRARY_VIEW_PREFERENCES.viewMode,
      shelfGrouping ?? DEFAULT_LIBRARY_VIEW_PREFERENCES.shelfGrouping,
      JSON.stringify(cabinetDecorations ?? DEFAULT_LIBRARY_VIEW_PREFERENCES.cabinetDecorations),
      viewMode ?? null,
      shelfGrouping ?? null,
      cabinetDecorations ? JSON.stringify(cabinetDecorations) : null,
    );
  });
  libraryViewWrite = write.catch(() => {});
  return write;
}

export async function getCustomShelves(): Promise<CustomShelf[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ id: number; name: string; book_ids_json: string }>(
    'SELECT id, name, book_ids_json FROM library_shelf_custom ORDER BY id',
  );
  return rows.map(({ id, name, book_ids_json }) => {
    const values: unknown = JSON.parse(book_ids_json);
    const bookIds = Array.isArray(values) ? [...new Set(values.filter((value): value is string => typeof value === 'string'))] : [];
    return { id, name, bookIds };
  });
}

export async function saveCustomShelf(id: number | null, name: string, bookIds: readonly string[]): Promise<CustomShelf> {
  const shelfName = name.trim();
  if (shelfName.length > MAX_CUSTOM_SHELF_NAME_LENGTH) throw new Error('El nombre del estante es demasiado largo.');
  const ids = [...new Set(bookIds)];
  const db = await database();
  const values = JSON.stringify(ids);
  const row = id === null
    ? await db.getFirstAsync<{ id: number }>(`
        INSERT INTO library_shelf_custom (name, book_ids_json)
        SELECT ?, ? FROM (SELECT COUNT(*) AS shelf_count FROM library_shelf_custom)
        WHERE shelf_count < ? AND (shelf_count > 0 OR ? <> '')
        RETURNING id`, shelfName, values, MAX_CUSTOM_SHELVES, shelfName)
    : await db.getFirstAsync<{ id: number }>(
        'UPDATE library_shelf_custom SET name = ?, book_ids_json = ? WHERE id = ? RETURNING id', shelfName, values, id,
      );
  if (!row) {
    if (id === null && !shelfName && !(await getCustomShelves()).length) throw new Error('Escribe un nombre para el primer estante.');
    throw new Error(id === null ? 'Puedes crear hasta cinco estantes personalizados.' : 'El estante ya no está disponible.');
  }
  return { id: row.id, name: shelfName, bookIds: ids };
}

export async function deleteCustomShelf(id: number): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM library_shelf_custom WHERE id = ?', id);
}

function readShelfDecorationIds(json: string): ShelfDecorationId[] {
  try {
    const values: unknown = JSON.parse(json);
    return Array.isArray(values) ? shelfDecorationIds.filter((id) => values.includes(id)) : [];
  } catch {
    return [];
  }
}

export async function getLibraryShelfDecorations(): Promise<ShelfDecorations> {
  const db = await database();
  const rows = await db.getAllAsync<{ shelf_key: ShelfKey; decorations_json: string }>(
    'SELECT shelf_key, decorations_json FROM library_shelf_decorations',
  );
  return Object.fromEntries(rows.map(({ shelf_key, decorations_json }) => [shelf_key, readShelfDecorationIds(decorations_json)]));
}

export async function getLibraryShelfOrders(): Promise<ShelfOrders> {
  const db = await database();
  const rows = await db.getAllAsync<{ shelf_key: ShelfKey; item_order_json: string }>(
    'SELECT shelf_key, item_order_json FROM library_shelf_orders',
  );
  return Object.fromEntries(rows.flatMap(({ shelf_key, item_order_json }) => {
    try {
      const items: unknown = JSON.parse(item_order_json);
      if (!Array.isArray(items)) return [];
      const order = items.filter((item: unknown): item is ShelfItemKey =>
        typeof item === 'string' && (item.startsWith('book:') || shelfDecorationIds.some((id) => item === `decor:${id}`)),
      );
      return [[shelf_key, order]];
    } catch {
      return [];
    }
  }));
}

export async function getLibraryShelfLayouts(): Promise<Partial<Record<ShelfKey, ShelfLayout>>> {
  const db = await database();
  const rows = await db.getAllAsync<{ shelf_key: ShelfKey; layout_json: string }>(
    'SELECT shelf_key, layout_json FROM library_shelf_layouts',
  );
  const layouts: Partial<Record<ShelfKey, ShelfLayout>> = {};
  for (const { shelf_key, layout_json } of rows) {
    try {
      const layout = parseShelfLayout(JSON.parse(layout_json));
      if (layout) layouts[shelf_key] = layout;
    } catch {
      // Skip an unreadable row and use the default layout for that shelf.
    }
  }
  return layouts;
}

export async function saveLibraryShelfLayout(shelf: ShelfKey, layout: ShelfLayout): Promise<void> {
  const db = await database();
  await db.runAsync(
    `INSERT INTO library_shelf_layouts (shelf_key, layout_json) VALUES (?, ?)
     ON CONFLICT(shelf_key) DO UPDATE SET layout_json = excluded.layout_json`,
    shelf, JSON.stringify(layout),
  );
}


export async function createBookCategory(input: string): Promise<BookCategory | null> {
  const name = input.trim().replace(/\s+/g, ' ').normalize('NFC');
  if (!name || name.length > MAX_BOOK_CATEGORY_NAME_LENGTH) throw new Error('Nombre de categoría no válido.');
  const db = await database();
  return db.getFirstAsync<BookCategory>(
    'INSERT INTO book_categories (name, name_key) VALUES (?, ?) ON CONFLICT(name_key) DO NOTHING RETURNING id, name',
    name, name.toLocaleLowerCase('es'),
  );
}

export async function setBookCategory(id: string, categoryId: number | null): Promise<void> {
  const db = await database();
  const result = await db.runAsync('UPDATE books SET category_id = ? WHERE id = ?', categoryId, id);
  if (!result.changes) throw new Error('No se encontró el libro.');
}


export async function getBookById(id: string): Promise<Book | null> {
  const db = await database();
  const row = await db.getFirstAsync<Record<string, unknown>>(`${selectBooksWithManualPages} WHERE id = ?`, id);
  return row ? fromRow(row) : null;
}

export async function saveBookReview(id: string, rating: number | null, review: string): Promise<void> {
  const db = await database();
  const result = await db.runAsync('UPDATE books SET rating = ?, review = ? WHERE id = ?', rating, review.trim(), id);
  if (!result.changes) throw new Error('No se encontró el libro.');
}

export async function insertBook(input: NewBook): Promise<Book> {
  validateSynopsis(input.description);
  const now = new Date().toISOString();
  const book: Book = {
    lastOpenedAt: null, currentPage: 1, totalPages: null, readingProgress: 0, readingState: 'pending', isFavorite: false, categoryId: null, shelfPresentation: null,
    status: 'available', author: null, description: null, genre: null, series: null, volumeNumber: null, language: null, coverPath: null, contentHash: null, readingTimeSeconds: 0, ...input, fileType: 'pdf', updatedAt: input.updatedAt ?? now,
  };
  const db = await database();
  await db.runAsync(INSERT_SQL, ...values(book));
  const existing = await getBookById(book.id);
  if (!existing) throw new Error('Book insert did not create a record.');
  return existing;
}

export async function getBookByContentHash(hash: string): Promise<Book | null> {
  const db = await database();
  const row = await db.getFirstAsync<Record<string, unknown>>('SELECT * FROM books WHERE content_hash = ?', hash);
  return row ? fromRow(row) : null;
}

export async function isFilePathReferenced(filePath: string, exceptId: string): Promise<boolean> {
  const db = await database();
  const row = await db.getFirstAsync<{ id: string }>('SELECT id FROM books WHERE file_path = ? AND id <> ? LIMIT 1', filePath, exceptId);
  return Boolean(row);
}

export async function updateBookContentHash(id: string, hash: string): Promise<void> {
  const db = await database();
  await db.runAsync('UPDATE books SET content_hash = ?, updated_at = ? WHERE id = ? AND content_hash IS NULL', hash, new Date().toISOString(), id);
}

export async function updateBookMetadata(id: string, changes: Partial<Pick<Book, 'title' | 'author' | 'description' | 'genre' | 'series' | 'volumeNumber' | 'language' | 'coverPath' | 'hideCoverDetails' | 'isFavorite' | 'status' | 'isbn' | 'openLibraryAuthor' | 'openLibraryWork' | 'categoryId' | 'totalPages'>>,
  { catalogSynopsis }: { catalogSynopsis?: string } = {}): Promise<Book | null> {
  const current = await getBookById(id);
  if (!current) return null;
  if (changes.description !== current.description && changes.description !== catalogSynopsis?.trim()) validateSynopsis(changes.description);
  const next = { ...current, ...changes, updatedAt: new Date().toISOString() };
  const changePages = changes.totalPages !== undefined;
  const pageAssignments = changePages ? ', total_pages = CASE WHEN pdf_page_count_verified = 1 THEN total_pages ELSE ? END' : '';
  const pageValues = changePages ? [next.totalPages] : [];
  const db = await database();
  const result = await db.runAsync(`UPDATE books SET title=?, author=?, description=?, genre=?, series=?, volume_number=?, language=?, cover_path=?, hide_cover_details=?, is_favorite=?, status=?, isbn=?, open_library_author=?, open_library_work=?, category_id=CASE WHEN ? THEN ? ELSE category_id END, updated_at=?${pageAssignments} WHERE id=?`,
    next.title, next.author, next.description, next.genre, next.series, next.volumeNumber, next.language, next.coverPath, next.hideCoverDetails ? 1 : 0, next.isFavorite ? 1 : 0, next.status, next.isbn ?? null, next.openLibraryAuthor ?? null, next.openLibraryWork ?? null, changes.categoryId === undefined ? 0 : 1, next.categoryId, next.updatedAt, ...pageValues, id);
  if (!result.changes) return null;
  return changePages ? getBookById(id) : next;
}

export async function deleteBook(id: string): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM books WHERE id = ?', id);
  forgetBook(id);
}

export async function recordPdfPageCount(id: string, total: number): Promise<void> {
  const db = await database();
  await db.runAsync("UPDATE books SET total_pages = ?, pdf_page_count_verified = 1 WHERE id = ? AND file_path <> '' AND pdf_page_count_verified = 0", total, id);
}

export async function updateReadingProgress(id: string, currentPage: number, totalPages: number | null): Promise<void> {
  const page = Math.max(1, Math.floor(currentPage));
  const total = totalPages && totalPages > 0 ? Math.floor(totalPages) : null;
  const normalizedPage = total ? Math.min(page, total) : page;
  const progress = total ? normalizedPage / total : 0;
  const db = await database();
  await db.runAsync(`UPDATE books SET current_page=?, total_pages=?, reading_progress=?, updated_at=?,
    pdf_page_count_verified=CASE WHEN file_path <> '' AND ? IS NOT NULL THEN 1 ELSE pdf_page_count_verified END
    WHERE id=? AND (current_page<>? OR total_pages IS NOT ? OR reading_progress<>? OR pdf_page_count_verified=0)`,
    normalizedPage, total, progress, new Date().toISOString(), total, id, normalizedPage, total, progress);
  const cached = cachedBook(id);
  if (cached) rememberBook({ ...cached.book, currentPage: normalizedPage, totalPages: total, readingProgress: progress,
    pdfPageCountVerified: Boolean(total && cached.book.filePath) });
}

export async function updateCurrentPage(id: string, page: number): Promise<void> {
  const book = await getBookById(id);
  if (book) await updateReadingProgress(id, page, book.totalPages);
}

export async function setBookReadingState(id: string, state: ReadingState): Promise<void> {
  const db = await database();
  const result = await db.runAsync('UPDATE books SET reading_state_override = ?, updated_at = ? WHERE id = ?',
    state, new Date().toISOString(), id);
  if (!result.changes) throw new Error('No se encontró el libro.');
}

export async function setBookFavorite(id: string, isFavorite: boolean): Promise<void> {
  await updateBookMetadata(id, { isFavorite });
}

export async function updateLastOpenedAt(id: string, date = new Date().toISOString()): Promise<void> {
  const db = await database();
  await db.runAsync('UPDATE books SET last_opened_at=?, updated_at=? WHERE id=?', date, date, id);
}

export async function saveBookReadingSession(bookId: string, id: string, startedAt: number, seconds: number): Promise<void> {
  if (seconds <= 0) return;
  const db = await database();
  // Repeated checkpoints must update the same segment, even across local midnight.
  let start = startedAt;
  while (seconds > 0) {
    const date = new Date(start);
    const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    const duration = Math.min(seconds, Math.ceil((midnight - start) / 1000));
    await db.runAsync(
      `INSERT INTO book_reading_sessions (id, book_id, session_date, started_at, seconds)
       VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET seconds = excluded.seconds
       WHERE excluded.seconds > book_reading_sessions.seconds`,
      start === startedAt ? id : id + ':' + start, bookId, localDateKey(date), start, duration,
    );
    seconds -= duration;
    start = midnight;
  }
}

export async function getBookReadingTimeByDay(bookId: string): Promise<BookReadingTimeDay[]> {
  const db = await database();
  return db.getAllAsync<BookReadingTimeDay>(
    `SELECT session_date AS date, SUM(seconds) AS seconds
     FROM book_reading_sessions WHERE book_id = ?
     GROUP BY session_date ORDER BY session_date DESC LIMIT 14`, bookId,
  );
}

export async function migrateLegacyCatalog(
  readLegacy: () => Promise<{ documents: LegacyDocument[]; corrupted: boolean }>,
  resolveFilePath: (document: LegacyDocument) => string | null,
): Promise<void> {
  const db = await database();
  const migration = await db.getFirstAsync<{ migration_id: string }>('SELECT migration_id FROM schema_migrations WHERE migration_id=?', CATALOG_MIGRATION);
  if (migration) return;
  const catalog = await readLegacy();
  let unresolvedFile = false;
  await db.withTransactionAsync(async () => {
    for (const legacy of catalog.documents) {
      const filePath = resolveFilePath(legacy);
      if (!filePath) {
        unresolvedFile = true;
        continue;
      }
      const book: Book = {
        id: legacy.id, title: legacy.originalName, originalFileName: legacy.originalName,
        filePath, fileSize: legacy.sizeBytes, contentHash: null, fileType: 'pdf', dateAdded: legacy.importedAt,
        lastOpenedAt: null, currentPage: 1, totalPages: null, readingProgress: 0, readingState: 'pending',
        isFavorite: false, categoryId: null, shelfPresentation: null, status: 'available', author: null, description: null, genre: null, series: null, volumeNumber: null, language: null, coverPath: null, readingTimeSeconds: 0, updatedAt: legacy.importedAt,
      };
      await db.runAsync(INSERT_SQL, ...values(book));
    }
    // Keep retrying a corrupt/partially valid source on later starts. Valid rows use INSERT OR IGNORE.
    if (!catalog.corrupted && !unresolvedFile) await db.runAsync('INSERT OR IGNORE INTO schema_migrations (migration_id, completed_at) VALUES (?,?)', CATALOG_MIGRATION, new Date().toISOString());
  });
}
