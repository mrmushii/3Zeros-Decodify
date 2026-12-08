import { describe, expect, it } from 'vitest';
import { computeGameZoom, GAME } from '@/config/game';
import { input } from '@/systems/InputManager';

describe('computeGameZoom', () => {
  it('returns 1 at the reference 960x540 landscape size', () => {
    expect(computeGameZoom(GAME.WIDTH, GAME.HEIGHT)).toBe(1);
  });

  it('scales landscape height proportionally and clamps extremes', () => {
    expect(computeGameZoom(844, 390)).toBeCloseTo(390 / 540, 3);
    expect(computeGameZoom(1920, 1080)).toBe(2);
    expect(computeGameZoom(320, 180)).toBe(0.55);
  });

  it('keeps at least MIN_WORLD_WIDTH visible in portrait mode', () => {
    const zoom = computeGameZoom(390, 844);
    expect(zoom).toBeCloseTo(390 / GAME.MIN_WORLD_WIDTH, 3);
    expect(390 / zoom).toBeGreaterThanOrEqual(GAME.MIN_WORLD_WIDTH - 1);
  });
});

describe('InputManager touch bomb intent', () => {
  it('queues a single bomb press on touch down', () => {
    input.clearTransient();
    expect(input.consumeBomb()).toBe(false);

    input.setTouch('bomb', true);
    expect(input.consumeBomb()).toBe(true);
    expect(input.consumeBomb()).toBe(false);

    input.setTouch('bomb', false);
    expect(input.consumeBomb()).toBe(false);
  });
});

