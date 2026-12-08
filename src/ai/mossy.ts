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

const CACHE_KEY = 'decodify.mossy.v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4000;

interface CacheEntry {
  line: string;
  at: number;
}

export interface LineStore {
  get(key: string): string | null;
  set(key: string, line: string): void;
}

export interface MossyDeps {
  bus: EventBus<GameEvents>;
  now: () => number;
  store: LineStore;
  /** Resolves to the model's raw line, or null on any failure. */
  requestLine: (prompt: string) => Promise<string | null>;
  grantHeart: () => void;
  levelName: (levelId: string) => string;
  parTimeMs: (levelId: string) => number | undefined;
}

export function memoryStore(): LineStore {
  const map = new Map<string, string>();
  return { get: (key) => map.get(key) ?? null, set: (key, line) => void map.set(key, line) };
}

/** localStorage-backed cache with a TTL; degrades to memory if unavailable. */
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
  return {
    get(key) {
      const entry = read()[key];
      if (entry && now() - entry.at < CACHE_TTL_MS) return entry.line;
      return fallback.get(key);
    },
    set(key, line) {
      fallback.set(key, line);
      try {
        const all = read();
        all[key] = { line, at: now() };
        localStorage.setItem(CACHE_KEY, JSON.stringify(all));
      } catch {
        /* storage full or blocked: memory fallback is enough */
      }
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

  private cacheKey(trigger: TriggerKind, heat: Heat): string {
    return `${trigger}:${heat}`;
  }

  private say(decision: Decision | null): void {
    if (!decision) return;
    const { trigger, heat, snapshot } = decision;
    const levelName = this.deps.levelName(snapshot.levelId);

    // Cached AI line if we have one (heat 3 is authored-only), else authored.
    const cached = heat < 3 ? this.deps.store.get(this.cacheKey(trigger, heat)) : null;
    let text = cached ?? authoredLine(trigger, heat, snapshot, levelName);
    const source = cached ? 'ai' : 'offline';
    if (decision.pityHeart) {
      this.deps.grantHeart();
      text += PITY_LINE;
    }

    this.progress.markSpoke(this.deps.now());
    this.current = { text, source, at: this.deps.now() };
    this.deps.bus.emit('mossy:line', { text, source });

    if (heat < 3) void this.refill(decision);
  }

  /** Fetch a fresh line in the background to fill the cache for next time. */
  private async refill(decision: Decision): Promise<void> {
    const key = this.cacheKey(decision.trigger, decision.heat);
    if (this.inFlight.has(key) || this.online === false) return;
    this.inFlight.add(key);
    try {
      const raw = await this.deps.requestLine(
        buildPrompt(decision.trigger, decision.heat, decision.snapshot),
      );
      const line = acceptLine(raw);
      if (raw === null) this.recordFailure();
      else this.recordSuccess();
      if (line) this.deps.store.set(key, line);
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

async function requestLine(prompt: string): Promise<string | null> {
  const reply = await askJson(prompt, isLineReply, {
    system: MOSSY_SYSTEM,
    temperature: 0.5,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
  return reply?.line ?? null;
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
