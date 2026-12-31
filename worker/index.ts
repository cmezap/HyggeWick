import { lookupOpenLibraryIsbn, lookupOpenLibraryResult, normalizeIsbn, searchOpenLibrary } from '../src/features/library/open-library';
import { googleSearch } from './google-books';
export { CatalogUsage } from './catalog-usage';

type UsageStub = { fetch(input: string, init?: RequestInit): Promise<Response> };

type Env = {
  GOOGLE_API_KEY?: string;
  OPEN_LIBRARY_CONTACT?: string;
  GOOGLE_DAILY_LIMIT?: string;
  CATALOG_METRICS_TOKEN?: string;
  CATALOG_USAGE: { idFromName(name: string): unknown; get(id: unknown): UsageStub };
  SEARCH_RATE_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
};

const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const writeUsage = (usage: UsageStub, path: string, body: unknown) =>
  usage.fetch('https://usage.internal/' + path, { method: 'POST', body: JSON.stringify(body) });

function dailyLimit(configured: string | undefined): number {
  const value = Number(configured ?? 800);
  return Number.isSafeInteger(value) && value >= 0 ? value : 800;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405);
    if (pathname === '/books/metrics') {
      if (!env.CATALOG_METRICS_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.CATALOG_METRICS_TOKEN) {
        return json({ error: 'Ruta no disponible.' }, 404);
      }
      const usage = env.CATALOG_USAGE.get(env.CATALOG_USAGE.idFromName('catalog'));
      const response = await usage.fetch('https://usage.internal/metrics');
      return json({ ...await response.json() as object, googleDailyLimit: dailyLimit(env.GOOGLE_DAILY_LIMIT) });
    }
    if (pathname !== '/books/search') return json({ error: 'Ruta no disponible.' }, 404);

    const title = searchParams.get('title')?.trim() ?? '';
    const author = searchParams.get('author')?.trim() ?? '';
    const rawIsbn = searchParams.get('isbn');
    const isbn = rawIsbn ? normalizeIsbn(rawIsbn) : null;
    const work = searchParams.get('work');
    const edition = searchParams.get('edition');
    if (title.length > 180 || author.length > 180 || (rawIsbn !== null && !isbn) || (!title && !author && !isbn) ||
      (work !== null && !/^\/works\/OL\d+W$/.test(work)) ||
      (edition !== null && (!work || !/^\/books\/OL\d+M$/.test(edition)))) {
      return json({ error: 'Indica un título, autor o ISBN válido.' }, 400);
    }
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    if (!(await env.SEARCH_RATE_LIMIT.limit({ key: ip })).success) {
      return json({ error: 'Demasiadas búsquedas. Intenta de nuevo en un momento.' }, 429);
    }

    const query = isbn ? 'isbn:' + isbn
      : [title && 'intitle:' + title, author && 'inauthor:' + author].filter(Boolean).join(' ');
    const key = env.GOOGLE_API_KEY?.trim();
    const usage = env.CATALOG_USAGE.get(env.CATALOG_USAGE.idFromName('catalog'));
    const lookupGoogle = !work && searchParams.get('supplement') !== 'openLibrary';
    const reservation = key && lookupGoogle ? await writeUsage(usage, 'reserve', { limit: dailyLimit(env.GOOGLE_DAILY_LIMIT) })
      .then(async response => await response.json() as { allowed: boolean; day: string }).catch(() => null) : null;
    const attemptedGoogle = Boolean(key && reservation?.allowed);
    const lookupOpen = !isbn || searchParams.get('supplement') !== 'google';
    const openLookup = work ? lookupOpenLibraryResult({
      title, author, workKey: work, editionKey: edition, authorId: null, firstYear: null, coverUrl: null,
    }) : isbn && lookupOpen ? lookupOpenLibraryIsbn(isbn) : Promise.resolve(null);
    const [google, openLibrary] = await Promise.allSettled([
      key && attemptedGoogle ? googleSearch(key, query, !isbn) : Promise.resolve([]),
      isbn || work ? openLookup.then(() => []) : searchOpenLibrary(title, author, env.OPEN_LIBRARY_CONTACT, false),
    ]);
    await writeUsage(usage, 'record', {
      day: reservation?.day,
      google: attemptedGoogle ? google.status === 'fulfilled' : undefined,
      openLibrary: lookupOpen ? openLibrary.status === 'fulfilled' : undefined,
    }).catch(() => {});
    return json({
      googleEnabled: Boolean(key),
      google: google.status === 'fulfilled' && (!key || attemptedGoogle) ? google.value.slice(0, 2) : null,
      openLibrary: openLibrary.status === 'fulfilled' ? openLibrary.value.slice(0, 2) : null,
      openLibraryEdition: isbn || work ? await openLookup.catch(() => null) : null,
    });
  },
};
