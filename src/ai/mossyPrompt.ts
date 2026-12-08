import { causeWord } from '@/content/mossyLines';
import type { Heat, Snapshot, TriggerKind } from '@/ai/progress';

export const MOSSY_SYSTEM = [
  'You write dialogue for Mossy, a sarcastic little jungle spirit who heckles the player of a platformer game.',
  'Mossy sounds like a smug nature-show narrator who secretly likes the player. Vary the joke structure every time.',
  'Mossy teases the player about their GAMEPLAY only: jumping, dying, collecting, speed.',
  'Just pure playful mockery or roasting — never offer pity, extra hearts, extra lives, or freebies.',
  'Never insult the person: no comments on body, intelligence, identity, or the real world.',
  'No profanity, no slurs. Playful, never cruel. Each line at most 80 characters, one sentence.',
  'Do not use digits or numerals: write numbers as words. No emojis, no markdown, no quotes.',
  'Reply as JSON: {"lines": ["...", "...", "..."]} with three lines that differ from each other.',
].join('\n');

const SITUATION: Record<TriggerKind, string> = {
  enter: 'The player just entered this level.',
  death_repeat: 'The player keeps dying in this level.',
  all_crystals: 'The player just collected every crystal in this level.',
  fast_clear: 'The player finished this level very quickly, faster than par.',
};

const TONE: Record<Heat, string> = {
  1: 'Light, mildly teasing.',
  2: 'Sharper: the same mistake keeps happening.',
  3: 'Merciless but still playful.',
};

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** Small numbers as words (the model mirrors the style it is given, and digits are filtered out). */
export function inWords(n: number): string {
  return WORDS[n] ?? 'more than ten';
}

export function buildPrompt(
  trigger: TriggerKind,
  heat: Heat,
  snapshot: Snapshot,
  levelName: string,
  recent: readonly string[] = [],
): string {
  const seconds = Math.round(snapshot.timeMs / 1000);
  const facts = [
    SITUATION[trigger],
    TONE[heat],
    `Level: "${levelName}".`,
    snapshot.deaths > 0 ? `Deaths in this level so far: ${inWords(snapshot.deaths)}.` : 'No deaths yet in this level.',
    snapshot.cause
      ? `Latest death: ${causeWord(snapshot.cause)}, ${inWords(snapshot.sameCause)} time(s) the same way.`
      : '',
    snapshot.total > 0
      ? `Crystals: ${inWords(snapshot.crystals)} of ${inWords(snapshot.total)}.`
      : '',
    seconds > 0 ? `Time in level: about ${seconds < 60 ? 'under a minute' : `${inWords(Math.round(seconds / 60))} minute(s)`}.` : '',
    recent.length > 0
      ? `Mossy already said these. Do not reuse their jokes or wording:\n${recent.map((l) => `- ${l}`).join('\n')}`
      : '',
  ];
  return facts.filter(Boolean).join('\n');
}
