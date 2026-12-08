import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '@/core/EventBus';
import { gameState } from '@/systems/GameState';

describe('lives', () => {
  beforeEach(() => {
    gameState.reset();
    bus.clear();
  });

  it('tops lives back up to 3 when entering a NEW level', () => {
    gameState.startRun('1-1');
    gameState.loseLife();
    gameState.loseLife();
    expect(gameState.lives).toBe(1);
    gameState.startLevel('1-2');
    expect(gameState.lives).toBe(3);
  });

  it('does not refill when the same level restarts after a death', () => {
    gameState.startRun('1-1');
    gameState.loseLife();
    gameState.startLevel('1-1');
    expect(gameState.lives).toBe(2);
  });

  it('never takes away a pity heart', () => {
    gameState.startRun('1-1');
    gameState.addLife();
    expect(gameState.lives).toBe(4);
    gameState.startLevel('1-2');
    expect(gameState.lives).toBe(4);
  });
});
