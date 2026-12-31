const baseUrl = 'https://openlibrary.org';
const authorPattern = /^(?:\/authors\/)?(OL\d+A)$/;
const workPattern = /^\/works\/OL\d+W$/;
const editionPattern = /^\/books\/OL\d+M$/;
const cache = new Map<string, Promise<unknown>>();
let queue: Promise<void> = Promise.resolve();
let nextRequestAt = 0;

function request<T>(path: string, contact?: string, cacheable = true): Promise<T | null> {
  const cached = cacheable ? cache.get(path) : undefined;
  if (cached) return cached as Promise<T | null>;
  const pending = queue.then(async () => {
    const delay = nextRequestAt - Date.now();
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    nextRequestAt = Date.now() + 1050;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(baseUrl + path, {
        signal: controller.signal,
        headers: contact ? { 'User-Agent': 'HyggeWick (' + contact + ')' } : undefined,
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('Open Library no está disponible en este momento.');
      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  });
  queue = pending.then(() => undefined, () => undefined);
  if (!cacheable) return pending;
  cache.set(path, pending);
  if (cache.size > 64) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  void pending.catch(() => { if (cache.get(path) === pending) cache.delete(path); });
  return pending;
}

export function normalizeIsbn(input: string): string | null {
  const value = input.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(value)) {
    const checksum = [...value].reduce((sum, digit, index) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0);
    if (checksum % 11 !== 0) return null;
    const prefix = '978' + value.slice(0, 9);
    const total = [...prefix].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0);
    return prefix + ((10 - total % 10) % 10);
  }
  if (!/^97[89]\d{10}$/.test(value)) return null;
  const checksum = [...value].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0);
  return checksum % 10 === 0 ? value : null;
}

type Reference = { key: string };
type Edition = {
  title?: string; authors?: Reference[]; works?: Reference[]; languages?: Reference[];
  covers?: number[]; publishers?: string[]; publish_date?: string;
  description?: string | { value?: string }; subjects?: string[];
  isbn_10?: string[]; isbn_13?: string[]; number_of_pages?: number;
};
type Work = { key: string; title?: string; covers?: number[]; subjects?: string[];
  description?: Edition['description']; authors?: { author: Reference }[] };
type Author = { key: string; name?: string; alternate_names?: string[] };

export type OpenLibraryMetadata = {
  isbn: string | null; title: string; author: string; description: string; genre: string; language: string;
  publisher: string; publicationDate: string; authorId: string | null; workKey: string | null; coverUrl: string | null;
  pageCount?: number | null;
};
export const catalogPageCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
export type AuthorWork = { key: string; title: string; url: string; coverUrl: string | null };
export type OpenLibrarySearchResult = {
  workKey: string; editionKey: string | null; title: string; author: string;
  authorId: string | null; firstYear: number | null; coverUrl: string | null;
};

type SearchDocument = {
  key: string; title?: string; author_name?: string[]; author_key?: string[]; first_publish_year?: number;
  cover_i?: number; editions?: { docs?: { key: string; title?: string; cover_i?: number; language?: string[] }[] };
};

const languages: Record<string, string> = { spa: 'Español', eng: 'Inglés', fra: 'Francés', fre: 'Francés',
  por: 'Portugués', ita: 'Italiano', deu: 'Alemán', ger: 'Alemán', cat: 'Catalán' };
const normalizeName = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const languageAliases: Record<string, string> = {
  es: 'spa', spanish: 'spa', castellano: 'spa', en: 'eng', english: 'eng',
  fr: 'fre', french: 'fre', fra: 'fre', pt: 'por', portuguese: 'por',
  it: 'ita', italian: 'ita', de: 'ger', german: 'ger', deu: 'ger', ca: 'cat', catalan: 'cat',
  ja: 'jpn', japones: 'jpn', japanese: 'jpn', zh: 'chi', chino: 'chi', chinese: 'chi', zho: 'chi',
  ru: 'rus', ruso: 'rus', russian: 'rus', ko: 'kor', coreano: 'kor', korean: 'kor',
  ar: 'ara', arabe: 'ara', arabic: 'ara', nl: 'dut', neerlandes: 'dut', dutch: 'dut', nld: 'dut',
};

function catalogLanguage(value: string): string | null {
  const name = normalizeName(value);
  const code = Object.keys(languages).find((key) => normalizeName(languages[key]) === name) ?? name;
  return languageAliases[code] ?? (/^[a-z]{3}$/.test(code) ? code : null);
}
const cover = (ids?: number[]) => {
  const id = ids?.find((item) => Number.isSafeInteger(item) && item > 0);
  return id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false` : null;
};

export async function lookupOpenLibraryIsbn(isbn: string): Promise<OpenLibraryMetadata | null> {
  const edition = await request<Edition>(`/isbn/${isbn}.json`);
  if (!edition?.title) return null;
  return loadMetadata(edition, isbn);
}

export async function searchOpenLibrary(title: string, author: string, contact?: string, cacheable = true): Promise<OpenLibrarySearchResult[]> {
  const filters = [title.trim() && `title=${encodeURIComponent(title.trim())}`,
    author.trim() && `author=${encodeURIComponent(author.trim())}`].filter(Boolean);
  if (!filters.length) return [];
  const fields = 'key,title,author_name,author_key,first_publish_year,cover_i,editions,editions.key,editions.title,editions.cover_i';
  const response = await request<{ docs: SearchDocument[] }>(`/search.json?${filters.join('&')}&lang=es&limit=8&fields=${fields}`, contact, cacheable);
  const results = new Map<string, OpenLibrarySearchResult>();
  for (const doc of response?.docs ?? []) {
    const workKey = /^OL\d+W$/.test(doc.key) ? `/works/${doc.key}` : doc.key;
    const edition = doc.editions?.docs?.find(({ key }) => editionPattern.test(key));
    const resultTitle = edition?.title?.trim() || doc.title?.trim();
    if (!workPattern.test(workKey) || !resultTitle || results.has(workKey)) continue;
    results.set(workKey, {
      workKey, editionKey: edition?.key ?? null, title: resultTitle,
      author: doc.author_name?.join(', ') ?? '', authorId: authorPattern.exec(doc.author_key?.[0] ?? '')?.[1] ?? null,
      firstYear: doc.first_publish_year ?? null, coverUrl: cover([edition?.cover_i ?? doc.cover_i ?? 0]),
    });
  }
  return [...results.values()];
}

export async function lookupOpenLibraryResult(result: OpenLibrarySearchResult): Promise<OpenLibraryMetadata | null> {
  const edition = result.editionKey && editionPattern.test(result.editionKey)
    ? await request<Edition>(`${result.editionKey}.json`) : null;
  const isbn = [...(edition?.isbn_13 ?? []), ...(edition?.isbn_10 ?? [])].map(normalizeIsbn).find(Boolean) ?? null;
  return loadMetadata(edition ?? { title: result.title }, isbn, result);
}

async function loadMetadata(edition: Edition, isbn: string | null, result?: OpenLibrarySearchResult): Promise<OpenLibraryMetadata | null> {
  const title = edition.title?.trim() || result?.title;
  if (!title) return null;
  const workKey = edition.works?.find(({ key }) => workPattern.test(key))?.key ?? result?.workKey ?? null;
  const work = workKey ? await request<Work>(`${workKey}.json`).catch(() => null) : null;
  const authors = edition.authors?.length ? edition.authors : work?.authors?.map(({ author }) => author);
  const authorIds = [...new Set((authors ?? []).flatMap(({ key }) => authorPattern.exec(key)?.[1] ?? []))];
  const authorNames = result?.author ? [] : await Promise.all(authorIds.map((id) => request<Author>(`/authors/${id}.json`).catch(() => null)));
  const description = edition.description || work?.description;
  const code = edition.languages?.[0]?.key.split('/').pop() ?? '';
  return {
    isbn, workKey, title, author: result?.author || authorNames.flatMap((author) => author?.name ?? []).join(', '),
    authorId: result?.author ? result.authorId : authorNames[0]?.name ? authorIds[0] : null,
    description: typeof description === 'string' ? description : description?.value ?? '',
    genre: (edition.subjects ?? work?.subjects)?.slice(0, 2).join(', ') ?? '',
    language: languages[code] ?? code, publisher: edition.publishers?.join(', ') ?? '',
    publicationDate: edition.publish_date ?? '', coverUrl: cover(edition.covers) ?? (result && !result.editionKey ? result.coverUrl : null),
    pageCount: catalogPageCount(edition.number_of_pages),
  };
}

export async function lookupAuthorWorks(author: string, authorId: string | null, currentTitle: string, currentWork: string | null, language: string | null): Promise<AuthorWork[]> {
  const languageCode = catalogLanguage(language?.trim() || 'Español');
  if (!languageCode) return [];
  let id = authorId?.match(authorPattern)?.[1];
  if (!id) {
    const result = await request<{ docs: Author[] }>(`/search/authors.json?q=${encodeURIComponent(author)}&limit=12`);
    const matches = result?.docs.filter((item) => [item.name ?? '', ...(item.alternate_names ?? [])]
      .some((name) => normalizeName(name) === normalizeName(author))) ?? [];
    if (matches.length !== 1) return [];
    id = matches[0].key.match(authorPattern)?.[1];
  }
  if (!id) return [];
  const query = encodeURIComponent(`author_key:${id} AND language:${languageCode}`);
  const fields = 'key,title,editions,editions.key,editions.title,editions.cover_i,editions.language';
  const result = await request<{ docs: SearchDocument[] }>(`/search.json?q=${query}&fields=${fields}&limit=20`);
  const seenTitles = new Set([normalizeName(currentTitle.replace(/\.pdf$/i, ''))]);
  const seenWorks = new Set([currentWork]);
  const works: AuthorWork[] = [];
  for (const item of result?.docs ?? []) {
    const workKey = /^OL\d+W$/.test(item.key) ? `/works/${item.key}` : item.key;
    if (!workPattern.test(workKey) || seenWorks.has(workKey) || (item.title && seenTitles.has(normalizeName(item.title)))) continue;
    const edition = item.editions?.docs?.find(({ key, language: codes }) => editionPattern.test(key)
      && codes?.some((code) => catalogLanguage(code) === languageCode));
    const title = edition?.title?.trim();
    if (!edition || !title || seenTitles.has(normalizeName(title))) continue;
    seenTitles.add(normalizeName(title));
    seenWorks.add(workKey);
    works.push({ key: workKey, title, url: baseUrl + edition.key, coverUrl: cover([edition.cover_i ?? 0]) });
    if (works.length === 6) break;
  }
  return works;
}
