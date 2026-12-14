import { useAppViewport } from '@/components/app-viewport';
import { pickPdf } from '@/features/library/pick-pdf';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, FlatList, Pressable, StyleSheet, TextInput, View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { BookCategoryIcon, BookCategorySheet } from '@/components/book-category-sheet';
import { BookCover } from '@/components/book-cover';
import { LibraryShelfRow } from '@/components/library-shelf';
import { ReadingStateIcon, readingStateOptions } from '@/components/reading-state-icon';
import { ShelfMenu, type ShelfMenuAction, type ShelfMenuPlacement } from '@/components/shelf-menu';
import { ShelfDecorationSheet } from '@/components/shelf-decoration-sheet';
import { ShelfSeriesSheet } from '@/components/shelf-series-sheet';
import { ThemedView } from '@/components/themed-view';
import { Button, IconButton, Surface } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Colors, Layout, Radii, Spacing, Typography } from '@/theme';
import { getLibraryGridLayout, LibraryContentPadding as CONTENT_PADDING } from '@/theme/layout';
import { DocumentStorageError, getLibraryBooks, removeImportedDocument, type ImportedDocument } from '@/features/library/document-storage';
import {
  DEFAULT_LIBRARY_VIEW_PREFERENCES, formatReadingTime, getBookCategories, getLibraryShelfDecorations, getLibraryShelfLayouts,
  getLibraryShelfOrders, getLibraryViewPreferences, saveLibraryShelfLayout, saveLibraryViewPreferences, setBookFavorite, setBookReadingState,
  type Book, type BookCategory, type LibraryViewPreferences, type ReadingState,
} from '@/features/library/book-repository';
import {
  getLibraryShelves, type CabinetDecorationId, type ShelfDecorationId, type ShelfDecorations, type ShelfKey, type ShelfOrders,
} from '@/features/library/library-shelves';
import {
  addShelfDecorations, addShelfSection, deleteShelfSection, getCurrentShelfLayout, getPlacedDecorations, groupShelfSeries,
  moveShelfNode, removeShelfDecoration, shelfSeriesCoverIndex, type ShelfLayout, type ShelfSectionKey,
} from '@/features/library/shelf-layout';
import { seriesKey } from '@/features/library/shelf-series';

type SortMode = 'recent' | 'title-asc' | 'title-desc' | 'opened';
type FilterMode = 'all' | 'favorites';
type CategoryPicker = { book: Book | null };
type ShelfLayouts = Partial<Record<ShelfKey, ShelfLayout>>;
type ShelfData = { categories: BookCategory[]; decorations: ShelfDecorations; orders: ShelfOrders; layouts: ShelfLayouts };
type ShelfSeriesPicker = { key: ShelfKey; section?: ShelfSectionKey; name: string; selectedIds: string[] };
type ShelfMenuTarget = { key: ShelfKey; placement: ShelfMenuPlacement } & (
  | { kind: 'edit' | 'sections' }
  | { kind: 'book'; book: Book }
  | { kind: 'decoration'; id: ShelfDecorationId }
);

const viewModes = [
  { mode: 'grid', label: 'Cuadrícula', icon: { ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' } },
  { mode: 'shelves', label: 'Estantes', icon: { ios: 'books.vertical', android: 'shelves', web: 'shelves' } },
] as const;

const shelfGroupingOptions = [
  { value: 'category', label: 'Categoría' },
  { value: 'reading-state', label: 'Estado de lectura' },
] as const;

const HERO_IMAGE = require('../../assets/images/Hero_Biblioteca.png');
const CLOUD_OVERLAY = require('../../assets/images/library-clouds.png');
const viewSaveError = 'No se pudo guardar la vista de la biblioteca. Inténtalo de nuevo.';
const stateMenuWidth = 168;
const stateMenuHeight = Layout.standardTouchTarget * readingStateOptions.length + Spacing.two * 2 + Borders.subtle * 2;
type ViewInstance = ComponentRef<typeof View>;

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = bytes / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(size)} ${units[unit]}`;
}

function friendlyError(error: unknown) {
  if (error instanceof DocumentStorageError) return error.message;
  return 'No se pudo completar la acción. Inténtalo de nuevo.';
}

function ReadingStateTrigger({ book, open, width }: { book: Book; open: (book: Book, anchor: ViewInstance) => void; width: number }) {
  const theme = useTheme();
  const anchor = useRef<ViewInstance>(null);
  const show = () => { if (anchor.current) open(book, anchor.current); };
  const label = readingStateOptions.find(({ state }) => state === book.readingState)?.label;
  return <View ref={anchor} collapsable={false}>
    <IconButton variant="subtle" style={[styles.compactIcon, { width }]} accessibilityLabel={`${book.title} · Estado: ${label}`}
      accessibilityHint="Abre el menú para cambiar el estado de lectura"
      onLongPress={show} onPress={show}
      icon={<ReadingStateIcon state={book.readingState} color={theme.textMuted} size={18} />} />
  </View>;
}

export default function LibraryScreen() {
  const theme = useTheme();
  const router = useRouter();

  const { tabContentWidth: effectiveWidth } = useAppViewport();

  const isWide = effectiveWidth >= 600;
  const { columns, cellWidth, cellHorizontalPadding, gridHorizontalMargin } = getLibraryGridLayout(effectiveWidth);
  const coverInset = gridHorizontalMargin + cellHorizontalPadding;
  const coverSpan = Math.max(0, columns * cellWidth - 2 * cellHorizontalPadding);
  const actionWidth = Math.max(20, Math.min(36, Math.floor((cellWidth - 2 * cellHorizontalPadding - 4) / 3)));
  const actionStyle = [styles.compactIcon, { width: actionWidth }];

  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortMode>('recent');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [viewPreferences, setViewPreferences] = useState<LibraryViewPreferences | null>(null);
  const { viewMode, shelfGrouping, cabinetDecorations } = viewPreferences ?? DEFAULT_LIBRARY_VIEW_PREFERENCES;
  const [shelfData, setShelfData] = useState<ShelfData | null>(null);
  const [shelfError, setShelfError] = useState(false);
  const [shelfLoadAttempt, setShelfLoadAttempt] = useState(0);
  const [shelfDrafts, setShelfDrafts] = useState<ShelfLayouts>({});
  const [shelfMenu, setShelfMenu] = useState<ShelfMenuTarget | null>(null);
  const [decorationPicker, setDecorationPicker] = useState(false);
  const [savingCabinet, setSavingCabinet] = useState(false);
  const [seriesPicker, setSeriesPicker] = useState<ShelfSeriesPicker | null>(null);
  const [savingShelves, setSavingShelves] = useState<ReadonlySet<ShelfKey>>(() => new Set());
  const [categoryFilter, setCategoryFilter] = useState<BookCategory | null>(null);
  const [categoryPicker, setCategoryPicker] = useState<CategoryPicker | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{ book: Book; expiresAt: number } | null>(null);
  const [undoSeconds, setUndoSeconds] = useState(5);
  const [stateMenu, setStateMenu] = useState<{ book: Book; left: number; top: number; width: number } | null>(null);
  const libraryFrame = useRef<ViewInstance>(null);
  const writingState = useRef(false);
  const shelfWrites = useRef(new Set<ShelfKey>());

  function openStateMenu(book: Book, anchor: ViewInstance) {
    if (writingState.current) return;
    libraryFrame.current?.measureInWindow((frameX, frameY, frameWidth, frameHeight) => {
      anchor.measureInWindow((x, y, width, height) => {
        if (frameWidth <= Spacing.one * 2 || frameHeight <= 0 || width <= 0) return;
        const gap = Spacing.one;
        const menuWidth = Math.min(stateMenuWidth, frameWidth - gap * 2);
        const above = y - frameY - stateMenuHeight - gap;
        const below = y - frameY + height + gap;
        setStateMenu({ book, width: menuWidth,
          left: Math.max(gap, Math.min(x - frameX + (width - menuWidth) / 2, frameWidth - menuWidth - gap)),
          top: Math.max(gap, Math.min(above >= gap ? above : below, frameHeight - stateMenuHeight - gap)),
        });
      });
    });
  }

  const menuOpen = stateMenu !== null || shelfMenu !== null;
  useFocusEffect(useCallback(() => {
    if (!menuOpen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setStateMenu(null);
      setShelfMenu(null);
      return true;
    });
    return () => back.remove();
  }, [menuOpen]));

  async function changeLibraryReadingState(book: Book, state: ReadingState) {
    setStateMenu(null);
    if (book.readingState === state || writingState.current) return;
    writingState.current = true;
    try {
      await setBookReadingState(book.id, state);
      setBooks((current) => current.map((entry) => entry.id === book.id ? { ...entry, readingState: state } : entry));
    } catch {
      Alert.alert('No se pudo cambiar el estado', 'Inténtalo de nuevo.');
    } finally {
      writingState.current = false;
    }
  }

  const loadBooks = useCallback(async () => {
    setLoading(true);
    try { setBooks(await getLibraryBooks()); setErrorMessage(null); }
    catch { setErrorMessage('No se pudo cargar la biblioteca. Vuelve a intentarlo.'); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void loadBooks(); }, [loadBooks]));

  useEffect(() => {
    let active = true;
    void getLibraryViewPreferences().then(
      (preferences) => { if (active) setViewPreferences(preferences); },
      () => {
        if (active) {
          setViewPreferences(DEFAULT_LIBRARY_VIEW_PREFERENCES);
          setErrorMessage('No se pudo restaurar la vista de la biblioteca.');
        }
      },
    );
    return () => { active = false; };
  }, []);

  function changeViewPreferences(changes: Partial<LibraryViewPreferences>) {
    setViewPreferences((current) => ({ ...(current ?? DEFAULT_LIBRARY_VIEW_PREFERENCES), ...changes }));
    void saveLibraryViewPreferences(changes).then(
      () => setErrorMessage((current) => current === viewSaveError ? null : current),
      () => setErrorMessage(viewSaveError),
    );
  }

  async function toggleCabinetDecoration(id: CabinetDecorationId) {
    if (savingCabinet) return;
    const next = cabinetDecorations.includes(id) ? cabinetDecorations.filter((decoration) => decoration !== id) : [...cabinetDecorations, id];
    setSavingCabinet(true);
    try {
      await saveLibraryViewPreferences({ cabinetDecorations: next });
      setViewPreferences((current) => ({ ...(current ?? DEFAULT_LIBRARY_VIEW_PREFERENCES), cabinetDecorations: next }));
    } catch {
      Alert.alert('No se pudo guardar la decoración', 'Inténtalo de nuevo.');
    } finally {
      setSavingCabinet(false);
    }
  }

  useFocusEffect(useCallback(() => {
    if (viewMode !== 'shelves') return;
    let active = true;
    setShelfData(null);
    setShelfError(false);
    void Promise.all([getBookCategories(), getLibraryShelfDecorations(), getLibraryShelfOrders(), getLibraryShelfLayouts()]).then(
      ([categories, decorations, orders, layouts]) => { if (active) setShelfData({ categories, decorations, orders, layouts }); },
      () => { if (active) setShelfError(true); },
    );
    return () => { active = false; };
  }, [viewMode, shelfLoadAttempt]));

  const finishRemoval = useCallback(async (book: Book) => {
    const document: ImportedDocument = { id: book.id, originalName: book.originalFileName,
      internalFileName: book.filePath.split('/').pop() ?? '', sizeBytes: book.fileSize, importedAt: book.dateAdded };
    try { await removeImportedDocument(document); setErrorMessage(null); }
    catch (error) {
      setBooks((current) => current.some((entry) => entry.id === book.id) ? current : [...current, book]);
      setErrorMessage(friendlyError(error));
    }
  }, []);

  useEffect(() => {
    if (!pendingRemoval) return;
    const { book, expiresAt } = pendingRemoval;
    const updateCountdown = () => setUndoSeconds(Math.max(0, (expiresAt - Date.now()) / 1000));
    updateCountdown();
    const interval = setInterval(updateCountdown, 100);
    const timeout = setTimeout(() => {
      setPendingRemoval((current) => current?.book.id === book.id ? null : current);
      void finishRemoval(book);
    }, Math.max(0, expiresAt - Date.now()));
    return () => { clearInterval(interval); clearTimeout(timeout); };
  }, [pendingRemoval, finishRemoval]);

  const sortedBooks = useMemo(() => {
    return [...books].sort((a, b) => {
      if (sort === 'title-asc') return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
      if (sort === 'title-desc') return b.title.localeCompare(a.title, 'es', { sensitivity: 'base' });
      if (sort === 'opened') return (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || b.dateAdded.localeCompare(a.dateAdded);
      return b.dateAdded.localeCompare(a.dateAdded);
    });
  }, [books, sort]);

  const visibleBooks = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return sortedBooks.filter((book) => (filter === 'all' || book.isFavorite) &&
      (!categoryFilter || book.categoryId === categoryFilter.id) &&
      (!needle || `${book.title} ${book.originalFileName} ${book.author ?? ''}`.toLocaleLowerCase().includes(needle)));
  }, [categoryFilter, filter, query, sortedBooks]);

  const filteredShelves = useMemo(
    () => shelfData ? getLibraryShelves(visibleBooks, shelfData.categories, shelfGrouping) : [],
    [visibleBooks, shelfData, shelfGrouping],
  );
  const allShelves = useMemo(() => shelfData ? getLibraryShelves(sortedBooks, shelfData.categories, shelfGrouping) : [],
    [shelfData, shelfGrouping, sortedBooks]);
  const allShelvesByKey = useMemo(() => new Map(allShelves.map((shelf) => [shelf.key, shelf])), [allShelves]);
  const shelves = useMemo(() => {
    const filtered = new Map(filteredShelves.map((shelf) => [shelf.key, shelf]));
    return allShelves.flatMap((shelf) => shelfDrafts[shelf.key] ? [shelf] : filtered.has(shelf.key) ? [filtered.get(shelf.key)!] : []);
  }, [allShelves, filteredShelves, shelfDrafts]);

  function layoutForShelf(key: ShelfKey): ShelfLayout {
    return getCurrentShelfLayout(shelfData?.layouts[key], allShelvesByKey.get(key)?.books ?? [], shelfData?.decorations[key], shelfData?.orders[key]);
  }

  function editShelf(key: ShelfKey, update: (draft: ShelfLayout) => ShelfLayout) {
    if (shelfWrites.current.has(key)) return;
    setShelfDrafts((current) => ({ ...current, [key]: update(current[key] ?? layoutForShelf(key)) }));
  }

  function clearShelfDraft(key: ShelfKey) {
    setShelfDrafts((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function persistShelfLayout(key: ShelfKey, layout: ShelfLayout, complete: () => void) {
    if (shelfWrites.current.has(key)) return;
    shelfWrites.current.add(key);
    setSavingShelves(new Set(shelfWrites.current));
    try {
      await saveLibraryShelfLayout(key, layout);
      setShelfData((current) => current && { ...current, layouts: { ...current.layouts, [key]: layout } });
      complete();
    } catch {
      Alert.alert('No se pudo guardar el estante', 'Inténtalo de nuevo.');
    } finally {
      shelfWrites.current.delete(key);
      setSavingShelves(new Set(shelfWrites.current));
    }
  }

  function placeShelfDecorations(key: ShelfKey, ids: readonly ShelfDecorationId[]) {
    const shelf = allShelvesByKey.get(key);
    if (!shelf || shelfWrites.current.has(key)) return;
    if (shelfDrafts[key]) {
      editShelf(key, (draft) => addShelfDecorations(draft, ids));
      setDecorationPicker(false);
      return;
    }
    const layout = layoutForShelf(key);
    const next = addShelfDecorations(layout, ids);
    if (next === layout) return;
    void persistShelfLayout(key, next, () => {
      setDecorationPicker(false);
      setNotice(`Adornos añadidos en ${shelf.name}.`);
    });
  }

  const closeCategoryPicker = () => {
    setCategoryPicker((current) => current === categoryPicker ? null : current);
  };

  const chooseCategory = (category: BookCategory | null) => {
    if (!categoryPicker) return;
    if (category) {
      setShelfData((current) => current && !current.categories.some(({ id }) => id === category.id)
        ? { ...current, categories: [...current.categories, category] }
        : current);
    }
    const { book } = categoryPicker;
    if (book) {
      setBooks((current) => current.map((entry) => entry.id === book.id
        ? { ...entry, categoryId: category?.id ?? null }
        : entry));
    } else {
      setCategoryFilter(category);
    }
    closeCategoryPicker();
  };

  const handleImport = async () => {
    setErrorMessage(null); setImporting(true);
    try {
      const imported = await pickPdf();
      if (!imported) return;
      setNotice(imported.duplicate ? `"${imported.fileName}" ya est? en tu biblioteca; no se cre? otra copia.` : null);
      await loadBooks();
    } catch (error) { setErrorMessage(friendlyError(error)); }
    finally { setImporting(false); }
  };

  const toggleFavorite = async (book: Book) => {
    const next = !book.isFavorite;
    setBooks((current) => current.map((entry) => entry.id === book.id ? { ...entry, isFavorite: next } : entry));
    try { await setBookFavorite(book.id, next); }
    catch { setBooks((current) => current.map((entry) => entry.id === book.id ? { ...entry, isFavorite: book.isFavorite } : entry)); setErrorMessage('No se pudo guardar el favorito. Inténtalo de nuevo.'); }
  };

  const confirmRemove = (book: Book) => {
    if (pendingRemoval) return;
    setBooks((current) => current.filter((entry) => entry.id !== book.id));
    setPendingRemoval({ book, expiresAt: Date.now() + 5000 });
    setUndoSeconds(5);
    setErrorMessage(null);
  };

  const undoRemoval = () => {
    if (!pendingRemoval) return;
    setBooks((current) => current.some((entry) => entry.id === pendingRemoval.book.id)
      ? current : [...current, pendingRemoval.book]);
    setPendingRemoval(null);
  };

  const openBook = (book: Book) => {
    router.push({ pathname: '/book/[id]', params: { id: book.id } } as unknown as Href);
  };

  const editBook = (book: Book) => {
    router.push({ pathname: '/metadata/[id]', params: { id: book.id } } as unknown as Href);
  };

  const openBookOptions = (book: Book) => {
    Alert.alert(book.title, 'Opciones del libro', [
      { text: 'Editar libro', onPress: () => editBook(book) },
      { text: 'Eliminar de HyggeWick', style: 'destructive', onPress: () => confirmRemove(book) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  function placeShelfMenu(anchor: Pick<ViewInstance, 'measureInWindow'>, maxWidth: number, open: (placement: ShelfMenuPlacement) => void) {
    libraryFrame.current?.measureInWindow((frameX, frameY, frameWidth, frameHeight) => {
      anchor.measureInWindow((x, y, width, height) => {
        const gap = Spacing.two;
        if (width <= 0 || frameWidth <= gap * 2 || frameHeight <= 0) return;
        const menuWidth = Math.min(maxWidth, frameWidth - gap * 2);
        const anchorTop = y - frameY;
        const above = anchorTop >= Layout.standardTouchTarget + gap * 3;
        const placement = {
          width: menuWidth,
          left: Math.max(gap, Math.min(x - frameX + (width - menuWidth) / 2, frameWidth - menuWidth - gap)),
          ...(above
            ? { bottom: frameHeight - anchorTop + gap }
            : { top: Math.max(gap, Math.min(anchorTop + height + gap, frameHeight - Layout.standardTouchTarget - gap * 3)) }),
        };
        open(placement);
      });
    });
  }

  function chooseShelfAction(action: ShelfMenuAction) {
    if (!shelfMenu || shelfWrites.current.has(shelfMenu.key)) return;
    const { key } = shelfMenu;
    if (action === 'remove') {
      if (shelfMenu.kind !== 'decoration') return;
      const { id } = shelfMenu;
      if (shelfDrafts[key]) {
        editShelf(key, (draft) => removeShelfDecoration(draft, id));
        setShelfMenu(null);
      } else {
        void persistShelfLayout(key, removeShelfDecoration(layoutForShelf(key), id), () => {
          setShelfMenu((current) => current === shelfMenu ? null : current);
        });
      }
      return;
    }
    setShelfMenu(null);
    if (action === 'edit') {
      editShelf(key, (draft) => draft);
    } else if (action === 'more') {
      if (shelfMenu.kind === 'book') openBookOptions(shelfMenu.book);
    } else if (action === 'group-series') {
      if (shelfMenu.kind === 'book') {
        const { book } = shelfMenu;
        const layout = shelfDrafts[key] ?? layoutForShelf(key);
        const series = seriesKey(book.series);
        const current = layout.sections.find((section) => section.series && section.items.includes(`book:${book.id}`))
          ?? layout.sections.find((section) => series && seriesKey(section.series) === series);
        const selectedIds = current
          ? current.items.filter((item) => item.startsWith('book:')).map((item) => item.slice(5))
          : (allShelvesByKey.get(key)?.books ?? []).filter((volume) => series && seriesKey(volume.series) === series).map(({ id }) => id);
        if (current && selectedIds.length > 0) {
          const [cover] = selectedIds.splice(shelfSeriesCoverIndex(selectedIds.length), 1);
          selectedIds.unshift(cover!);
        }
        if (!selectedIds.includes(book.id)) selectedIds.unshift(book.id);
        setSeriesPicker({ key, section: current?.key, name: current?.series ?? book.series ?? '', selectedIds });
      }
    } else {
      editShelf(key, (draft) => addShelfSection(draft, action).layout);
    }
  }

  // ─── Book Card ───────────────────────────────────────────────────────────────
  const renderBook = ({ item }: { item: Book }) => {
    const pct = Math.round(item.readingProgress * 100);
    const hasCategory = item.categoryId !== null;
    return (
      <View style={[styles.bookCell, { width: cellWidth, paddingHorizontal: cellHorizontalPadding }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.status === 'missing' ? `${item.title} · Archivo no encontrado` : `Abrir ${item.title}`}
          onPress={() => openBook(item)}
          style={({ pressed }) => [styles.bookPressable, pressed && styles.pressed]}
        >
          {/* Cover – larger, prominent */}
          <BookCover book={item} favorite={item.isFavorite} />

          {/* Title – max 2 lines */}
          <ThemedText numberOfLines={2} ellipsizeMode="tail" style={styles.bookTitle}>{item.title.replace(/\.pdf$/i, '')}</ThemedText>

          {/* Author slot */}
          {item.author ? (
            <ThemedText style={styles.bookAuthor} themeColor="textMuted" numberOfLines={1} ellipsizeMode="tail">{item.author}</ThemedText>
          ) : (
            <View style={styles.authorPlaceholder} />
          )}

        </Pressable>

        <View style={styles.progressRow}>
          <View style={[styles.progressTrack, { backgroundColor: theme.progressTrack }]}>
            {item.status === 'available' && item.readingProgress > 0 ? (
              <View style={[styles.progress, { width: `${pct}%`, backgroundColor: theme.progress }]} />
            ) : null}
          </View>
          {item.status === 'available' && item.readingProgress > 0 ? (
            <ThemedText style={styles.pctText} themeColor="textMuted">{pct}%</ThemedText>
          ) : null}
        </View>

        {/* Actions row */}
        <View style={styles.bookActions}>
          <IconButton
            style={actionStyle}
            accessibilityLabel={item.isFavorite ? `Quitar ${item.title} de favoritos` : `Añadir ${item.title} a favoritos`}
            variant="subtle"
            onPress={() => void toggleFavorite(item)}
            icon={<SymbolView
              name={{ ios: item.isFavorite ? 'heart.fill' : 'heart', android: item.isFavorite ? 'favorite' : 'favorite_border', web: item.isFavorite ? 'favorite' : 'favorite_border' }}
              size={18} tintColor={item.isFavorite ? theme.accent : theme.textMuted} />}
          />
          <ReadingStateTrigger book={item} open={openStateMenu} width={actionWidth} />
          <IconButton
            style={actionStyle}
            accessibilityLabel={hasCategory ? `Cambiar categoría de ${item.title}` : `Asignar categoría a ${item.title}`}
            variant="subtle"
            onPress={() => setCategoryPicker({ book: item })}
            icon={<BookCategoryIcon assigned={hasCategory} size={18} color={hasCategory ? theme.accent : theme.textMuted} />}
          />
          <IconButton
            style={actionStyle}
            accessibilityLabel={`Opciones de ${item.title}`}
            variant="subtle"
            disabled={!!pendingRemoval}
            onPress={() => openBookOptions(item)}
            icon={<SymbolView
              name={{ ios: 'ellipsis', android: 'more_vert', web: 'more_vert' }}
              size={19} tintColor={theme.textSecondary} />}
          />
          {item.readingTimeSeconds > 0 ? (
            <ThemedText style={styles.readingTimeBadge} themeColor="textMuted" numberOfLines={1}>
              {formatReadingTime(item.readingTimeSeconds, true)}
            </ThemedText>
          ) : null}
        </View>
      </View>
    );
  };

  // ─── Filters / sort labels ───────────────────────────────────────────────────
  const sortLabel = sort === 'recent' ? 'Más recientes' : sort === 'title-asc' ? 'Título A–Z' : sort === 'title-desc' ? 'Título Z–A' : 'Última apertura';
  const cycleSort = () => setSort((s) => s === 'recent' ? 'title-asc' : s === 'title-asc' ? 'title-desc' : s === 'title-desc' ? 'opened' : 'recent');

  const FILTERS: { value: FilterMode; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'favorites', label: 'Favoritos' },
  ];

  // ─── Hero header ─────────────────────────────────────────────────────────────
  const heroSection = (
    <View style={styles.heroContainer}>
      <View pointerEvents="none" style={[styles.heroArtworkWrap, !isWide && styles.heroArtworkWrapCompact]}>
        <View style={styles.heroArtworkFrame}>
          <Image
            source={HERO_IMAGE}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition={{ right: 0, top: '35%' }}
            accessible={false}
          />
          <LinearGradient
            colors={[theme.background, `${theme.background}90`, `${theme.background}00`, `${theme.background}00`, theme.background]}
            locations={isWide ? [0, 0.18, 0.42, 0.9, 1] : [0, 0.38, 0.72, 0.94, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={[theme.background, `${theme.background}00`, `${theme.background}00`, theme.background]}
            locations={[0, 0.13, 0.82, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </View>

      <View style={[styles.heroCopy, !isWide && styles.heroCopyCompact]}>
        <ThemedText type="title" accessibilityRole="header" style={!isWide && Typography.title}>Biblioteca</ThemedText>
        <View style={[styles.heroActions, !isWide && styles.heroActionsCompact]}>
          {!loading || books.length > 0 ? (
            <ThemedText type="small" themeColor="textSecondary">
              {books.length} {books.length === 1 ? 'libro guardado' : 'libros guardados'}
            </ThemedText>
          ) : null}
          <Button
            title="Importar PDF"
            size="small"
            loading={importing}
            onPress={() => void handleImport()}
            icon={<SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={18} tintColor={theme.textOnAccent} />}
          />
        </View>
      </View>
    </View>
  );

  // ─── Controls (search + filters + sort) ─────────────────────────────────────
  const controls = viewPreferences && (!loading || books.length > 0) ? (
    <View style={styles.controlsBlock}>
      {/* Search */}
      {books.length > 0 ? <View style={[styles.searchWrap, { backgroundColor: theme.backgroundSecondary, borderColor: theme.border }]}>
        <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={17} tintColor={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por título, archivo o autor"
          placeholderTextColor={theme.textMuted}
          accessibilityLabel="Buscar libros"
          returnKeyType="search"
          style={[styles.searchInput, { color: theme.text }]}
        />
        {query ? (
          <IconButton
            accessibilityLabel="Limpiar búsqueda"
            variant="subtle"
            onPress={() => setQuery('')}
            icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} tintColor={theme.textSecondary} />}
          />
        ) : null}
      </View> : null}

      {/* Filter pills + sort */}
      <View style={styles.controlRow}>
        <View style={styles.pills}>
          {books.length > 0 ? FILTERS.map(({ value, label }) => (
            <Pressable
              key={value}
              onPress={() => setFilter(value)}
              style={[
                styles.pill,
                {
                  backgroundColor: filter === value ? theme.surfaceSelected : 'transparent',
                  borderColor: filter === value ? theme.borderEmphasized : theme.border,
                },
              ]}
            >
              <ThemedText
                type="small"
                style={{ color: filter === value ? theme.accentLavender : theme.textSecondary, fontWeight: filter === value ? '700' : '500' }}
              >
                {label}
              </ThemedText>
            </Pressable>
          )) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={categoryFilter ? `Filtrar por categoría · ${categoryFilter.name}` : 'Categorías'}
            onPress={() => setCategoryPicker({ book: null })}
            style={[
              styles.pill,
              styles.categoryPill,
              {
                borderColor: categoryFilter ? theme.borderEmphasized : theme.border,
                backgroundColor: categoryFilter ? theme.surfaceSelected : 'transparent',
              },
            ]}
          >
            <BookCategoryIcon assigned={categoryFilter !== null} size={15} color={theme.accentLavender} />
            <ThemedText type="small" themeColor={categoryFilter ? 'accentLavender' : 'textSecondary'} numberOfLines={1} style={styles.categoryLabel}>
              {categoryFilter?.name ?? 'Categorías'}
            </ThemedText>
          </Pressable>
        </View>

        <View style={styles.displayControls}>
          {books.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cambiar orden de los libros · ${sortLabel}`}
              style={[styles.sortControl, { borderColor: theme.border }]}
              onPress={cycleSort}
            >
              <SymbolView name={{ ios: 'arrow.up.arrow.down', android: 'sort', web: 'sort' }} size={14} tintColor={theme.accentLavender} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.categoryLabel}>{sortLabel}</ThemedText>
            </Pressable>
          ) : null}
          <View style={[styles.viewModes, { borderColor: theme.border }]}>
            {viewModes.map(({ mode, label, icon }) => {
              const selected = viewMode === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => { setStateMenu(null); changeViewPreferences({ viewMode: mode }); }}
                  style={[styles.viewMode, selected && { backgroundColor: theme.surfaceSelected }]}
                >
                  <SymbolView name={icon} size={15} tintColor={selected ? theme.accentLavender : theme.textSecondary} accessible={false} />
                  <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'accentLavender' : 'textSecondary'} style={styles.categoryLabel}>{label}</ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      {viewMode === 'shelves' ? (
        <View style={styles.groupingRow}>
          <ThemedText type="small" themeColor="textSecondary">Agrupar por</ThemedText>
          {shelfGroupingOptions.map(({ value, label }) => {
            const selected = value === shelfGrouping;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`Agrupar estantes por ${label.toLocaleLowerCase('es')}`}
                accessibilityState={{ selected }}
                onPress={() => changeViewPreferences({ shelfGrouping: value })}
                style={[styles.pill, {
                  borderColor: selected ? theme.borderEmphasized : theme.border,
                  backgroundColor: selected ? theme.surfaceSelected : 'transparent',
                }]}
              >
                <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'accentLavender' : 'textSecondary'}>
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
          {!shelfError && allShelves.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              disabled={savingShelves.size > 0}
              onPress={() => setDecorationPicker(true)}
              style={[styles.pill, styles.categoryPill, styles.decorateControl, {
                backgroundColor: theme.surfaceSelected, borderColor: theme.borderEmphasized,
                opacity: savingShelves.size > 0 ? 0.6 : 1,
              }]}
            >
              <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                size={16} tintColor={theme.accentLavender} accessible={false} />
              <ThemedText type="smallBold" themeColor="accentLavender">Decorar</ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {viewMode === 'shelves' && shelves.length > 0 && !shelfError ? (
        <ThemedText type="small" themeColor="textMuted">
          {shelves.some(({ key }) => shelfDrafts[key])
            ? 'Mantén pulsado un libro, adorno o tirador de subsección antes de arrastrarlo.'
            : 'Mantén pulsado y arrastra un adorno para moverlo. Mantén pulsado un libro para ver sus opciones.'}
        </ThemedText>
      ) : null}
    </View>
  ) : null;

  const header = (
    <View style={[styles.headerContent, { width: coverSpan, marginLeft: coverInset }]}>
      {heroSection}

      {errorMessage ? (
        <Surface variant="subtle" style={[styles.message, { borderColor: theme.error }]}>
          <ThemedText themeColor="error" accessibilityRole="alert">{errorMessage}</ThemedText>
          {books.length === 0 ? <Button title="Volver a intentar" size="small" variant="ghost" onPress={() => void loadBooks()} /> : null}
        </Surface>
      ) : null}
      {notice ? (
        <Pressable onPress={() => setNotice(null)} accessibilityRole="button">
          <ThemedText themeColor="accentSoft">{notice}  ·  Cerrar</ThemedText>
        </Pressable>
      ) : null}

      {controls}
    </View>
  );

  // ─── Empty / no-results states ───────────────────────────────────────────────
  const emptyLibrary = !loading && books.length === 0 ? (
    <Surface variant="subtle" style={styles.emptyState}>
      <View style={[styles.emptyIcon, { borderColor: theme.borderEmphasized }]}>
        <SymbolView name={{ ios: 'books.vertical', android: 'auto_stories', web: 'auto_stories' }} size={29} tintColor={theme.accentSoft} />
      </View>
      <ThemedText type="subtitle" style={styles.emptyTitle}>Aún no hay libros en tus estantes</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.emptyCopy}>Trae un PDF y encontrará aquí su lugar.</ThemedText>
      <Button title="Importar primer PDF" loading={importing} onPress={() => void handleImport()} />
    </Surface>
  ) : null;

  const noResults = books.length > 0 ? (
    <View style={styles.noResults}>
      <ThemedText type="subtitle">{categoryFilter ? 'No hay libros que coincidan con los filtros' : 'No encontramos ese libro'}</ThemedText>
      <ThemedText themeColor="textSecondary">Prueba otro término o limpia los filtros.</ThemedText>
      <Button title="Limpiar búsqueda y filtros" variant="ghost" onPress={() => { setQuery(''); setFilter('all'); setCategoryFilter(null); }} />
    </View>
  ) : <View />;

  const listEmpty = loading || !viewPreferences
    ? <View style={styles.loading}><ActivityIndicator color={theme.accent} /><ThemedText themeColor="textMuted">Abriendo los estantes…</ThemedText></View>
    : emptyLibrary || noResults;

  const shelfListEmpty = shelfError ? (
    <View style={styles.noResults}>
      <ThemedText themeColor="error" accessibilityRole="alert">No se pudieron cargar los estantes.</ThemedText>
      <Button title="Reintentar" variant="ghost" onPress={() => setShelfLoadAttempt((value) => value + 1)} />
    </View>
  ) : !shelfData && !loading ? (
    <View style={styles.loading}><ActivityIndicator color={theme.accent} /><ThemedText themeColor="textMuted">Abriendo los estantes…</ThemedText></View>
  ) : listEmpty;

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <GestureHandlerRootView style={styles.screen}>
    <ThemedView style={styles.screen}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.cloudLayer}
      >
        <Image
          source={CLOUD_OVERLAY}
          contentFit="contain"
          contentPosition="bottom"
          accessible={false}
          style={[StyleSheet.absoluteFill, { opacity: theme === Colors.dark ? (viewMode === 'shelves' ? 0.28 : 0.2) : 0.04 }]}
        />
        <LinearGradient
          colors={[theme.background, `${theme.background}00`]}
          locations={[0, 0.55]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View ref={libraryFrame} collapsable={false} style={styles.screen} onLayout={() => { setStateMenu(null); setShelfMenu(null); }}>
      {viewMode === 'shelves' ? (
        <FlatList
          key="shelves"
          data={shelfError ? [] : shelves}
          keyExtractor={(shelf) => shelf.key}
          renderItem={({ item, index }) => {
            const key = item.key;
            const draft = shelfDrafts[key];
            const shelfBooks = allShelvesByKey.get(key)?.books ?? item.books;
            return (
            <View style={{ marginLeft: coverInset, width: coverSpan }}>
              <LibraryShelfRow
                shelf={item}
                books={shelfBooks}
                compact={!isWide}
                viewportWidth={coverSpan}
                index={index}
                last={index === shelves.length - 1}
                cabinetDecorations={cabinetDecorations}
                layout={draft ?? layoutForShelf(key)}
                editing={draft ? {
                  saving: savingShelves.has(key),
                  onRemoveSection: (section) => editShelf(key, (current) => deleteShelfSection(current, section)),
                  onSave: () => void persistShelfLayout(key, draft, () => clearShelfDraft(key)),
                  onCancel: () => clearShelfDraft(key),
                } : undefined}
                onOpen={openBook}
                onEdit={() => editShelf(key, (current) => current)}
                onMove={(node, drop) => editShelf(key, (current) => moveShelfNode(current, node, drop))}
                onOptions={(anchor, book) => placeShelfMenu(anchor, book ? 310 : 172, (placement) => {
                  setShelfMenu(book ? { key, placement, kind: 'book', book } : { key, placement, kind: 'edit' });
                })}
                onAddSection={(anchor) => placeShelfMenu(anchor, 270, (placement) => setShelfMenu({ key, placement, kind: 'sections' }))}
                onDecorationOptions={(id, anchor) => placeShelfMenu(anchor, 172, (placement) => {
                  setShelfMenu({ key, id, placement, kind: 'decoration' });
                })}
              />
            </View>
            );
          }}
          ListHeaderComponent={header}
          ListEmptyComponent={shelfListEmpty}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={4}
          windowSize={5}
          keyboardShouldPersistTaps="handled"
          importantForAccessibility={menuOpen ? 'no-hide-descendants' : 'auto'}
        />
      ) : <FlatList
        data={viewPreferences ? visibleBooks : []}
        renderItem={renderBook}
        keyExtractor={(book) => book.id}
        numColumns={columns}
        key={columns}
        ListHeaderComponent={header}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={columns > 1 ? [styles.row, { paddingHorizontal: gridHorizontalMargin }] : undefined}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        importantForAccessibility={menuOpen ? 'no-hide-descendants' : 'auto'}
      />}

      {/* Undo dock */}
      {pendingRemoval ? (
        <View style={styles.undoDock} pointerEvents="box-none">
          <Surface variant="elevated" style={[styles.undoCard, { borderColor: theme.borderEmphasized }]}>
            <View style={styles.undoCopy}>
              <ThemedText style={styles.undoTitle}>Eliminación pendiente</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                "{pendingRemoval.book.title}" se quitará de tu Biblioteca en {Math.ceil(undoSeconds)} s. El PDF seguirá en el dispositivo.
              </ThemedText>
              <View style={[styles.undoTrack, { backgroundColor: theme.border }]}>
                <View style={[styles.undoProgress, { width: `${Math.max(0, Math.min(100, undoSeconds / 5 * 100))}%`, backgroundColor: theme.accent }]} />
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Deshacer eliminación"
              onPress={undoRemoval}
              style={({ pressed }) => [styles.undoButton, { backgroundColor: theme.surfaceSelected }, pressed && styles.pressed]}
            >
              <SymbolView name={{ ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' }} size={17} tintColor={theme.accent} />
              <ThemedText themeColor="accent" style={styles.undoButtonText}>Deshacer</ThemedText>
            </Pressable>
          </Surface>
        </View>
      ) : null}
      {stateMenu ? <View style={styles.stateOverlay} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Cerrar menú de estado" onPress={() => setStateMenu(null)} />
        <View style={[styles.stateMenu, { top: stateMenu.top, left: stateMenu.left, width: stateMenu.width,
          backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          {readingStateOptions.map(({ state, label }) => {
            const selected = state === stateMenu.book.readingState;
            return <Pressable key={state} accessibilityRole="menuitem" accessibilityState={{ selected }}
              onPress={() => void changeLibraryReadingState(stateMenu.book, state)}
              style={({ pressed }) => [styles.stateMenuItem, (selected || pressed) && { backgroundColor: theme.surfaceSelected }]}>
              <ReadingStateIcon state={state} color={theme.textSecondary} size={18} />
              <ThemedText type="smallBold">{label}</ThemedText>
            </Pressable>;
          })}
        </View>
      </View> : null}
      {categoryPicker ? (
        <BookCategorySheet
          book={categoryPicker.book}
          selectedCategoryId={categoryPicker.book ? categoryPicker.book.categoryId : categoryFilter?.id ?? null}
          onChoose={chooseCategory}
          onClose={closeCategoryPicker}
        />
      ) : null}
      {decorationPicker ? (
        <ShelfDecorationSheet
          targets={allShelves.map(({ key, name }) => ({
            key, name, placed: getPlacedDecorations(shelfDrafts[key] ?? layoutForShelf(key)), saving: savingShelves.has(key),
          }))}
          cabinetDecorations={cabinetDecorations}
          savingCabinet={savingCabinet}
          onToggleCabinetDecoration={toggleCabinetDecoration}
          onClose={() => setDecorationPicker(false)}
          onAdd={placeShelfDecorations}
        />
      ) : null}
      {seriesPicker ? (
        <ShelfSeriesSheet
          books={allShelvesByKey.get(seriesPicker.key)?.books ?? []}
          initialName={seriesPicker.name}
          initialSelectedIds={seriesPicker.selectedIds}
          onClose={() => setSeriesPicker(null)}
          onConfirm={(name, books) => {
            const { key, section } = seriesPicker;
            editShelf(key, (draft) => groupShelfSeries(draft, books, name, section));
            setSeriesPicker(null);
          }}
        />
      ) : null}
      {shelfMenu ? (
        <ShelfMenu
          kind={shelfMenu.kind}
          placement={shelfMenu.placement}
          saving={savingShelves.has(shelfMenu.key)}
          onClose={() => setShelfMenu(null)}
          onChoose={chooseShelfAction}
        />
      ) : null}
      </View>
    </ThemedView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  cloudLayer: { position: 'absolute', bottom: 0, width: '100%', aspectRatio: 3, maxHeight: '100%' },

  listContent: {
    flexGrow: 1,
    paddingBottom: Spacing.five,
  },
  row: { justifyContent: 'flex-start' },
  headerContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.three,
  },
  heroContainer: {
    minHeight: 152,
    justifyContent: 'center',
  },
  heroArtworkWrap: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '63%',
    maxWidth: 425,
    justifyContent: 'center',
  },
  heroArtworkWrapCompact: { width: '75%' },
  heroArtworkFrame: { width: '100%', height: '100%' },
  heroCopy: { maxWidth: '65%', paddingVertical: Spacing.three, gap: Spacing.two },
  heroCopyCompact: { maxWidth: '72%' },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
  },
  heroActionsCompact: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start', gap: Spacing.two },

  controlsBlock: { gap: Spacing.two },

  // ── Search ──
  searchWrap: {
    minHeight: Layout.standardTouchTarget,
    borderRadius: Radii.medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two + Spacing.one,
    borderWidth: Borders.subtle,
  },
  searchInput: {
    ...Typography.body,
    fontSize: 14,
    flex: 1,
    minWidth: 0,
    paddingVertical: Spacing.one,
  },

  // ── Filter pills + sort ──
  controlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, maxWidth: '100%' },
  pill: {
    minHeight: Layout.minimumTouchTarget,
    paddingHorizontal: Spacing.two + Spacing.one,
    borderRadius: Radii.pill,
    justifyContent: 'center',
    borderWidth: Borders.subtle,
  },
  categoryPill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, maxWidth: '100%' },
  displayControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two, maxWidth: '100%' },
  groupingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one },
  decorateControl: { marginLeft: 'auto' },
  sortControl: {
    minHeight: Layout.minimumTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: Borders.subtle,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.two,
    maxWidth: '100%',
  },
  categoryLabel: { flexShrink: 1 },
  viewModes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: Radii.pill,
    borderWidth: Borders.subtle,
    maxWidth: '100%',
  },
  viewMode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: Layout.minimumTouchTarget - 2 * Borders.subtle,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.two + Spacing.one,
    maxWidth: '100%',
  },

  // ── Book card ──
  bookCell: {
    minWidth: 0,
    paddingHorizontal: Spacing.three,   // 16 px horizontal padding (32 px gap between book covers)
    paddingBottom: Spacing.five,        // 32 px vertical gap between rows
  },
  bookPressable: { gap: 3 },
  pressed: { opacity: 0.78 },
  bookTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    marginTop: Spacing.one + 2,
    minWidth: 0,
    // Fixed 2-line height so cards always align regardless of title length.
    // 2 lines × lineHeight 16 = 32 px.
    height: 32,
    overflow: 'hidden',
  },
  bookAuthor: { fontSize: 13, lineHeight: 16 },
  authorPlaceholder: { height: 16 },
  stateOverlay: { ...StyleSheet.absoluteFill, zIndex: 20 },
  stateMenu: { position: 'absolute', paddingVertical: Spacing.two, paddingHorizontal: Spacing.one,
    borderWidth: Borders.subtle, borderRadius: Radii.medium },
  stateMenuItem: { flexDirection: 'row', alignItems: 'center', minHeight: Layout.standardTouchTarget,
    paddingHorizontal: Spacing.two, borderRadius: Radii.small, gap: Spacing.two },
  pctText: { fontSize: 10, lineHeight: 13 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 13, marginTop: Spacing.one },
  progressTrack: { flex: 1, height: 2, borderRadius: 2, overflow: 'hidden' },
  progress: { height: '100%', borderRadius: 2 },
  bookActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-start', gap: 2, marginTop: 1 },
  readingTimeBadge: { fontSize: 10, lineHeight: 13, marginLeft: 'auto', flexShrink: 1 },
  compactIcon: { width: 36, height: 36 },

  // ── Messages ──
  message: { gap: Spacing.two },

  // ── Empty state ──
  emptyState: {
    minHeight: 290,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.five,
    gap: Spacing.three,
    marginHorizontal: CONTENT_PADDING,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderWidth: Borders.subtle,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { textAlign: 'center' },
  emptyCopy: { textAlign: 'center', maxWidth: 420 },

  // ── Loading / no results ──
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, paddingHorizontal: CONTENT_PADDING },
  noResults: { minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingHorizontal: CONTENT_PADDING },
  // ── Undo dock ──
  undoDock: { position: 'absolute', left: Layout.phoneHorizontalMargin, right: Layout.phoneHorizontalMargin, bottom: Spacing.three, alignItems: 'center' },
  undoCard: { width: '100%', maxWidth: Layout.contentMaxWidth, minHeight: 76, padding: Spacing.three, borderRadius: Radii.large, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  undoCopy: { flex: 1, minWidth: 0, gap: Spacing.one }, undoTitle: { fontWeight: '600' },
  undoTrack: { width: '100%', height: 3, borderRadius: 2, overflow: 'hidden', marginTop: Spacing.one },
  undoProgress: { height: '100%', borderRadius: 2 },
  undoButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one, paddingHorizontal: Spacing.three, borderRadius: Radii.medium },
  undoButtonText: { fontWeight: '600' },
});
