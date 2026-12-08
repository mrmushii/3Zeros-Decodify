/** Global game configuration. Change these and the whole game follows. */

export const GAME = {
  /** Reference design resolution. */
  WIDTH: 960,
  HEIGHT: 540,
  /** Minimum horizontal world pixels visible in portrait mode (~15 tiles). */
  MIN_WORLD_WIDTH: 480,
  /** Size of one tile, in pixels. */
  TILE_SIZE: 32,
  /** Physics steps per second. */
  FPS: 60,
  FONT: '"Trebuchet MS", system-ui, sans-serif',
  MONO: 'ui-monospace, "Cascadia Mono", Menlo, monospace',
} as const;

/** Compute responsive gameplay camera zoom for landscape or portrait viewports. */
export function computeGameZoom(width: number, height: number): number {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  if (h > w) {
    const raw = Math.min(w / GAME.MIN_WORLD_WIDTH, h / GAME.HEIGHT);
    return Math.min(2.2, Math.max(0.65, raw));
  }
  return Math.min(2.5, Math.max(0.55, h / GAME.HEIGHT));
}

/** Draw order. Higher numbers render on top. */
export const DEPTH = {
  background: -100,
  hills: -50,
  clouds: -40,
  tiles: 0,
  oneway: 1,
  hazards: 5,
  items: 10,
  platforms: 15,
  enemies: 20,
  npcs: 25,
  player: 30,
  effects: 40,
  hud: 100,
  overlay: 200,
} as const;

export const SCENES = {
  BOOT: 'Boot',
  PRELOAD: 'Preload',
  TITLE: 'Title',
  LEVEL_SELECT: 'LevelSelect',
  GAME: 'Game',
  HUD: 'Hud',
  PAUSE: 'Pause',
  RESULT: 'Result',
} as const;

export const SAVE_KEY = 'decodify.save.v1';
export const TUNING_KEY = 'decodify.tuning.v1';
