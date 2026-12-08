import { describe, expect, it } from 'vitest';
import {
  BLAST_POWER,
  BLAST_RADIUS,
  distanceToRect,
  launchVelocity,
  pointInBlast,
  rectInBlast,
} from '@/systems/blast';

const wall = { left: 100, top: 100, right: 132, bottom: 132 };

describe('blast radius', () => {
  it('distance to a rect is zero inside and euclidean outside', () => {
    expect(distanceToRect(110, 110, wall)).toBe(0);
    expect(distanceToRect(132 + 3, 132 + 4, wall)).toBe(5);
    expect(distanceToRect(90, 116, wall)).toBe(10);
  });

  it('a wall edge inside the radius is destroyed, one outside is not', () => {
    expect(rectInBlast(100 - BLAST_RADIUS + 1, 116, wall)).toBe(true);
    expect(rectInBlast(100 - BLAST_RADIUS - 1, 116, wall)).toBe(false);
  });

  it('points are tested by centre distance', () => {
    expect(pointInBlast(0, 0, BLAST_RADIUS, 0)).toBe(true);
    expect(pointInBlast(0, 0, BLAST_RADIUS + 1, 0)).toBe(false);
  });
});

describe('launchVelocity', () => {
  it('bomb under your feet launches you straight up, high enough for a 4-tile ledge', () => {
    const v = launchVelocity(0, -14, 0, 0);
    expect(v?.vx).toBeCloseTo(0);
    const peak = (v!.vy * v!.vy) / (2 * 1900);
    expect(peak).toBeGreaterThan(128);
  });

  it('beside the bomb you are pushed away and still kicked upward', () => {
    const v = launchVelocity(40, 0, 0, 0)!;
    expect(v.vx).toBeGreaterThan(0);
    expect(v.vy).toBeLessThan(0);
    const left = launchVelocity(-40, 0, 0, 0)!;
    expect(left.vx).toBeLessThan(0);
  });

  it('is weaker the farther away, and null outside the radius', () => {
    const near = launchVelocity(0, -10, 0, 0)!;
    const far = launchVelocity(0, -70, 0, 0)!;
    expect(Math.abs(far.vy)).toBeLessThan(Math.abs(near.vy));
    expect(launchVelocity(0, -(BLAST_RADIUS + 1), 0, 0)).toBeNull();
  });

  it('never exceeds the configured power and survives a zero distance', () => {
    const v = launchVelocity(5, 5, 5, 5)!;
    expect(v.vy).toBe(-BLAST_POWER);
    expect(Number.isFinite(v.vx)).toBe(true);
  });
});
