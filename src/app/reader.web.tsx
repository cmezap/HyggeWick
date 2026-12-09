import { router, useLocalSearchParams } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui';
import { getReaderReturnHref } from '@/features/library/reader-return';
import { Spacing } from '@/theme';

export default function ReaderWebScreen() {
  const { returnTo, bookId } = useLocalSearchParams<{ returnTo?: string | string[]; bookId?: string | string[] }>();
  const origin = Array.isArray(returnTo) ? returnTo[0] : returnTo;
  const id = Array.isArray(bookId) ? bookId[0] : bookId;
  const goBack = () => router.navigate(getReaderReturnHref(origin, id));
  return (
    <ThemedView style={{ flex: 1, padding: Spacing.four, justifyContent: 'center', alignItems: 'center', gap: Spacing.three }}>
      <ThemedText type="subtitle">El lector PDF está disponible en Android</ThemedText>
      <ThemedText themeColor="textSecondary">Esta vista utiliza el motor PDF nativo del Development Build.</ThemedText>
      <Button title="Volver" variant="ghost" onPress={goBack} />
    </ThemedView>
  );
}
