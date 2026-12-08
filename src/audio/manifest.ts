/** The only place audio file names live. Missing files are skipped: the game stays playable silent. */
export interface AudioEntry {
  key: string;
  kind: 'sfx' | 'music';
  file: string;
  volume: number;
}

export const AUDIO: AudioEntry[] = [
  { key: 'music-title', kind: 'music', file: 'audio/music/title.mp3', volume: 0.45 },
  { key: 'music-level', kind: 'music', file: 'audio/music/level.mp3', volume: 0.35 },
  { key: 'music-boss', kind: 'music', file: 'audio/music/boss.mp3', volume: 0.45 },
  { key: 'hurt', kind: 'sfx', file: 'audio/sfx/hurt.mp3', volume: 0.8 },
  { key: 'explosion', kind: 'sfx', file: 'audio/sfx/explosion.mp3', volume: 0.6 },
  { key: 'jingle-clear', kind: 'sfx', file: 'audio/sfx/jingle-clear.mp3', volume: 0.7 },
  { key: 'ui-click', kind: 'sfx', file: 'audio/sfx/ui-click.wav', volume: 0.5 },
  { key: 'mossy-chirp', kind: 'sfx', file: 'audio/sfx/mossy-chirp.wav', volume: 0.35 },
];

/** Level id to music key; anything unlisted uses `music-level`. */
export const LEVEL_MUSIC: Record<string, string> = { '1-5': 'music-boss' };

export function musicForLevel(levelId: string): string {
  return LEVEL_MUSIC[levelId] ?? 'music-level';
}
