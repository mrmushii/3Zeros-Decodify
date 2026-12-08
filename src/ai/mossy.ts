import { acceptLine, isLineReply } from '@/ai/lineFilter';
import { buildPrompt, MOSSY_SYSTEM } from '@/ai/mossyPrompt';
import { MossyProgress, type Decision, type Heat, type TriggerKind } from '@/ai/progress';
import { askJson, probeAi } from '@/ai/client';
import { authoredLine, PITY_LINE } from '@/content/mossyLines';
import { bus as globalBus, type EventBus } from '@/core/EventBus';
import { getLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import type { GameEvents } from '@/types';

/**
 * Mossy, the heckling jungle spirit.
 *
 * A module singleton (like `gameState`) because every death restarts the game
 * scene: nothing Mossy knows may live in a scene. It subscribes to the event
 * bus once, never awaits anything in the game loop, and always has an
 * authored line ready, so the game plays the same with the AI offline.
 */

const CACHE_KEY = 'decodify.mossy.v2';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4000;
/** Lines kept per pool, and the level at which we ask for more. */
const POOL_MAX = 4;
const POOL_REFILL_BELOW = 2;
/** How many recent lines the model is told not to repeat. */
const RECENT_MAX = 8;

interface CacheEntry {
  lines: string[];
  at: number;
}

/** A pool of unused AI lines per key. Each line is handed out once. */
export interface LineStore {
  take(key: string): string | null;
  add(key: string, lines: string[]): void;
  count(key: string): number;
}

export interface MossyDeps {
  bus: EventBus<GameEvents>;
  now: () => number;
  store: LineStore;
  /** Resolves to the model's raw lines, or null on any failure. */
  requestLine: (prompt: string) => Promise<string[] | null>;
  grantHeart: () => void;
  levelName: (levelId: string) => string;
  parTimeMs: (levelId: string) => number | undefined;
}

function addTo(pool: string[], lines: string[]): string[] {
  const merged = [...pool, ...lines.filter((l) => !pool.includes(l))];
  return merged.slice(-POOL_MAX);
}

export function memoryStore(): LineStore {
  const map = new Map<string, string[]>();
  return {
    take: (key) => map.get(key)?.shift() ?? null,
    add: (key, lines) => void map.set(key, addTo(map.get(key) ?? [], lines)),
    count: (key) => map.get(key)?.length ?? 0,
  };
}

/** localStorage-backed pools with a TTL; degrades to memory if unavailable. */
export function browserStore(now: () => number = Date.now): LineStore {
  const fallback = memoryStore();
  const read = (): Record<string, CacheEntry> => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, CacheEntry>) : {};
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, CacheEntry>): boolean => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
      return true;
    } catch {
      return false;
    }
  };
  const live = (entry: CacheEntry | undefined): string[] =>
    entry && Array.isArray(entry.lines) && now() - entry.at < CACHE_TTL_MS ? entry.lines : [];
  return {
    take(key) {
      const all = read();
      const lines = live(all[key]);
      const line = lines.shift() ?? null;
      if (line === null) return fallback.take(key);
      all[key] = { lines, at: all[key]!.at };
      write(all);
      return line;
    },
    add(key, lines) {
      const all = read();
      all[key] = { lines: addTo(live(all[key]), lines), at: now() };
      if (!write(all)) fallback.add(key, lines);
    },
    count(key) {
      return live(read()[key]).length || fallback.count(key);
    },
  };
}

export class MossyDirector {
  readonly progress = new MossyProgress();
  /** `null` until the first probe or reply. */
  online: boolean | null = null;
  current: { text: string; source: 'ai' | 'offline'; at: number } | null = null;

  private started = false;
  /** One request per trigger+heat, so a greeting never blocks a roast. */
  private inFlight = new Set<string>();
  private nullStreak = 0;
  /** Recent lines (AI and authored), newest last, sent to the model as "do not repeat". */
  private recent: string[] = [];

  constructor(private readonly deps: MossyDeps) {}

  /** Subscribe to the bus. Idempotent. */
  start(): void {
    if (this.started) return;
    this.started = true;
    const { bus, now } = this.deps;

    bus.on('run:started', () => {
      this.progress.startRun();
      this.current = null;
    });
    bus.on('level:started', ({ levelId, crystalsTotal }) => {
      this.say(this.progress.enterLevel(levelId, crystalsTotal, now()));
    });
    bus.on('player:died', ({ cause }) => {
      this.say(this.progress.death(cause, now()));
    });
    bus.on('crystal:collected', ({ collected, total }) => {
      this.say(this.progress.crystal(collected, total, now()));
    });
    bus.on('level:complete', ({ levelId }) => {
      this.say(this.progress.complete(now(), this.deps.parTimeMs(levelId)));
    });
  }

  /** Boot probe for the badge. */
  setOnline(online: boolean): void {
    if (this.online === online) return;
    this.online = online;
    this.deps.bus.emit('mossy:status', { online });
  }

  /** Pools are per level, so a line that names the level never shows elsewhere. */
  private cacheKey(trigger: TriggerKind, heat: Heat, levelId: string): string {
    return `${trigger}:${heat}:${levelId}`;
  }

  private say(decision: Decision | null): void {
    if (!decision) return;
    const { trigger, heat, snapshot } = decision;
    const levelName = this.deps.levelName(snapshot.levelId);

    // Unused AI line if the pool has one (heat 3 is authored-only), else authored.
    const key = this.cacheKey(trigger, heat, snapshot.levelId);
    const cached = heat < 3 ? this.deps.store.take(key) : null;
    let text = cached ?? authoredLine(trigger, heat, snapshot, levelName);
    const source = cached ? 'ai' : 'offline';
    if (decision.pityHeart) {
      this.deps.grantHeart();
      text += PITY_LINE;
    }

    this.progress.markSpoke(this.deps.now());
    this.current = { text, source, at: this.deps.now() };
    this.deps.bus.emit('mossy:line', { text, source });
    this.recent = [...this.recent, text].slice(-RECENT_MAX);

    if (heat < 3 && this.deps.store.count(key) < POOL_REFILL_BELOW) void this.refill(decision, levelName);
  }

  /** Fetch a fresh line in the background to fill the cache for next time. */
  private async refill(decision: Decision, levelName: string): Promise<void> {
    const key = this.cacheKey(decision.trigger, decision.heat, decision.snapshot.levelId);
    if (this.inFlight.has(key) || this.online === false) return;
    this.inFlight.add(key);
    try {
      const raw = await this.deps.requestLine(
        buildPrompt(decision.trigger, decision.heat, decision.snapshot, levelName, this.recent),
      );
      if (raw === null) {
        this.recordFailure();
        return;
      }
      this.recordSuccess();
      const lines = raw
        .map(acceptLine)
        .filter((l): l is string => l !== null && !this.recent.includes(l));
      if (lines.length < raw.length) console.info(`[mossy] filter kept ${lines.length}/${raw.length} lines`);
      if (lines.length > 0) this.deps.store.add(key, lines);
    } catch {
      this.recordFailure();
    } finally {
      this.inFlight.delete(key);
    }
  }

  private recordSuccess(): void {
    this.nullStreak = 0;
    this.setOnline(true);
  }

  private recordFailure(): void {
    this.nullStreak += 1;
    if (this.nullStreak >= 2) this.setOnline(false);
  }
}

async function requestLine(prompt: string): Promise<string[] | null> {
  const reply = await askJson(prompt, isLineReply, {
    system: MOSSY_SYSTEM,
    temperature: 0.95,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
  if (!reply) return null;
  return 'lines' in reply ? reply.lines : [reply.line];
}

export const mossy = new MossyDirector({
  bus: globalBus,
  now: () => Date.now(),
  store: browserStore(),
  requestLine,
  grantHeart: () => gameState.addLife(),
  levelName: (id) => getLevel(id)?.name ?? 'the jungle',
  parTimeMs: (id) => getLevel(id)?.meta?.parTimeMs,
});

/** Call once at boot: subscribe to the bus and probe the gateway. */
export function startMossy(): void {
  mossy.start();
  void probeAi().then((online) => mossy.setOnline(online));
}
