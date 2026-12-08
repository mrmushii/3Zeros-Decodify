import { describe, expect, it } from 'vitest';
import { COOLDOWN_MS, MossyProgress } from '@/ai/progress';

describe('MossyProgress', () => {
  it('stays quiet on the first death, roasts from the second', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 5, 0);
    expect(p.death('spike', 1000)).toBeNull();
    const d = p.death('spike', 2000);
    expect(d?.trigger).toBe('death_repeat');
    expect(d?.heat).toBe(2);
  });

  it('heat follows the SAME cause, not total deaths', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 5, 0);
    p.death('spike', 1000);
    expect(p.death('fall', 2000)?.heat).toBe(1);
    expect(p.death('spike', 3000)?.heat).toBe(2);
    expect(p.death('spike', 4000)?.heat).toBe(3);
  });

  it('roasts on repeated deaths without granting extra hearts', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 5, 0);
    expect(p.death('fall', 1000)).toBeNull();
    const d2 = p.death('fall', 2000);
    expect(d2?.trigger).toBe('death_repeat');
    expect(d2?.heat).toBe(2);
    const d3 = p.death('fall', 3000);
    expect(d3?.trigger).toBe('death_repeat');
    expect(d3?.heat).toBe(3);
  });

  it('survives a scene restart: same level id keeps the counters and the clock', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 5, 0);
    p.death('spike', 1000);
    p.enterLevel('1-1', 5, 1800); // scene.restart after the death
    expect(p.deaths).toBe(1);
    expect(p.death('spike', 3000)?.snapshot.timeMs).toBe(3000);
  });

  it('crystals reset per life and announce once', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 2, 0);
    expect(p.crystal(1, 2, 100)).toBeNull();
    expect(p.crystal(2, 2, 200)?.trigger).toBe('all_crystals');
    expect(p.crystal(2, 2, 300)).toBeNull();
    p.enterLevel('1-1', 2, 400);
    expect(p.crystal(2, 2, 500)?.trigger).toBe('all_crystals');
  });

  it('never announces all crystals for a level with none', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 0, 0);
    expect(p.crystal(0, 0, 100)).toBeNull();
  });

  it('cooldown blocks low-rank triggers but not death or crystal lines', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 1, 0);
    p.markSpoke(0);
    expect(p.complete(1000, 5000)).toBeNull(); // fast_clear is rank 3
    expect(p.enterLevel('1-1', 1, 1000)).toBeNull(); // enter is rank 4
    expect(p.crystal(1, 1, 1500)?.trigger).toBe('all_crystals');
    expect(p.enterLevel('1-2', 1, COOLDOWN_MS + 1)?.trigger).toBe('enter');
  });

  it('fast clear needs a par time and a faster run', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 1, 0);
    expect(p.complete(10_000)).toBeNull();
    expect(p.complete(10_000, 5_000)).toBeNull();
    expect(p.complete(10_000, 20_000)?.trigger).toBe('fast_clear');
  });

  it('startRun forgets everything', () => {
    const p = new MossyProgress();
    p.enterLevel('1-1', 1, 0);
    p.death('fall', 1);
    p.death('fall', 2);
    p.startRun();
    p.enterLevel('1-1', 1, 10);
    expect(p.deaths).toBe(0);
  });
});
