import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import { gameState } from '@/systems/GameState';
import type { GameScene } from '@/scenes/GameScene';

const RESPAWN_MS = 5000;

/**
 * A bomb to pick up (the player carries one at a time). It respawns after a
 * few seconds, so a wasted bomb can never softlock a level.
 */
export class BombPickup extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.Body;

  private available = true;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.bombPickup);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(DEPTH.items);
    this.body.setAllowGravity(false);
    this.body.setImmovable(true);
    this.body.setSize(20, 20);
    this.body.setOffset(2, 3);
    scene.groups.bombPickups.add(this);

    scene.tweens.add({
      targets: this,
      y: y - 4,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Try to take it. Leaves it in place if the player already carries a bomb. */
  take(): boolean {
    if (!this.available || !gameState.giveBomb()) return false;
    this.available = false;
    this.setVisible(false);
    this.body.enable = false;
    this.scene.time.delayedCall(RESPAWN_MS, () => {
      if (!this.active) return;
      this.available = true;
      this.setVisible(true);
      this.body.enable = true;
      this.setAlpha(0);
      this.scene.tweens.add({ targets: this, alpha: 1, duration: 300 });
    });
    return true;
  }
}
