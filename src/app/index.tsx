import { Link, useFocusEffect, usePathname } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';
import { useAppViewport } from '@/components/app-viewport';

import { LaunchReady } from '@/components/launch-scene';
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

function ParchmentPanel({ children, style, artworkOpacity = 0.7 }: { children: ReactNode; style?: StyleProp<ViewStyle>; artworkOpacity?: number }) {
  return (
    <View style={[styles.parchment, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: artworkOpacity }]}>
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
  const markHomeReady = useContext(LaunchReady);
  const pathname = usePathname();
  const { width, landscape, fontScale, tabContentWidth: availableWidth, compactPortrait, androidPortrait } = useAppViewport();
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
  useFocusEffect(useCallback(() => {
    void loadBooks().finally(markHomeReady);
  }, [loadBooks, markHomeReady]));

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
  const sideBySide = availableWidth / fontScale >= 730 && !compactPortrait;
  const pairedShelf = sideBySide && showWeek && shelf.length > 0 && (!androidPortrait || availableWidth >= 900);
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
  const panelStyle = compactPortrait && styles.phonePanel;
  const parchmentOpacity = compactPortrait ? 0.9 : 0.7;
  const editorialStyle = [styles.editorialText, compactPortrait && styles.phoneEditorial];
  const emptyLibraryPortrait = compactPortrait && !loading && !loadError && books.length === 0;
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
      <View style={styles.heading}>
        <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>
          {emptyLibraryPortrait ? 'Empieza tu colección' : 'Tu próxima lectura'}
        </ThemedText>
        {emptyLibraryPortrait ? (
          <Link href="/library" asChild>
            <Button title="Ir a biblioteca" variant="ghost" size="small" hitSlop={2}
              style={StyleSheet.flatten([styles.compactAction, styles.phoneTextLink])} />
          </Link>
        ) : null}
      </View>
      <ParchmentPanel style={[styles.suggestionPanel, panelStyle]} artworkOpacity={parchmentOpacity}>
        {suggestion ? (
          <View style={[styles.recommendation, compactPortrait && styles.phoneRecommendation]}>
            <BookCover book={suggestion} style={[styles.suggestionCover, { width: compactPortrait ? 82 : suggestionCoverWidth, height: (compactPortrait ? 82 : suggestionCoverWidth) * 1.5 }]} />
            <View style={[styles.readingCopy, styles.suggestionCopy, compactPortrait && { paddingVertical: 4 }]}>
              <ThemedText style={editorialStyle} numberOfLines={2}>{suggestion.title.replace(/\.pdf$/i, '')}</ThemedText>
              {suggestion.author ? <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{suggestion.author}</ThemedText> : null}
              <ThemedText type="small" themeColor="textSecondary">Una lectura pendiente por descubrir</ThemedText>
              <View style={styles.recommendationActions}>
                <Button title="Comenzar a leer" variant="secondary" size="small"
                  onPress={() => read(suggestion)} style={[styles.action, styles.recommendationAction, compactPortrait && styles.phonePillAction, { backgroundColor: paper.homeActionSurface }]} />
                {!compactPortrait && <Image source={leavesArtwork} style={styles.recommendationLeaves} contentFit="contain" accessible={false} />}
              </View>
            </View>
          </View>
        ) : emptyLibraryPortrait ? (
          <View style={styles.phoneOnboarding}>
            <View style={styles.phoneEmptyRow}>
              <View style={[styles.phoneMascotBadge, { backgroundColor: paper.illustrationPlaceholder }]}>
                <Image source={emptySuggestionArtwork} style={styles.phoneMascotImage} contentFit="contain" accessible={false} />
              </View>
              <View style={styles.phoneEmptyCopy}>
                <ThemedText style={editorialStyle}>Tu próxima lectura vivirá aquí</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Al importar un libro nuevo aparecerá listo para abrir en un toque.
                </ThemedText>
              </View>
            </View>
            <View style={[styles.phoneGuideRow, { borderTopColor: paper.divider }]}>
              {[
                { step: '1. Importa', detail: 'Tus PDF' },
                { step: '2. Subraya', detail: 'Citas y notas' },
                { step: '3. Racha', detail: 'Día a día' },
              ].map((item) => (
                <View key={item.step} style={[styles.phoneGuideStep, { backgroundColor: paper.surfaceElevated }]}>
                  <ThemedText type="smallBold" style={{ color: paper.accent }}>{item.step}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.phoneGuideDetail}>{item.detail}</ThemedText>
                </View>
              ))}
            </View>
          </View>
        ) : compactPortrait ? (
          <View style={styles.phoneEmptyStack}>
            <View style={styles.phoneEmptyRow}>
              <View style={[styles.phoneMascotBadge, { backgroundColor: paper.illustrationPlaceholder }]}>
                <Image source={emptySuggestionArtwork} style={styles.phoneMascotImage} contentFit="contain" accessible={false} />
              </View>
              <View style={styles.phoneEmptyCopy}>
                <ThemedText style={editorialStyle}>No tienes libros pendientes</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Cuando importes un libro nuevo, aparecerá aquí.
                </ThemedText>
              </View>
            </View>
            <Button title="Importar PDF" variant="secondary" size="small" loading={importing}
              onPress={() => void importBook()} style={[styles.action, styles.phonePillAction, { backgroundColor: paper.homeActionSurface }]} />
          </View>
        ) : (
          <View style={styles.recommendation}>
            <View style={[styles.readingCopy, styles.suggestionCopy]}>
              <ThemedText style={editorialStyle}>No tienes libros pendientes</ThemedText>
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

  const memorySection = showMemory ? (
    <View style={[styles.section, pairedEditorial && { width: editorialColumnWidth }]}>
      <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>Un recuerdo de lectura</ThemedText>
      {memory && memoryBook ? (
        <ParchmentPanel style={panelStyle} artworkOpacity={parchmentOpacity}>
          <View style={styles.excerpt}>
            {memory.quote ? <ThemedText accessible={false} themeColor="accentLavender" style={styles.quoteMark}>“</ThemedText> : null}
            <ThemedText style={[editorialStyle, styles.excerptText, memory.quote && styles.quotation]} numberOfLines={4}>
              {memory.quote ? memory.excerpt.replace(/\s+/g, ' ').trim() : memory.excerpt}
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {memoryBook.title.replace(/\.pdf$/i, '')}{memory.page ? ` · Página ${memory.page}` : ''}
          </ThemedText>
          <ParchmentFooter>
            {memory.page ? (
              <Button title="Volver a la página" variant="ghost" size="small"
                style={[compactPortrait && styles.phonePillAction, { backgroundColor: paper.homeActionSurface }]}
                onPress={() => read(memoryBook, memory.page ?? undefined)} />
            ) : (
              <Link href={{ pathname: '/book/[id]', params: { id: memoryBook.id, returnTo: pathname } }} asChild>
                <Button title="Ver ficha del libro" variant="ghost" size="small"
                  style={compactPortrait ? styles.phonePillAction : undefined} />
              </Link>
            )}
          </ParchmentFooter>
        </ParchmentPanel>
      ) : compactPortrait ? (
        <ParchmentPanel style={[styles.suggestionPanel, panelStyle]} artworkOpacity={parchmentOpacity}>
          <View style={styles.phoneEmptyRow}>
            <View style={[styles.phoneMascotBadge, { backgroundColor: paper.homeActionSurface }]}>
              <Image source={emptyMemoryArtwork} style={styles.phoneMascotImage} contentFit="contain" accessible={false} />
            </View>
            <View style={styles.phoneEmptyCopy}>
              <ThemedText style={editorialStyle}>Aún sin recuerdos guardados</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Guarda un fragmento o una nota mientras lees y aparecerá aquí.
              </ThemedText>
            </View>
          </View>
        </ParchmentPanel>
      ) : (
        <ParchmentPanel style={styles.suggestionPanel}>
          <View style={styles.recommendation}>
            <View style={[styles.readingCopy, styles.suggestionCopy]}>
              <ThemedText style={editorialStyle}>Aún no has guardado recuerdos</ThemedText>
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
              style={StyleSheet.absoluteFill} accessible={false} />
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
            <Image source={heroMagicLights} contentFit="contain"
              style={[styles.heroMagicLights, wide && styles.heroMagicLightsWide]} accessible={false} />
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
                  <View style={[styles.phoneResumeCard, { backgroundColor: `${night.backgroundSecondary}DE`, borderColor: night.border }]}>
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
                      </View>
                    </View>
                    <Button title="Retomar lectura" size="small" hitSlop={2}
                      onPress={() => read(current)} style={styles.phoneResumeButton} />
                  </View>
                ) : (
                  <View style={[styles.resume, androidPortrait && styles.resumePortrait]}>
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
                )
              ) : !loading && !loadError && books.length === 0 ? (
                compactPortrait ? (
                  <View style={styles.phoneEmptyHeroActions}>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.phoneHeroSubtitle}>
                      Guarda tus libros, notas y fragmentos favoritos
                    </ThemedText>
                    <Button title="Importar primer PDF" loading={importing} onPress={() => void importBook()}
                      style={styles.phonePrimaryAction} />
                  </View>
                ) : (
                  <Button title="Importar PDF" loading={importing} onPress={() => void importBook()} style={styles.action} />
                )
              ) : null}
            </View>
          </View>
        </View>
      </SurfaceScheme.Provider>

      <SurfaceScheme.Provider value="light">
        <View style={[styles.content, compactPortrait && { padding: inset, gap: Spacing.four }]}>
          {loading && !books.length ? <ActivityIndicator color={paper.accent} accessibilityLabel="Cargando libros" /> : null}
          {loadError ? (
            <View style={styles.section}>
              <ThemedText accessibilityRole="alert" themeColor="error">No se pudo actualizar la colección.</ThemedText>
              <Button title="Reintentar" variant="secondary" onPress={() => void loadBooks()} style={styles.action} />
            </View>
          ) : null}
          {openNotice ? <ThemedText accessibilityRole="alert" themeColor="error">{openNotice}</ThemedText> : null}
          {shelf.length || showWeek ? (
            <View style={[styles.shelfRow, pairedShelf && styles.shelfRowWide]}>
              {shelf.length ? (
                <View style={[styles.section, pairedShelf && styles.shelfColumn]}>
                  <View style={styles.heading}>
                    <ThemedText accessibilityRole="header" type="subtitle" style={compactPortrait && styles.phoneHeading}>Libros recientes</ThemedText>
                    <View style={styles.shelfActions}>
                      {!compactPortrait && lastShelfPage > 0 ? (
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
                          style={StyleSheet.flatten([styles.compactAction, compactPortrait && styles.phonePillAction, { backgroundColor: paper.surfaceElevated }])} />
                      </Link>
                    </View>
                  </View>
                  {compactPortrait ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                      {shelf.map((book) => (
                        <Pressable key={book.id} accessibilityRole="button" accessibilityLabel={`Abrir ${book.title}`}
                          onPress={() => read(book)} style={({ pressed }) => [styles.shelfItem, { width: preferredShelfCardWidth }, pressed && styles.pressed]}>
                          <BookCover book={book} />
                          <ThemedText type="smallBold" numberOfLines={2}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
                        </Pressable>
                      ))}
                    </ScrollView>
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
                              onPress={() => read(book)} style={({ pressed }) => [styles.shelfItem, { width: shelfCardWidth }, pressed && styles.pressed]}>
                              <BookCover book={book} />
                              <ThemedText type="smallBold" numberOfLines={2}>{book.title.replace(/\.pdf$/i, '')}</ThemedText>
                            </Pressable>
                          ))}
                        </View>
                      ))}
                    </ScrollView>
                  )}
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
              {emptyLibraryPortrait ? (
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
  heroMagicLights: { position: 'absolute', right: 8, bottom: -8, width: '78%', maxWidth: 480, aspectRatio: 2172 / 370, opacity: 0.7 },
  heroMagicLightsWide: { right: '3%', bottom: -24, width: '64%', maxWidth: 760 },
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
  phoneResumeCard: { width: '100%', borderRadius: Radii.large, borderCurve: 'continuous', borderWidth: 1, padding: Spacing.three, gap: Spacing.three },
  phoneResumeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  phoneEyebrow: { fontSize: 11, lineHeight: 14, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600' },
  currentCoverPhone: { width: 66 },
  phoneProgress: { width: '100%' },
  phoneResumeButton: { width: '100%', borderRadius: Radii.pill },
  phoneHeading: { fontSize: 19, lineHeight: 26 },
  phoneEditorial: { fontSize: 16, lineHeight: 23 },
  phonePanel: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three + Spacing.one },
  phoneTextLink: { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.one },
  phonePillAction: { borderRadius: Radii.pill, paddingHorizontal: Spacing.three + Spacing.one },
  phoneOnboarding: { gap: Spacing.three },
  phoneEmptyStack: { gap: Spacing.three },
  phoneEmptyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  phoneMascotBadge: { width: 52, height: 52, borderRadius: Radii.medium, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  phoneMascotImage: { width: 44, height: 44 },
  phoneEmptyCopy: { flex: 1, minWidth: 0, gap: 2 },
  phoneGuideRow: { flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.two + Spacing.one, borderTopWidth: StyleSheet.hairlineWidth },
  phoneGuideStep: { flex: 1, minWidth: 0, borderRadius: Radii.medium, borderCurve: 'continuous', paddingVertical: Spacing.two, paddingHorizontal: Spacing.one, alignItems: 'center', gap: 2 },
  phoneGuideDetail: { fontSize: 11, lineHeight: 14, textAlign: 'center' },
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
  parchment: { flexGrow: 1, padding: Spacing.four, gap: Spacing.two },
  parchmentFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', gap: Spacing.one },
  leaves: { width: 74, height: 46, marginLeft: 'auto', opacity: 0.58 },
  suggestionPanel: { paddingVertical: 0 },
  phoneRecommendation: { minHeight: 124, gap: 10 },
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
