import { LibrarySummary } from '@/features/duel/library-summary';
import { Adventure, AdventureLoading } from '@/features/duel/adventure';
import { ReadingActivityCalendar } from '@/components/reading-activity-calendar';
import { loadProgress, type Progress } from '@/features/duel/repository';
import { useAppViewport } from '@/components/app-viewport';
import { useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ReadingGoalsCard, ReadingGoalsEditor } from '@/components/reading-goals';
import { BookCover } from '@/components/book-cover';
import { ThemedView } from '@/components/themed-view';
import { Button, ProgressBar, Surface } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useReadingRefresh } from '@/hooks/use-reading-refresh';
import { getLibraryBooks } from '@/features/library/document-storage';
import { rememberBook } from '@/features/library/book-detail-cache';
import { formatReadingTime, getAllBooks, summarizeReadingProgress, type Book } from '@/features/library/book-repository';
import { openBook as openLibraryBook } from '@/features/library/open-book';
import { Layout, Radii, Spacing } from '@/theme';

function formatNumber(value: number) {
  return new Intl.NumberFormat('es-CO').format(value);
}

export default function ActivityScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { goals } = useLocalSearchParams<{ goals?: string }>();
  const closeGoals = () => router.setParams({ goals: undefined });
  const pathname = usePathname();
  const { tabContentWidth: width, compactPortrait } = useAppViewport();
  const wide = width >= Layout.tabletBreakpoint;
  const [books, setBooks] = useState<Book[]>([]);
  const [data, setData] = useState<Progress>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadBooks = useCallback(async () => {
    setLoading(true);
    try {
      // Web has no native PDF directory to reconcile before opening the adventure.
      setBooks(await (Platform.OS === 'web' ? getAllBooks() : getLibraryBooks()));
      setData(await loadProgress());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useReadingRefresh(loadBooks);

  const overview = summarizeReadingProgress(books);
  const inProgress = books.filter((book) => book.readingState === 'reading');
  const completed = books.filter((book) => book.readingState === 'finished');
  const openDetails = (book: Book) => {
    rememberBook(book);
    router.push({ pathname: '/book/[id]', params: { id: book.id } } as unknown as Href);
  };

  const continueBook = (book: Book) => {
    openLibraryBook(book, pathname);
  };

  return <ThemedView style={styles.screen}>
    <ScrollView contentContainerStyle={[styles.scrollContent, compactPortrait && { paddingHorizontal: Spacing.three }]} showsVerticalScrollIndicator={false}>
      <View style={styles.content}>
        {loading && !data ? <AdventureLoading wide={wide} /> : error || !data ? <Surface variant="subtle" style={styles.messageCard}>
          <ThemedText themeColor="error" accessibilityRole="alert">No pudimos cargar tu progreso.</ThemedText>
          <Button title="Volver a intentar" size="small" variant="ghost" onPress={() => void loadBooks()} />
        </Surface> : <>
          <Adventure data={data} wide={wide} reload={loadBooks} read={() => {
            const next = inProgress.find(book => book.status === 'available');
            if (next) continueBook(next);
            else router.push('/library' as Href);
          }} />

          <ReadingGoalsCard goals={data.goals} pagesToday={data.activity.pagesToday}
            onEdit={() => router.setParams({ goals: 'edit' })} />
          {goals === 'edit' && <ReadingGoalsEditor goals={data.goals} onClose={closeGoals} onSave={values => {
            setData(current => current && { ...current, goals: { ...current.goals, ...values } });
            closeGoals();
          }} />}
          <ReadingActivityCalendar days={data.days} />
          <LibrarySummary data={data} wide={wide} overview={overview} favorites={books.filter(book => book.isFavorite).length} />

          <Surface variant="elevated" style={[styles.overviewCard, compactPortrait && { padding: Spacing.three }]}>
            <View style={styles.overviewHeading}>
              <View style={styles.overviewCopy}>
                <ThemedText type="smallBold" themeColor="accentSoft">✦  AVANCE DE TU ESTANTE</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">Porcentaje de páginas en libros con total conocido</ThemedText>
              </View>
              <ThemedText style={[styles.overviewPercent, { color: theme.accent }]}>
                {overview.globalProgress == null ? '—' : `${Math.round(overview.globalProgress * 100)}%`}
              </ThemedText>
            </View>
            <ProgressBar value={(overview.globalProgress ?? 0) * 100} max={100}
              accessibilityLabel="Avance global de lectura" size="medium" />
            <View style={styles.pageCountRow}>
              <ThemedText type="small" themeColor="textSecondary">
                {overview.knownTotalPages > 0
                  ? `${formatNumber(overview.pagesRead)} de ${formatNumber(overview.knownTotalPages)} páginas`
                  : 'Aún no hay totales de páginas disponibles'}
                {overview.totalReadingTimeSeconds > 0 ? `  ·  ${formatReadingTime(overview.totalReadingTimeSeconds)} leídos` : ''}
              </ThemedText>
              {overview.booksWithoutPageCount > 0 ? <ThemedText type="small" themeColor="textMuted">
                {overview.booksWithoutPageCount} {overview.booksWithoutPageCount === 1 ? 'libro sin total' : 'libros sin total'}
              </ThemedText> : null}
            </View>
          </Surface>

          {overview.totalBooks === 0 ? <Surface variant="subtle" style={[styles.emptyState, compactPortrait && { minHeight: 260, padding: Spacing.three }]}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceSelected }]}>
              <SymbolView name={{ ios: 'books.vertical', android: 'library_books', web: 'menu_book' }} size={26} tintColor={theme.accentSoft} />
            </View>
            <ThemedText type="subtitle" style={[styles.emptyTitle, compactPortrait && { fontSize: 21, lineHeight: 29 }]}>Tu estante empieza aquí</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.emptyCopy}>Cuando agregues un libro, sus páginas encontrarán un lugar en este rincón.</ThemedText>
            <Button title="Ir a Biblioteca" onPress={() => router.push('/library' as Href)} />
          </Surface> : <FinishedStories books={completed} onDetails={openDetails} />}
        </>}
      </View>
    </ScrollView>
  </ThemedView>;
}

function FinishedStories({ books, onDetails }: { books: Book[]; onDetails: (book: Book) => void }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const columns = width >= 1000 ? 3 : width >= 650 ? 2 : 1;
  const itemWidth = (width - (columns - 1) * Spacing.three) / columns;
  const compact = itemWidth < 300;

  return <View style={styles.collection} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <View style={styles.collectionTitle}>
      <ThemedText type="subtitle" accessibilityRole="header">Historias terminadas</ThemedText>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <ThemedText type="smallBold" themeColor="accent">✦  {books.length}</ThemedText>
    </View>
    {!books.length ? <View style={styles.emptyCollection}>
      <Image source={require('../../assets/images/hyggewick-empty-reading-journal.png')} contentFit="contain"
        style={styles.emptyArt} accessible={false} />
      <ThemedText themeColor="textSecondary" style={styles.detail}>Aquí aparecerá tu primera historia terminada.</ThemedText>
    </View> : <View style={styles.gallery}>
      {books.map(book => {
        const title = book.title.replace(/\.pdf$/i, '');
        const stats = [
          book.totalPages && book.totalPages + ' págs.',
          book.readingTimeSeconds > 0 && formatReadingTime(book.readingTimeSeconds, true),
        ].filter(Boolean).join('  ·  ');
        return <Pressable key={book.id} accessibilityRole="button"
          accessibilityLabel={['Ver ficha de ' + title, book.author, book.rating && book.rating + ' de 5 estrellas', stats].filter(Boolean).join(', ')}
          onPress={() => onDetails(book)}
          style={({ pressed }) => [styles.story, { width: width ? itemWidth : '100%',
            borderColor: pressed ? theme.accent : theme.border, opacity: pressed ? .82 : 1 }]}>
          <LinearGradient colors={[theme.surfaceSelected, theme.backgroundSecondary, theme.navigation]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: .8 }} style={StyleSheet.absoluteFill} />
          <Image source={require('../../assets/images/constellation-corner-stars.png')}
            contentFit="contain" style={styles.stars} accessible={false} />
          <View style={{ width: compact ? 78 : 100 }}>
            <BookCover book={book} style={styles.cover} />
            <Image source={require('../../assets/images/hyggewick-wax-seal-star.png')}
              contentFit="contain" style={styles.seal} accessible={false} />
          </View>
          <View style={styles.detail}>
            <ThemedText type="subtitle" style={styles.storyTitle} numberOfLines={3}>{title}</ThemedText>
            {!!book.author && <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>{book.author}</ThemedText>}
            {!!book.rating && <ThemedText themeColor="accent" style={styles.rating}>
              {'★'.repeat(book.rating)}<ThemedText themeColor="textMuted">{'☆'.repeat(5 - book.rating)}</ThemedText>
            </ThemedText>}
            <View style={[styles.storyFooter, { borderColor: theme.border }]}>
              <ThemedText type="small" themeColor="accent" style={{ flexShrink: 1 }}>{stats || 'Ver ficha'}</ThemedText>
              <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                size={16} tintColor={theme.accent} />
            </View>
          </View>
        </Pressable>;
      })}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, minWidth: 0 },
  scrollContent: { flexGrow: 1, paddingHorizontal: Layout.phoneHorizontalMargin, paddingVertical: Spacing.four },
  content: { width: '100%', maxWidth: 1200, alignSelf: 'center', gap: Spacing.four },
  overviewCard: { gap: Spacing.three, padding: Spacing.four },
  overviewHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two }, overviewCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  overviewPercent: { fontFamily: 'serif', fontSize: 33, lineHeight: 40, fontWeight: '700' },
  pageCountRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.one },
  collection: { gap: Spacing.three },
  collectionTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  rule: { flex: 1, height: 1 },
  emptyCollection: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  emptyArt: { width: 84, height: 84 },
  gallery: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  story: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three,
    overflow: 'hidden', borderRadius: Radii.large, borderWidth: 1, minHeight: 160 },
  stars: { position: 'absolute', top: 0, right: 0, width: 86, height: 52, opacity: .65 },
  cover: { borderRadius: Radii.small },
  seal: { position: 'absolute', right: -10, bottom: -10, width: 40, height: 40 },
  detail: { flex: 1, minWidth: 0, gap: Spacing.one },
  storyTitle: { fontSize: 18, lineHeight: 25 },
  rating: { letterSpacing: 1 },
  storyFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderTopWidth: 1, marginTop: Spacing.two, paddingTop: Spacing.two },
  messageCard: { alignItems: 'flex-start', gap: Spacing.two },
  emptyState: { minHeight: 320, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.three },
  emptyIcon: { width: 60, height: 60, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { textAlign: 'center' }, emptyCopy: { maxWidth: 380, textAlign: 'center', lineHeight: 22 },
});
