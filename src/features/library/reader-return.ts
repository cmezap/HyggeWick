import type { Href } from 'expo-router';

export function getReaderReturnHref(origin: string | undefined, bookId: string | undefined): Href {
  if (origin === '/activity') return '/activity';
  if (bookId && (origin === '/' || /^\/book\/[^/?#]+$/.test(origin ?? ''))) {
    return { pathname: '/book/[id]', params: { id: bookId } };
  }
  return '/library';
}
