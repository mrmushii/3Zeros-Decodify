import { describe, expect, it } from 'vitest';
import { acceptLine, isLineReply } from '@/ai/lineFilter';
import { authoredLine, fillSlots, MOSSY_LINES } from '@/content/mossyLines';
import type { Snapshot } from '@/ai/progress';

const snap: Snapshot = {
  levelId: '1-1',
  deaths: 3,
  cause: 'spike',
  sameCause: 2,
  crystals: 4,
  total: 5,
  timeMs: 12_300,
};

describe('acceptLine', () => {
  it('accepts a short clean line', () => {
    expect(acceptLine('  Nice jump. For a rock.  ')).toBe('Nice jump. For a rock.');
  });
  it.each([
    ['too long', 'a'.repeat(91)],
    ['too short', 'no'],
    ['multi-line', 'one line\nand two'],
    ['url', 'visit https://x.dev now'],
    ['markdown', 'you **fail**'],
    ['digits', 'you died 3 times'],
    ['blocklist', 'you absolute idiot'],
    ['blocklist word boundary only', 'what a stupid jump'],
  ])('rejects %s', (_name, line) => {
    expect(acceptLine(line)).toBeNull();
  });
  it('does not false-positive on words that contain a blocked word', () => {
    expect(acceptLine('That was a classy pass over the pit.')).not.toBeNull();
  });
  it('rejects non-strings', () => {
    expect(acceptLine(null)).toBeNull();
    expect(acceptLine(42)).toBeNull();
  });
});

describe('isLineReply', () => {
  it('guards the JSON shape', () => {
    expect(isLineReply({ line: 'hi' })).toBe(true);
    expect(isLineReply({ text: 'hi' })).toBe(false);
    expect(isLineReply(null)).toBe(false);
  });
});

describe('authored lines', () => {
  it('fills slots', () => {
    expect(fillSlots('{deaths} / {cause} / {time}s / {level}', snap, 'Meadow')).toBe(
      '3 / spikes / 12.3s / Meadow',
    );
  });
  it('every trigger has a heat-1 pool, and no template leaves a raw slot', () => {
    for (const [trigger, pools] of Object.entries(MOSSY_LINES)) {
      expect(pools[1].length, trigger).toBeGreaterThan(0);
    }
    expect(authoredLine('death_repeat', 3, snap)).not.toMatch(/[{}]/);
  });
  it('heat 3 death lines exist (authored-only)', () => {
    expect(MOSSY_LINES.death_repeat[3].length).toBeGreaterThan(0);
  });
});
