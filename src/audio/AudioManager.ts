import Phaser from 'phaser';
import { SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { AUDIO, musicForLevel } from './manifest';
import { getVolume, isMuted, setMuted, setVolume } from './mute';

const THROTTLE_MS = 60;

/** Owns all sound. Listens to the bus; every call is a no-op if its file failed to load. */
class AudioManager {
  private game?: Phaser.Game;
  private music?: Phaser.Sound.BaseSound;
  private musicKey = '';
  private lastPlayed = new Map<string, number>();
  private voiceOn = false;

  get muted(): boolean {
    return isMuted();
  }

  get volume(): number {
    return getVolume();
  }

  start(game: Phaser.Game): void {
    this.game = game;
    game.sound.mute = isMuted();
    game.sound.volume = getVolume();
    bus.emit('audio:muted', { muted: isMuted() });

    bus.on('sfx', ({ key }) => this.playSfx(key));
    bus.on('player:died', () => this.playSfx('hurt'));
    bus.on('level:complete', () => this.playSfx('jingle-clear'));
    bus.on('level:started', ({ levelId }) => this.playMusic(musicForLevel(levelId)));
    bus.on(
      'voice:status',
      ({ state, wanted, speaking }) => (this.voiceOn = speaking ?? (wanted && state === 'on')),
    );
    bus.on('mossy:line', () => {
      if (!this.voiceOn) this.playSfx('mossy-chirp');
    });

    // Menus share the title theme.
    for (const key of [SCENES.TITLE, SCENES.LEVEL_SELECT, SCENES.RESULT]) {
      game.scene.getScene(key)?.events.on(Phaser.Scenes.Events.START, () => this.playMusic('music-title'));
    }

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.toggleMute();
    });
  }

  private has(key: string): boolean {
    return !!this.game?.cache.audio.exists(key);
  }

  playSfx(key: string): void {
    if (!this.game || !this.has(key)) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? -Infinity) < THROTTLE_MS) return;
    this.lastPlayed.set(key, now);
    this.game.sound.play(key, { volume: volumeOf(key) });
  }

  playMusic(key: string): void {
    if (!this.game || key === this.musicKey) return;
    this.music?.stop();
    this.music?.destroy();
    this.music = undefined;
    this.musicKey = key;
    if (!this.has(key)) return;
    this.music = this.game.sound.add(key, { loop: true, volume: volumeOf(key) });
    this.music.play(); // Phaser queues this until the browser unlocks audio.
  }

  setVolume(value: number): void {
    setVolume(value);
    const vol = getVolume();
    const shouldMute = vol <= 0;
    if (shouldMute !== isMuted()) setMuted(shouldMute);
    if (this.game) {
      this.game.sound.volume = vol;
      this.game.sound.mute = isMuted();
    }
    bus.emit('audio:muted', { muted: isMuted() });
  }

  toggleMute(): void {
    const next = !isMuted();
    setMuted(next);
    if (!next && getVolume() <= 0) {
      setVolume(0.5);
      if (this.game) this.game.sound.volume = 0.5;
    }
    if (this.game) this.game.sound.mute = next;
    bus.emit('audio:muted', { muted: next });
    bus.emit('toast', { text: next ? 'Sound off (M)' : 'Sound on (M)' });
  }
}

function volumeOf(key: string): number {
  return AUDIO.find((a) => a.key === key)?.volume ?? 0.6;
}

export const audio = new AudioManager();

/** Queue every file; a missing one logs a warning and is skipped. */
export function preloadAudio(scene: Phaser.Scene): void {
  scene.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
    console.warn(`[audio] missing ${file.key}, playing without it`);
  });
  for (const a of AUDIO) scene.load.audio(a.key, a.file);
}
