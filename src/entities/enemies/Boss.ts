import { GAME } from '@/config/game';
import { fitBody, resolveSkin } from '@/content/enemyArt';
import { bus } from '@/core/EventBus';
import { Enemy } from '@/entities/Enemy';
import { gameState } from '@/systems/GameState';
import type { GameScene } from '@/scenes/GameScene';

export interface BossOptions {
  /** Arena limits in pixels. The boss never leaves them. */
  minX: number;
  maxX: number;
}

type Phase = 'sleep' | 'patrol' | 'windup' | 'charge' | 'stunned' | 'dead';

const NAME = 'Swamp Behemoth';
const MAX_HP = 3;
const WAKE_DISTANCE = 520;
const SCALE = 2.4;
/** Resting tint: slightly dimmed so the white hit flash still reads. */
const TINT = 0xffbfb0;

/**
 * The 1-5 boss. Landing on it does nothing; only bomb blasts hurt it.
 *
 * Loop: patrol -> wind-up (a readable tell) -> charge across the arena ->
 * slam into the wall and get stunned -> patrol. Each hit stuns it too, and
 * the last hit drops a key for the exit gate. Under 1 heart left it charges
 * faster.
 */
export class Boss extends Enemy {
  private phase: Phase = 'sleep';
  /** Time left in the current phase, counted down with the frame delta so a pause cannot skip it. */
  private phaseLeft = 0;
  private chargeDir = 1;
  private invulnLeft = 0;
  private hp = MAX_HP;
  private readonly minX: number;
  private readonly maxX: number;

  constructor(scene: GameScene, x: number, y: number, options: BossOptions) {
    const skin = resolveSkin(scene, 'dino-red');
    super(scene, x, y, skin.texture, 0);
    this.minX = options.minX;
    this.maxX = options.maxX;
    this.stompable = false;
    this.points = 1000;
    this.speed = 70;

    // Join the group first: it resets body settings (see MovingPlatform).
    scene.groups.enemies.add(this);
    this.setScale(SCALE);
    this.setTint(TINT);
    fitBody(this, skin);
    this.play(skin.anim);
    // Sit on the floor: the sprite grew around its centre.
    this.y -= (SCALE - 1) * (skin.frameH / 2) + (skin.frameH - 32) / 2;
  }

  private get chargeSpeed(): number {
    return this.hp <= 1 ? 400 : 310;
  }

  protected tick(time: number, delta: number): void {
    const player = (this.scene as GameScene).player;
    if (!player) return;

    // Clamp delta: the first frame after a pause can be huge.
    const dt = Math.min(delta, 50);
    this.phaseLeft -= dt;
    this.invulnLeft = Math.max(0, this.invulnLeft - dt);

    if (this.phase === 'sleep') {
      this.setVelocityX(0);
      if (Math.abs(player.x - this.x) < WAKE_DISTANCE) {
        this.enter('patrol', 1200);
        this.announce(true);
      }
      return;
    }

    if (this.phase === 'stunned') {
      this.setVelocityX(0);
      this.setTint(Math.floor(time / 120) % 2 === 0 ? 0x9aa4ff : TINT);
      if (this.phaseLeft <= 0) this.enter('patrol', 1300);
      return;
    }

    if (this.phase === 'patrol') {
      const dir = Math.sign(player.x - this.x) || 1;
      this.setVelocityX(dir * this.speed);
      this.setFlipX(dir > 0);
      if (this.phaseLeft <= 0) {
        this.chargeDir = dir;
        this.enter('windup', 850);
      }
    } else if (this.phase === 'windup') {
      // The tell: stand still, flash and swell.
      this.setVelocityX(0);
      this.setTint(Math.floor(time / 70) % 2 === 0 ? 0xffffff : TINT);
      this.setScale(SCALE * (1 + 0.04 * Math.sin(time / 40)));
      if (this.phaseLeft <= 0) {
        this.enter('charge', 1400);
      }
    } else if (this.phase === 'charge') {
      this.setVelocityX(this.chargeDir * this.chargeSpeed);
      this.setFlipX(this.chargeDir > 0);
      const slammed =
        (this.chargeDir < 0 && this.body.blocked.left) ||
        (this.chargeDir > 0 && this.body.blocked.right);
      if (slammed || this.phaseLeft <= 0) this.stun(1100, slammed);
    }

    if (this.x < this.minX) {
      this.x = this.minX;
      if (this.phase === 'charge' && this.chargeDir < 0) this.stun(1100, true);
    } else if (this.x > this.maxX) {
      this.x = this.maxX;
      if (this.phase === 'charge' && this.chargeDir > 0) this.stun(1100, true);
    }
  }

  override blast(): boolean {
    if (this.phase === 'dead' || this.invulnLeft > 0) return false;

    this.hp -= 1;
    this.invulnLeft = 900;
    this.announce(true);
    if (this.hp <= 0) {
      this.kill();
      return true;
    }
    this.setScale(SCALE);
    this.stun(1500, false);
    return false;
  }

  override kill(): void {
    if (this.phase === 'dead') return;
    this.phase = 'dead';
    this.alive = false;
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, 0);
    this.body.setAllowGravity(false);
    this.clearTint();
    this.setTint(0xffffff);

    const scene = this.scene as GameScene;
    for (let i = 0; i < 4; i++) {
      scene.time.delayedCall(i * 140, () => {
        scene.burst(this.x + (i - 1.5) * 26, this.y - 10 + (i % 2) * 18, 0xff8a3d, 16);
        scene.cameras.main.shake(140, 0.012);
      });
    }
    scene.tweens.add({
      targets: this,
      alpha: 0,
      scale: SCALE * 1.25,
      duration: 700,
      delay: 200,
      onComplete: () => this.destroy(),
    });

    this.announce(false);
    gameState.giveKey();
    bus.emit('toast', { text: 'The Behemoth dropped a key! Open the gate.' });
  }

  private enter(phase: Phase, durationMs: number): void {
    this.phase = phase;
    this.phaseLeft = durationMs;
    // Every phase starts clean: no leftover stun tint or wind-up swelling.
    this.setTint(TINT);
    this.setScale(SCALE);
  }

  private stun(durationMs: number, slammed: boolean): void {
    this.enter('stunned', durationMs);
    if (slammed) {
      (this.scene as GameScene).cameras.main.shake(180, 0.01);
    }
  }

  private announce(active: boolean): void {
    bus.emit('boss:hp', { name: NAME, hp: Math.max(0, this.hp), max: MAX_HP, active });
  }
}

/** Convert level-JSON tile bounds into the pixel limits the boss uses. */
export function arenaBounds(minTile: number, maxTile: number): BossOptions {
  return { minX: minTile * GAME.TILE_SIZE, maxX: (maxTile + 1) * GAME.TILE_SIZE };
}
