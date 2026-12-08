import type { DeathCause } from '@/types';
import type { Heat, Snapshot, TriggerKind } from '@/ai/progress';

/**
 * Mossy's authored lines. These are always available, so online and offline
 * play behave the same: the AI only ever *replaces* these with fresher words.
 *
 * Slots filled at display time: {deaths} {cause} {crystals} {total} {time} {level}
 * Heat 3 is authored-only (never sent to a model).
 */
export const MOSSY_LINES: Record<TriggerKind, Record<Heat, string[]>> = {
  enter: {
    1: [
      "Oh, you're back. The jungle was getting bored.",
      'Welcome to {level}. Try not to fall on it.',
      "Let's see how far those little legs get you.",
    ],
    2: [],
    3: [],
  },
  death_repeat: {
    1: [
      '{deaths} deaths already? Bold strategy.',
      'The {cause} got you again. I am shocked. Not really.',
      'Gravity wins again. Have a heart, you clearly need one.',
    ],
    2: [
      'Same mistake, {sameCause} times. Consistency is a skill, I suppose.',
      'You and {cause}: a love story that keeps ending badly.',
      'Maybe try the other direction? Just a thought.',
    ],
    3: [
      'I have watched trees grow faster than you learn. Jump EARLIER.',
      '{sameCause} times. The {cause} should send you a thank-you card.',
      'At this point I am rooting for the {cause}.',
    ],
  },
  all_crystals: {
    1: [
      'All {total} crystals! Fine, you can have a tiny bit of respect.',
      'Every crystal! Shiny magnet, are you?',
      'Wow, {crystals} of {total}. Greedy and good at it.',
    ],
    2: [],
    3: [],
  },
  fast_clear: {
    1: [
      'Cleared in {time}s?! Did you cheat, or are you just rude?',
      '{time} seconds. Show-off.',
      'Fast. Annoyingly fast. I felt that breeze.',
    ],
    2: [],
    3: [],
  },
};

const CAUSE_WORDS: Record<DeathCause, string> = {
  fall: 'pit',
  spike: 'spikes',
  enemy: 'dino',
  bomb: 'bomb',
  boss: 'boss',
};

export function causeWord(cause: DeathCause | undefined): string {
  return cause ? CAUSE_WORDS[cause] : 'jungle';
}

export function fillSlots(template: string, snapshot: Snapshot, levelName = 'the jungle'): string {
  const values: Record<string, string> = {
    deaths: String(snapshot.deaths),
    sameCause: String(snapshot.sameCause),
    cause: causeWord(snapshot.cause),
    crystals: String(snapshot.crystals),
    total: String(snapshot.total),
    time: (snapshot.timeMs / 1000).toFixed(1),
    level: levelName,
  };
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => values[key] ?? '');
}

/** Pick deterministically so tests (and replays) are stable. */
export function authoredLine(
  trigger: TriggerKind,
  heat: Heat,
  snapshot: Snapshot,
  levelName?: string,
): string {
  const pool = MOSSY_LINES[trigger][heat];
  const list = pool.length > 0 ? pool : MOSSY_LINES[trigger][1];
  const template = list[(snapshot.deaths + snapshot.crystals) % list.length];
  return fillSlots(template, snapshot, levelName);
}

export const PITY_LINE = ' Here, take a heart. You earned pity.';
