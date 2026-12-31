import { ThemedText } from '@/components/themed-text';

export function WordLimitCount({ words, limit, catalog = false }: { words: number; limit: number; catalog?: boolean }) {
  return <ThemedText type="small" themeColor={words > limit && !catalog ? 'error' : 'textMuted'}>
    {catalog && words > limit ? `${words} palabras del catálogo · Límite al editar: ${limit}`
      : `${words} de ${limit} palabras`}
  </ThemedText>;
}
