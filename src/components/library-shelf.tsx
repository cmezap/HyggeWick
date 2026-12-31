import { PendingArtwork, ShelfImage as Image } from './shelf-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedReaction } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  ShelfBoard, ShelfBookArt, ShelfCabinetBacking, ShelfCabinetCrown, ShelfCabinetPosts, ShelfContactShadow,
  seriesSpineAccent, shelfBoardFootprint,
} from '@/components/shelf-art';
import { shelfDecorationArt } from '@/components/shelf-decoration-art';
import { getShelfLightEmitters, ShelfBookReflection, ShelfLighting } from '@/components/shelf-decoration-light';
import { ShelfDropHighlight, ShelfRailNode, useShelfRailDrag } from '@/components/shelf-rail-drag';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui';
import type { Book } from '@/features/library/book-repository';
import type { CabinetDecorationId, LibraryShelf, ShelfDecorationId } from '@/features/library/library-shelves';
import { shelfSectionLabels, type ShelfDrop, type ShelfLayout, type ShelfNodeKey, type ShelfSectionKey } from '@/features/library/shelf-layout';
import { measureShelfRail, shelfDecorationOffset, shelfSectionHeaderHeight, type ShelfRailCell, type ShelfRailGeometry } from '@/features/library/shelf-rail-layout';
import { SurfaceScheme } from '@/hooks/use-theme';
import { Borders, Colors, Layout, Radii, Spacing, Typography } from '@/theme';

const boardFootprint = shelfBoardFootprint - shelfDecorationOffset;

export type ShelfAnchor = ComponentRef<typeof Pressable>;
type ShelfEdit = {
  saving: boolean;
  onRemoveSection: (key: ShelfSectionKey) => void;
  onSave: () => void;
  onCancel: () => void;
};
type Props = {
  shelf: LibraryShelf;
  books: readonly Book[];
  layout: ShelfLayout;
  viewportWidth: number;
  compact: boolean;
  sizeScale?: number;
  index: number;
  last: boolean;
  cabinetDecorations: readonly CabinetDecorationId[];
  snapshot?: ShelfRailGeometry;
  editing?: ShelfEdit;
  onOpen: (book: Book) => void;
  onEdit: () => void;
  onManageBooks?: () => void;
  onMove: (key: ShelfNodeKey, drop: ShelfDrop) => void;
  onOptions: (anchor: ShelfAnchor, book?: Book) => void;
  onAddSection: (anchor: ShelfAnchor) => void;
  onDecorationOptions: (id: ShelfDecorationId, anchor: ShelfAnchor) => void;
};

export function shelfDimensions(viewportWidth: number, compact: boolean, sizeScale = 1) {
  const postWidth = compact ? 14 : 22;
  const railInset = postWidth + (compact ? Spacing.two : Spacing.two + Spacing.one);
  const railWidth = Math.max(1, viewportWidth - railInset * 2);
  return { postWidth, railInset, railWidth, coverWidth: (compact ? 88 : 112) * sizeScale };
}

type ShelfSize = { compact: boolean; viewportWidth: number; sizeScale?: number };

export function ShelfSkeleton({ compact, viewportWidth, sizeScale = 1, first = true, rows = 2 }: ShelfSize & {
  first?: boolean; rows?: number;
}) {
  const { railInset, railWidth, coverWidth } = shelfDimensions(viewportWidth, compact, sizeScale);
  return <SkeletonGroup label="Cargando estantes">
    {first && <View style={{ height: (compact ? Spacing.five + Spacing.two : Spacing.six) - Spacing.half }} />}
    {Array.from({ length: rows }, (_, row) => (
      <View key={row} style={[styles.shelf, { paddingHorizontal: railInset }]}>
        <View style={{ height: styles.heading.minHeight }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, overflow: 'hidden',
          height: Math.round(coverWidth * 1.65), paddingLeft: Spacing.two, marginBottom: 6 + shelfDecorationOffset }}>
          {Array.from({ length: Math.ceil(railWidth / coverWidth) }, (_, index) => (
            <Skeleton key={index} style={{ width: coverWidth, aspectRatio: 2 / 3 }} />
          ))}
        </View>
      </View>
    ))}
  </SkeletonGroup>;
}

// The first batch shares one set so the crown, boards and covers appear together.
// Keep the same provider and native image instances after revealing the shelf.
export function ShelfReveal({ pending, children, ...size }: PropsWithChildren<ShelfSize & {
  first: boolean; pending?: Set<symbol>;
}>) {
  const [images] = useState(() => pending ?? new Set<symbol>());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let frame: number;
    let settled = 0;
    const deadline = Date.now() + 4000;
    function check() {
      // Give a failed custom cover time to mount its fallback.
      settled = images.size ? 0 : settled + 1;
      if (settled >= 2 || Date.now() >= deadline) setReady(true);
      else frame = requestAnimationFrame(check);
    }
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [images]);

  return <>
    <View style={!ready && styles.hiddenShelf} pointerEvents={ready ? 'auto' : 'none'}
      accessibilityElementsHidden={!ready} importantForAccessibility={ready ? 'auto' : 'no-hide-descendants'}>
      <PendingArtwork.Provider value={images}>{children}</PendingArtwork.Provider>
    </View>
    {!ready && <View style={StyleSheet.absoluteFill} pointerEvents="none"><ShelfSkeleton {...size} rows={1} /></View>}
  </>;
}

export function LibraryShelfRow({
  shelf, books, layout, viewportWidth, compact, sizeScale = 1, index, last, cabinetDecorations, snapshot, editing, onOpen, onEdit, onManageBooks, onMove, onOptions, onAddSection, onDecorationOptions,
}: Props) {
  const theme = Colors.dark;
  const { postWidth, railInset, railWidth, coverWidth } = shelfDimensions(viewportWidth, compact, sizeScale);
  const isEditing = Boolean(editing);
  const visibleBooks = editing ? books : shelf.books;
  const geometry = useMemo(
    () => snapshot ?? measureShelfRail(layout, books, visibleBooks, coverWidth, isEditing, sizeScale),
    [snapshot, layout, books, visibleBooks, coverWidth, isEditing, sizeScale],
  );
  const { cells, root, panels, series, height } = geometry;
  const contentWidth = snapshot ? railWidth : Math.max(railWidth, geometry.width + Layout.standardTouchTarget + Spacing.two);
  const addButtonX = contentWidth - Layout.standardTouchTarget - Spacing.two;
  const hitboxes = useMemo(() => ({
    root: geometry.root, panels: geometry.panels, width: geometry.width, height: geometry.height,
    cells: geometry.cells.map((cell) => ({
      key: cell.key, section: cell.section, x: cell.x, y: cell.y,
      width: cell.width, height: cell.height, columnX: cell.columnX, columnWidth: cell.columnWidth,
      stacked: 'book' in cell && cell.presentation === 'stack',
    })),
  }), [geometry]);
  const rail = useShelfRailDrag(hitboxes, railWidth, contentWidth, isEditing, editing?.saving ? undefined : onMove);
  const list = rail.list;
  const offset = rail.offset;
  const [page, setPage] = useState(0);
  const addAnchor = useRef<ShelfAnchor>(null);
  const headingAnchor = useRef<ShelfAnchor>(null);
  const sectionCount = layout.sections.length;
  const previousShelf = useRef({ sectionCount, isEditing });
  const saving = editing?.saving;

  useAnimatedReaction(
    () => Math.floor(offset.value / railWidth),
    (current, previous) => { if (current !== previous) scheduleOnRN(setPage, current); },
  );

  function inWindow({ x, width }: { x: number; width: number }) {
    return editing || (x + width >= (page - 1) * railWidth && x < (page + 3) * railWidth);
  }

  const visibleCells = cells.filter(inWindow);
  const lightEmitters = getShelfLightEmitters(visibleCells);

  useEffect(() => {
    const previous = previousShelf.current;
    const reveal = sectionCount > previous.sectionCount && (isEditing || !previous.isEditing);
    previousShelf.current = { sectionCount, isEditing };
    if (!reveal) return;
    const frame = requestAnimationFrame(() => list.current?.scrollToEnd({ animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [isEditing, list, sectionCount]);

  function moveCell(cell: ShelfRailCell, destination: string) {
    const panel = panels.find(({ key }) => key === destination);
    onMove(cell.key, { section: panel?.key ?? null });
  }

  return (
    <SurfaceScheme.Provider value="dark">
    {index === 0 ? <ShelfCabinetCrown compact={compact} /> : null}
    <View style={[styles.shelf, { paddingHorizontal: railInset }]}>
      <ShelfCabinetBacking index={index} last={last} postWidth={postWidth} />
      <ShelfBoard />
      <ShelfCabinetPosts index={index} last={last} postWidth={postWidth} bluebellVines={cabinetDecorations.includes('bluebell-vines')} />
      <View style={styles.headingRow}>
        <Pressable
          ref={headingAnchor}
          hitSlop={{ top: 6, bottom: 6 }}
          collapsable={false}
          disabled={isEditing}
          onLongPress={() => { if (headingAnchor.current) onOptions(headingAnchor.current); }}
          accessibilityRole="header"
          accessibilityActions={isEditing ? undefined : [{ name: 'edit', label: 'Editar estante' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'edit' && headingAnchor.current) onOptions(headingAnchor.current);
          }}
          style={styles.heading}
        >
          {!!shelf.name && <ThemedText type="smallBold" numberOfLines={1} style={styles.headingName}>{shelf.name}</ThemedText>}
          <ThemedText type="small" themeColor="textMuted" numberOfLines={1} style={Typography.caption}>
            {visibleBooks.length} {visibleBooks.length === 1 ? 'libro' : 'libros'}
          </ThemedText>
        </Pressable>
        <View style={styles.editActions}>
          {editing ? (
            <>
              <View pointerEvents="none" style={[styles.editActionsFrame, { borderColor: theme.borderEmphasized, backgroundColor: theme.surface }]} />
              <IconButton variant="subtle" disabled={saving} accessibilityLabel="Guardar edición"
                accessibilityState={{ busy: saving }} onPress={editing.onSave} style={styles.editAction}
                icon={saving ? <Skeleton style={{ width: 20, height: 20 }} /> :
                  <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                    size={20} tintColor={theme.accent} accessible={false} />} />
              <IconButton variant="subtle" disabled={saving} accessibilityLabel="Cancelar edición"
                onPress={editing.onCancel} style={styles.editAction}
                icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }}
                  size={18} tintColor={theme.textSecondary} accessible={false} />} />
            </>
          ) : onManageBooks ? <IconButton variant="subtle" accessibilityLabel={`Elegir libros para ${shelf.name || 'este estante'}`}
            onPress={onManageBooks} style={styles.editAction}
            icon={<SymbolView name={{ ios: 'books.vertical', android: 'library_add', web: 'library_add' }}
              size={19} tintColor={theme.accentLavender} accessible={false} />} /> : null}
        </View>
      </View>
      <View>
      <ShelfLighting emitters={lightEmitters} rail={rail} railWidth={railWidth} inset={railInset} boardFootprint={boardFootprint} />
      <Animated.ScrollView
        ref={list}
        horizontal
        nestedScrollEnabled
        bounces={false}
        onScroll={rail.onScroll}
        scrollEventThrottle={16}
        style={{ height }}
        contentContainerStyle={{ width: contentWidth, height }}
      >
        {editing ? panels.map((panel, index) => {
          const label = panel.series ?? shelfSectionLabels[panel.kind];
          const rootIndex = root.findIndex(({ key }) => key === panel.key);
          return (
            <ShelfRailNode key={panel.key} id={panel.key} x={panel.x} y={0} rail={rail} style={{ width: panel.width, height }}>
              {panel.kind !== 'decoration' ? (
                <View pointerEvents="none" style={[styles.panel, styles.panelTint, { borderColor: theme.borderEmphasized, borderWidth: Borders.subtle }]} />
              ) : null}
              <ShelfDropHighlight id={panel.key} rail={rail} style={panel.kind === 'decoration'
                ? [styles.decorationDropMarker, { backgroundColor: theme.accent }]
                : [styles.panel, { borderWidth: Borders.selected, borderColor: theme.accent }]} />
              <View style={[styles.panelHeader, panel.kind === 'spacer' && styles.spacerHeader]}>
                <ThemedText type="smallBold" themeColor="textSecondary" numberOfLines={1} style={styles.sectionTitle}>{label}</ThemedText>
              </View>
                  <ShelfRailNode id={panel.key} x={0} y={0} dragOrigin={{ x: panel.x, y: 0 }} rail={rail} moves style={styles.sectionHandle} layer={1}>
                    <View
                      accessible
                      accessibilityLabel={`Mover subsección ${label} ${index + 1}`}
                      accessibilityActions={[{ name: 'decrement', label: 'Mover a la izquierda' }, { name: 'increment', label: 'Mover a la derecha' }]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        if (saving) return;
                        if (nativeEvent.actionName === 'decrement' && rootIndex > 0) onMove(panel.key, { section: null, before: root[rootIndex - 1]?.key });
                        if (nativeEvent.actionName === 'increment' && rootIndex < root.length - 1) onMove(panel.key, { section: null, before: root[rootIndex + 2]?.key });
                      }}
                      style={styles.sectionHandle}
                    >
                      <SymbolView name={{ ios: 'line.3.horizontal', android: 'drag_indicator', web: 'drag_indicator' }} size={17} tintColor={theme.textSecondary} accessible={false} />
                    </View>
                  </ShelfRailNode>
                  <View style={styles.sectionActions}>
                    <IconButton variant="subtle" disabled={saving} style={styles.sectionButton} accessibilityLabel={`Quitar subsección ${label}`}
                      icon={<SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={15} tintColor={theme.textSecondary} />}
                      onPress={() => editing.onRemoveSection(panel.key)} />
                  </View>
            </ShelfRailNode>
          );
        }) : null}
        {series.filter(inWindow).map(({ key, title, x, width }) => {
          const accent = seriesSpineAccent(title);
          return (
            <View key={key} pointerEvents="none" style={[styles.seriesLabel, { left: x, width }]}>
              <View style={[styles.seriesRule, { backgroundColor: accent }]} />
              <ThemedText numberOfLines={1} type="smallBold" style={[styles.seriesTitle, { color: accent }]}>
                {title}
              </ThemedText>
              <View style={[styles.seriesRule, { backgroundColor: accent }]} />
            </View>
          );
        })}
        {visibleCells.map((cell) => {
          const artworkOverlay = 'book' in cell && lightEmitters.length > 0
            ? <ShelfBookReflection cell={cell} emitters={lightEmitters} rail={rail} railWidth={railWidth} />
            : undefined;
          return (
            <ShelfRailNode
              key={cell.key} id={cell.key} section={cell.section} x={cell.x} y={cell.y} layer={3}
              rail={rail} moves={!snapshot && (isEditing || 'decoration' in cell)}
              onDragStart={!isEditing && 'decoration' in cell ? onEdit : undefined}
              style={{ width: cell.width, height: cell.height }}
            >
              {'decoration' in cell ? <ShelfContactShadow decoration /> :
                height - shelfDecorationOffset - cell.y - cell.height <= Spacing.two ? <ShelfContactShadow /> : null}
              {'decoration' in cell ? (
                <View
                  accessible={isEditing}
                  accessibilityLabel={shelfDecorationArt[cell.decoration].label}
                  accessibilityActions={isEditing ? [
                    { name: 'main', label: 'Mover a la repisa principal' },
                    ...panels.filter(({ kind }) => kind !== 'spacer')
                      .map(({ key, kind }, index) => ({ name: key, label: `Mover a ${shelfSectionLabels[kind]} ${index + 1}` })),
                  ] : undefined}
                  onAccessibilityAction={({ nativeEvent }) => { if (isEditing && !saving) moveCell(cell, nativeEvent.actionName); }}
                  style={styles.object}
                >
                  <ShelfObjectButton
                    label={`Opciones de ${shelfDecorationArt[cell.decoration].label}`}
                    onPress={(anchor) => onDecorationOptions(cell.decoration, anchor)}
                    onEdit={isEditing ? undefined : onEdit}
                  >
                    <DecorArtwork id={cell.decoration} />
                  </ShelfObjectButton>
                </View>
              ) : editing ? (
                <View
                  accessible
                  accessibilityLabel={cell.book.title}
                  accessibilityActions={[
                    { name: 'main', label: 'Mover a la repisa principal' },
                    ...panels.filter(({ kind }) => kind !== 'decoration' && kind !== 'spacer')
                      .map(({ key, kind }, index) => ({ name: key, label: `Mover a ${shelfSectionLabels[kind]} ${index + 1}` })),
                  ]}
                  onAccessibilityAction={({ nativeEvent }) => { if (!saving) moveCell(cell, nativeEvent.actionName); }}
                  style={styles.object}
                >
                  <ShelfBookArt sizeScale={sizeScale} cell={cell} artworkOverlay={artworkOverlay} />
                </View>
              ) : (
                <ShelfObjectButton label={`Abrir ${cell.book.title}`} onPress={() => onOpen(cell.book)} onHold={(anchor) => onOptions(anchor, cell.book)}>
                  <ShelfBookArt sizeScale={sizeScale} cell={cell} artworkOverlay={artworkOverlay} />
                </ShelfObjectButton>
              )}
            </ShelfRailNode>
          );
        })}
        {editing ? [...root, { key: null, x: Math.min(geometry.width, addButtonX) }].map(({ key, x }) => (
          <ShelfDropHighlight key={key ?? 'end'} id={key} rail={rail} style={[styles.marker, { left: x - 3, backgroundColor: theme.accent }]} />
        )) : null}
        {!snapshot && <Pressable
          ref={addAnchor}
          collapsable={false}
          accessibilityRole="button"
          accessibilityLabel={`Añadir subsección en ${shelf.name || 'este estante'}`}
          disabled={saving}
          onPress={() => { if (addAnchor.current) onAddSection(addAnchor.current); }}
          style={[styles.add, { left: addButtonX }]}
        >
          <SymbolView name={{ ios: 'plus.circle', android: 'add_circle_outline', web: 'add_circle_outline' }} size={28} tintColor={theme.accentLavender} accessible={false} />
        </Pressable>}
      </Animated.ScrollView>
      </View>
    </View>
    </SurfaceScheme.Provider>
  );
}

function ShelfObjectButton({ label, onPress, onHold, onEdit, children }: PropsWithChildren<{
  label: string; onPress: (anchor: ShelfAnchor) => void; onHold?: (anchor: ShelfAnchor) => void;
  onEdit?: () => void;
}>) {
  const anchor = useRef<ShelfAnchor>(null);
  return (
    <Pressable ref={anchor} collapsable={false} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={onHold || onEdit ? 'Mantén pulsado para editar el estante' : undefined}
      accessibilityActions={onHold || onEdit ? [{ name: 'edit', label: 'Editar estante' }] : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName !== 'edit') return;
        if (onEdit) onEdit();
        else if (anchor.current) onHold?.(anchor.current);
      }}
      onPress={() => { if (anchor.current) onPress(anchor.current); }}
      onLongPress={onHold ? () => { if (anchor.current) onHold(anchor.current); } : undefined}
      style={({ pressed }) => [styles.object, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

function DecorArtwork({ id }: { id: ShelfDecorationId }) {
  return <Image source={shelfDecorationArt[id].source} contentFit="contain" contentPosition="bottom" accessible={false} style={StyleSheet.absoluteFill} />;
}

const styles = StyleSheet.create({
  hiddenShelf: { opacity: 0 },
  shelf: { paddingTop: Spacing.one, paddingBottom: boardFootprint },
  headingRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: Spacing.two, paddingHorizontal: Spacing.two,
  },
  heading: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: Spacing.two },
  headingName: { ...Typography.caption, flexShrink: 1, opacity: 0.9 },
  editActions: { flexDirection: 'row', width: Layout.minimumTouchTarget * 2 },
  editActionsFrame: { ...StyleSheet.absoluteFill, borderWidth: Borders.subtle, borderRadius: Radii.small },
  editAction: { width: Layout.minimumTouchTarget, height: Layout.minimumTouchTarget },
  panel: { ...StyleSheet.absoluteFill, borderRadius: Radii.medium },
  panelTint: { backgroundColor: '#FFFFFF16' },
  decorationDropMarker: {
    position: 'absolute', left: Spacing.two, right: Spacing.two, bottom: Spacing.one,
    height: Borders.selected, borderRadius: Radii.pill,
  },
  panelHeader: { height: shelfSectionHeaderHeight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.five },
  spacerHeader: { marginTop: shelfSectionHeaderHeight, paddingHorizontal: Spacing.one },
  sectionTitle: { ...Typography.caption, maxWidth: '100%' },
  sectionHandle: { width: 32, height: shelfSectionHeaderHeight, alignItems: 'center', justifyContent: 'center' },
  sectionActions: { position: 'absolute', right: 0, top: 0, flexDirection: 'row' },
  sectionButton: { width: 30, height: shelfSectionHeaderHeight },
  object: { flex: 1 },
  seriesLabel: { position: 'absolute', top: Spacing.half, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  seriesRule: { flex: 1, height: Borders.subtle, opacity: 0.58 },
  seriesTitle: { ...Typography.caption, ...Typography.literary, maxWidth: '87%' },
  add: {
    position: 'absolute', bottom: Spacing.one + shelfDecorationOffset, width: Layout.standardTouchTarget,
    height: Layout.standardTouchTarget, alignItems: 'center', justifyContent: 'center',
  },
  marker: { position: 'absolute', top: shelfSectionHeaderHeight, bottom: Spacing.one, width: Borders.selected, zIndex: 6 },
  pressed: { opacity: 0.76 },
});
