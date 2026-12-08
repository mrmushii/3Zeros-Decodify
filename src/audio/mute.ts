/** The game-wide mute & volume prefs (M), kept free of Phaser so voice and tests can read them. */
const PREF_KEY = 'decodify.audio.v1';

interface AudioPrefs {
  muted: boolean;
  volume: number;
}

function read(): AudioPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') as Partial<AudioPrefs>;
    const volume =
      typeof raw.volume === 'number' && Number.isFinite(raw.volume)
        ? Math.min(1, Math.max(0, raw.volume))
        : 1;
    return { muted: raw.muted === true, volume };
  } catch {
    return { muted: false, volume: 1 };
  }
}

const initial = typeof localStorage === 'undefined' ? { muted: false, volume: 1 } : read();
let muted = initial.muted;
let volume = initial.volume;

function save(): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ muted, volume }));
  } catch {
    /* storage off: prefs just won't persist */
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  save();
}

export function getVolume(): number {
  return volume;
}

export function setVolume(value: number): void {
  volume = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
  save();
}
