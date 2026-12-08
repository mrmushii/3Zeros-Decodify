import { describe, expect, it } from 'vitest';
import { nextPatrolDir, type PatrolSensors } from '@/entities/enemies/patrol';

function sensors(overrides: Partial<PatrolSensors> = {}): PatrolSensors {
  return {
    blockedLeft: false,
    blockedRight: false,
    touchingLeft: false,
    touchingRight: false,
    onGround: true,
    aheadHasFloor: true,
    behindHasFloor: true,
    aheadHasHazard: false,
    behindHasHazard: false,
    ...overrides,
  };
}

describe('nextPatrolDir', () => {
  it('keeps walking when floor is clear ahead', () => {
    expect(nextPatrolDir(-1, sensors())).toBe(-1);
    expect(nextPatrolDir(1, sensors())).toBe(1);
  });

  it('reverses when blocked by a solid wall', () => {
    expect(nextPatrolDir(-1, sensors({ blockedLeft: true }))).toBe(1);
    expect(nextPatrolDir(1, sensors({ blockedRight: true }))).toBe(-1);
  });

  it('reverses when touching another dynamic enemy horizontally', () => {
    expect(nextPatrolDir(-1, sensors({ touchingLeft: true }))).toBe(1);
    expect(nextPatrolDir(1, sensors({ touchingRight: true }))).toBe(-1);
  });

  it('returns early on wall/enemy contact without flipping back due to stale probes', () => {
    expect(
      nextPatrolDir(
        1,
        sensors({ touchingRight: true, aheadHasFloor: false, behindHasFloor: true }),
      ),
    ).toBe(-1);
    expect(
      nextPatrolDir(
        -1,
        sensors({ blockedLeft: true, aheadHasHazard: true, behindHasHazard: false }),
      ),
    ).toBe(1);
  });

  it('does not thrash when pinned on both sides simultaneously', () => {
    expect(nextPatrolDir(-1, sensors({ blockedLeft: true, touchingRight: true }))).toBe(-1);
    expect(nextPatrolDir(1, sensors({ touchingLeft: true, blockedRight: true }))).toBe(1);
  });

  it('turns at ledges when standing on ground (solid or one-way)', () => {
    expect(nextPatrolDir(-1, sensors({ aheadHasFloor: false, behindHasFloor: true }))).toBe(1);
    expect(nextPatrolDir(1, sensors({ aheadHasFloor: false, behindHasFloor: true }))).toBe(-1);
  });

  it('does not jitter in place on a tiny island where neither side has floor', () => {
    expect(nextPatrolDir(-1, sensors({ aheadHasFloor: false, behindHasFloor: false }))).toBe(-1);
    expect(nextPatrolDir(1, sensors({ aheadHasFloor: false, behindHasFloor: false }))).toBe(1);
  });

  it('does not flip mid-air while falling', () => {
    expect(
      nextPatrolDir(-1, sensors({ onGround: false, aheadHasFloor: false, behindHasFloor: true })),
    ).toBe(-1);
  });

  it('turns around before walking onto spikes, without thrashing if surrounded', () => {
    expect(nextPatrolDir(1, sensors({ aheadHasHazard: true, behindHasHazard: false }))).toBe(-1);
    expect(nextPatrolDir(-1, sensors({ aheadHasHazard: true, behindHasHazard: false }))).toBe(1);
    expect(nextPatrolDir(1, sensors({ aheadHasHazard: true, behindHasHazard: true }))).toBe(1);
  });
});
