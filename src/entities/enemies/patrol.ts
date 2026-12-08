export type PatrolDir = -1 | 1;

export interface PatrolSensors {
  blockedLeft: boolean;
  blockedRight: boolean;
  touchingLeft: boolean;
  touchingRight: boolean;
  onGround: boolean;
  aheadHasFloor: boolean;
  behindHasFloor: boolean;
  aheadHasHazard: boolean;
  behindHasHazard: boolean;
}

/**
 * Pure patrol turn decision for ground walkers (Phaser-free so every edge case
 * is unit-tested).
 *
 * Rule 1 (walls / other enemies) returns early so stale directional probes
 * sampled for the old direction cannot immediately flip the walker back.
 */
export function nextPatrolDir(dir: PatrolDir, s: PatrolSensors): PatrolDir {
  const hitLeft = s.blockedLeft || s.touchingLeft;
  const hitRight = s.blockedRight || s.touchingRight;

  if (hitLeft && !hitRight) return 1;
  if (hitRight && !hitLeft) return -1;
  if (hitLeft && hitRight) return dir;

  if (!s.onGround) return dir;

  if (!s.aheadHasFloor && s.behindHasFloor) {
    return (dir * -1) as PatrolDir;
  }

  if (s.aheadHasHazard && !s.behindHasHazard) {
    return (dir * -1) as PatrolDir;
  }

  return dir;
}
