import { ShelfImage as Image } from './shelf-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BookCover, bookArtworkHash } from '@/components/book-cover';
import { cabinetDecorationArt } from '@/components/shelf-decoration-art';
import { ThemedText } from '@/components/themed-text';
import type { ShelfRailCell } from '@/features/library/shelf-rail-layout';
import { seriesKey, spineBookTitle, spineVolumeLabel } from '@/features/library/shelf-series';
import { Borders, Radii, Spacing, Typography } from '@/theme';
import { shelfArt, shelfScale } from '@/theme/shelf-art';

const tapestrySources = [
  require('../../assets/images/shelf-cabinet/banner-orbits.jpg'),
  require('../../assets/images/shelf-cabinet/banner-comets.jpg'),
  require('../../assets/images/shelf-cabinet/banner-runes.jpg'),
] as const;
const boardSource = require('../../assets/images/shelf-cabinet/violet-ledge.png');
const crownSource = require('../../assets/images/shelf-cabinet/violet-cornice.png');
const postSource = require('../../assets/images/shelf-cabinet/walnut-post.png');
const contactShadowSource = require('../../assets/images/shelf-cabinet/contact-shadow.png');
const flowerHaloSource = require('../../assets/images/shelf-cabinet/light-falloff.png');
const postVines = [
  {
    source: require('../../assets/images/shelf-cabinet/bluebell-vine-airy-high.png'), center: 47,
    upperStem: require('../../assets/images/shelf-cabinet/bluebell-stem-high-upper.png'),
    lowerStem: require('../../assets/images/shelf-cabinet/bluebell-stem-high-lower.png'),
    blooms: [{ x: 0.25, y: 0.22 }, { x: 0.55, y: 0.27 }, { x: 0.59, y: 0.51 }],
  },
  {
    source: cabinetDecorationArt['bluebell-vines'].source, center: 53,
    upperStem: require('../../assets/images/shelf-cabinet/bluebell-stem-mid-upper.png'),
    lowerStem: require('../../assets/images/shelf-cabinet/bluebell-stem-mid-lower.png'),
    blooms: [{ x: 0.64, y: 0.22 }, { x: 0.30, y: 0.52 }, { x: 0.74, y: 0.59 }],
  },
  {
    source: require('../../assets/images/shelf-cabinet/bluebell-vine-airy-low.png'), center: 50,
    upperStem: require('../../assets/images/shelf-cabinet/bluebell-stem-low-upper.png'),
    lowerStem: require('../../assets/images/shelf-cabinet/bluebell-stem-low-lower.png'),
    blooms: [{ x: 0.68, y: 0.75 }, { x: 0.32, y: 0.70 }, { x: 0.44, y: 0.34 }],
  },
] as const;
export const shelfBoardFootprint = 16 * shelfScale;
const boardHeight = 28 * shelfScale;
const spineAuthorLimit = 18;
const spineFinishes = [
  { source: require('../../assets/images/shelf-spines/indigo.png'), background: '#211C31', border: '#514962', accent: '#B9ACD7' },
  { source: require('../../assets/images/shelf-spines/plum.png'), background: '#301924', border: '#674752', accent: '#D9AAAC' },
  { source: require('../../assets/images/shelf-spines/teal.png'), background: '#0D2829', border: '#3E625B', accent: '#9CCCBD' },
] as const;

function spineFinish(seed: string) {
  return spineFinishes[bookArtworkHash(seed) % spineFinishes.length]!;
}

export function seriesSpineAccent(series: string) {
  return spineFinish(seriesKey(series)).accent;
}

export function ShelfCabinetCrown({ compact }: { compact: boolean }) {
  return (
    <View pointerEvents="none" style={[styles.crown, compact && styles.crownCompact]}>
      <Image
        source={crownSource}
        accessible={false}
        contentFit="fill"
        style={[styles.crownArtwork, compact && styles.crownArtworkCompact]}
      />
    </View>
  );
}

export function ShelfCabinetBacking({ index, last, postWidth }: { index: number; last: boolean; postWidth: number }) {
  return (
    <View pointerEvents="none" style={[styles.cabinetBounds, styles.cabinet, index === 0 && styles.cabinetTop, last && styles.cabinetBottom]}>
      <View style={[styles.tapestryInset, { left: postWidth, right: postWidth }]}>
        <Image
          source={tapestrySources[index % tapestrySources.length]}
          contentFit="cover"
          contentPosition="right"
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['#080610F0', '#09061387', '#100C183D', '#100C183D', '#09061387', '#080610F0']}
          locations={[0, 0.07, 0.24, 0.76, 0.93, 1]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['#080610F5', '#08061082', '#100C182E', '#100C182E', '#08061064', '#080610C7']}
          locations={[0, 0.095, 0.28, 0.7, 0.91, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </View>
  );
}

export function ShelfCabinetPosts({ index, last, postWidth, bluebellVines }: {
  index: number; last: boolean; postWidth: number; bluebellVines: boolean;
}) {
  return (
    <View pointerEvents="none" style={[styles.postBounds, index === 0 && styles.cabinetTop, last && styles.cabinetBottom]}>
      {(['left', 'right'] as const).map((side, sideIndex) => (
        <View key={side} style={[styles.post, { [side]: 0, width: postWidth }, side === 'right' && styles.rightPost]}>
          <Image source={postSource} accessible={false} contentFit="fill" style={StyleSheet.absoluteFill} />
          {bluebellVines ? (
            <CabinetPostVine
              postWidth={postWidth}
              variant={(index + sideIndex * 2) % postVines.length}
              connectAbove={index > 0}
              connectBelow={!last}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function CabinetPostVine({ postWidth, variant, connectAbove, connectBelow }: {
  postWidth: number; variant: number; connectAbove: boolean; connectBelow: boolean;
}) {
  const vine = postVines[variant]!;
  const width = Math.round(postWidth * 3.45) * 0.8;
  const height = width * 3;
  const left = (postWidth - width) / 2;
  const flowerTop = `${vine.center}%` as const;
  const stemOffset = height / 2 - height / 36;
  const haloSize = Math.round(width * 0.9);
  const petalHaloSize = Math.round(width * 0.67);
  const [mainBloom] = vine.blooms;
  return (
    <>
      {connectAbove ? (
        <Image source={vine.upperStem} accessible={false} contentFit="fill" style={[styles.postVine, {
          left, width, top: 0, bottom: `${100 - vine.center}%`, marginBottom: stemOffset,
        }]} />
      ) : null}
      {connectBelow ? (
        <Image source={vine.lowerStem} accessible={false} contentFit="fill" style={[styles.postVine, {
          // The next post starts Spacing.one above its row. Overlap its top by one point.
          left, width, top: flowerTop, marginTop: stemOffset, bottom: Spacing.one - 1,
        }]} />
      ) : null}
      <View pointerEvents="none" style={[styles.postVine, {
        width, height, top: flowerTop, marginTop: -height / 2, left,
      }]}>
        <Image source={flowerHaloSource} tintColor="#8AA5F0" accessible={false} contentFit="fill"
          style={[styles.vineFlowerHalo, {
            width: haloSize, height: haloSize, top: height * mainBloom.y - haloSize / 2,
            left: width * mainBloom.x - haloSize / 2,
          }]} />
        <Image source={vine.source} accessible={false} contentFit="contain" style={StyleSheet.absoluteFill} />
        {vine.blooms.map(({ x, y }) => (
          <Image key={y} source={flowerHaloSource} tintColor="#A2B7F6" accessible={false} contentFit="fill"
            style={[styles.vinePetalHalo, {
              width: petalHaloSize, height: petalHaloSize, top: height * y - petalHaloSize / 2,
              left: width * x - petalHaloSize / 2,
            }]} />
        ))}
      </View>
    </>
  );
}

export function ShelfBoard() {
  return (
    <View pointerEvents="none" style={styles.board}>
      <View style={styles.ledgeShadow} />
      <Image
        source={boardSource} contentFit="fill" accessible={false}
        style={styles.boardArtwork}
      />
    </View>
  );
}

export function ShelfContactShadow({ decoration = false }: { decoration?: boolean }) {
  return (
    <View pointerEvents="none" style={[styles.contactShadow, decoration && styles.decorationContactShadow]}>
      <Image source={contactShadowSource} contentFit="fill" accessible={false} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const shelfTextScale = 0.8;

function SpineOrnament({ accent, horizontal, trailing = false }: { accent: string; horizontal: boolean; trailing?: boolean }) {
  return (
    <View pointerEvents="none" style={[
      styles.ornament,
      horizontal ? styles.sideOrnament : styles.uprightOrnament,
      horizontal ? (trailing ? { right: -4 } : { left: -4 }) : (trailing ? { bottom: 4 } : { top: 4 }),
    ]}>
      <View style={[styles.ornamentRule, { backgroundColor: accent }]} />
      <View style={[styles.ornamentDiamond, { backgroundColor: accent }]} />
      <View style={[styles.ornamentRule, { backgroundColor: accent }]} />
    </View>
  );
}

export function ShelfBookArt({ cell, artworkOverlay, sizeScale = 1 }: { sizeScale?: number; cell: Extract<ShelfRailCell, { book: unknown }>; artworkOverlay?: ReactNode }) {
  const { book, width, height, presentation } = cell;
  if (presentation === 'cover') {
    return <BookCover textScale={shelfTextScale * sizeScale} book={book} favorite={book.isFavorite} artworkOverlay={artworkOverlay} style={{ width, height }} />;
  }

  const series = seriesKey(cell.series ?? book.series);
  const { source, background, border, accent } = spineFinish(series || book.id);
  const title = spineBookTitle(book);
  const author = book.author?.trim() ?? '';
  const authorCharacters = Array.from(author);
  const authorLabel = authorCharacters.length > spineAuthorLimit
    ? `${authorCharacters.slice(0, spineAuthorLimit - 1).join('').trimEnd()}…` : author;
  const volume = spineVolumeLabel(book);
  const horizontal = presentation === 'stack';
  const labelStart = 18;
  const labelEnd = volume ? (horizontal ? 39 : 23) : 16;
  const labelWidth = (horizontal ? width : height) - labelStart - labelEnd;
  const titleHeight = horizontal ? height : width - 4;

  return (
    <View style={[styles.spine, { backgroundColor: background, borderColor: border }]}>
      <Image
        source={source}
        contentFit="fill"
        accessible={false}
        style={horizontal ? {
          position: 'absolute', width: height, height: width,
          left: (width - height) / 2, top: (height - width) / 2,
          transform: [{ rotate: '90deg' }],
        } : StyleSheet.absoluteFill}
      />
      {artworkOverlay}
      <SpineOrnament accent={accent} horizontal={horizontal} />
      <View pointerEvents="none" style={[
        styles.spineLabel,
        {
          width: labelWidth, height: titleHeight,
          top: horizontal ? 0 : labelStart + (labelWidth - titleHeight) / 2,
          left: horizontal ? labelStart : (width - labelWidth) / 2,
          transform: [{ rotate: horizontal ? '0deg' : '90deg' }],
        },
      ]}>
        <ThemedText accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.spineText, styles.spineTitle, { fontSize: 11 * shelfTextScale * sizeScale, lineHeight: 13 * shelfTextScale * sizeScale }]}>
          {title}
        </ThemedText>
        {authorLabel ? (
          <ThemedText accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.spineText, styles.spineAuthor, { fontSize: 8 * shelfTextScale * sizeScale, lineHeight: 10 * shelfTextScale * sizeScale }]}>
            {authorLabel}
          </ThemedText>
        ) : null}
      </View>
      {volume ? (
        <View pointerEvents="none" style={[styles.volume, horizontal ? styles.horizontalVolume : styles.verticalVolume]}>
          <ThemedText accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.volumeLabel, { color: accent }]}>
            {volume}
          </ThemedText>
        </View>
      ) : <SpineOrnament accent={accent} horizontal={horizontal} trailing />}
    </View>
  );
}

const styles = StyleSheet.create({
  crown: { paddingTop: Spacing.six, marginBottom: -Spacing.half, zIndex: 1 },
  crownCompact: { paddingTop: Spacing.five + Spacing.two },
  crownArtwork: { width: '102%', height: 28, alignSelf: 'center' },
  crownArtworkCompact: { height: 22 },
  cabinetBounds: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  cabinet: { backgroundColor: '#151322' },
  cabinetTop: { borderTopLeftRadius: Radii.small, borderTopRightRadius: Radii.small },
  cabinetBottom: { borderBottomLeftRadius: Radii.small, borderBottomRightRadius: Radii.small },
  tapestryInset: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  postBounds: { position: 'absolute', left: 0, right: 0, bottom: 0, top: -Spacing.one, overflow: 'visible' },
  post: { position: 'absolute', top: 0, bottom: 0, backgroundColor: shelfArt.wood },
  rightPost: { transform: [{ scaleX: -1 }] },
  postVine: { position: 'absolute' },
  vineFlowerHalo: { position: 'absolute', opacity: 0.18 },
  vinePetalHalo: { position: 'absolute', opacity: 0.13 },
  board: { position: 'absolute', left: 0, right: 0, bottom: 0, height: boardHeight, overflow: 'hidden' },
  boardArtwork: { ...StyleSheet.absoluteFill, left: '-4%', right: '-4%' },
  ledgeShadow: {
    position: 'absolute', left: Spacing.two, right: Spacing.two, bottom: 2, height: 6,
    borderRadius: Radii.pill, backgroundColor: shelfArt.wood, boxShadow: `0 4px 8px ${shelfArt.softShadow}`,
  },
  contactShadow: {
    position: 'absolute', left: 0, right: 0, bottom: -5, height: 10,
  },
  decorationContactShadow: { left: '7%', right: '7%', bottom: -1, height: 8 },
  spine: { flex: 1, borderWidth: Borders.subtle, borderRadius: Radii.small, overflow: 'hidden' },
  ornament: {
    position: 'absolute', width: 24, height: 8, flexDirection: 'row', alignItems: 'center', gap: 3,
  },
  uprightOrnament: { left: '50%', marginLeft: -12 },
  sideOrnament: { top: '50%', marginTop: -4, transform: [{ rotate: '90deg' }] },
  ornamentRule: { flex: 1, height: 1, opacity: 0.65 },
  ornamentDiamond: { width: 5, height: 5, transform: [{ rotate: '45deg' }] },
  spineLabel: { position: 'absolute', justifyContent: 'center' },
  spineText: {
    includeFontPadding: false, textAlign: 'left', color: shelfArt.ink,
  },
  spineTitle: { ...Typography.literary, fontSize: 11 * shelfTextScale, fontWeight: '600', lineHeight: 13 * shelfTextScale },
  spineAuthor: { ...Typography.interface, fontSize: 8 * shelfTextScale, lineHeight: 10 * shelfTextScale, maxWidth: '80%', opacity: 0.82 },
  volume: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  verticalVolume: { bottom: 6, left: 2, right: 2 },
  horizontalVolume: { right: 9, top: 0, bottom: 0, maxWidth: 26 },
  volumeLabel: { ...Typography.caption, fontSize: 9 * shelfTextScale, lineHeight: 12 * shelfTextScale, fontVariant: ['tabular-nums'] },
});
