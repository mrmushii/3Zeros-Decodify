import { MOSSY_LINES, causeWord } from '@/content/mossyLines';
import type { Heat, Snapshot, TriggerKind } from '@/ai/progress';

export const MOSSY_SYSTEM = [
  'You write one short line of dialogue for Mossy, a sarcastic jungle spirit in a platformer game.',
  'Mossy teases and mocks the player about their GAMEPLAY only: jumping, dying, collecting, speed.',
  'Just pure playful mockery or roasting — never offer pity, extra hearts, extra lives, or freebies.',
  'Never insult the person: no comments on body, intelligence, identity, or the real world.',
  'No profanity, no slurs. Playful, never cruel. Maximum 80 characters. One sentence.',
  'Do not use digits or numerals. No emojis, no markdown, no quotes.',
  'Reply as JSON: {"line": "..."}',
].join('\n');

const SITUATION: Record<TriggerKind, string> = {
  enter: 'The player just entered a level.',
  death_repeat: 'The player keeps dying.',
  all_crystals: 'The player collected every crystal in the level.',
  fast_clear: 'The player finished the level very quickly.',
};

const TONE: Record<Heat, string> = {
  1: 'Light, mildly teasing.',
  2: 'Sharper, the same mistake keeps happening.',
  3: 'Merciless but still playful.',
};

/** Few-shot examples are our own authored lines, with the numbers removed. */
function examples(trigger: TriggerKind, heat: Heat): string[] {
  const pool = MOSSY_LINES[trigger][heat];
  return (pool.length > 0 ? pool : MOSSY_LINES[trigger][1])
    .filter((line) => !line.includes('{'))
    .slice(0, 3);
}

export function buildPrompt(trigger: TriggerKind, heat: Heat, snapshot: Snapshot): string {
  const facts = [
    SITUATION[trigger],
    TONE[heat],
    snapshot.cause ? `They keep dying to: ${causeWord(snapshot.cause)}.` : '',
    `Style examples: ${examples(trigger, heat)
      .map((line) => `"${line}"`)
      .join(' ')}`,
  ];
  return facts.filter(Boolean).join('\n');
}
