import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import { BOMB_FUSE_MS } from '@/systems/blast';
import type { GameScene } from '@/scenes/GameScene';

/**
 * A lit bomb. It falls, rolls a little, blinks, then calls `onExplode`.
 * The scene owns what an explosion does (see `GameScene.explode`).
 */
export class Bomb extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.Body;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    velocity: { x: number; y: number },
    onExplode: (x: number, y: number) => void,
  ) {
    super(scene, x, y, TEX.bomb);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(DEPTH.items);
    // Joining a physics group resets velocity, bounce and drag to the group's
    // defaults, so join first and configure the body afterwards.
    scene.groups.bombs.add(this);
    this.body.setSize(16, 16);
    this.body.setOffset(3, 6);
    this.body.setBounce(0.25, 0);
    this.body.setDragX(380);
    this.body.setVelocity(velocity.x, velocity.y);

    // The blink speeds up as the fuse burns down.
    let blinks = 0;
    const tick = (): void => {
      if (!this.active) return;
      blinks += 1;
      this.setTint(blinks % 2 === 0 ? 0xffffff : 0xff5a3c);
      scene.time.delayedCall(Math.max(60, 170 - blinks * 12), tick);
    };
    tick();

    scene.time.delayedCall(BOMB_FUSE_MS, () => {
      if (!this.active) return;
      const { x: bx, y: by } = this;
      this.destroy();
      onExplode(bx, by);
    });
  }
}
