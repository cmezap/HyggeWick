import { Image } from 'expo-image';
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

export function ShelfCabinetPosts({ first, last, postWidth, bluebellVines }: {
  first: boolean; last: boolean; postWidth: number; bluebellVines: boolean;
}) {
  return (
    <View pointerEvents="none" style={[styles.cabinetBounds, styles.postBounds, first && styles.cabinetTop, last && styles.cabinetBottom]}>
      {(['left', 'right'] as const).map((side) => (
        <View key={side} style={[styles.post, { [side]: 0, width: postWidth }, side === 'right' && styles.rightPost]}>
          <Image source={postSource} accessible={false} contentFit="fill" style={StyleSheet.absoluteFill} />
          {bluebellVines ? (
            <>
              <Image source={flowerHaloSource} tintColor="#83A8FF" accessible={false} contentFit="fill"
                style={[styles.flowerHalo, styles.upperFlowerHalo]} />
              <Image source={flowerHaloSource} tintColor="#83A8FF" accessible={false} contentFit="fill"
                style={[styles.flowerHalo, styles.lowerFlowerHalo]} />
              <Image source={cabinetDecorationArt['bluebell-vines'].source} accessible={false} contentFit="fill"
                style={[styles.postVine, { width: postWidth + Spacing.two + Spacing.one }]} />
            </>
          ) : null}
        </View>
      ))}
    </View>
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

export function ShelfBookArt({ cell, artworkOverlay }: { cell: Extract<ShelfRailCell, { book: unknown }>; artworkOverlay?: ReactNode }) {
  const { book, width, height, presentation } = cell;
  if (presentation === 'cover') {
    return <BookCover book={book} favorite={book.isFavorite} artworkOverlay={artworkOverlay} style={{ width, height }} />;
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
        <ThemedText accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.spineText, styles.spineTitle]}>
          {title}
        </ThemedText>
        {authorLabel ? (
          <ThemedText accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.spineText, styles.spineAuthor]}>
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
  postBounds: { top: -Spacing.one },
  post: { position: 'absolute', top: 0, bottom: 0, backgroundColor: shelfArt.wood },
  rightPost: { transform: [{ scaleX: -1 }] },
  postVine: { position: 'absolute', top: 0, bottom: 0, left: -Spacing.half },
  flowerHalo: { position: 'absolute', width: 42, height: 48, left: -8, opacity: 0.17, transform: [{ translateY: -24 }] },
  upperFlowerHalo: { top: '20%' },
  lowerFlowerHalo: { top: '66%' },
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
  spineTitle: { ...Typography.literary, fontSize: 11, fontWeight: '600', lineHeight: 13 },
  spineAuthor: { ...Typography.interface, fontSize: 8, lineHeight: 10, maxWidth: '80%', opacity: 0.82 },
  volume: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  verticalVolume: { bottom: 6, left: 2, right: 2 },
  horizontalVolume: { right: 9, top: 0, bottom: 0, maxWidth: 26 },
  volumeLabel: { ...Typography.caption, fontSize: 9, lineHeight: 12, fontVariant: ['tabular-nums'] },
});
