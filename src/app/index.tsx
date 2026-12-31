import { Link, usePathname, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { useAppViewport } from '@/components/app-viewport';

import { LaunchReady } from '@/components/launch-scene';
import { BookImportWizard } from '@/components/book-import-wizard';
import { BookCover, BookCoverSkeleton } from '@/components/book-cover';
import { HomeReadingWeek } from '@/components/home-reading-week';
import { ReadingSky } from '@/components/reading-card';
import { ReadingGoalsCard } from '@/components/reading-goals';
import { SkeletonGroup } from '@/components/ui/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Button, IconButton, ProgressBar } from '@/components/ui';
import { SurfaceScheme } from '@/hooks/use-theme';
import { useReadingRefresh } from '@/hooks/use-reading-refresh';
import { getLibraryBooks } from '@/features/library/document-storage';
import type { Book } from '@/features/library/book-repository';
import { getGoalProgress, type GoalProgress } from '@/features/profile/reading-goals';
import { openBook } from '@/features/library/open-book';
import { createId } from '@/features/library/document-storage';
import { pickPdf } from '@/features/library/pick-pdf';
import { getLatestAvailableFragment } from '@/features/library/fragment-repository';
import { getLatestAvailableReadingNote } from '@/features/library/reading-note-repository';
import { getReadingActivitySummary, type ReadingActivitySummary } from '@/features/profile/profile-repository';
import { Colors, Layout, Radii, Spacing, Typography } from '@/theme';
import { getLibraryGridLayout } from '@/theme/layout';

const heroArtwork = require('../../assets/images/hyggewick-home-hero.webp');
const heroWave = require('../../assets/images/hyggewick-hero-wave.png');
const emptySuggestionArtwork = require('../../assets/images/hyggewick-looking-empty.png');
const emptyMemoryArtwork = require('../../assets/images/hyggewick-empty-memory.png');
const resumeOffset = Spacing.three + Spacing.one;
const homeMaxWidth = 1160;
const shelfShare = 0.56;

type ReadingMemory = { bookId: string; excerpt: string; page: number | null; quote: boolean };

function ReadingPanel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <SurfaceScheme.Provider value="dark">
      <View style={[styles.readingPanel, style]}>
        <ReadingSky />
        {children}
      </View>
    </SurfaceScheme.Provider>
  );
}

function EmptyArtwork({ source }: { source: number }) {
  return (
    <View style={styles.artworkColumn}>
      <Image source={source} style={styles.emptyArtwork} contentFit="contain" accessible={false} />
    </View>
  );
}

function ReadingAction({ title, onPress, banner }: {
  title: string;
  onPress: () => void;
  banner?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" hitSlop={6} onPress={onPress}
      style={({ pressed }) => [styles.readingAction, banner && styles.bannerAction, pressed && styles.pressed]}>
      <ThemedText style={[styles.actionText, banner && styles.bannerActionText]}>{title}  ›</ThemedText>
    </Pressable>
  );
}

export default function HomeScreen() {
  const markHomeReady = useContext(LaunchReady);
  const pathname = usePathname();
  const { width, landscape, fontScale, tabContentWidth: availableWidth, compactPortrait, androidPortrait } = useAppViewport();
  const screen = useWindowDimensions();
  const phone = Math.min(screen.width, screen.height) < 600;
  const wide = width >= Layout.tabletBreakpoint || (width >= 600 && landscape);
  const { cellWidth, cellHorizontalPadding } = getLibraryGridLayout(availableWidth);
  const inset = compactPortrait ? Spacing.three : Spacing.four;
  const contentWidth = Math.max(0, Math.min(availableWidth, homeMaxWidth) - inset * 2);
  const preferredShelfCardWidth = compactPortrait
    ? Math.max(88, Math.min(112, Math.floor((contentWidth - Spacing.three * 2) / 3.25)))
    : Math.round(Math.max(0, cellWidth - cellHorizontalPadding * 2) * 0.8);
  const [shelfPage, setShelfPage] = useState(0);
  const shelfScroll = useRef<ScrollViewInstance>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [openNotice, setOpenNotice] = useState<string | null>(null);
  const router = useRouter();
  const [importDraft, setImportDraft] = useState<{ id: string; fileName?: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [goals, setGoals] = useState<GoalProgress | null>(null);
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

    const [activity, progress] = await Promise.all([
      getReadingActivitySummary().catch(() => null),
      getGoalProgress().catch(() => null),
    ]);
    if (id !== refreshId.current) return;
    setReadingActivity(activity);
    setGoals(progress);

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
  useReadingRefresh(useCallback(() => {
    void loadBooks().finally(markHomeReady);
  }, [loadBooks, markHomeReady]));

  const recent = books.filter((book) => book.status === 'available')
    .sort((a, b) => (b.lastOpenedAt ?? b.dateAdded).localeCompare(a.lastOpenedAt ?? a.dateAdded));
  const current = recent.find((book) => book.readingState === 'reading');
  const shelf = recent.slice(0, 8);
  const pending = recent.filter((book) => book.readingState === 'pending');
  const suggestion = pending.find((book) => book.isFavorite)
    ?? pending.find((book) => !shelf.includes(book))
    ?? pending[0];
  const memoryBook = memory && recent.find((book) => book.id === memory.bookId);
  const loadingBooks = loading && !books.length && !loadError;
  const showMemory = Boolean(memoryBook) || (memoryReady && !loadError);
  const showWeek = readingActivity !== null && !loadError;
  const sideBySide = availableWidth / fontScale >= 730 && !compactPortrait;
  const showShelf = loadingBooks || shelf.length > 0;
  const pairedShelf = sideBySide && showWeek && showShelf && (!androidPortrait || availableWidth >= 900);
  const shelfWidth = Math.max(1, pairedShelf ? (contentWidth - Spacing.four) * shelfShare : contentWidth);
  const booksPerPage = sideBySide ? 4 : Math.max(1, Math.min(4, Math.floor(
    (shelfWidth + Spacing.three) / Math.max(1, preferredShelfCardWidth + Spacing.three),
  )));
  const maxCardWidth = androidPortrait && !pairedShelf && !compactPortrait ? 180 : preferredShelfCardWidth;
  const shelfCardWidth = Math.max(0, Math.min(maxCardWidth,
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
  const suggestionCoverWidth = Math.min(shelfCardWidth, Math.max(1, suggestionPanelWidth - inset * 2 - Spacing.three - (compactPortrait ? 144 : 116)));
  const coverWidth = compactPortrait ? 82 : suggestionCoverWidth;
  const suggestionCover = [styles.suggestionCover, { width: coverWidth, height: coverWidth * 1.5 }];
  const panelStyle = compactPortrait && styles.phonePanel;
  const emptyTitleStyle = [styles.emptyTitle, compactPortrait && styles.phoneEmptyTitle];
  const editorialStyle = [styles.editorialText, compactPortrait && styles.phoneEditorial];
  const showCollectionGuide = phone && !loading && !loadError && books.length === 0;
  const paper = Colors.light;
  const night = Colors.dark;

  function scrollToShelfPage(nextPage: number) {
    const page = Math.max(0, Math.min(nextPage, lastShelfPage));
    shelfScroll.current?.scrollTo({ x: page * shelfWidth, animated: true });
    setShelfPage(page);
  }

  const shelfPagination = !loadingBooks && lastShelfPage > 0 ? (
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
  ) : null;

  function read(book: Book, page?: number) {
    const issue = openBook(book, pathname, page);
    setOpenNotice(issue === 'missing' ? 'No se encontró el PDF en el dispositivo.'
      : issue === 'inaccessible' ? 'No se pudo acceder al PDF.' : null);
  }

  const suggestionSection = showSuggestion ? (
    <View style={[styles.section, pairedEditorial && { width: editorialColumnWidth }]}>
      <View style={styles.heading}>
        <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>
          {showCollectionGuide ? 'Empieza tu colección' : 'Tu próxima lectura'}
        </ThemedText>
        {showCollectionGuide ? (
          <Link href="/library" asChild>
            <Button title="Ir a biblioteca" variant="ghost" size="small" hitSlop={2}
              style={StyleSheet.flatten([styles.compactAction, styles.phoneTextLink])} />
          </Link>
        ) : null}
      </View>
      <ReadingPanel style={[styles.suggestionPanel, suggestion ? panelStyle : compactPortrait && styles.emptyPhonePanel]}>
        {suggestion ? (
          <View style={[styles.recommendation, compactPortrait && styles.phoneRecommendation]}>
            <BookCover book={suggestion} style={suggestionCover} />
            <View style={[styles.readingCopy, styles.suggestionCopy, compactPortrait && { paddingVertical: 4 }]}>
              <ThemedText style={editorialStyle} numberOfLines={2}>{suggestion.title.replace(/\.pdf$/i, '')}</ThemedText>
              {suggestion.author ? <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{suggestion.author}</ThemedText> : null}
              <ThemedText type="small" themeColor="textSecondary">Una lectura pendiente por descubrir</ThemedText>
              <ReadingAction title="Comenzar a leer" onPress={() => read(suggestion)} />
            </View>
          </View>
        ) : showCollectionGuide ? (
          <View style={styles.phoneOnboarding}>
            <View style={styles.phoneEmptyRow}>
              <EmptyArtwork source={emptySuggestionArtwork} />
              <View style={styles.emptyCopy}>
                <ThemedText style={emptyTitleStyle}>Tu próxima lectura vivirá aquí</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDescription}>
                  Al importar un libro nuevo aparecerá listo para abrir en un toque.
                </ThemedText>
              </View>
            </View>
            <View style={styles.phoneGuideRow}>
              {[
                { step: '1. Importa', detail: 'Tus PDF' },
                { step: '2. Subraya', detail: 'Citas y notas' },
                { step: '3. Racha', detail: 'Día a día' },
              ].map((item) => (
                <View key={item.step} style={styles.phoneGuideStep}>
                  <ThemedText type="smallBold" style={styles.phoneGuideTitle}>{item.step}</ThemedText>
                  <ThemedText type="small" style={styles.phoneGuideDetail}>{item.detail}</ThemedText>
                </View>
              ))}
            </View>
          </View>
        ) : compactPortrait ? (
          <View style={styles.phoneEmptyRow}>
            <EmptyArtwork source={emptySuggestionArtwork} />
            <View style={styles.emptyCopy}>
              <ThemedText style={emptyTitleStyle}>No tienes libros pendientes</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDescription}>
                Cuando importes un libro nuevo, aparecerá aquí.
              </ThemedText>
              <Button title="Agregar libro" variant="goldPill" size="small" hitSlop={5} loading={importing}
                onPress={addBook} style={styles.action} />
            </View>
          </View>
        ) : (
          <View style={styles.recommendation}>
            <View style={styles.emptyCopy}>
              <ThemedText style={emptyTitleStyle}>No tienes libros pendientes</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDescription}>
                Cuando importes un libro nuevo, aparecerá aquí.
              </ThemedText>
              <Button title="Agregar libro" variant="goldPill" size="small" hitSlop={5} loading={importing}
                onPress={addBook} style={[styles.action, styles.recommendationAction]} />
            </View>
            <EmptyArtwork source={emptySuggestionArtwork} />
          </View>
        )}
      </ReadingPanel>
    </View>
  ) : null;

  const memorySection = showMemory ? (
    <View style={[styles.section, pairedEditorial && { width: editorialColumnWidth }]}>
      <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>Un recuerdo de lectura</ThemedText>
      {memory && memoryBook ? (
        <ReadingPanel style={panelStyle}>
          <View style={styles.excerpt}>
            {memory.quote ? <ThemedText accessible={false} style={styles.quoteMark}>“</ThemedText> : null}
            <ThemedText style={[editorialStyle, styles.excerptText, memory.quote && styles.quotation, memory.quote && phone && styles.phoneQuotation]} numberOfLines={4}>
              {memory.quote ? memory.excerpt.replace(/\s+/g, ' ').trim() + '”' : memory.excerpt}
            </ThemedText>
          </View>
          <View style={[styles.attribution, phone && memory.quote && styles.phoneAttribution]}>
            <ThemedText type="smallBold" style={styles.bookTitle} numberOfLines={2}>
              {memoryBook.title.replace(/\.pdf$/i, '')}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.sourceLine}>
              {[memoryBook.author?.trim(), memory.page && `Página ${memory.page}`].filter(Boolean).join(' · ')}
            </ThemedText>
          </View>
          {memory.page ? (
            <ReadingAction title="Volver a la página" onPress={() => read(memoryBook, memory.page ?? undefined)} />
          ) : (
            <Link href={{ pathname: '/book/[id]', params: { id: memoryBook.id, returnTo: pathname } }}
              style={[styles.readingAction, styles.actionText]}>Ver ficha del libro  ›</Link>
          )}
        </ReadingPanel>
      ) : compactPortrait ? (
        <ReadingPanel style={styles.emptyPhonePanel}>
          <View style={styles.phoneEmptyRow}>
            <EmptyArtwork source={emptyMemoryArtwork} />
            <View style={styles.emptyCopy}>
              <ThemedText style={emptyTitleStyle}>Aún sin recuerdos guardados</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDescription}>
                Guarda un fragmento o una nota mientras lees y aparecerá aquí.
              </ThemedText>
            </View>
          </View>
        </ReadingPanel>
      ) : (
        <ReadingPanel style={styles.suggestionPanel}>
          <View style={styles.recommendation}>
            <View style={styles.emptyCopy}>
              <ThemedText style={emptyTitleStyle}>Aún no has guardado recuerdos</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDescription}>
                Guarda un fragmento o una nota mientras lees y aparecerá aquí.
              </ThemedText>
            </View>
            <EmptyArtwork source={emptyMemoryArtwork} />
          </View>
        </ReadingPanel>
      )}
    </View>
  ) : null;

  function addBook() {
    Alert.alert('Agregar libro', 'Elige cómo añadirlo a tu biblioteca.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Importar PDF', onPress: () => void importBook() },
      { text: 'Agregar sin PDF', onPress: () => setImportDraft({ id: createId() }) },
    ]);
  }

  async function importBook() {
    setImporting(true);
    setOpenNotice(null);
    try {
      const imported = await pickPdf();
      if (!imported) return;
      if (imported.duplicate) router.push({ pathname: '/book/[id]', params: { id: imported.id } });
      else setImportDraft(imported);
    } catch (error) {
      setOpenNotice(error instanceof Error ? error.message : 'No se pudo importar el PDF.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
    <ScrollView
      showsVerticalScrollIndicator={false}
      bounces={false}
      overScrollMode="never"
      style={{ backgroundColor: night.background }}
      contentContainerStyle={[styles.scroll, { backgroundColor: paper.background }]}>
      <SurfaceScheme.Provider value="dark">
        <View style={[
          styles.hero,
          wide && styles.heroWide,
          compactPortrait && (current ? styles.heroReadingPhone : styles.heroPhone),
          !compactPortrait && current && (sideBySide ? styles.heroReadingWide : styles.heroReading),
          { backgroundColor: night.background },
        ]}>
          <View pointerEvents="none" style={[styles.artworkFrame, wide && styles.artworkFrameWide, compactPortrait && styles.artworkFramePhone]}>
            <Image source={heroArtwork} contentFit="cover"
              contentPosition={compactPortrait ? { top: '12%', left: '50%' } : sideBySide ? { top: '8%', left: '50%' } : 'center'}
              style={[StyleSheet.absoluteFill, Platform.OS === 'android' && styles.androidHeroArtwork]} accessible={false} />
            {compactPortrait ? (
              <LinearGradient
                colors={current
                  ? [`${night.background}73`, `${night.background}CC`, `${night.background}F2`]
                  : [`${night.background}66`, `${night.background}00`, `${night.background}BD`, night.background]}
                locations={current ? [0, 0.45, 0.92] : [0, 0.25, 0.64, 0.94]}
                start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill} />
            ) : (
              <>
                <LinearGradient colors={[night.background, `${night.background}E6`, `${night.background}${current && !sideBySide ? '80' : '00'}`]}
                  locations={[0, 0.16, 0.62]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill} />
                <LinearGradient colors={[`${night.background}00`, `${night.background}80`]} style={styles.artworkBottomFade} />
              </>
            )}
          </View>
          <View pointerEvents="none" style={[styles.heroWave, wide && styles.heroWaveWide]}>
            <Image source={heroWave} contentFit="fill" tintColor={paper.accentLavender}
              style={[StyleSheet.absoluteFill, styles.heroWaveShadow]} accessible={false} />
            <Image source={heroWave} contentFit="fill" tintColor={night.accentLavender}
              style={[StyleSheet.absoluteFill, styles.heroWaveEdge]} accessible={false} />
            <Image source={heroWave} contentFit="fill" tintColor={paper.background}
              style={StyleSheet.absoluteFill} accessible={false} />
          </View>
          <View style={[styles.heroContent, compactPortrait && { paddingHorizontal: inset, paddingTop: inset, paddingBottom: Spacing.five }]}>
            <View style={[
              styles.heroCopy,
              compactPortrait && (current ? styles.heroCopyPhoneReading : styles.heroCopyPhoneEmpty),
              !compactPortrait && current && !sideBySide && styles.heroCopyCompact,
            ]}>
              <ThemedText accessibilityRole="header" type="title" style={[
                sideBySide ? styles.greetingWide : styles.greeting,
                compactPortrait && (current ? styles.phoneGreeting : styles.phoneGreetingCentered),
              ]}>Tu rincón de lectura</ThemedText>
              {current ? (
                compactPortrait ? (
                  <View style={styles.phoneResumeRow}>
                    <BookCover book={current} style={styles.currentCoverPhone} />
                    <View style={[styles.readingCopy, styles.currentCopy]}>
                      <ThemedText type="small" style={[styles.phoneEyebrow, { color: night.accentLavender }]}>Continúa leyendo</ThemedText>
                      <ThemedText accessibilityRole="header" style={[styles.currentTitle, styles.phoneHeading]} numberOfLines={2}>
                        {current.title.replace(/\.pdf$/i, '')}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {current.totalPages ? `Página ${current.currentPage} de ${current.totalPages} · ` : ''}
                        {`${Math.round(current.readingProgress * 100)} % leído`}
                      </ThemedText>
                      <ProgressBar value={current.readingProgress} max={1} accessibilityLabel="Progreso de lectura" style={styles.phoneProgress} />
                      <ReadingAction title="Retomar lectura" banner onPress={() => read(current)} />
                    </View>
                  </View>
                ) : (
                  <View style={[styles.resume, androidPortrait && styles.resumePortrait]}>
                    <BookCover book={current} style={[
                      styles.currentCover,
                      sideBySide && styles.currentCoverWide,
                      !phone && width >= 600 && (sideBySide ? styles.currentCoverTabletWide : styles.currentCoverTablet),
                    ]} />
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
                      <ReadingAction title="Retomar lectura" banner onPress={() => read(current)} />
                    </View>
                  </View>
                )
              ) : !loading && !loadError && books.length === 0 ? (
                compactPortrait ? (
                  <View style={styles.phoneEmptyHeroActions}>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.phoneHeroSubtitle}>
                      Guarda tus libros, notas y fragmentos favoritos
                    </ThemedText>
                    <Button title="Agregar libro" loading={importing} onPress={addBook}
                      style={styles.phonePrimaryAction} />
                  </View>
                ) : (
                  <Button title="Agregar libro" variant="goldPill" size="small" hitSlop={5} loading={importing} onPress={addBook} style={styles.action} />
                )
              ) : null}
            </View>
          </View>
        </View>
      </SurfaceScheme.Provider>

      <SurfaceScheme.Provider value="light">
        <View style={[styles.content, compactPortrait && { padding: inset, gap: Spacing.four }]}>
          {loadError ? (
            <View style={styles.section}>
              <ThemedText accessibilityRole="alert" themeColor="error">No se pudo actualizar la colección.</ThemedText>
              <Button title="Reintentar" variant="secondary" onPress={() => void loadBooks()} style={styles.action} />
            </View>
          ) : null}
          {openNotice ? <ThemedText accessibilityRole="alert" themeColor="error">{openNotice}</ThemedText> : null}
          {showShelf || showWeek ? (
            <View style={[styles.shelfRow, pairedShelf && styles.shelfRowWide]}>
              {showShelf ? (
                <View style={[styles.section, pairedShelf && styles.shelfColumn]}>
                  <View style={styles.heading}>
                    <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>Libros recientes</ThemedText>
                    <View style={styles.shelfActions}>
                      {!compactPortrait && shelfPagination}
                      <Link href="/library" asChild>
                        <Button title="Ver biblioteca" variant="goldPill" size="small" hitSlop={5} />
                      </Link>
                    </View>
                  </View>
                  {loadingBooks ? (
                    <SkeletonGroup label="Cargando libros recientes" style={[styles.shelf, { overflow: 'hidden' }]}>
                      {Array.from({ length: booksPerPage }, (_, index) => (
                        <View key={index} style={[styles.shelfItem, { width: compactPortrait ? preferredShelfCardWidth : shelfCardWidth }]}>
                          <BookCoverSkeleton />
                        </View>
                      ))}
                    </SkeletonGroup>
                  ) : (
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
                              onPress={() => read(book)} style={({ pressed }) => [styles.shelfItem, { width: compactPortrait ? preferredShelfCardWidth : shelfCardWidth }, pressed && styles.pressed]}>
                              <BookCover book={book} />
                              <ThemedText type="smallBold" numberOfLines={2}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
                            </Pressable>
                          ))}
                        </View>
                      ))}
                    </ScrollView>
                  )}
                  {compactPortrait && shelfPagination && <View style={styles.phoneShelfPagination}>{shelfPagination}</View>}
                </View>
              ) : null}
              {showWeek ? (
                <View style={[styles.section, pairedShelf && styles.weekColumn]}>
                  <HomeReadingWeek phone={phone} activeDays={readingActivity.activeDays} currentStreak={readingActivity.currentStreak} weeklyMinutes={goals?.weeklyMinutes ?? null} />
                  {goals && <ReadingGoalsCard goals={goals} pagesToday={readingActivity.pagesToday} />}
                </View>
              ) : null}
            </View>
          ) : null}
          {!shelf.length && !loading && !loadError && books.length > 0 ? (
            <Link href="/library" asChild>
              <Button title="Ver biblioteca" variant="goldPill" size="small" hitSlop={5} style={styles.action} />
            </Link>
          ) : null}
          {showMemory || showSuggestion ? (
            <View style={[styles.editorialRow, pairedEditorial && styles.editorialRowWide]}>
              {showCollectionGuide ? (
                <>
                  {suggestionSection}
                  {memorySection}
                </>
              ) : (
                <>
                  {memorySection}
                  {suggestionSection}
                </>
              )}
            </View>
          ) : null}
        </View>
      </SurfaceScheme.Provider>
    </ScrollView>
    {importDraft && <BookImportWizard key={importDraft.id} {...importDraft} onCancel={() => setImportDraft(null)} onDone={() => {
      setImportDraft(null);
      router.push({ pathname: '/book/[id]', params: { id: importDraft.id, imported: 'yes' } });
    }} />}
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  hero: { minHeight: 184, paddingBottom: Spacing.two, justifyContent: 'center', zIndex: 1 },
  heroWide: { minHeight: 218, paddingBottom: Spacing.three },
  heroPhone: { minHeight: 300, justifyContent: 'flex-end', paddingBottom: Spacing.two },
  heroReading: { minHeight: 254 + resumeOffset, paddingBottom: Spacing.four },
  heroReadingPhone: { minHeight: 292, justifyContent: 'flex-end', paddingBottom: Spacing.three },
  heroReadingWide: { minHeight: 304 + resumeOffset, paddingBottom: Spacing.six },
  artworkFrame: {
    position: 'absolute', right: 0, top: 0, bottom: 0, width: '74%',
    borderTopLeftRadius: 84, borderBottomLeftRadius: 84, borderCurve: 'continuous', overflow: 'hidden',
  },
  artworkFrameWide: { width: '64%', borderTopLeftRadius: 104, borderBottomLeftRadius: 104 },
  artworkFramePhone: { left: 0, width: '100%', borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  artworkBottomFade: { position: 'absolute', right: 0, bottom: 0, left: 0, height: '18%' },
  heroWave: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 30 },
  heroWaveWide: { height: 50 },
  heroWaveShadow: { opacity: 0.28, transform: [{ translateX: -5 }, { translateY: -10 }, { scaleX: 1.05 }] },
  heroWaveEdge: { opacity: 0.4, transform: [{ translateX: 4 }, { translateY: -5 }, { scaleX: 1.04 }] },
  heroContent: { width: '100%', maxWidth: homeMaxWidth, alignSelf: 'center', padding: Spacing.four },
  heroCopy: { gap: Spacing.four, width: '57%' },
  heroCopyPhoneEmpty: { width: '100%', alignItems: 'center', gap: Spacing.two, paddingTop: 112 },
  heroCopyPhoneReading: { width: '100%', gap: Spacing.two + Spacing.one, paddingTop: Spacing.one },
  heroCopyCompact: { width: '100%' },
  resumePortrait: { marginLeft: 0, marginTop: Spacing.one },
  resume: { flexDirection: 'row', gap: Spacing.three, alignItems: 'center', marginTop: resumeOffset, marginLeft: resumeOffset },
  phoneGreeting: { fontSize: 23, lineHeight: 30 },
  phoneGreetingCentered: { fontSize: 25, lineHeight: 32, textAlign: 'center' },
  phoneEmptyHeroActions: { width: '100%', alignItems: 'center', gap: Spacing.three },
  phoneHeroSubtitle: { textAlign: 'center', maxWidth: 280 },
  phonePrimaryAction: { alignSelf: 'center', borderRadius: Radii.pill, paddingHorizontal: Spacing.five, minWidth: 210 },
  phoneResumeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  phoneEyebrow: { fontSize: 11, lineHeight: 14, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600' },
  currentCoverPhone: { width: '31%', maxWidth: 116 },
  phoneProgress: { width: '100%' },
  bannerAction: { marginTop: 0, minHeight: 34, justifyContent: 'center' },
  bannerActionText: {
    fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE1A0',
    textShadowColor: '#100820', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  phoneHeading: { fontSize: 19, lineHeight: 26 },
  phoneEditorial: { fontSize: 16, lineHeight: 23 },
  emptyPhonePanel: { paddingHorizontal: 14, paddingVertical: 0 },
  phonePanel: { paddingHorizontal: 14, paddingVertical: 10 },
  phoneTextLink: { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.one },
  phoneOnboarding: { paddingBottom: 10 },
  phoneEmptyRow: { minHeight: 128, flexGrow: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.three },
  emptyCopy: { paddingVertical: 10, flex: 1, minWidth: 0, gap: 6 },
  emptyTitle: { ...Typography.literary, fontSize: Typography.bodyLarge.fontSize * 0.9, lineHeight: 25 },
  phoneEmptyTitle: { fontSize: 14.4, lineHeight: 21 },
  emptyDescription: { fontSize: Typography.label.fontSize * 0.9, lineHeight: 18 },
  phoneGuideRow: { borderTopColor: '#C7A7ED55', flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.two + Spacing.one, borderTopWidth: StyleSheet.hairlineWidth },
  phoneGuideStep: { backgroundColor: '#B98BF21A', flex: 1, minWidth: 0, borderRadius: Radii.medium, borderCurve: 'continuous', paddingVertical: Spacing.two, paddingHorizontal: Spacing.one, alignItems: 'center', gap: 2 },
  phoneGuideTitle: { color: '#FFE2A2', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  phoneGuideDetail: { color: '#E1D1F5', fontSize: 12, lineHeight: 16, textAlign: 'center' },
  greeting: { ...Typography.title },
  greetingWide: { ...Typography.display },
  content: { width: '100%', maxWidth: homeMaxWidth, alignSelf: 'center', padding: Spacing.four, gap: Spacing.five },
  section: { gap: Spacing.two, minWidth: 0 },
  shelfRow: { gap: Spacing.four },
  shelfRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  shelfColumn: { flex: shelfShare, minWidth: 0 },
  weekColumn: { flex: 1 - shelfShare, minWidth: 0 },
  editorialRow: { gap: Spacing.four },
  editorialRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  readingPanel: { flexGrow: 1, padding: Spacing.four, gap: Spacing.two, borderRadius: Radii.large, overflow: 'hidden' },
  readingAction: { alignSelf: 'flex-start', paddingVertical: 6, marginTop: 'auto' },
  actionText: { fontSize: 13, lineHeight: 18, color: '#D6BFEF' },
  attribution: { alignItems: 'flex-end', paddingLeft: 24 },
  bookTitle: { textAlign: 'right', color: '#F3D79A' },
  sourceLine: { textAlign: 'right', fontSize: 12, lineHeight: 17 },
  androidHeroArtwork: { transform: [{ translateY: -16 }] },
  suggestionPanel: { paddingVertical: 0 },
  phoneRecommendation: { minHeight: 124, gap: 10 },
  recommendation: { flexGrow: 1, minHeight: 164, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  artworkColumn: { width: '39%', alignSelf: 'stretch' },
  emptyArtwork: { position: 'absolute', top: '10%', height: '80%', width: '100%' },
  suggestionCover: { flexShrink: 0, marginVertical: Spacing.three },
  suggestionCopy: { paddingVertical: Spacing.two },
  recommendationAction: { maxWidth: '100%', flexShrink: 0 },
  editorialText: { ...Typography.literary, ...Typography.bodyLarge },
  excerpt: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  excerptText: { flex: 1, minWidth: 0 },
  quotation: { fontStyle: 'italic', fontSize: 19, lineHeight: 28, color: '#FFFFFF' },
  phoneQuotation: { fontSize: 16, lineHeight: 24 },
  phoneAttribution: { marginTop: 8 },
  quoteMark: {
    ...Typography.literary, fontSize: 44, lineHeight: 50, height: 36, transform: [{ translateY: -4 }], color: '#FFD477',
    textShadowColor: '#FFB443ED', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10,
  },
  currentCover: { width: 88 },
  currentCoverWide: { width: 108 },
  currentCoverTablet: { width: 106 },
  currentCoverTabletWide: { width: 130 },
  readingCopy: { flex: 1, minWidth: 0, gap: Spacing.one },
  currentCopy: { gap: Spacing.one },
  currentTitle: { ...Typography.literary, ...Typography.subtitle },
  currentProgress: { width: '80%', maxWidth: 220 },
  action: { alignSelf: 'flex-start', marginTop: Spacing.one },
  compactAction: { minWidth: 0, minHeight: Layout.minimumTouchTarget - 4, paddingHorizontal: Spacing.two + Spacing.one },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.two },
  shelfActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  phoneShelfPagination: { alignSelf: 'center' },
  shelfPagination: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  shelf: { flexDirection: 'row', gap: Spacing.three },
  shelfItem: { gap: Spacing.one },
  pressed: { opacity: 0.76 },
});
