import type { CatalogResult } from '../src/features/library/book-catalog';
import { isGoogleCover } from '../src/features/library/catalog-cover';
import { catalogPageCount, normalizeIsbn, type OpenLibraryMetadata } from '../src/features/library/open-library';

type GoogleVolume = { id: string; volumeInfo?: {
  title?: string; authors?: string[]; description?: string; publisher?: string; publishedDate?: string;
  categories?: string[]; language?: string; industryIdentifiers?: { identifier: string }[];
  imageLinks?: { thumbnail?: string; smallThumbnail?: string }; pageCount?: number;
} };

export async function googleSearch(key: string, query: string, spanish = false): Promise<CatalogResult[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch('https://www.googleapis.com/books/v1/volumes?q=' +
      encodeURIComponent(query) + '&maxResults=2&printType=books' + (spanish ? '&langRestrict=es' : ''), { signal: controller.signal, headers: { 'X-Goog-Api-Key': key } });
    if (!response.ok) throw new Error('Google Books no está disponible.');
    const result: { items?: GoogleVolume[] } = await response.json();
    return (result.items ?? []).flatMap(({ id, volumeInfo: info }) => {
      if (!id || !info?.title?.trim()) return [];
      const url = (info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? '').replace(/^http:/, 'https:');
      const google: OpenLibraryMetadata = {
        title: info.title, author: info.authors?.join(', ') ?? '',
        description: info.description?.replace(/<[^>]*>/g, ' ').trim() ?? '',
        genre: info.categories?.join(', ') ?? '', language: info.language === 'es' ? 'Español' : info.language ?? '',
        publisher: info.publisher ?? '', publicationDate: info.publishedDate ?? '',
        isbn: info.industryIdentifiers?.map(({ identifier }) => normalizeIsbn(identifier)).find(Boolean) ?? null,
        authorId: null, workKey: null, coverUrl: isGoogleCover(url) ? url : null,
        pageCount: catalogPageCount(info.pageCount),
      };
      return [{ workKey: 'google:' + id, editionKey: null, title: google.title, author: google.author,
        authorId: null, firstYear: Number(google.publicationDate.match(/^\d{4}/)?.[0]) || null, coverUrl: google.coverUrl, google }];
    });
  } finally {
    clearTimeout(timeout);
  }
}
