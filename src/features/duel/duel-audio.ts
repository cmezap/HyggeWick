import { requireOptionalNativeModule } from 'expo';
import type { AudioPlayer } from 'expo-audio';
import Storage from 'expo-sqlite/kv-store';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { guardians, type Cue } from './sound-events';

// Older development clients can still enter the duel before their next native build.
const audio: typeof import('expo-audio') | null =
  Platform.OS === 'web' || requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;
const preference = 'duel.sound.muted';

// The loop copies omit the silent lead-ins and tails of the original MP3s.
const music: Record<typeof guardians[number], number> = {
  moth: require('../../../assets/music/loops/midnight_in_the_archives.mp3'),
  ghost: require('../../../assets/music/loops/midnight_manuscript_shuffle.mp3'),
  dragon: require('../../../assets/music/loops/creatures_in_the_margins.mp3'),
};

// Reuse five independent channels so that the result, impact and reaction can overlap.
const clips: Record<Cue, [source: number, channel: number, gain: number]> = {
  'flame': [require('../../../assets/audio/duel/flame.mp3'), 0, 0.72],
  'shield': [require('../../../assets/audio/duel/shield.mp3'), 0, 0.68],
  'flash': [require('../../../assets/audio/duel/flash.mp3'), 0, 0.68],
  'open': [require('../../../assets/audio/duel/open.mp3'), 0, 0.58],
  'victory': [require('../../../assets/audio/duel/victory.mp3'), 0, 0.6],
  'defeat': [require('../../../assets/audio/duel/defeat.mp3'), 0, 0.63],
  'button': [require('../../../assets/audio/duel/button.mp3'), 1, 0.42],
  'tick': [require('../../../assets/audio/duel/tick.mp3'), 1, 0.52],
  'perfect': [require('../../../assets/audio/duel/perfect.mp3'), 1, 0.36],
  'good': [require('../../../assets/audio/duel/good.mp3'), 1, 0.36],
  'miss': [require('../../../assets/audio/duel/miss.mp3'), 1, 0.52],
  'reward': [require('../../../assets/audio/duel/reward.mp3'), 1, 0.45],
  'flame-hit': [require('../../../assets/audio/duel/flame-hit.mp3'), 2, 0.65],
  'flash-hit': [require('../../../assets/audio/duel/flash-hit.mp3'), 2, 0.62],
  'hurt': [require('../../../assets/audio/duel/hurt.mp3'), 2, 0.45],
  'block': [require('../../../assets/audio/duel/block.mp3'), 3, 0.56],
  'draw': [require('../../../assets/audio/duel/draw.mp3'), 4, 0.14],
  'moth-attack': [require('../../../assets/audio/duel/moth-attack.mp3'), 4, 0.76],
  'moth-hurt': [require('../../../assets/audio/duel/moth-hurt.mp3'), 3, 0.43],
  'moth-fall': [require('../../../assets/audio/duel/moth-fall.mp3'), 3, 0.58],
  'ghost-attack': [require('../../../assets/audio/duel/ghost-attack.mp3'), 4, 0.76],
  'ghost-hurt': [require('../../../assets/audio/duel/ghost-hurt.mp3'), 3, 0.43],
  'ghost-fall': [require('../../../assets/audio/duel/ghost-fall.mp3'), 3, 0.58],
  'dragon-attack': [require('../../../assets/audio/duel/dragon-attack.mp3'), 4, 0.59],
  'dragon-hurt': [require('../../../assets/audio/duel/dragon-hurt.mp3'), 3, 0.43],
  'dragon-fall': [require('../../../assets/audio/duel/dragon-fall.mp3'), 3, 0.58],
};

export const DuelSounds = createContext({
  play: (_cue: Cue) => {},
  stop: (_cue: Cue) => {},
});

export function useDuelAudio(level: number | undefined, fighting: boolean) {
  const channels = useRef(new Map<number, { player: AudioPlayer; cue: Cue }>());
  const soundtrack = useRef<AudioPlayer | null>(null);
  const [muted, setMuted] = useState<boolean | null>(null);
  const enabled = useRef(false);

  const stop = useCallback((cue?: Cue) => {
    if (!cue) soundtrack.current?.pause();
    for (const entry of channels.current.values()) {
      if (!cue || entry.cue === cue) entry.player.pause();
    }
  }, []);

  const resumeMusic = useCallback(() => {
    if (enabled.current && AppState.currentState === 'active') soundtrack.current?.play();
  }, []);

  const play = useCallback((cue: Cue) => {
    if (!audio || !enabled.current || AppState.currentState !== 'active') return;
    const [source, channel, volume] = clips[cue];
    try {
      const entry = channels.current.get(channel);
      const player = entry?.player ?? audio.createAudioPlayer(null);
      channels.current.set(channel, { player, cue });
      player.replace(source);
      player.volume = volume;
      player.play();
    } catch (error) {
      if (__DEV__) console.warn('No se pudo reproducir el efecto', cue, error);
    }
  }, []);

  useEffect(() => {
    if (!audio) return;
    let current = true;
    const players = channels.current;
    void Storage.getItemAsync(preference).catch(() => null).then(value => {
      if (!current) return;
      enabled.current = value !== '1';
      setMuted(!enabled.current);
    });
    void audio.setAudioModeAsync({
      interruptionMode: 'mixWithOthers', playsInSilentMode: false, shouldPlayInBackground: false,
    }).catch(() => {});
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') stop();
      else resumeMusic();
    });
    return () => {
      current = false;
      enabled.current = false;
      listener.remove();
      for (const { player } of players.values()) player.release();
      players.clear();
    };
  }, [stop, resumeMusic]);

  // The same player spans all turns and trials. Muting pauses it without losing position.
  const track = fighting && level !== undefined ? music[guardians[level]] : undefined;
  const preferenceReady = muted !== null;
  useEffect(() => {
    if (!audio || !preferenceReady || track === undefined) return;
    try {
      const player = audio.createAudioPlayer(track);
      soundtrack.current = player;
      player.loop = true;
      player.volume = 0.15;
      resumeMusic();
    } catch (error) {
      if (__DEV__) console.warn('No se pudo reproducir la música del duelo', error);
    }
    return () => {
      soundtrack.current?.pause();
      soundtrack.current?.release();
      soundtrack.current = null;
    };
  }, [track, preferenceReady, resumeMusic]);

  useEffect(() => {
    if (!audio || level === undefined) return;
    const engine = audio;
    const boss = guardians[level];
    // Loading sound is optional. A slow asset must never hold the launch screen open.
    let active = true;
    const sources = (Object.keys(clips) as Cue[]).filter(key =>
      !guardians.some(name => key.startsWith(name + '-')) || key.startsWith(boss + '-')
    ).map(key => clips[key][0]);
    async function clear(source: number) {
      try { await engine.clearPreloadedSource(source); } catch { /* Already released. */ }
    }
    async function prepare(source: number) {
      try {
        await engine.preload(source);
        if (!active) await clear(source);
      } catch { /* The player can still load the bundled file on demand. */ }
    }
    sources.forEach(prepare);
    return () => {
      active = false;
      sources.forEach(clear);
    };
  }, [level]);

  function toggle() {
    if (muted === null) return;
    enabled.current = muted;
    setMuted(!muted);
    if (muted) {
      play('button');
      resumeMusic();
    } else stop();
    void Storage.setItemAsync(preference, muted ? '0' : '1').catch(() => {});
  }

  return { play, stop, muted, toggle };
}
