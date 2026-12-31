export function isGoogleCover(url: string): boolean {
  return /^https:\/\/(?:books\.google\.com|books\.googleusercontent\.com)\/books\/content\?[^\s#]+$/.test(url);
}
