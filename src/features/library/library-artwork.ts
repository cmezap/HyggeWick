import { Image, type ImageRef } from 'expo-image';

export const LIBRARY_HERO_IMAGE = require('../../../assets/images/Hero_Biblioteca.png');
export const LIBRARY_CLOUD_OVERLAY = require('../../../assets/images/library-clouds.png');
export const LIBRARY_FAVORITE_FLAME = require('../../../assets/images/favorite-flame.png');

type PreloadedArtwork = {
  hero: ImageRef | null;
  clouds: ImageRef | null;
  favoriteFlame: ImageRef | null;
};

const preloaded: PreloadedArtwork = {
  hero: null,
  clouds: null,
  favoriteFlame: null,
};

let preloadPromise: Promise<void> | null = null;

/** Decodes static library banner and icon artwork into memory once so first entry never flashes. */
export function preloadLibraryArtwork(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = Promise.all([
      Image.loadAsync(LIBRARY_HERO_IMAGE).then((ref) => { preloaded.hero = ref; }).catch(() => {}),
      Image.loadAsync(LIBRARY_CLOUD_OVERLAY).then((ref) => { preloaded.clouds = ref; }).catch(() => {}),
      Image.loadAsync(LIBRARY_FAVORITE_FLAME).then((ref) => { preloaded.favoriteFlame = ref; }).catch(() => {}),
    ]).then(() => {});
  }
  return preloadPromise;
}

export function getLibraryArtworkSources() {
  return {
    hero: preloaded.hero ?? LIBRARY_HERO_IMAGE,
    clouds: preloaded.clouds ?? LIBRARY_CLOUD_OVERLAY,
    favoriteFlame: preloaded.favoriteFlame ?? LIBRARY_FAVORITE_FLAME,
  };
}
