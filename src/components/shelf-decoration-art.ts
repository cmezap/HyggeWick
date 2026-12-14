import type { CabinetDecorationId, ShelfDecorationId } from '@/features/library/library-shelves';

export type ShelfDecorationLight = {
  color: string; x: number; y: number; spread: number; opacity: number;
};

export const cabinetDecorationArt: Record<CabinetDecorationId, { label: string; source: number }> = {
  'bluebell-vines': {
    label: 'Enredadera de campanillas azules',
    source: require('../../assets/images/shelf-cabinet/bluebell-vine-airy-mid.png'),
  },
};

export const shelfDecorationArt: Record<ShelfDecorationId, { label: string; source: number; light?: ShelfDecorationLight }> = {
  'maple-teacup': { label: 'Taza de otoño', source: require('../../assets/images/duel/teacup.png') },
  'frost-quill': { label: 'Tintero de escarcha', source: require('../../assets/images/duel/quill.png') },
  'brass-clock': { label: 'Reloj de cuerda', source: require('../../assets/images/duel/clock.png') },
  'sleeping-kitten': { label: 'Gatito entre páginas', source: require('../../assets/images/duel/kitten.png') },
  'lunar-lantern': { label: 'Farol de luna', source: require('../../assets/images/duel/lantern.png'),
    light: { color: '#FF91CC', x: 0.5, y: 0.54, spread: 2, opacity: 0.3 } },
  'ghost-hourglass': { label: 'Giratiempo espectral', source: require('../../assets/images/duel/hourglass.png'),
    light: { color: '#80F9DA', x: 0.5, y: 0.5, spread: 2, opacity: 0.25 } },
  'dragon-flowers': { label: 'Hortensias del dragón', source: require('../../assets/images/duel/flowers.png'),
    light: { color: '#BDA9FF', x: 0.5, y: 0.5, spread: 2, opacity: 0.25 } },
  'fantasma-lector': { label: 'Fantasma lector', source: require('../../assets/images/shelf-decor/magical-companions/fantasma-lector.png') },
  'hyggewick-lector': {
    label: 'HyggeWick lector', source: require('../../assets/images/shelf-decor/magical-companions/hyggewick-lector.png'),
    light: { color: '#78ABFF', x: 0.52, y: 0.18, spread: 2.1, opacity: 0.25 },
  },
  'dragon-dormilon': {
    label: 'Dragón dormilón', source: require('../../assets/images/shelf-decor/magical-companions/dragon-dormilon.png'),
    light: { color: '#FF9A4D', x: 0.64, y: 0.76, spread: 1.75, opacity: 0.26 },
  },
  'maceta-bioluminiscente': {
    label: 'Maceta bioluminiscente', source: require('../../assets/images/shelf-decor/magical-companions/maceta-bioluminiscente.png'),
    light: { color: '#7BDEB3', x: 0.51, y: 0.43, spread: 2.25, opacity: 0.28 },
  },
  'farol-de-estrellas': {
    label: 'Farol de estrellas', source: require('../../assets/images/shelf-decor/magical-companions/farol-de-estrellas.png'),
    light: { color: '#FFB65B', x: 0.5, y: 0.57, spread: 2.65, opacity: 0.37 },
  },
  'brass-telescope': { label: 'Telescopio', source: require('../../assets/images/shelf-decor/magical-companions/telescopio-astral.png') },
  'terrestrial-globe': { label: 'Globo terráqueo', source: require('../../assets/images/shelf-decor/magical-companions/globo-errante.png') },
  'blue-hydrangeas': {
    label: 'Hortensias azules', source: require('../../assets/images/shelf-decor/magical-companions/hortensias-encantadas.png'),
    light: { color: '#9CA5FF', x: 0.54, y: 0.35, spread: 2.05, opacity: 0.22 },
  },
  'amber-hourglass': {
    label: 'Giratiempo', source: require('../../assets/images/shelf-decor/magical-companions/giratiempo.png'),
    light: { color: '#FFC381', x: 0.49, y: 0.42, spread: 1.8, opacity: 0.22 },
  },
  'ceramic-cat': { label: 'Gato de cerámica', source: require('../../assets/images/shelf-decor/ceramic-cat.png') },
  'desert-succulent': { label: 'Suculenta', source: require('../../assets/images/shelf-decor/desert-succulent.png') },
  'vintage-camera': { label: 'Cámara vintage', source: require('../../assets/images/shelf-decor/vintage-camera.png') },
  'mini-gramophone': { label: 'Gramófono', source: require('../../assets/images/shelf-decor/mini-gramophone.png') },
};
