import type { DeathCause } from '@/types';

/**
 * What Mossy knows about the run, and the rules for when it speaks.
 *
 * Pure TypeScript (no Phaser, no timers, time is passed in) so every rule is
 * unit-tested. The game decides WHEN Mossy speaks and what it does; the model
 * only ever writes the words.
 */

export type TriggerKind = 'all_crystals' | 'death_repeat' | 'fast_clear' | 'enter';
export type Heat = 1 | 2 | 3;

export interface Snapshot {
  levelId: string;
  /** Deaths in this level since the run reached it. */
  deaths: number;
  cause?: DeathCause;
  /** Deaths with the same cause in this level. */
  sameCause: number;
  crystals: number;
  total: number;
  /** Milliseconds spent in the level (all attempts). */
  timeMs: number;
  parTimeMs?: number;
}

export interface Decision {
  trigger: TriggerKind;
  heat: Heat;
  /** The game grants one pity heart per level, on the 2nd death. */
  pityHeart: boolean;
  snapshot: Snapshot;
}

/** Lower rank wins; ranks 1 and 2 ignore the cooldown. */
export const TRIGGER_RANK: Record<TriggerKind, number> = {
  all_crystals: 1,
  death_repeat: 2,
  fast_clear: 3,
  enter: 4,
};

export const COOLDOWN_MS = 8000;
export const DEATHS_FOR_ROAST = 2;

export class MossyProgress {
  levelId = '';
  deaths = 0;
  private causes: Partial<Record<DeathCause, number>> = {};
  private lastCause?: DeathCause;
  crystals = 0;
  total = 0;
  private levelStart = 0;
  private pityGiven = false;
  private crystalsAnnounced = false;
  private lastSpokeAt = Number.NEGATIVE_INFINITY;

  /** A brand-new run: forget everything. */
  startRun(): void {
    this.levelId = '';
    this.deaths = 0;
    this.causes = {};
    this.lastCause = undefined;
    this.crystals = 0;
    this.total = 0;
    this.pityGiven = false;
    this.crystalsAnnounced = false;
    this.lastSpokeAt = Number.NEGATIVE_INFINITY;
  }

  /**
   * The level scene (re)started. Death counters and the clock only reset when
   * the level id changes, because every death restarts the scene.
   */
  enterLevel(levelId: string, total: number, now: number): Decision | null {
    if (levelId !== this.levelId) {
      this.levelId = levelId;
      this.deaths = 0;
      this.causes = {};
      this.lastCause = undefined;
      this.pityGiven = false;
      this.levelStart = now;
    }
    this.crystals = 0;
    this.total = total;
    this.crystalsAnnounced = false;
    return this.gate(
      { trigger: 'enter', heat: 1, pityHeart: false, snapshot: this.snap(now) },
      now,
    );
  }

  death(cause: DeathCause, now: number): Decision | null {
    this.deaths += 1;
    this.causes[cause] = (this.causes[cause] ?? 0) + 1;
    this.lastCause = cause;
    if (this.deaths < DEATHS_FOR_ROAST) return null;

    const sameCause = this.causes[cause] ?? 1;
    const heat = Math.min(3, Math.max(1, sameCause)) as Heat;
    const pityHeart = !this.pityGiven && this.deaths === DEATHS_FOR_ROAST;
    if (pityHeart) this.pityGiven = true;
    return this.gate({ trigger: 'death_repeat', heat, pityHeart, snapshot: this.snap(now) }, now);
  }

  crystal(collected: number, total: number, now: number): Decision | null {
    this.crystals = collected;
    this.total = total;
    if (total === 0 || collected < total || this.crystalsAnnounced) return null;
    this.crystalsAnnounced = true;
    return this.gate(
      { trigger: 'all_crystals', heat: 1, pityHeart: false, snapshot: this.snap(now) },
      now,
    );
  }

  complete(now: number, parTimeMs?: number): Decision | null {
    const snapshot = { ...this.snap(now), parTimeMs };
    if (parTimeMs === undefined || snapshot.timeMs >= parTimeMs) return null;
    return this.gate({ trigger: 'fast_clear', heat: 1, pityHeart: false, snapshot }, now);
  }

  /** Call when a line was actually shown, to start the cooldown. */
  markSpoke(now: number): void {
    this.lastSpokeAt = now;
  }

  private gate(decision: Decision, now: number): Decision | null {
    const bypass = TRIGGER_RANK[decision.trigger] <= 2;
    if (!bypass && now - this.lastSpokeAt < COOLDOWN_MS) return null;
    return decision;
  }

  private snap(now: number): Snapshot {
    return {
      levelId: this.levelId,
      deaths: this.deaths,
      cause: this.lastCause,
      sameCause: this.lastCause ? (this.causes[this.lastCause] ?? 0) : 0,
      crystals: this.crystals,
      total: this.total,
      timeMs: Math.max(0, now - this.levelStart),
    };
  }
}
