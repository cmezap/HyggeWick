import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { Button } from '@/components/ui';
import { lookupAuthorWorks, type AuthorWork } from '@/features/library/open-library';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Radii, Spacing, Typography } from '@/theme';

export function RelatedAuthorBooks({ author, authorId, title, workKey, language }: {
  author: string; authorId: string | null; title: string; workKey: string | null; language: string | null;
}) {
  const theme = useTheme();
  const [works, setWorks] = useState<AuthorWork[] | null>(null);
  const [error, setError] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setWorks(null);
    setError(false);
    void lookupAuthorWorks(author, authorId, title, workKey, language).then(
      (items) => { if (active) setWorks(items); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [author, authorId, title, workKey, language, attempt]);

  return <View style={styles.section}>
    <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Más del mismo autor</ThemedText>
    {error ? <>
      <ThemedText type="small" themeColor="textMuted">No se pudieron cargar las sugerencias de Open Library.</ThemedText>
      <Button title="Reintentar" variant="secondary" size="small" onPress={() => setAttempt((value) => value + 1)} style={styles.retry} />
    </> : !works ? <SkeletonGroup label="Buscando obras del mismo autor" style={styles.grid}>
      {[0, 1, 2].map(index => <View key={index} style={[styles.card, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
        <Skeleton style={styles.cover} />
      </View>)}
    </SkeletonGroup>
      : works.length ? <>
        <View style={styles.grid}>
          {works.map((work) => <Pressable key={work.key} accessibilityRole="link"
            accessibilityLabel={`Ver ${work.title} en Open Library`}
            onPress={() => { setLinkError(false); void Linking.openURL(work.url).catch(() => setLinkError(true)); }}
            style={[styles.card, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
            <View style={[styles.cover, { backgroundColor: theme.surface }]}>
              <SymbolView name={{ ios: 'book', android: 'menu_book', web: 'menu_book' }}
                size={18} tintColor={theme.accentSoft} accessible={false} />
              {work.coverUrl ? <Image source={work.coverUrl} contentFit="cover" accessible={false} style={StyleSheet.absoluteFill} /> : null}
            </View>
            <ThemedText type="smallBold" style={styles.title} numberOfLines={3}>{work.title}</ThemedText>
            <SymbolView name={{ ios: 'arrow.up.right', android: 'open_in_new', web: 'open_in_new' }}
              size={15} tintColor={theme.accentSoft} accessible={false} />
          </Pressable>)}
        </View>
        <ThemedText type="small" themeColor="textMuted">Open Library</ThemedText>
        {linkError ? <ThemedText type="small" themeColor="error" accessibilityRole="alert">No se pudo abrir el enlace.</ThemedText> : null}
      </> : <ThemedText type="small" themeColor="textMuted">Open Library no encontró otras ediciones de este autor en {language?.trim() || 'español'}.</ThemedText>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  card: { flexBasis: 220, flexGrow: 1, flexDirection: 'row', alignItems: 'center', minHeight: 76, gap: Spacing.two,
    padding: Spacing.two, borderWidth: Borders.subtle, borderRadius: Radii.medium },
  cover: { width: 36, height: 54, justifyContent: 'center', alignItems: 'center', borderRadius: Radii.small, overflow: 'hidden' },
  title: { flex: 1, minWidth: 0 },
  retry: { alignSelf: 'flex-start' },
});
