import { fitBody, resolveSkin, type SkinKey } from '@/content/enemyArt';
import { Enemy } from '@/entities/Enemy';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The simplest enemy: walks, turns at walls, turns at ledges.
 *
 * It queries the level's solid grid instead of raycasting, which is cheap and
 * easy to reason about. Copy this class to make your own patrol enemy.
 */
export class Walker extends Enemy {
  private dir = -1;

  constructor(scene: GameScene, x: number, y: number, skinKey: SkinKey = 'dino-green') {
    const skin = resolveSkin(scene, skinKey);
    // Spawn y is a tile centre; taller frames would sink into the floor, so lift them.
    super(scene, x, y - (skin.frameH - 32) / 2, skin.texture, 0);
    scene.groups.enemies.add(this);
    fitBody(this, skin);
    this.speed = 62;
    this.play(skin.anim);
  }

  protected tick(_time: number, _delta: number): void {
    if (this.body.blocked.left) this.dir = 1;
    if (this.body.blocked.right) this.dir = -1;

    // Look one body-width ahead, at foot level. No floor there? Turn around.
    const level = (this.scene as GameScene).level;
    if (level) {
      const aheadX = this.x + this.dir * (this.body.halfWidth + 4);
      const footY = this.body.bottom + 4;
      if (!level.isSolidAt(aheadX, footY)) this.dir *= -1;
    }

    this.setVelocityX(this.dir * this.speed);
    this.setFlipX(this.dir > 0);
  }
}
