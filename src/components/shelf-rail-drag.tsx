import { type PropsWithChildren } from 'react';
import { ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useFrameCallback, useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { findShelfDrop, type ShelfRailHitboxes } from '@/features/library/shelf-rail-layout';
import type { ShelfDrop, ShelfNodeKey, ShelfSectionKey } from '@/features/library/shelf-layout';

const edge = 48;
const maxSpeed = 520;
const holdDuration = 240;
const postHoldSlop = 6;
type ActiveDrag = {
  key: ShelfNodeKey; x: number; y: number; offset: number;
  nodeX: number; nodeY: number;
  startX: number; startY: number; dx: number; dy: number;
  viewport: { x: number; y: number } | null;
  viewportDx: number; viewportDy: number;
  hasMoved: boolean; target: ShelfDrop | null;
};

export function shelfNodeDragOffset(
  moving: ActiveDrag | null, offset: number, id: ShelfNodeKey, section: ShelfSectionKey | null | undefined, x: number, y: number,
) {
  'worklet';
  if (!moving || (moving.key !== id && moving.key !== section)) return { x: 0, y: 0 };
  const isActive = moving.key === id;
  return {
    x: moving.dx - moving.viewportDx + offset - moving.offset + (isActive ? moving.nodeX - x : 0),
    y: isActive && !moving.key.startsWith('section:') ? moving.dy - moving.viewportDy + moving.nodeY - y : 0,
  };
}

function targetForDrag(hitboxes: ShelfRailHitboxes, moving: ActiveDrag, offset: number): ShelfDrop | null {
  'worklet';
  return findShelfDrop(
    hitboxes, moving.key,
    moving.x + moving.dx - moving.viewportDx + offset - moving.offset,
    moving.y + moving.dy - moving.viewportDy,
  );
}

export function useShelfRailDrag(
  hitboxes: ShelfRailHitboxes, viewportWidth: number, contentWidth: number, editing: boolean,
  onDrop?: (key: ShelfNodeKey, drop: ShelfDrop) => void,
) {
  const list = useAnimatedRef<ScrollView>();
  const offset = useSharedValue(0);
  const drag = useSharedValue<ActiveDrag | null>(null);
  const onScroll = useAnimatedScrollHandler((event) => { offset.value = event.contentOffset.x; });

  const { setActive: setAutoScroll } = useFrameCallback(({ timeSincePreviousFrame }) => {
    const moving = drag.value;
    if (!moving) return;
    const frame = moving.viewport ? measure(list) : null;
    const viewportDx = frame && moving.viewport ? frame.pageX - moving.viewport.x : moving.viewportDx;
    const viewportDy = frame && moving.viewport ? frame.pageY - moving.viewport.y : moving.viewportDy;
    const nextDrag = { ...moving, viewportDx, viewportDy };
    const before = offset.value;
    let next = before;
    if (moving.hasMoved && timeSincePreviousFrame) {
      const pointer = moving.x + moving.dx - viewportDx - moving.offset;
      const pressure = Math.max(0, pointer - viewportWidth + edge) - Math.max(0, edge - pointer);
      const speed = Math.max(-1, Math.min(1, pressure / edge)) * maxSpeed;
      next = Math.max(0, Math.min(contentWidth - viewportWidth, before + speed * Math.min(32, timeSincePreviousFrame) / 1000));
    }
    if (next !== before) {
      offset.value = next;
      scrollTo(list, next, 0, false);
    }
    if (next !== before || viewportDx !== moving.viewportDx || viewportDy !== moving.viewportDy) {
      drag.value = { ...nextDrag, target: moving.hasMoved ? targetForDrag(hitboxes, nextDrag, next) : null };
    }
  }, false);

  return { list, offset, drag, hitboxes, editing, onScroll, onDrop, setAutoScroll };
}

export type ShelfRailDrag = ReturnType<typeof useShelfRailDrag>;

export function ShelfRailNode({
  id, section, x, y, layer = 0, moves, rail, style, children, dragOrigin, onDragStart,
}: PropsWithChildren<{
  id: ShelfNodeKey; section?: ShelfSectionKey | null; x: number; y: number;
  layer?: number; moves?: boolean; rail: ShelfRailDrag; style?: StyleProp<ViewStyle>;
  dragOrigin?: { x: number; y: number };
  onDragStart?: () => void;
}>) {
  if (!moves && !rail.editing) {
    return <Animated.View style={[{ position: 'absolute', left: x, top: y, zIndex: layer }, style]}>{children}</Animated.View>;
  }
  return <AnimatedShelfRailNode {...{ id, section, x, y, layer, moves, rail, style, children, dragOrigin, onDragStart }} />;
}

function AnimatedShelfRailNode({
  id, section, x, y, layer, moves, rail, style, children, dragOrigin, onDragStart,
}: Parameters<typeof ShelfRailNode>[0] & { layer: number }) {
  const { list, drag, offset, hitboxes, onDrop, setAutoScroll } = rail;
  const originX = dragOrigin?.x ?? x;
  const originY = dragOrigin?.y ?? y;
  const pan = Gesture.Pan()
    .enabled(Boolean(moves && onDrop))
    .maxPointers(1)
    .activateAfterLongPress(holdDuration)
    // Motion before the timer should fail the gesture and leave the swipe to the scroll view.
    .minDistance(24)
    .onStart((event) => {
      if (drag.value) return;
      const frame = measure(list);
      drag.value = {
        key: id, x: originX + event.x, y: originY + event.y, nodeX: originX, nodeY: originY, offset: offset.value,
        startX: event.absoluteX, startY: event.absoluteY, dx: 0, dy: 0,
        viewport: frame ? { x: frame.pageX, y: frame.pageY } : null,
        viewportDx: 0, viewportDy: 0, hasMoved: false, target: null,
      };
      scheduleOnRN(setAutoScroll, true);
      if (onDragStart) scheduleOnRN(onDragStart);
    })
    .onUpdate(({ absoluteX, absoluteY }) => {
      const moving = drag.value;
      if (moving?.key !== id) return;
      const dx = absoluteX - moving.startX;
      const dy = absoluteY - moving.startY;
      if (!moving.hasMoved && dx * dx + dy * dy < postHoldSlop * postHoldSlop) return;
      const next = { ...moving, dx, dy, hasMoved: true };
      drag.value = { ...next, target: targetForDrag(hitboxes, next, offset.value) };
    })
    .onEnd((_event, success) => {
      const moving = drag.value;
      if (!success || moving?.key !== id || !moving.hasMoved || !onDrop) return;
      const frame = moving.viewport ? measure(list) : null;
      const next = frame && moving.viewport
        ? { ...moving, viewportDx: frame.pageX - moving.viewport.x, viewportDy: frame.pageY - moving.viewport.y }
        : moving;
      const target = targetForDrag(hitboxes, next, offset.value);
      if (target) scheduleOnRN(onDrop, id, target);
    })
    .onFinalize(() => {
      if (drag.value?.key !== id) return;
      drag.value = null;
      scheduleOnRN(setAutoScroll, false);
    });

  const movingStyle = useAnimatedStyle(() => {
    const moving = drag.value;
    const follows = !dragOrigin && moving && (moving.key === id || moving.key === section);
    const translation = follows ? shelfNodeDragOffset(moving, offset.value, id, section, x, y) : { x: 0, y: 0 };
    return {
      zIndex: follows ? layer + 12 : layer,
      transform: [{ translateX: translation.x }, { translateY: translation.y }],
    };
  });
  const node = (
    <Animated.View collapsable={false} style={[{ position: 'absolute', left: x, top: y }, style, movingStyle]}>
      {children}
    </Animated.View>
  );
  return moves ? <GestureDetector gesture={pan}>{node}</GestureDetector> : node;
}

export function ShelfDropHighlight({ id, rail, style }: {
  id: ShelfNodeKey | null; rail: ShelfRailDrag; style: StyleProp<ViewStyle>;
}) {
  const { drag } = rail;
  const visibility = useAnimatedStyle(() => {
    const target = drag.value?.target;
    return { opacity: target && (target.section ? target.section === id : (target.before ?? null) === id) ? 1 : 0 };
  });
  return <Animated.View pointerEvents="none" style={[style, visibility]} />;
}
