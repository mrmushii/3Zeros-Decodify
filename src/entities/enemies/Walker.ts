import { fitBody, resolveSkin, type SkinKey } from '@/content/enemyArt';
import { Enemy } from '@/entities/Enemy';
import { nextPatrolDir, type PatrolDir } from '@/entities/enemies/patrol';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The simplest enemy: walks, turns at walls, other enemies, spikes, and ledges
 * (on both solid ground and one-way platforms).
 */
export class Walker extends Enemy {
  private dir: PatrolDir = -1;

  constructor(scene: GameScene, x: number, y: number, skinKey: SkinKey = 'dino-green') {
    const skin = resolveSkin(scene, skinKey);
    // Spawn y is a tile centre; taller frames would sink into the floor, so lift them.
    super(scene, x, y - (skin.frameH - 32) / 2, skin.texture, 0);
    scene.groups.enemies.add(this);
    fitBody(this, skin);
    this.speed = 62;
    this.play(skin.anim);
  }

  override onEnemyBump(otherX: number): void {
    if (!this.alive) return;
    if (this.body.center.x < otherX) this.dir = -1;
    else if (this.body.center.x > otherX) this.dir = 1;
    else this.dir = (this.dir * -1) as PatrolDir;
  }

  protected tick(_time: number, _delta: number): void {
    const level = (this.scene as GameScene).level;
    const onGround = this.body.blocked.down || this.body.touching.down;
    const probeOffset = this.body.halfWidth + 4;
    const cx = this.body.center.x;
    const aheadX = cx + this.dir * probeOffset;
    const behindX = cx - this.dir * probeOffset;
    const footY = this.body.bottom + 4;
    const hazardY = this.body.bottom - 4;

    this.dir = nextPatrolDir(this.dir, {
      blockedLeft: this.body.blocked.left,
      blockedRight: this.body.blocked.right,
      touchingLeft: this.body.touching.left,
      touchingRight: this.body.touching.right,
      onGround,
      aheadHasFloor: level ? level.hasFloorAt(aheadX, footY) : true,
      behindHasFloor: level ? level.hasFloorAt(behindX, footY) : true,
      aheadHasHazard: level ? level.isHazardAt(aheadX, hazardY) : false,
      behindHasHazard: level ? level.isHazardAt(behindX, hazardY) : false,
    });

    this.setVelocityX(this.dir * this.speed);
    this.setFlipX(this.dir > 0);
  }
}
