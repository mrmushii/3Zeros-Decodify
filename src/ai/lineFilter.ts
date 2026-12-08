/**
 * Model output is untrusted. Reject (never trim) anything unsuitable, so a bad
 * line is replaced by an authored one instead of a half-sentence.
 *
 * Digits are rejected on purpose: lines are cached and shown later, when the
 * real numbers may have changed. Numbers come from our own templates instead.
 */

const MAX_LENGTH = 90;

const BLOCKLIST = [
  'stupid',
  'idiot',
  'dumb',
  'moron',
  'retard',
  'loser',
  'ugly',
  'fat',
  'trash',
  'kill yourself',
  'kys',
  'die',
  'suicide',
  'fuck',
  'shit',
  'bitch',
  'bastard',
  'damn',
  'hell',
  'crap',
  'ass',
  'dick',
  'nazi',
  'rape',
];

const BLOCK_RE = new RegExp(`\\b(?:${BLOCKLIST.join('|')})\\b`, 'i');

export function acceptLine(line: unknown): string | null {
  if (typeof line !== 'string') return null;
  const text = line.trim();
  if (text.length < 4 || text.length > MAX_LENGTH) return null;
  if (/[\r\n]/.test(text)) return null;
  if (/https?:|www\.|@/i.test(text)) return null;
  if (/[*_`#[\]<>{}|\\]/.test(text)) return null;
  if (/\d/.test(text)) return null;
  if (BLOCK_RE.test(text)) return null;
  return text;
}

/** `{"lines": [...]}` (what we ask for) or `{"line": "..."}` (what models sometimes send). */
export function isLineReply(value: unknown): value is { lines: string[] } | { line: string } {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as { line?: unknown; lines?: unknown };
  if (typeof v.line === 'string') return true;
  return Array.isArray(v.lines) && v.lines.length > 0 && v.lines.every((l) => typeof l === 'string');
}
