import { Link, useFocusEffect, usePathname } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { useAppViewport } from '@/components/app-viewport';

import { BookCover } from '@/components/book-cover';
import { HomeReadingWeek } from '@/components/home-reading-week';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton, ProgressBar } from '@/components/ui';
import { SurfaceScheme } from '@/hooks/use-theme';
import { getLibraryBooks } from '@/features/library/document-storage';
import type { Book } from '@/features/library/book-repository';
import { openBook } from '@/features/library/open-book';
import { pickPdf } from '@/features/library/pick-pdf';
import { getLatestAvailableFragment } from '@/features/library/fragment-repository';
import { getLatestAvailableReadingNote } from '@/features/library/reading-note-repository';
import { getReadingActivitySummary, type ReadingActivitySummary } from '@/features/profile/profile-repository';
import { Colors, Layout, Radii, Spacing, Typography } from '@/theme';
import { getLibraryGridLayout } from '@/theme/layout';

const heroArtwork = require('../../assets/images/hyggewick-home-hero.webp');
const heroWave = require('../../assets/images/hyggewick-hero-wave.png');
const heroMagicLights = require('../../assets/images/hero-magic-lights.png');
const parchmentArtwork = require('../../assets/images/hyggewick-pergamino.png');
const leavesArtwork = require('../../assets/images/hyggewick-hojas-lavanda.png');
const emptySuggestionArtwork = require('../../assets/images/hyggewick-looking-empty.png');
const emptyMemoryArtwork = require('../../assets/images/hyggewick-empty-memory.png');
const resumeOffset = Spacing.three + Spacing.one;
const homeMaxWidth = 1160;
const shelfShare = 0.56;

type ReadingMemory = { bookId: string; excerpt: string; page: number | null; quote: boolean };

function ParchmentPanel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.parchment, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.parchmentArtwork]}>
        <Image source={parchmentArtwork} style={StyleSheet.absoluteFill} contentFit="fill" accessible={false} />
      </View>
      {children}
    </View>
  );
}

function ParchmentFooter({ children }: { children: ReactNode }) {
  return (
    <View style={styles.parchmentFooter}>
      {children}
      <Image source={leavesArtwork} style={styles.leaves} contentFit="contain" accessible={false} />
    </View>
  );
}

export default function HomeScreen() {
  const pathname = usePathname();
  const { width, landscape, fontScale, tabContentWidth: availableWidth } = useAppViewport();
  const wide = width >= Layout.tabletBreakpoint || (width >= 600 && landscape);
  const { cellWidth, cellHorizontalPadding } = getLibraryGridLayout(availableWidth);
  const preferredShelfCardWidth = Math.round(Math.max(0, cellWidth - cellHorizontalPadding * 2) * 0.8);
  const [shelfPage, setShelfPage] = useState(0);
  const shelfScroll = useRef<ScrollViewInstance>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openNotice, setOpenNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [readingActivity, setReadingActivity] = useState<ReadingActivitySummary | null>(null);
  const [memory, setMemory] = useState<ReadingMemory | null>(null);
  const [memoryReady, setMemoryReady] = useState(false);
  const refreshId = useRef(0);

  const loadBooks = useCallback(async () => {
    const id = ++refreshId.current;
    setLoading(true);
    try {
      const library = await getLibraryBooks();
      if (id !== refreshId.current) return;
      setBooks(library);
      setLoadError(false);
    } catch {
      if (id === refreshId.current) setLoadError(true);
      return;
    } finally {
      if (id === refreshId.current) setLoading(false);
    }

    const activity = await getReadingActivitySummary().catch(() => null);
    if (id !== refreshId.current) return;
    setReadingActivity(activity);

    // These repositories can initialize tables on first use in an existing library.
    const fragment = await getLatestAvailableFragment().catch(() => undefined);
    const note = await getLatestAvailableReadingNote().catch(() => undefined);
    if (id !== refreshId.current) return;
    setMemoryReady(fragment !== undefined && note !== undefined);
    if (fragment && (!note || fragment.createdAt >= note.updatedAt)) {
      setMemory({ bookId: fragment.bookId, excerpt: fragment.text, page: fragment.page, quote: true });
    } else {
      setMemory(note ? { bookId: note.bookId, excerpt: note.content, page: note.page, quote: false } : null);
    }
  }, []);
  useFocusEffect(useCallback(() => { void loadBooks(); }, [loadBooks]));

  const recent = books.filter((book) => book.status === 'available')
    .sort((a, b) => (b.lastOpenedAt ?? b.dateAdded).localeCompare(a.lastOpenedAt ?? a.dateAdded));
  const current = recent.find((book) => book.readingState === 'reading');
  const shelf = recent.slice(0, width >= Layout.tabletBreakpoint ? 6 : 4);
  const pending = recent.filter((book) => book.readingState === 'pending');
  const suggestion = pending.find((book) => book.isFavorite)
    ?? pending.find((book) => !shelf.includes(book))
    ?? pending[0];
  const memoryBook = memory && recent.find((book) => book.id === memory.bookId);
  const showMemory = Boolean(memoryBook) || (memoryReady && !loadError);
  const showWeek = readingActivity != null && !loadError && books.length > 0;
  const sideBySide = availableWidth / fontScale >= 730;
  const pairedShelf = sideBySide && showWeek && shelf.length > 0;
  const contentWidth = Math.max(0, Math.min(availableWidth, homeMaxWidth) - Spacing.four * 2);
  const shelfWidth = Math.max(1, pairedShelf ? (contentWidth - Spacing.four) * shelfShare : contentWidth);
  const booksPerPage = sideBySide ? 4 : Math.max(1, Math.min(4, Math.floor(
    (shelfWidth + Spacing.three) / Math.max(1, preferredShelfCardWidth + Spacing.three),
  )));
  const shelfCardWidth = Math.max(0, Math.min(preferredShelfCardWidth,
    Math.floor((shelfWidth - Spacing.three * (booksPerPage - 1)) / booksPerPage),
  ));
  const lastShelfPage = Math.max(0, Math.ceil(shelf.length / booksPerPage) - 1);
  const visibleShelfPage = Math.min(shelfPage, lastShelfPage);
  const firstVisibleBook = visibleShelfPage * booksPerPage;
  const shelfPages = Array.from({ length: lastShelfPage + 1 }, (_, page) =>
    shelf.slice(page * booksPerPage, (page + 1) * booksPerPage));
  const showSuggestion = Boolean(suggestion) || (!loading && !loadError);
  const pairedEditorial = landscape && sideBySide && showSuggestion && showMemory;
  const editorialColumnWidth = (contentWidth - Spacing.four) / 2;
  const suggestionPanelWidth = pairedEditorial ? editorialColumnWidth : contentWidth;
  const suggestionCoverWidth = Math.min(shelfCardWidth, Math.max(1, suggestionPanelWidth - Spacing.four * 2 - Spacing.three - 116));
  const paper = Colors.light;
  const night = Colors.dark;

  function scrollToShelfPage(nextPage: number) {
    const page = Math.max(0, Math.min(nextPage, lastShelfPage));
    shelfScroll.current?.scrollTo({ x: page * shelfWidth, animated: true });
    setShelfPage(page);
  }

  function read(book: Book, page?: number) {
    const issue = openBook(book, pathname, page);
    setOpenNotice(issue === 'missing' ? 'No se encontró el PDF en el dispositivo.'
      : issue === 'inaccessible' ? 'No se pudo acceder al PDF.' : null);
  }

  const suggestionSection = showSuggestion ? (
    <View style={[styles.section, pairedEditorial && { width: editorialColumnWidth }]}>
      <ThemedText accessibilityRole="header" type="subtitle">Tu próxima lectura</ThemedText>
      <ParchmentPanel style={styles.suggestionPanel}>
        {suggestion ? <View style={styles.recommendation}>
          <BookCover book={suggestion} style={[styles.suggestionCover, { width: suggestionCoverWidth, height: suggestionCoverWidth * 1.5 }]} />
          <View style={[styles.readingCopy, styles.suggestionCopy]}>
            <ThemedText style={styles.editorialText}>{suggestion.title.replace(/\.pdf$/i, '')}</ThemedText>
            {suggestion.author ? <ThemedText type="small" themeColor="textSecondary">{suggestion.author}</ThemedText> : null}
            <ThemedText type="small" themeColor="textSecondary">Una lectura pendiente por descubrir</ThemedText>
            <View style={styles.recommendationActions}>
              <Button title="Comenzar a leer" variant="secondary" size="small"
                onPress={() => read(suggestion)} style={[styles.action, styles.recommendationAction, { backgroundColor: paper.homeActionSurface }]} />
              <Image source={leavesArtwork} style={styles.recommendationLeaves} contentFit="contain" accessible={false} />
            </View>
          </View>
        </View> : (
          <View style={styles.recommendation}>
            <View style={[styles.readingCopy, styles.suggestionCopy]}>
              <ThemedText style={styles.editorialText}>No tienes libros pendientes</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Cuando importes un libro nuevo, aparecerá aquí.
              </ThemedText>
              <Button title="Importar PDF" variant="ghost" size="small" loading={importing}
                onPress={() => void importBook()} style={[styles.action, styles.recommendationAction, { backgroundColor: paper.homeActionSurface }]} />
            </View>
            <Image source={emptySuggestionArtwork} style={styles.emptyRecommendationArtwork}
              contentFit="contain" accessible={false} />
          </View>
        )}
      </ParchmentPanel>
    </View>
  ) : null;

  async function importBook() {
    setImporting(true);
    setOpenNotice(null);
    try {
      if (await pickPdf()) await loadBooks();
    } catch (error) {
      setOpenNotice(error instanceof Error ? error.message : 'No se pudo importar el PDF.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: paper.background }} contentContainerStyle={styles.scroll}>
      <SurfaceScheme.Provider value="dark">
        <View style={[styles.hero, wide && styles.heroWide, current && (sideBySide ? styles.heroReadingWide : styles.heroReading), { backgroundColor: night.background }]}>
          <View pointerEvents="none" style={[styles.artworkFrame, wide && styles.artworkFrameWide]}>
            <Image source={heroArtwork} contentFit="cover" contentPosition={sideBySide ? { top: '8%', left: '50%' } : 'center'}
              style={StyleSheet.absoluteFill} accessible={false} />
            <LinearGradient colors={[night.background, `${night.background}E6`, `${night.background}${current && !sideBySide ? '80' : '00'}`]}
              locations={[0, 0.16, 0.62]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill} />
            <LinearGradient colors={[`${night.background}00`, `${night.background}80`]} style={styles.artworkBottomFade} />
          </View>
          <View pointerEvents="none" style={[styles.heroWave, wide && styles.heroWaveWide]}>
            <Image source={heroWave} contentFit="fill" tintColor={paper.accentLavender}
              style={[StyleSheet.absoluteFill, styles.heroWaveShadow]} accessible={false} />
            <Image source={heroWave} contentFit="fill" tintColor={night.accentLavender}
              style={[StyleSheet.absoluteFill, styles.heroWaveEdge]} accessible={false} />
            <Image source={heroWave} contentFit="fill" tintColor={paper.background}
              style={StyleSheet.absoluteFill} accessible={false} />
            <Image source={heroMagicLights} contentFit="contain"
              style={[styles.heroMagicLights, wide && styles.heroMagicLightsWide]} accessible={false} />
          </View>
          <View style={styles.heroContent}>
            <View style={[styles.heroCopy, current && !sideBySide && styles.heroCopyCompact]}>
              <ThemedText accessibilityRole="header" type="title" style={sideBySide ? styles.greetingWide : styles.greeting}>Tu rincón de lectura</ThemedText>
              {current ? (
                <View style={styles.resume}>
                  <BookCover book={current} style={[styles.currentCover, sideBySide && styles.currentCoverWide]} />
                  <View style={[styles.readingCopy, styles.currentCopy]}>
                    <ThemedText type="small" themeColor="textSecondary">Continúa leyendo</ThemedText>
                    <ThemedText accessibilityRole="header" style={styles.currentTitle} numberOfLines={2}>
                      {current.title.replace(/\.pdf$/i, '')}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {current.totalPages ? `Página ${current.currentPage} de ${current.totalPages} · ` : ''}
                      {`${Math.round(current.readingProgress * 100)} % leído`}
                    </ThemedText>
                    <ProgressBar value={current.readingProgress} max={1} accessibilityLabel="Progreso de lectura" style={styles.currentProgress} />
                    <Button title="Retomar lectura" size="small" hitSlop={2}
                      onPress={() => read(current)} style={[styles.action, styles.compactAction]} />
                  </View>
                </View>
              ) : !loading && !loadError && books.length === 0 ? (
                <Button title="Importar PDF" loading={importing} onPress={() => void importBook()} style={styles.action} />
              ) : null}
            </View>
          </View>
        </View>
      </SurfaceScheme.Provider>

      <SurfaceScheme.Provider value="light">
        <View style={styles.content}>
          {loading && !books.length ? <ActivityIndicator color={paper.accent} accessibilityLabel="Cargando libros" /> : null}
          {loadError ? (
            <View style={styles.section}>
              <ThemedText accessibilityRole="alert" themeColor="error">No se pudo actualizar la colección.</ThemedText>
              <Button title="Reintentar" variant="secondary" onPress={() => void loadBooks()} style={styles.action} />
            </View>
          ) : null}
          {!loading && !loadError && books.length === 0 ? (
            <View style={[styles.emptyIllustration, { backgroundColor: paper.illustrationPlaceholder }]}>
              <ThemedText type="small" themeColor="accentLavender">Ilustración pendiente · HyggeWick junto a un libro cerrado, con luz cálida y fondo transparente.</ThemedText>
            </View>
          ) : null}
          {openNotice ? <ThemedText accessibilityRole="alert" themeColor="error">{openNotice}</ThemedText> : null}
          {shelf.length || showWeek ? (
            <View style={[styles.shelfRow, pairedShelf && styles.shelfRowWide]}>
              {shelf.length ? (
                <View style={[styles.section, pairedShelf && styles.shelfColumn]}>
                  <View style={styles.heading}>
                    <ThemedText accessibilityRole="header" type="subtitle">Libros recientes</ThemedText>
                    <View style={styles.shelfActions}>
                      {lastShelfPage > 0 ? (
                        <View style={styles.shelfPagination}>
                          <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
                            {firstVisibleBook + 1}–{Math.min(firstVisibleBook + booksPerPage, shelf.length)} de {shelf.length}
                          </ThemedText>
                          <IconButton accessibilityLabel="Libros recientes anteriores" variant="subtle"
                            disabled={visibleShelfPage === 0} onPress={() => scrollToShelfPage(visibleShelfPage - 1)}
                            icon={<SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} size={18} tintColor={paper.text} />} />
                          <IconButton accessibilityLabel="Libros recientes siguientes" variant="subtle"
                            disabled={visibleShelfPage === lastShelfPage} onPress={() => scrollToShelfPage(visibleShelfPage + 1)}
                            icon={<SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} tintColor={paper.text} />} />
                        </View>
                      ) : null}
                      <Link href="/library" asChild>
                        <Button title="Ver biblioteca" variant="ghost" size="small" hitSlop={2}
                          style={StyleSheet.flatten([styles.compactAction, { backgroundColor: paper.surfaceElevated }])} />
                      </Link>
                    </View>
                  </View>
                  <ScrollView ref={shelfScroll} horizontal pagingEnabled snapToInterval={shelfWidth}
                    decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false}
                    scrollEnabled={lastShelfPage > 0}
                    onContentSizeChange={() => shelfScroll.current?.scrollTo({ x: visibleShelfPage * shelfWidth, animated: false })}
                    onMomentumScrollEnd={({ nativeEvent }) => {
                      const page = Math.round(nativeEvent.contentOffset.x / shelfWidth);
                      setShelfPage(Math.max(0, Math.min(page, lastShelfPage)));
                    }}>
                    {shelfPages.map((pageBooks, page) => (
                      <View key={page} style={[styles.shelf, { width: shelfWidth }]}
                        accessibilityElementsHidden={page !== visibleShelfPage}
                        importantForAccessibility={page === visibleShelfPage ? 'auto' : 'no-hide-descendants'}>
                        {pageBooks.map((book) => (
                          <Pressable key={book.id} accessibilityRole="button" accessibilityLabel={`Abrir ${book.title}`}
                            onPress={() => read(book)} style={({ pressed }) => [styles.shelfItem, { width: shelfCardWidth }, pressed && styles.pressed]}>
                            <BookCover book={book} />
                            <ThemedText type="smallBold" numberOfLines={2}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
                          </Pressable>
                        ))}
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
              {showWeek ? (
                <View style={pairedShelf && styles.weekColumn}>
                  <HomeReadingWeek activeDays={readingActivity.activeDays} bestStreak={readingActivity.bestStreak} />
                </View>
              ) : null}
            </View>
          ) : null}
          {!shelf.length && !loading && !loadError && books.length > 0 ? (
            <Link href="/library" asChild>
              <Button title="Ver biblioteca" variant="ghost" size="small" hitSlop={2}
                style={StyleSheet.flatten([styles.action, styles.compactAction, { backgroundColor: paper.surfaceElevated }])} />
            </Link>
          ) : null}
          {showMemory || showSuggestion ? (
            <View style={[styles.editorialRow, pairedEditorial && styles.editorialRowWide]}>
              {showMemory ? (
                <View style={[styles.section, pairedEditorial && { width: editorialColumnWidth }]}>
                  <ThemedText accessibilityRole="header" type="subtitle">Un recuerdo de lectura</ThemedText>
                  {memory && memoryBook ? <ParchmentPanel>
                    <View style={styles.excerpt}>
                      {memory.quote ? <ThemedText accessible={false} themeColor="accentLavender" style={styles.quoteMark}>“</ThemedText> : null}
                      <ThemedText style={[styles.editorialText, styles.excerptText, memory.quote && styles.quotation]} numberOfLines={4}>
                        {memory.quote ? memory.excerpt.replace(/\s+/g, ' ').trim() : memory.excerpt}
                      </ThemedText>
                    </View>
                    <ThemedText type="small" themeColor="textSecondary">
                      {memoryBook.title.replace(/\.pdf$/i, '')}{memory.page ? ` · Página ${memory.page}` : ''}
                    </ThemedText>
                    <ParchmentFooter>
                      {memory.page ? (
                        <Button title="Volver a la página" variant="ghost" size="small" style={{ backgroundColor: paper.homeActionSurface }}
                          onPress={() => read(memoryBook, memory.page ?? undefined)} />
                      ) : (
                        <Link href={{ pathname: '/book/[id]', params: { id: memoryBook.id, returnTo: pathname } }} asChild>
                          <Button title="Ver ficha del libro" variant="ghost" size="small" />
                        </Link>
                      )}
                    </ParchmentFooter>
                  </ParchmentPanel> : (
                    <ParchmentPanel style={styles.suggestionPanel}>
                      <View style={styles.recommendation}>
                        <View style={[styles.readingCopy, styles.suggestionCopy]}>
                          <ThemedText style={styles.editorialText}>Aún no has guardado recuerdos</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            Guarda un fragmento o una nota mientras lees y aparecerá aquí.
                          </ThemedText>
                        </View>
                        <Image source={emptyMemoryArtwork} style={styles.emptyRecommendationArtwork}
                          contentFit="contain" accessible={false} />
                      </View>
                    </ParchmentPanel>
                  )}
                </View>
              ) : null}
              {suggestionSection}
            </View>
          ) : null}
        </View>
      </SurfaceScheme.Provider>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  hero: { minHeight: 184, paddingBottom: Spacing.two, justifyContent: 'center', zIndex: 1 },
  heroWide: { minHeight: 218, paddingBottom: Spacing.three },
  heroReading: { minHeight: 254 + resumeOffset, paddingBottom: Spacing.four },
  heroReadingWide: { minHeight: 304 + resumeOffset, paddingBottom: Spacing.six },
  artworkFrame: {
    position: 'absolute', right: 0, top: 0, bottom: 0, width: '74%',
    borderTopLeftRadius: 84, borderBottomLeftRadius: 84, borderCurve: 'continuous', overflow: 'hidden',
  },
  artworkFrameWide: { width: '64%', borderTopLeftRadius: 104, borderBottomLeftRadius: 104 },
  artworkBottomFade: { position: 'absolute', right: 0, bottom: 0, left: 0, height: '18%' },
  heroWave: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 30 },
  heroWaveWide: { height: 50 },
  heroWaveShadow: { opacity: 0.28, transform: [{ translateX: -5 }, { translateY: -10 }, { scaleX: 1.05 }] },
  heroWaveEdge: { opacity: 0.4, transform: [{ translateX: 4 }, { translateY: -5 }, { scaleX: 1.04 }] },
  heroMagicLights: { position: 'absolute', right: 8, bottom: -8, width: '78%', maxWidth: 480, aspectRatio: 2172 / 370, opacity: 0.7 },
  heroMagicLightsWide: { right: '3%', bottom: -24, width: '64%', maxWidth: 760 },
  heroContent: { width: '100%', maxWidth: homeMaxWidth, alignSelf: 'center', padding: Spacing.four },
  heroCopy: { gap: Spacing.four, width: '57%' },
  heroCopyCompact: { width: '100%' },
  resume: { flexDirection: 'row', gap: Spacing.three, alignItems: 'center', marginTop: resumeOffset, marginLeft: resumeOffset },
  greeting: { ...Typography.title },
  greetingWide: { ...Typography.display },
  content: { width: '100%', maxWidth: homeMaxWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.five },
  section: { gap: Spacing.two, minWidth: 0 },
  shelfRow: { gap: Spacing.four },
  shelfRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  shelfColumn: { flex: shelfShare, minWidth: 0 },
  weekColumn: { flex: 1 - shelfShare, minWidth: 0 },
  emptyIllustration: { borderRadius: Radii.large, padding: Spacing.four },
  editorialRow: { gap: Spacing.four },
  editorialRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  parchment: { flexGrow: 1, padding: Spacing.four, gap: Spacing.two },
  parchmentArtwork: { opacity: 0.7 },
  parchmentFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', gap: Spacing.one },
  leaves: { width: 74, height: 46, marginLeft: 'auto', opacity: 0.58 },
  suggestionPanel: { paddingVertical: 0 },
  recommendation: { flexGrow: 1, minHeight: 164, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  emptyRecommendationArtwork: { width: '40%', maxWidth: 152, aspectRatio: 1, marginVertical: Spacing.two + Spacing.one },
  suggestionCover: { flexShrink: 0, marginVertical: Spacing.three },
  suggestionCopy: { paddingVertical: Spacing.two },
  recommendationActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  recommendationAction: { maxWidth: '100%', flexShrink: 0 },
  recommendationLeaves: { width: 58, height: 38, minWidth: 0, flexShrink: 1, marginLeft: 'auto', opacity: 0.58 },
  editorialText: { ...Typography.literary, ...Typography.bodyLarge },
  excerpt: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  excerptText: { flex: 1, minWidth: 0 },
  quotation: { fontStyle: 'italic' },
  quoteMark: { ...Typography.literary, ...Typography.display },
  currentCover: { width: 88 },
  currentCoverWide: { width: 108 },
  readingCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  currentCopy: { gap: Spacing.one },
  currentTitle: { ...Typography.literary, ...Typography.subtitle },
  currentProgress: { width: '80%', maxWidth: 220 },
  action: { alignSelf: 'flex-start', marginTop: Spacing.one },
  compactAction: { minWidth: 0, minHeight: Layout.minimumTouchTarget - 4, paddingHorizontal: Spacing.two + Spacing.one },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.two },
  shelfActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  shelfPagination: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  shelf: { flexDirection: 'row', gap: Spacing.three },
  shelfItem: { gap: Spacing.one },
  pressed: { opacity: 0.76 },
});
