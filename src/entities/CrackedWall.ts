import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { Rect } from '@/systems/blast';
import type { GameScene } from '@/scenes/GameScene';

/** A cracked wall tile. Solid until a bomb blast reaches it. */
export class CrackedWall extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  broken = false;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.wall);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.hazards);
    scene.groups.walls.add(this);
  }

  get rect(): Rect {
    return {
      left: this.x - 16,
      right: this.x + 16,
      top: this.y - 16,
      bottom: this.y + 16,
    };
  }

  shatter(): boolean {
    if (this.broken) return false;
    this.broken = true;
    this.body.enable = false;
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scale: 1.25,
      angle: Phaser.Math.Between(-12, 12),
      duration: 220,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
