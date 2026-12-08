import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * A locked door, 1 tile wide and 3 tall. In level JSON `y` is the BOTTOM tile.
 * Put solid tiles above it so it cannot be jumped over.
 */
export class Gate extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  static readonly HEIGHT = 96;

  opened = false;
  private nextNagAt = 0;

  constructor(scene: GameScene, x: number, bottomCenterY: number) {
    super(scene, x, bottomCenterY - (Gate.HEIGHT - 32) / 2, TEX.gate);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.hazards);
    scene.groups.gates.add(this);
  }

  /** True once per `cooldownMs`, so a locked door does not spam the player. */
  shouldNag(time: number, cooldownMs = 2500): boolean {
    if (time < this.nextNagAt) return false;
    this.nextNagAt = time + cooldownMs;
    return true;
  }

  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.body.enable = false;
    this.scene.tweens.add({
      targets: this,
      scaleY: 0,
      y: this.y - Gate.HEIGHT / 2,
      alpha: 0.2,
      duration: 380,
      ease: 'Cubic.easeIn',
      onComplete: () => this.destroy(),
    });
  }
}
