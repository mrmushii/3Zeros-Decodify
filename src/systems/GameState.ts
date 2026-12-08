import { bus } from '@/core/EventBus';

/**
 * Run state that must survive a scene restart: lives, coins, score.
 *
 * Kept as a module singleton on purpose — restarting the GameScene (death,
 * retry) should not wipe the run.
 */
const MAX_BOMBS = 1;
const STARTING_LIVES = 3;

class GameState {
  lives = 3;
  /** Coins collected across the whole run (shown in the HUD). */
  coins = 0;
  score = 0;
  /** Coins collected in the current level (saved as the level best). */
  levelCoins = 0;
  currentLevelId = '';
  /** Carried items: lost when the level restarts (the pickups respawn). */
  hasKey = false;
  bombs = 0;

  startRun(levelId: string): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.startLevel(levelId);
    bus.emit('run:started', { levelId });
  }

  /** Entering a new level keeps lives/score, resets per-level counters. */
  startLevel(levelId: string): void {
    // A fresh level tops lives back up to 3 (never takes extra hearts away).
    // Restarting the same level after a death does not refill.
    if (levelId !== this.currentLevelId && this.lives < STARTING_LIVES) {
      this.lives = STARTING_LIVES;
      bus.emit('lives:changed', { lives: this.lives });
    }
    this.currentLevelId = levelId;
    this.levelCoins = 0;
    this.hasKey = false;
    this.bombs = 0;
    this.announceInventory();
  }

  giveKey(): void {
    this.hasKey = true;
    this.announceInventory();
  }

  /** Spend the key. Returns false if there was none. */
  useKey(): boolean {
    if (!this.hasKey) return false;
    this.hasKey = false;
    this.announceInventory();
    return true;
  }

  /** One bomb at a time. Returns false (and takes nothing) if already carrying one. */
  giveBomb(): boolean {
    if (this.bombs >= MAX_BOMBS) return false;
    this.bombs += 1;
    this.announceInventory();
    return true;
  }

  useBomb(): boolean {
    if (this.bombs <= 0) return false;
    this.bombs -= 1;
    this.announceInventory();
    return true;
  }

  private announceInventory(): void {
    bus.emit('inventory:changed', { hasKey: this.hasKey, bombs: this.bombs });
  }

  addCoin(): void {
    this.coins += 1;
    this.levelCoins += 1;
    this.addScore(10);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Returns true when the player still has lives left. */
  loseLife(): boolean {
    this.lives = Math.max(0, this.lives - 1);
    bus.emit('lives:changed', { lives: this.lives });
    return this.lives > 0;
  }

  /** A bonus life (Mossy's pity heart). */
  addLife(): void {
    this.lives += 1;
    bus.emit('lives:changed', { lives: this.lives });
  }

  reset(): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.levelCoins = 0;
    this.currentLevelId = '';
    this.hasKey = false;
    this.bombs = 0;
  }
}

export const gameState = new GameState();
