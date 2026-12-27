import SegmentedControl from '@expo/ui/community/segmented-control';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { AppState, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { ShelfKey } from '@/features/library/library-shelves';
import { SurfaceScheme } from '@/hooks/use-theme';
import type { Request, Target } from './shelf-widget';
import { ThemedText as Text } from './themed-text';
import { Button } from './ui';
import { widgetWidth, catalog, pagesFor, readingLink, WidgetShelf, type Row } from './widget-content';

const sizes = [
  { name: 'Móvil', width: 360, height: 208, compact: true },
  { name: 'Doble', width: 360, height: 350, compact: true },
  { name: 'Alto', width: 360, height: 490, compact: true },
  { name: 'Tableta', width: 780, height: 320, compact: false },
];
type Size = typeof sizes[number];
type Installed = { id: number; key?: ShelfKey; name?: string };
type Props = {
  target: Target; initialKey?: ShelfKey; close: () => void;
  bridge: { widgets(): Promise<string[]> }; submit: (request: Request) => void;
};

function Frame({ row, size, available, change }: {
  row: Row; size: Size; available: number; change: () => void;
}) {
  const { width, height, compact } = size;
  const railWidth = widgetWidth(width);
  const pages = pagesFor(row, railWidth, compact);
  const [index, setIndex] = useState(0);
  const [measured, measure] = useState(0);
  const scale = Math.min(1, available / width);
  const ratio = measured ? measured / railWidth : .42;
  const target = Math.max(1, Math.round((width - 18) * ratio));
  const body = height - 70;
  const capacity = Math.min(3, Math.max(1, Math.floor((body + Math.floor(target / 5)) / target)));
  const jumps = pages.length > capacity && body >= 110;
  const space = body - (jumps ? 24 : 0);
  const visible = Math.min(3, pages.length, Math.max(1, Math.floor((space + Math.floor(target / 5)) / target)));
  const rowHeight = Math.min(Math.floor(space / visible), target);
  const shelfWidth = Math.min(width - 18, rowHeight / ratio);
  const page = Math.min(index, pages.length - visible);
  const stops = Math.min(9, pages.length);
  return <>
    <View style={{ alignSelf: 'center', width: width * scale, height: height * scale }}>
      <View style={[styles.frame, { width, height, transformOrigin: 'top left', transform: [{ scale }] }]}>
        <View style={styles.art} pointerEvents="none">
          <Image source={require('../../assets/images/shelf-cabinet/violet-cornice.png')}
            resizeMode="stretch" style={{ width: shelfWidth, height: 14 }} />
          {pages.slice(page, page + visible).map((snapshot, i) => (
            <View key={page + i} style={{ width: shelfWidth, height: rowHeight }}>
              <View onLayout={event => measure(event.nativeEvent.layout.height)}
                style={{ width: railWidth, position: 'absolute', opacity: measured ? 1 : 0, transformOrigin: 'top left',
                  transform: [{ scale: shelfWidth / railWidth }] }}>
                <WidgetShelf row={row} width={railWidth} compact={compact} snapshot={snapshot} />
              </View>
            </View>
          ))}
        </View>
        {jumps && <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {Array.from({ length: stops }, (_, i) => {
            const position = Math.floor(i * (pages.length - 1) / (stops - 1));
            return <Pressable key={position} accessibilityRole="button" accessibilityLabel={`Ir a repisa ${position + 1}`}
              onPress={() => setIndex(position)} style={styles.jump}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: '#CCAE83' }} />
            </Pressable>;
          })}
        </View>}
        <View style={styles.footer}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cambiar estante" onPress={change}
            style={{ width: 30, alignItems: 'center' }}>
            <Image source={require('../../assets/images/streak-best-candle.png')} style={{ width: 30, height: 30 }} />
          </Pressable>
          <Text accessibilityLabel={readingLink(row).label} style={styles.label}>HyggeWick</Text>
          <View style={styles.ornament} importantForAccessibility="no-hide-descendants">
            <View style={styles.goldLine} />
            <Text allowFontScaling={false} style={styles.stars}>✧ ✦ ✧</Text>
            <View style={styles.goldLine} />
          </View>
          <Image source={require('../../assets/images/hyggewick-star-medallion.png')} style={{ width: 36, height: 36, margin: 1 }} />
        </View>
      </View>
    </View>
    <Text type="small" themeColor="textMuted" style={{ textAlign: 'center' }}>
      {width} × {height} dp · Página {page + 1} de {pages.length}
    </Text>
  </>;
}

export function WidgetPreview({ target, initialKey, bridge, close, submit }: Props) {
  const [rows, setRows] = useState<Row[]>();
  const [widgets, setWidgets] = useState<Installed[]>([]);
  const [id, setId] = useState<number | undefined>(target.id || undefined);
  const [key, select] = useState(initialKey);
  const [sizeIndex, resize] = useState(target.compact ? 0 : 3);
  const [available, setAvailable] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, notify] = useState('');
  const [revision, reload] = useState(0);
  const [choosing, choose] = useState(false);
  const size = sizes[sizeIndex]!;
  const row = rows?.find(item => item.shelf.key === key) ?? rows?.[0];
  const destination = widgets.find(item => item.id === id);
  const widgetId = destination?.id ?? 0;

  useEffect(() => {
    let active = true;
    let seq = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const version = ++seq;
      try {
        const [data, list] = await Promise.all([catalog(target.sort), bridge.widgets()]);
        if (!active || version !== seq) return;
        const installed: Installed[] = list.map(item => JSON.parse(item));
        const preferred = installed.find(item => item.id === target.id)
          ?? installed.find(item => initialKey && item.key === initialKey) ?? installed[0];
        setWidgets(installed);
        setId(old => old ?? preferred?.id ?? 0);
        select(old => old ?? preferred?.key ?? data[0]?.shelf.key);
        setRows(data);
      } catch {
        if (active && version === seq) notify('No se pudo cargar la vista previa. Pulsa Recargar.');
      }
    }
    void refresh();
    const db = addDatabaseChangeListener(({tableName}) => {
      if (tableName === 'books' || tableName === 'book_categories' || tableName.startsWith('library_')) {
        clearTimeout(timer);
        timer = setTimeout(refresh, 180);
      }
    });
    const app = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { active = false; clearTimeout(timer); db.remove(); app.remove(); };
  }, [bridge, target.id, target.sort, initialKey, revision]);

  function send() {
    if (busy || !row) return;
    setBusy(true);
    notify('');
    submit({
      selection: { ...target, id: widgetId, key: row.shelf.key, name: row.shelf.name, width: size.width, compact: size.compact },
      preview: true,
      done: ok => {
        setBusy(false);
        notify(ok ? (widgetId ? 'Widget actualizado en inicio.' : 'Confirma la solicitud en Android.')
          : 'No se pudo actualizar el widget. Comprueba el destino.');
        reload(v => v + 1);
      },
    });
  }

  return <Modal transparent visible animationType="fade" onRequestClose={() => { if (!busy) close(); }}>
    <SurfaceScheme.Provider value="dark">
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.heading}>
            <Text type="subtitle" style={{ flex: 1 }}>Vista previa</Text>
            <Text type="smallBold" themeColor="accent">✦ DEV</Text>
          </View>
          <ScrollView contentContainerStyle={styles.body} style={{flexShrink: 1}}
            onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
            <SegmentedControl appearance="dark" tintColor="#564369" values={sizes.map(s => s.name)} selectedIndex={sizeIndex}
              enabled={!busy} onChange={event => { resize(event.nativeEvent.selectedSegmentIndex); notify(''); }} />
            {row && available > 0 && <Frame key={row.shelf.key + size.name} row={row} size={size}
              available={available} change={() => choose(v => !v)} />}
            {!row && <Text>{rows ? 'No hay estantes con libros.' : 'Cargando estantes…'}</Text>}
            {row && <Button title={row.shelf.name + '  ·  ' + (choosing ? 'Cerrar lista' : 'Cambiar estante')}
              variant="secondary" size="small" disabled={busy} onPress={() => choose(v => !v)} />}
            {choosing && rows?.map(item => <Pressable key={item.shelf.key} disabled={busy} accessibilityRole="radio"
              accessibilityState={{ checked: row?.shelf.key === item.shelf.key }}
              style={styles.item} onPress={() => { select(item.shelf.key); choose(false); notify(''); }}>
              <Text style={{flex: 1}}>{item.shelf.name}</Text>
              <Text type="small" themeColor="accentLavender">{item.group === 'category' ? 'Categoría' : 'Estado'} · {item.books.length}</Text>
            </Pressable>)}
            <Text type="smallBold" themeColor="accent">Destino en la pantalla de inicio</Text>
            <View style={styles.options}>
              {[...widgets, { id: 0, name: 'Nuevo' }].map(item =>
                <Button key={item.id} size="small" disabled={busy} variant={widgetId === item.id ? 'primary' : 'ghost'}
                  title={item.id ? '#' + item.id + ' · ' + (item.name ?? 'Sin estante') : '+ Nuevo'}
                  onPress={() => { setId(item.id); notify(''); }} />)}
            </View>
            <Text type="small" themeColor="textMuted">El marco y los botones se simulan. El tamaño final se ajusta desde Android.</Text>
            {!!message && <Text type="small" accessibilityLiveRegion="polite">{message}</Text>}
          </ScrollView>
          <Button disabled={!row || busy} loading={busy} title={widgetId ? 'Actualizar widget #' + widgetId : 'Añadir a inicio'} onPress={send} />
          <View style={styles.heading}>
            <Button size="small" variant="ghost" title="Recargar" disabled={busy} onPress={() => { notify(''); reload(v => v + 1); }} />
            <Button size="small" variant="secondary" title="Volver" disabled={busy} onPress={close} />
          </View>
        </View>
      </View>
    </SurfaceScheme.Provider>
  </Modal>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#04030be6', alignItems: 'center', justifyContent: 'center', padding: 12 },
  sheet: { backgroundColor: '#1b1726', width: '100%', maxWidth: 846, maxHeight: '96%', padding: 16, gap: 12,
    borderRadius: 24, borderColor: '#4d4058', borderWidth: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  body: { gap: 12, paddingBottom: 4 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10, borderBottomWidth: 1, borderColor: '#483d57' },
  frame: { backgroundColor: '#100D1C', borderColor: '#544357', borderWidth: 1, borderRadius: 18, paddingHorizontal: 8, paddingTop: 13, paddingBottom: 3, overflow: 'hidden' },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  footer: { height: 38, alignItems: 'center', flexDirection: 'row' },
  jump: { width: 32, height: 24, paddingHorizontal: 1, justifyContent: 'center' },
  goldLine: { flex: 1, height: 1, backgroundColor: '#D5A85F99' },
  ornament: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 },
  stars: { color: '#F2D18A', fontSize: 12, paddingHorizontal: 4 },
  label: { textAlign: 'left', fontFamily: 'serif', letterSpacing: .7, color: '#f2d18a', fontSize: 14 },
});
