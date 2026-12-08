import { registerEntity } from '@/core/Registry';
import { BombPickup } from '@/entities/BombPickup';
import { Coin } from '@/entities/Coin';
import { CrackedWall } from '@/entities/CrackedWall';
import { Gate } from '@/entities/Gate';
import { Goal } from '@/entities/Goal';
import { Key } from '@/entities/Key';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import { arenaBounds, Boss } from '@/entities/enemies/Boss';
import { Walker } from '@/entities/enemies/Walker';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR GAME LIVES HERE                                            │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * Every object in a level JSON is created by a factory registered below.
 * `"type": "coin"` in JSON -> the coin factory -> `new Coin(...)`.
 *
 * The built-ins are registered first. Add your own in the PARTICIPANT ZONE.
 *
 * The factory receives pixel coordinates (the level loader has already
 * converted the tile position for you).
 */

/* ------------------------------------------------------------ built-ins */

registerEntity('coin', (scene, spec) => new Coin(scene, spec.x, spec.y));

registerEntity('enemy.walker', (scene, spec) => new Walker(scene, spec.x, spec.y));
registerEntity('enemy.skeleton', (scene, spec) => new Walker(scene, spec.x, spec.y, 'skeleton'));

registerEntity('goal', (scene, spec) => new Goal(scene, spec.x, spec.y));

registerEntity('platform.moving', (scene, spec) => {
  return new MovingPlatform(scene, spec.x, spec.y, {
    dx: Number(spec.dx ?? 0),
    dy: Number(spec.dy ?? 0),
    speed: Number(spec.speed ?? 80),
  });
});

registerEntity('npc.keeper', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Keeper'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    // Optional: `"texture": "npc-smith"` in level JSON after preloading
    // `assets/npc-smith.png`. See docs/CHARACTERS.md.
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

/* ------------------------------------------------- PARTICIPANT ZONE ___ */

// Lost Jungle mechanics. See docs/PLAN.md.
registerEntity('key', (scene, spec) => new Key(scene, spec.x, spec.y));
// `y` is the gate's BOTTOM tile; it is 3 tiles tall.
registerEntity('gate', (scene, spec) => new Gate(scene, spec.x, spec.y));
// `minX` / `maxX` are the arena's tile columns. Only bomb blasts hurt it.
registerEntity('enemy.boss', (scene, spec) => {
  return new Boss(
    scene,
    spec.x,
    spec.y,
    arenaBounds(Number(spec.minX ?? 0), Number(spec.maxX ?? 9999)),
  );
});
registerEntity('bomb.pickup', (scene, spec) => new BombPickup(scene, spec.x, spec.y));
registerEntity('wall.cracked', (scene, spec) => new CrackedWall(scene, spec.x, spec.y));

// TODO(workshop): register your NPC here (challenge 1).
// TODO(workshop): register your enemy here (challenge 2).
// TODO(workshop): register your collectible here (challenge 6).
//
// One line each. The walkthroughs are in docs/CHALLENGES.md.
//
// Pattern:
//   import { MyThing } from '@/entities/MyThing';
//   registerEntity('my.thing', (scene, spec) => new MyThing(scene, spec.x, spec.y));

/**
 * A second NPC type. Copy this pattern for your own characters.
 *
 *   import { Npc } from '@/entities/Npc';
 *
 *   registerEntity('npc.smith', (scene, spec) =>
 *     new Npc(scene, spec.x, spec.y, {
 *       name: 'Smith',
 *       lines: ['I fix things.', 'Mostly things I broke.'],
 *     }),
 *   );
 *
 * Then in any level JSON:
 *
 *   { "type": "npc.smith", "x": 12, "y": 13 }
 */

/**
 * Your first enemy. Copy `Walker` (src/entities/enemies/Walker.ts) to a new
 * file, change how it moves, then register it here.
 *
 *   import { MySlime } from '@/entities/enemies/MySlime';
 *   registerEntity('enemy.slime', (scene, spec) => new MySlime(scene, spec.x, spec.y));
 */

// Nothing else needed: importing this file runs the registrations.
