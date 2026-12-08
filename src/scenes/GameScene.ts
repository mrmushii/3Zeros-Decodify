import Phaser from 'phaser';
import { DEPTH, GAME, computeGameZoom, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { createPlayer } from '@/content/player';
import { Bomb } from '@/entities/Bomb';
import type { BombPickup } from '@/entities/BombPickup';
import type { Coin } from '@/entities/Coin';
import type { CrackedWall } from '@/entities/CrackedWall';
import type { Enemy } from '@/entities/Enemy';
import type { Gate } from '@/entities/Gate';
import type { Key } from '@/entities/Key';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import type { Npc } from '@/entities/Npc';
import type { Player } from '@/entities/Player';
import type { Spring } from '@/entities/Spring';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { BLAST_RADIUS, launchVelocity, rectInBlast } from '@/systems/blast';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { TuningPanel } from '@/ui/TuningPanel';
import type { DeathCause, LevelDef, RunResult } from '@/types';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
  keys: Phaser.Physics.Arcade.Group;
  gates: Phaser.Physics.Arcade.StaticGroup;
  walls: Phaser.Physics.Arcade.StaticGroup;
  bombPickups: Phaser.Physics.Arcade.Group;
  bombs: Phaser.Physics.Arcade.Group;
}

interface GameSceneData {
  levelId?: string;
}

/**
 * The level scene: builds the world, owns the player, and resolves every
 * interaction (collect, stomp, hurt, bounce, finish).
 *
 * Deliberately flat — you can read it top to bottom. Systems live in
 * `src/systems` so this file stays about *rules*, not plumbing.
 */
export class GameScene extends Phaser.Scene {
  groups!: WorldGroups;
  level!: LevelManager;
  player!: Player;
  levelDef!: LevelDef;

  private finished = false;
  private dying = false;
  /** The last life is gone and the run is about to end: no restart, no pause. */
  private gameOverPending = false;
  /** Coin objects in the level, i.e. the crystals Mossy counts. */
  private crystalsTotal = 0;
  private bombTipShown = false;
  private tuning?: TuningPanel;
  /** Last-seen platform positions, so we can compute their per-frame motion. */
  private platformPrev = new Map<MovingPlatform, { x: number; y: number }>();

  constructor() {
    super(SCENES.GAME);
  }

  create(data: GameSceneData): void {
    const levelId = data.levelId ?? gameState.currentLevelId;
    const def = getLevel(levelId);
    if (!def) {
      this.scene.start(SCENES.LEVEL_SELECT);
      return;
    }

    this.levelDef = def;
    this.finished = false;
    this.dying = false;
    this.gameOverPending = false;
    this.bombTipShown = false;
    this.platformPrev.clear();
    this.crystalsTotal = (def.objects ?? []).filter((o) => o.type === 'coin').length;
    gameState.startLevel(def.id);
    input.clearTransient();

    this.physics.world.gravity.y = TUNING.gravity;

    const theme = resolveTheme(def.theme);
    createBackground(this, theme, (def.map[0]?.length ?? 0) * GAME.TILE_SIZE, {
      baseHeight: GAME.HEIGHT,
    });

    this.groups = {
      coins: this.physics.add.group({ allowGravity: false }),
      enemies: this.physics.add.group(),
      npcs: this.physics.add.staticGroup(),
      springs: this.physics.add.staticGroup(),
      hazards: this.physics.add.staticGroup(),
      platforms: this.physics.add.group({ allowGravity: false }),
      keys: this.physics.add.group({ allowGravity: false }),
      gates: this.physics.add.staticGroup(),
      walls: this.physics.add.staticGroup(),
      bombPickups: this.physics.add.group({ allowGravity: false }),
      bombs: this.physics.add.group(),
    };

    this.level = new LevelManager(this, def);
    this.level.build();

    const spawn = this.level.tileToWorld(def.playerStart.x, def.playerStart.y);
    this.player = createPlayer(this, spawn.x, spawn.y);

    this.setupCamera();
    this.setupCollisions();

    // HUD is a parallel scene so it never scrolls or fades with the camera.
    this.scene.launch(SCENES.HUD, { levelId: def.id });
    this.scene.bringToTop(SCENES.HUD);

    bus.emit('level:started', {
      levelId: def.id,
      name: def.name,
      hint: def.hint,
      lives: gameState.lives,
      coins: gameState.coins,
      score: gameState.score,
      crystalsTotal: this.crystalsTotal,
    });

    this.bindKeys();

    const onResize = (gameSize: Phaser.Structs.Size): void => {
      this.updateCameraViewport(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);

    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      this.scene.stop(SCENES.HUD);
      this.tuning?.destroy();
      this.tuning = undefined;
    });
  }

  override update(time: number, delta: number): void {
    if (!this.level || !this.player) return;

    // Live-tunable gravity.
    this.physics.world.gravity.y = TUNING.gravity;

    if (this.finished || this.dying) return;

    this.player.update(time, delta);
    this.carryRiders();
    if (input.consumeBomb()) this.dropBomb();

    if (this.player.y > this.level.heightPx + 120) this.killPlayer('fall');
  }

  /* ------------------------------------------------------------- setup */

  private setupCamera(): void {
    const cam = this.cameras.main;
    this.updateCameraViewport(this.scale.width, this.scale.height);
    cam.startFollow(this.player, true, 0.14, 0.14);
    cam.fadeIn(220, 0, 0, 0);
  }

  private updateCameraViewport(width: number, height: number): void {
    const cam = this.cameras.main;
    const zoom = computeGameZoom(width, height);
    cam.setZoom(zoom);
    const visibleW = Math.ceil(width / zoom);
    const visibleH = Math.ceil(height / zoom);
    cam.setBounds(0, 0, Math.max(this.level.widthPx, visibleW), Math.max(this.level.heightPx, visibleH));
    cam.setDeadzone(Math.round(visibleW * 0.16), Math.round(visibleH * 0.16));
  }

  private setupCollisions(): void {
    this.physics.add.collider(this.player, this.level.solids);
    this.physics.add.collider(this.player, this.level.oneways);
    this.physics.add.collider(this.player, this.groups.platforms);

    this.physics.add.collider(this.groups.enemies, this.level.solids);
    this.physics.add.collider(this.groups.enemies, this.level.oneways);
    this.physics.add.collider(this.groups.enemies, this.groups.platforms);
    this.physics.add.collider(this.groups.enemies, this.groups.enemies, (objA, objB) => {
      const a = objA as Enemy;
      const b = objB as Enemy;
      if (!a.alive || !b.alive || !a.body || !b.body) return;
      const horizontalHit =
        a.body.touching.left ||
        a.body.touching.right ||
        b.body.touching.left ||
        b.body.touching.right;
      const sameRow = Math.abs(a.body.center.y - b.body.center.y) < Math.max(a.body.halfHeight, b.body.halfHeight);
      if (horizontalHit && sameRow) {
        a.onEnemyBump(b.body.center.x);
        b.onEnemyBump(a.body.center.x);
      }
    });

    // Gates and cracked walls block the player, enemies and bombs.
    this.physics.add.collider(this.player, this.groups.gates, (_p, object) => {
      this.handleGate(object as Gate);
    });
    this.physics.add.collider(this.player, this.groups.walls);
    this.physics.add.collider(this.groups.enemies, this.groups.gates);
    this.physics.add.collider(this.groups.enemies, this.groups.walls);
    for (const solid of [
      this.level.solids,
      this.level.oneways,
      this.groups.platforms,
      this.groups.gates,
      this.groups.walls,
    ]) {
      this.physics.add.collider(this.groups.bombs, solid);
    }

    this.physics.add.overlap(this.player, this.groups.keys, (_p, object) => {
      this.handleKey(object as Key);
    });
    this.physics.add.overlap(this.player, this.groups.bombPickups, (_p, object) => {
      if ((object as BombPickup).take()) {
        const text = this.bombTipShown
          ? 'Bomb ready (X).'
          : 'Bomb ready! Press X to drop (bomb-jump) or move + X to toss.';
        this.bombTipShown = true;
        bus.emit('toast', { text });
      }
    });

    this.physics.add.overlap(this.player, this.groups.coins, (_p, object) => {
      this.handleCoin(object as Coin);
    });

    this.physics.add.overlap(this.player, this.groups.enemies, (_p, object) => {
      this.handleEnemy(object as Enemy);
    });

    this.physics.add.overlap(this.player, this.groups.hazards, () => {
      this.killPlayer('spike');
    });

    this.physics.add.overlap(this.player, this.groups.springs, (_p, object) => {
      this.handleSpring(object as Spring);
    });

    this.physics.add.overlap(this.player, this.groups.npcs, (_p, object) => {
      (object as Npc).talk(this.time.now);
    });

    if (this.level.goal) {
      this.physics.add.overlap(this.player, this.level.goal, () => {
        this.completeLevel();
      });
    }
  }

  private bindKeys(): void {
    this.input.keyboard?.on('keydown-ESC', () => this.pauseGame());
    this.input.keyboard?.on('keydown-P', () => this.pauseGame());
    this.input.keyboard?.on('keydown-R', () => {
      if (!this.finished && !this.gameOverPending)
        this.scene.restart({ levelId: this.levelDef.id });
    });
    this.input.keyboard?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
  }

  /* ------------------------------------------------------- interaction */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    gameState.addCoin();
    bus.emit('crystal:collected', { collected: gameState.levelCoins, total: this.crystalsTotal });
    this.burst(coin.x, coin.y, 0x7ef2d0, 6);
  }

  private handleEnemy(enemy: Enemy): void {
    if (!enemy.alive) return;

    const player = this.player;
    const stomping = player.body.velocity.y > 40 && player.body.bottom <= enemy.body.top + 18;

    if (stomping && !enemy.stompable) {
      // Landing on a boss is safe but does nothing: bounce off.
      player.bounce();
      return;
    }

    if (stomping) {
      enemy.kill();
      player.bounce();
      gameState.addScore(enemy.points);
      this.burst(enemy.x, enemy.y, 0x9a6cff, 8);
      this.cameras.main.shake(70, 0.0035);
      return;
    }

    if (!player.hurt(enemy.x, this.time.now)) return;
    this.burst(player.x, player.y, 0xff6b6b, 5);
    this.announceDeath('enemy');
    if (!gameState.loseLife()) {
      this.gameOverPending = true;
      this.gameOver();
    }
  }

  private handleKey(key: Key): void {
    if (!key.collect()) return;
    gameState.giveKey();
    this.burst(key.x, key.y, 0xffd166, 8);
    bus.emit('toast', { text: 'Key found! Find the locked gate.' });
  }

  private handleGate(gate: Gate): void {
    if (gate.opened) return;
    if (gameState.useKey()) {
      gate.open();
      this.burst(gate.x, gate.y, 0xffd166, 14);
      this.cameras.main.shake(90, 0.004);
      bus.emit('toast', { text: 'Unlocked!' });
    } else if (gate.shouldNag(this.time.now)) {
      bus.emit('toast', { text: 'Locked. There must be a key somewhere.' });
    }
  }

  /**
   * X: drop a bomb at your feet, or toss it if you are moving. The blast
   * launches YOU (bomb-jump) and destroys cracked walls and enemies.
   */
  private dropBomb(): void {
    if (this.player.dead || !gameState.useBomb()) return;
    const moving = input.left || input.right;
    const dir = this.player.direction;
    new Bomb(
      this,
      this.player.x + (moving ? dir * 14 : 0),
      this.player.y + 4,
      { x: moving ? dir * 190 : 0, y: moving ? -150 : -60 },
      (x, y) => this.explode(x, y),
    );
  }

  private explode(x: number, y: number): void {
    if (!this.player || !this.sys.isActive()) return;

    const ring = this.add.circle(x, y, 10, 0xffb347, 0.85).setDepth(DEPTH.effects);
    this.tweens.add({
      targets: ring,
      scale: BLAST_RADIUS / 10,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    this.burst(x, y, 0xff8a3d, 22);
    this.burst(x, y, 0xffd166, 10);
    bus.emit('sfx', { key: 'explosion' });
    this.cameras.main.shake(190, 0.012);
    this.cameras.main.flash(90, 255, 214, 150);

    for (const child of this.groups.walls.getChildren()) {
      const wall = child as CrackedWall;
      if (!wall.broken && rectInBlast(x, y, wall.rect)) {
        wall.shatter();
        this.burst(wall.x, wall.y, 0x85705d, 6);
      }
    }

    // A blast that goes off while you are dying must not score or kill the boss.
    const playing = !this.dying && !this.finished && !this.player.dead;
    for (const child of playing ? this.groups.enemies.getChildren() : []) {
      const enemy = child as Enemy;
      const box = enemy.body;
      if (enemy.alive && rectInBlast(x, y, box)) {
        if (enemy.blast()) gameState.addScore(enemy.points);
      }
    }

    if (!this.player.dead && !this.finished) {
      const body = this.player.body;
      const v = launchVelocity(body.center.x, body.center.y, x, y);
      if (v) this.player.launch(v.vx, v.vy);
    }
  }

  private handleSpring(spring: Spring): void {
    const player = this.player;
    // Only launch when not already travelling upward: avoids re-triggering.
    if (player.body.velocity.y < -50 || !spring.canTrigger()) return;
    spring.trigger();
    player.springBounce();
    this.burst(spring.x, spring.y - 8, 0xff8ba5, 6);
  }

  /* ------------------------------------------------------------- state */

  /** Tell Mossy so it can react to repeated deaths. */
  private announceDeath(cause: DeathCause): void {
    bus.emit('player:died', {
      levelId: this.levelDef.id,
      cause,
      x: this.player.x,
      y: this.player.y,
    });
  }

  private killPlayer(cause: DeathCause): void {
    if (this.dying || this.finished) return;
    this.dying = true;

    this.player.kill();
    this.announceDeath(cause);
    const alive = gameState.loseLife();
    if (!alive) this.gameOverPending = true;
    this.cameras.main.shake(140, 0.009);

    this.time.delayedCall(780, () => {
      if (alive) this.scene.restart({ levelId: this.levelDef.id });
      else this.gameOver();
    });
  }

  private gameOver(): void {
    if (this.finished) return;
    this.time.delayedCall(120, () => this.finishRun('gameover'));
  }

  private completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;

    save.recordBest(this.levelDef.id, {
      coins: gameState.levelCoins,
      score: gameState.score,
    });

    const next = nextLevel(this.levelDef.id);
    if (next) save.unlock(next.id);

    bus.emit('level:complete', {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.score,
      lives: gameState.lives,
    });

    this.burst(this.player.x, this.player.y - 24, 0x7ef2d0, 18);
    this.cameras.main.flash(180, 255, 255, 255);

    this.time.delayedCall(550, () => this.finishRun('complete'));
  }

  private finishRun(outcome: RunResult['outcome']): void {
    if (this.finished && outcome === 'gameover') return;
    this.finished = true;

    const result: RunResult = {
      outcome,
      levelId: this.levelDef.id,
      coins: gameState.coins,
      score: gameState.score,
      lives: outcome === 'gameover' ? 0 : gameState.lives,
    };

    this.scene.stop(SCENES.HUD);
    this.scene.start(SCENES.RESULT, result);
  }

  /** Pause is allowed while playing; not during a death, a finish or a pending game over. */
  get canPause(): boolean {
    return !this.finished && !this.dying && !this.gameOverPending;
  }

  private pauseGame(): void {
    if (!this.canPause) return;
    bus.emit('sfx', { key: 'ui-click' });
    this.scene.pause();
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelDef.id });
  }

  /* -------------------------------------------------------- platform ride */

  /**
   * Carry whoever stands on a moving platform by its per-frame motion.
   *
   * We cannot use `platform.body.deltaX()` here: Arcade resets its delta after
   * the physics step, so by the time the scene's `update` runs it is always 0.
   * Instead we remember where each platform was last frame and move the rider
   * by the difference.
   */
  private carryRiders(): void {
    const body = this.player.body;
    const seen = new Set<MovingPlatform>();

    for (const child of this.groups.platforms.getChildren()) {
      const platform = child as MovingPlatform;
      const platformBody = platform.body;
      if (!platformBody || !platformBody.enable) continue;

      seen.add(platform);
      const prev = this.platformPrev.get(platform);
      const dx = prev ? platform.x - prev.x : 0;
      const dy = prev ? platform.y - prev.y : 0;
      this.platformPrev.set(platform, { x: platform.x, y: platform.y });
      if (dx === 0 && dy === 0) continue;

      if (!body.blocked.down) continue;
      if (Math.abs(body.bottom - platformBody.top) > 8) continue;
      if (body.right <= platformBody.left || body.left >= platformBody.right) continue;

      this.player.x += dx;
      this.player.y += dy;
    }

    for (const platform of this.platformPrev.keys()) {
      if (!seen.has(platform)) this.platformPrev.delete(platform);
    }
  }

  /* ------------------------------------------------------------ effects */

  burst(x: number, y: number, tint: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 60, max: 190 },
      angle: { min: 200, max: 340 },
      lifespan: 420,
      gravityY: 520,
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      tint,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(700, () => emitter.destroy());
  }
}
