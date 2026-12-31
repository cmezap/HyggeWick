import { catalogPageCount, lookupOpenLibraryIsbn, lookupOpenLibraryResult, normalizeIsbn, searchOpenLibrary,
  type OpenLibraryMetadata, type OpenLibrarySearchResult } from './open-library';

export type CatalogResult = OpenLibrarySearchResult & { google?: OpenLibraryMetadata };

export { isGoogleCover } from './catalog-cover';

function successful<T>(results: PromiseSettledResult<T>[]): T[] {
  if (results.every(result => result.status === 'rejected')) throw new Error('No se pudo consultar el catálogo.');
  return results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
}

type WorkerResult = {
  google: CatalogResult[] | null;
  openLibrary: CatalogResult[] | null;
  googleEnabled: boolean;
  openLibraryEdition?: OpenLibraryMetadata | null;
};
const workerUrl = process.env.EXPO_PUBLIC_BOOK_CATALOG_URL?.trim().replace(/\/+$/, '');

async function requestCatalog(params: Record<string, string>): Promise<WorkerResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(workerUrl + '/books/search?' + new URLSearchParams(params), { signal: controller.signal });
    if (!response.ok) throw new Error('El catálogo no está disponible.');
    return await response.json() as WorkerResult;
  } finally {
    clearTimeout(timeout);
  }
}

function settled(value: CatalogResult[] | null): PromiseSettledResult<CatalogResult[]> {
  return value === null ? { status: 'rejected', reason: new Error('Catálogo no disponible') }
    : { status: 'fulfilled', value: value.slice(0, 2) };
}

async function searchCatalogSources(title: string, author: string) {
  if (workerUrl && (title.trim() || author.trim())) {
    try {
      const result = await requestCatalog({ title, author });
      return { google: settled(result.google), openLibrary: settled(result.openLibrary), googleEnabled: result.googleEnabled };
    } catch {
      // The local Open Library path remains available during Worker outages.
    }
  }
  const [openLibrary] = await Promise.allSettled([searchOpenLibrary(title, author).then(results => results.slice(0, 2))]);
  return { google: settled([]), openLibrary, googleEnabled: false };
}

export async function searchBookCatalog(title: string, author: string): Promise<CatalogResult[]> {
  const { google, openLibrary, googleEnabled } = await searchCatalogSources(title, author);
  const lists = successful(googleEnabled ? [google, openLibrary] : [openLibrary]);
  const results = Array.from({ length: Math.max(...lists.map(list => list.length), 0) }, (_, index) =>
    lists.flatMap(list => list[index] ? [list[index]] : [])).flat();
  return [...new Map(results.map(result => [result.workKey, result])).values()];
}

const titleKey = (value: string) => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

function supplement(primary: OpenLibraryMetadata, extra: OpenLibraryMetadata | null): OpenLibraryMetadata {
  const isbn = primary.isbn && normalizeIsbn(primary.isbn);
  const title = titleKey(primary.title);
  if (!extra || !isbn || !extra.isbn || normalizeIsbn(extra.isbn) !== isbn || !title || titleKey(extra.title) !== title) return primary;
  const fill = (current: string, fallback: string) => current.trim() ? current : fallback;
  return {
    ...primary, author: fill(primary.author, extra.author), description: fill(primary.description, extra.description),
    genre: fill(primary.genre, extra.genre), language: fill(primary.language, extra.language),
    publisher: fill(primary.publisher, extra.publisher), publicationDate: fill(primary.publicationDate, extra.publicationDate),
    coverUrl: primary.coverUrl || extra.coverUrl,
    pageCount: catalogPageCount(primary.pageCount) ?? catalogPageCount(extra.pageCount),
    workKey: primary.workKey || extra.workKey,
    authorId: primary.authorId || (!primary.author.trim() || titleKey(primary.author) === titleKey(extra.author) ? extra.authorId : null),
  };
}

function googleEdition(response: WorkerResult | null, isbn: string, title?: string) {
  return response?.google?.find(({ google }) => google?.isbn && normalizeIsbn(google.isbn) === isbn
    && (title === undefined || titleKey(google.title) === titleKey(title)))?.google ?? null;
}

function hasCompleteMetadata(data: OpenLibraryMetadata) {
  return [data.title, data.author, data.description, data.genre, data.language,
    data.publisher, data.publicationDate, data.coverUrl].every(value => Boolean(value?.trim()))
    && catalogPageCount(data.pageCount) !== null;
}

export async function lookupCatalogIsbn(isbn: string) {
  const normalized = normalizeIsbn(isbn);
  if (!normalized) return null;
  if (workerUrl) {
    try {
      const response = await requestCatalog({ isbn: normalized });
      const open = response.openLibraryEdition === undefined
        ? await lookupOpenLibraryIsbn(normalized).catch(() => null) : response.openLibraryEdition;
      const google = googleEdition(response, normalized, open?.title);
      return open ? supplement(open, google) : google;
    } catch {
      // Open Library remains accessible while the Worker is unavailable.
    }
  }
  return lookupOpenLibraryIsbn(normalized).catch(() => null);
}

export async function lookupCatalogResult(result: CatalogResult) {
  if (result.google) {
    const isbn = result.google.isbn && normalizeIsbn(result.google.isbn);
    if (!isbn || hasCompleteMetadata(result.google)) return result.google;
    const open = workerUrl
      ? await requestCatalog({ isbn, supplement: 'openLibrary' }).then(data => data.openLibraryEdition ?? null)
        .catch(() => lookupOpenLibraryIsbn(isbn).catch(() => null))
      : await lookupOpenLibraryIsbn(isbn).catch(() => null);
    return supplement(result.google, open);
  }
  const loadOpen = () => lookupOpenLibraryResult(result).catch(() => null);
  const params = { work: result.workKey, title: result.title, author: result.author,
    ...(result.editionKey ? { edition: result.editionKey } : {}) };
  const open = workerUrl
    ? await requestCatalog(params).then(data => data.openLibraryEdition === undefined ? loadOpen() : data.openLibraryEdition).catch(loadOpen)
    : await loadOpen();
  if (!open) return {
    title: result.title, author: result.author, description: '', genre: '', language: '', publisher: '',
    publicationDate: '', isbn: null, authorId: result.authorId, workKey: result.workKey, coverUrl: result.coverUrl,
  };
  const edition = { ...open, coverUrl: open.coverUrl ?? result.coverUrl };
  const isbn = edition.isbn && normalizeIsbn(edition.isbn);
  if (!isbn || hasCompleteMetadata(edition) || !workerUrl) return edition;
  const extra = await requestCatalog({ isbn, supplement: 'google' }).catch(() => null);
  return supplement(edition, googleEdition(extra, isbn, edition.title));
}
