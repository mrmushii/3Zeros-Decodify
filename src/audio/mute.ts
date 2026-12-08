/** The game-wide mute flag (M), kept free of Phaser so the voice module and tests can read it. */
const PREF_KEY = 'decodify.audio.v1';

function read(): boolean {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}').muted === true;
  } catch {
    return false;
  }
}

let muted = typeof localStorage === 'undefined' ? false : read();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ muted }));
  } catch {
    /* storage off: mute just won't persist */
  }
}
