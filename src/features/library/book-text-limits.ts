export const MAX_SYNOPSIS_WORDS = 250;
export const MAX_READING_NOTE_WORDS = 500;

export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}

export function validateSynopsis(text: string | null | undefined): void {
  if (text && countWords(text) > MAX_SYNOPSIS_WORDS) {
    throw new Error(`La sinopsis admite hasta ${MAX_SYNOPSIS_WORDS} palabras.`);
  }
}

export function limitWordEdit(previous: string, next: string, limit: number): string {
  return countWords(next) <= Math.max(limit, countWords(previous)) ? next : previous;
}
