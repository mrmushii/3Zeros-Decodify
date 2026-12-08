/**
 * Bomb blast maths. Pure (no Phaser) so the rules are unit-tested.
 *
 * The blast never hurts the player: it launches them (the "bomb-jump").
 * Walls and enemies inside the radius are destroyed.
 */

export const BLAST_RADIUS = 80;
export const BOMB_FUSE_MS = 1200;
/** Launch speed at point-blank range, px/s. Peak height ~ power² / (2·gravity). */
export const BLAST_POWER = 900;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Distance from a point to the nearest point of a rectangle (0 if inside). */
export function distanceToRect(px: number, py: number, rect: Rect): number {
  const dx = Math.max(rect.left - px, 0, px - rect.right);
  const dy = Math.max(rect.top - py, 0, py - rect.bottom);
  return Math.hypot(dx, dy);
}

export function rectInBlast(bx: number, by: number, rect: Rect, radius = BLAST_RADIUS): boolean {
  return distanceToRect(bx, by, rect) <= radius;
}

export function pointInBlast(
  bx: number,
  by: number,
  px: number,
  py: number,
  radius = BLAST_RADIUS,
) {
  return Math.hypot(px - bx, py - by) <= radius;
}

/**
 * Velocity that pushes a body away from the bomb, always with an upward kick.
 * Returns `null` when the body is outside the radius.
 */
export function launchVelocity(
  px: number,
  py: number,
  bx: number,
  by: number,
  radius = BLAST_RADIUS,
  power = BLAST_POWER,
): { vx: number; vy: number } | null {
  const dx = px - bx;
  const dy = py - by;
  const distance = Math.hypot(dx, dy);
  if (distance > radius) return null;

  const falloff = 1 - 0.35 * (distance / radius);
  const nx = distance === 0 ? 0 : dx / distance;
  const ny = distance === 0 ? -1 : dy / distance;

  return {
    vx: nx * power * 0.7 * falloff,
    vy: Math.min(ny * power * falloff, -0.55 * power * falloff),
  };
}
