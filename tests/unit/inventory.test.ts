import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '@/core/EventBus';
import { gameState } from '@/systems/GameState';

describe('carried items (key and bomb)', () => {
  beforeEach(() => {
    gameState.reset();
    bus.clear();
  });

  it('the key is spent once and only exists after pickup', () => {
    expect(gameState.useKey()).toBe(false);
    gameState.giveKey();
    expect(gameState.useKey()).toBe(true);
    expect(gameState.useKey()).toBe(false);
  });

  it('carries one bomb at a time and refuses a second pickup', () => {
    expect(gameState.useBomb()).toBe(false);
    expect(gameState.giveBomb()).toBe(true);
    expect(gameState.giveBomb()).toBe(false);
    expect(gameState.useBomb()).toBe(true);
    expect(gameState.giveBomb()).toBe(true);
  });

  it('a level restart drops carried items (the pickups respawn with the scene)', () => {
    gameState.giveKey();
    gameState.giveBomb();
    gameState.startLevel('1-2');
    expect(gameState.hasKey).toBe(false);
    expect(gameState.bombs).toBe(0);
  });

  it('tells the HUD whenever the inventory changes', () => {
    const seen: Array<{ hasKey: boolean; bombs: number }> = [];
    bus.on('inventory:changed', (inv) => seen.push(inv));
    gameState.giveKey();
    gameState.giveBomb();
    gameState.useBomb();
    expect(seen).toEqual([
      { hasKey: true, bombs: 0 },
      { hasKey: true, bombs: 1 },
      { hasKey: true, bombs: 0 },
    ]);
  });
});
