import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren, type Ref } from 'react';
import { Alert, AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type ViewProps } from 'react-native';

import { getAllBooks, getBookCategories, getLibraryShelfDecorations, getLibraryShelfLayouts,
  getLibraryShelfOrders, getLibraryViewPreferences } from '@/features/library/book-repository';
import { getLibraryShelves, type ShelfKey } from '@/features/library/library-shelves';
import { getCurrentShelfLayout } from '@/features/library/shelf-layout';
import { measureShelfRail } from '@/features/library/shelf-rail-layout';
import { sortLibrary, widgetPages, type SortMode } from '@/features/library/widget-pages';
import { SurfaceScheme } from '@/hooks/use-theme';
import { PendingArtwork } from './shelf-image';
import { LibraryShelfRow, shelfDimensions } from './library-shelf';
import { ThemedText as Text } from './themed-text';
import { Button } from './ui';

type Bridge = { widgets(): Promise<string[]>; publish(id: number, data: string): Promise<boolean> };
type Snapshot = { save(token: string, page: number): Promise<void> };
const native = Platform.OS === 'android' ? requireOptionalNativeModule<Bridge>('HyggeShelf') : null;
const Capture = native && requireNativeView<ViewProps & {ref: Ref<Snapshot>}>('HyggeShelf');

type Target = { id: number; sort: SortMode; compact: boolean; width: number };
type Selection = Target & { key: ShelfKey; name: string };
type Request = { selection: Selection; done?: (success: boolean) => void };
const Context = createContext<((target: Target) => void) | null>(null);
export const useShelfWidget = () => useContext(Context);

async function catalog(sort: SortMode) {
  const [books, categories, layouts, decorations, orders, preferences] = await Promise.all([
    getAllBooks(), getBookCategories(), getLibraryShelfLayouts(), getLibraryShelfDecorations(),
    getLibraryShelfOrders(), getLibraryViewPreferences(),
  ]);
  const sorted = sortLibrary(books, sort);
  return (['reading-state', 'category'] as const).flatMap(group =>
    getLibraryShelves(sorted, categories, group).map((shelf, index) => ({
      shelf, index, group, books: shelf.books, cabinetDecorations: preferences.cabinetDecorations,
      layout: getCurrentShelfLayout(layouts[shelf.key], shelf.books, decorations[shelf.key], orders[shelf.key]),
    })));
}

type Row = Awaited<ReturnType<typeof catalog>>[number];
const noop = () => {};
const readonly = { onAddSection: noop, onOptions: noop, onDecorationOptions: noop, onEdit: noop, onMove: noop, onOpen: noop };

function Picker({ target, close, submit }: {
  target: Target; close: () => void; submit: (request: Request) => void;
}) {
  const [rows, setRows] = useState<Row[]>();
  const [key, select] = useState<ShelfKey>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const selected = rows?.find(row => row.shelf.key === key);
  useEffect(() => {
    void catalog(target.sort).then(setRows, () => setFailed(true));
  }, [target.sort]);

  function apply() {
    if (!selected || busy) return;
    setBusy(true);
    submit({ selection: { ...target, key: selected.shelf.key, name: selected.shelf.name },
      done: ok => {
        setBusy(false);
        if (ok) close();
        else setFailed(true);
      } });
  }
  return <Modal transparent visible animationType="fade" onRequestClose={busy ? noop : close}>
    <SurfaceScheme.Provider value="dark">
      <View style={styles.scrim}>
        <View style={styles.panel}>
          <Text type="subtitle">Estante de inicio</Text>
          <Text type="small" themeColor="textSecondary">Elige un estante de Biblioteca. Los cambios guardados en sus libros y adornos se verán en el widget.</Text>
          <ScrollView style={{ flexShrink: 1 }}>
            {!rows && !failed && <Text>Cargando estantes…</Text>}
            {rows?.length === 0 && <Text>Importa un libro para crear tu primer estante.</Text>}
            {rows?.map(({ shelf, group, index }) => <View key={shelf.key}>
              {index === 0 && <Text type="smallBold" themeColor="accent" style={{ marginVertical: 10 }}>
                {group === 'category' ? 'Categorías' : 'Estado de lectura'}
              </Text>}
              <Pressable disabled={busy} accessibilityRole="radio" accessibilityState={{ checked: key === shelf.key }}
                onPress={() => { select(shelf.key); setFailed(false); }}
                style={[styles.choice, key === shelf.key && styles.chosen]}>
                <Text style={{ flex: 1 }}>{shelf.name}</Text>
                <Text type="small" themeColor="textSecondary">{shelf.books.length} {shelf.books.length === 1 ? 'libro' : 'libros'}</Text>
                <Text themeColor="accent">{key === shelf.key ? '✦' : '○'}</Text>
              </Pressable>
            </View>)}
          </ScrollView>
          {failed && <Text themeColor="error">No se pudo preparar el widget. Vuelve a intentarlo.</Text>}
          <Button disabled={!selected || busy} title={busy ? 'Preparando estante…' : target.id ? 'Cambiar estante' : 'Añadir a inicio'} onPress={apply} />
          <Button disabled={busy} title="Cancelar" variant="ghost" onPress={close} />
        </View>
      </View>
    </SurfaceScheme.Provider>
  </Modal>;
}

function SnapshotJob({ request, finish }: { request: Request; finish: (ok: boolean) => void }) {
  const { selection } = request;
  const { id, compact, width, sort, key, name } = selection;
  const [token] = useState(() => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const [job, setJob] = useState<{ row: Row; pages: ReturnType<typeof widgetPages> }>();
  const [page, setPage] = useState(0);
  const [ready, setReady] = useState(-1);
  const ref = useRef<Snapshot>(null);
  const [pending] = useState(() => new Set<symbol>());

  const publish = useCallback(async (row: Row | undefined, count: number) => {
    const book = row && sortLibrary(row.books.filter(b => b.status === 'available'), 'opened')[0];
    const ok = await native!.publish(id, JSON.stringify({
      ...selection, token, count, name: row?.shelf.name ?? name, book: book?.id ?? '',
      label: book ? (book.readingProgress > 0 ? Math.round(book.readingProgress * 100) + ' %  ·  ' : 'Leer  ·  ') + book.title : 'Biblioteca',
    }));
    if (!ok && !id) Alert.alert('Añadir desde Android', 'Mantén pulsado un espacio en la pantalla de inicio, abre Widgets y arrastra Estante de HyggeWick. Tócalo para elegir el estante.');
    finish(true);
  }, [finish, id, name, selection, token]);

  useEffect(() => {
    let active = true;
    void catalog(sort).then(async rows => {
      if (!active) return;
      const row = rows.find(item => item.shelf.key === key);
      if (!row) {
        if (id) await publish(undefined, 0);
        else finish(false);
        return;
      }
      const { railWidth, coverWidth } = shelfDimensions(width, compact);
      const rail = measureShelfRail(row.layout, row.books, row.books, coverWidth, false);
      setJob({ row, pages: widgetPages(rail, railWidth) });
    }).catch(() => { if (active) finish(false); });
    return () => { active = false; };
  }, [compact, finish, id, key, publish, sort, width]);

  useEffect(() => {
    if (!job || ready !== page) return;
    // Wait for image decoding and layout, including custom-cover fallbacks.
    let attempts = 0;
    let settled = 0;
    const timer = setInterval(() => {
      settled = pending.size ? 0 : settled + 1;
      if (++attempts < 100 && settled < 3) return;
      clearInterval(timer);
      if (!ref.current) return finish(false);
      void ref.current.save(token, page).then(async () => {
        if (page + 1 < job.pages.length) setPage(page + 1);
        else await publish(job.row, job.pages.length);
      }).catch(() => finish(false));
    }, 80);
    return () => clearInterval(timer);
  }, [finish, job, page, pending, publish, ready, token]);

  if (!job || !Capture) return null;
  return <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
    style={{ position: 'absolute', top: 0, left: 0, opacity: 0, width: width + 28 }}>
    <Capture key={page} ref={ref} onLayout={() => setReady(page)}
      style={{ width: width + 28, padding: 14, backgroundColor: '#100D1C' }}>
      <View collapsable={false} style={{ width }}>
        <PendingArtwork.Provider value={pending}>
          <LibraryShelfRow {...job.row} {...readonly} compact={compact} last
            viewportWidth={width} snapshot={job.pages[page]} />
        </PendingArtwork.Provider>
      </View>
    </Capture>
  </View>;
}

export function ShelfWidgetProvider({ children, ready }: PropsWithChildren<{ ready: boolean }>) {
  const [target, setTarget] = useState<Target>();
  const [queue, setQueue] = useState<Request[]>([]);
  const current = queue[0];
  const rendering = useRef(false);
  const dirty = useRef(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    rendering.current = !!current;
    if (!current && dirty.current) {
      dirty.current = false;
      setRevision(value => value + 1);
    }
  }, [current]);
  const finish = useCallback((ok: boolean) => {
    current?.done?.(ok);
    if (!ok && !current?.done) console.warn('No se pudo actualizar el estante de inicio');
    setQueue(old => old.slice(1));
  }, [current]);

  useEffect(() => {
    if (!native || !ready) return;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (AppState.currentState !== 'active') return;
        if (rendering.current) {
          dirty.current = true;
          return;
        }
        try {
          const entries = (await native!.widgets()).map(s => JSON.parse(s) as Selection).filter(s => s.key);
          if (!active || !entries.length) return;
          setQueue(old => [...old, ...entries.filter(s => !old.some(r => r.selection.id === s.id)).map(selection => ({ selection }))]);
        } catch (error) { console.warn('No se pudieron consultar los widgets', error); }
      }, 750);
    }
    const db = addDatabaseChangeListener(({ tableName }) => {
      if (tableName === 'books' || tableName === 'book_categories' || tableName.startsWith('library_')) refresh();
    });
    const app = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    refresh();
    return () => { active = false; clearTimeout(timer); app.remove(); db.remove(); };
  }, [ready, revision]);

  return <Context.Provider value={native ? setTarget : null}>
    {children}
    {target && <Picker key={target.id} target={target} close={() => setTarget(undefined)}
      submit={request => setQueue(old => [...old, request])} />}
    {current && <SnapshotJob key={current.selection.id + ':' + current.selection.key + ':' + Boolean(current.done)} request={current} finish={finish} />}
  </Context.Provider>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#04030bd9', justifyContent: 'center', alignItems: 'center', padding: 20 },
  panel: { backgroundColor: '#1b1726', borderRadius: 24, borderColor: '#4d4058', borderWidth: 1, padding: 20,
    width: '100%', maxWidth: 490, maxHeight: '90%', gap: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 14, gap: 12,
    borderWidth: 1, borderColor: '#483d57', borderRadius: 14, marginBottom: 6 },
  chosen: { backgroundColor: '#40344f', borderColor: '#dfbe77' },
});
