/**
 * Shared, framework-free types.
 *
 * Everything here is data only. Nothing in this file imports Phaser, which is
 * why the level validator and the unit tests can use it in plain Node.
 */

/** The kinds of tile the level loader understands. */
export type TileKind = 'solid' | 'oneway' | 'spike' | 'spring';

/** A point in **tile** units (fractional values are allowed). */
export interface TilePoint {
  x: number;
  y: number;
}

/**
 * One thing to place in a level. `type` is looked up in the entity registry,
 * so participants add new object types without touching the loader.
 */
export interface SpawnSpec {
  type: string;
  x: number;
  y: number;
  [key: string]: unknown;
}

/**
 * A level is plain JSON: a rectangular ASCII map plus a list of objects.
 * See docs/LEVEL_FORMAT.md for a guided tour.
 */
export interface LevelDef {
  id: string;
  world: number;
  name: string;
  /** Visual theme. Defaults to `meadow`. */
  theme?: ThemeName;
  /** Optional override; defaults to GAME.TILE_SIZE (32). */
  tileSize?: number;
  /** Where the player appears, in tile units. */
  playerStart: TilePoint;
  /** Maps single characters in `map` to a tile kind. Unlisted chars are empty. */
  legend: Record<string, TileKind>;
  /** Equal-length rows of characters. */
  map: string[];
  /** Enemies, coins, NPCs, the goal, platforms… */
  objects?: SpawnSpec[];
  /** Short line shown when the level starts. */
  hint?: string;
  /** Optional extras. `parTimeMs` is the "fast clear" target Mossy reacts to. */
  meta?: { parTimeMs?: number };
}

export type ThemeName = 'meadow' | 'cave' | 'dusk';

/** Theme colours + which tile textures to draw. */
export interface Theme {
  sky: number;
  hillFar: number;
  hillNear: number;
  cloud: number;
  accent: number;
}

/** Why the player lost a life. `bomb` and `boss` are reserved for later mechanics. */
export type DeathCause = 'fall' | 'spike' | 'enemy' | 'bomb' | 'boss';

/** Payloads for the global event bus. Add your own events here. */
export interface GameEvents {
  'coins:changed': { coins: number };
  'lives:changed': { lives: number };
  'score:changed': { score: number };
  'level:started': {
    levelId: string;
    name: string;
    hint?: string;
    lives: number;
    coins: number;
    score: number;
    /** Number of crystals (coin objects) in the level. */
    crystalsTotal: number;
  };
  'run:started': { levelId: string };
  'inventory:changed': { hasKey: boolean; bombs: number };
  /** Boss health. `active: false` hides the bar. */
  'boss:hp': { name: string; hp: number; max: number; active: boolean };
  'player:died': { levelId: string; cause: DeathCause; x: number; y: number };
  'crystal:collected': { collected: number; total: number };
  'mossy:line': { text: string; source: 'ai' | 'offline' };
  'mossy:status': { online: boolean };
  'voice:status': {
    state: 'off' | 'connecting' | 'on' | 'failed';
    wanted: boolean;
    mode: 'off' | 'groq' | 'vapi';
    speaking?: boolean;
  };
  'audio:muted': { muted: boolean };
  'level:complete': { levelId: string; coins: number; score: number; lives: number };
  'game:over': { levelId: string; coins: number; score: number };
  toast: { text: string };
  /** Play a one-shot sound by manifest key (src/audio/manifest.ts). */
  sfx: { key: string };
  'tuning:changed': { key: string; value: number };
}

/** Result handed to the ResultScene. */
export interface RunResult {
  outcome: 'complete' | 'gameover';
  levelId: string;
  coins: number;
  score: number;
  lives: number;
}
