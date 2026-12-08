import Phaser from 'phaser';
import { TEX } from '@/core/textures';

/** One enemy look: a spritesheet in public/assets plus its collision box (frame pixels). */
export interface Skin {
  texture: string;
  anim: string;
  frameW: number;
  frameH: number;
  frames: number;
  fps: number;
  bodyW: number;
  bodyH: number;
}

export const SKINS = {
  'dino-green': { texture: 'dino-green', anim: 'dino-green-walk', frameW: 48, frameH: 38, frames: 4, fps: 7, bodyW: 34, bodyH: 28 },
  'dino-red': { texture: 'dino-red', anim: 'dino-red-walk', frameW: 48, frameH: 38, frames: 4, fps: 7, bodyW: 34, bodyH: 28 },
  skeleton: { texture: 'skeleton', anim: 'skeleton-walk', frameW: 32, frameH: 46, frames: 8, fps: 10, bodyW: 16, bodyH: 40 },
} satisfies Record<string, Skin>;

export type SkinKey = keyof typeof SKINS;

/** The generated walker, used when a sheet failed to load so the game never breaks. */
const FALLBACK: Skin = { texture: TEX.walker, anim: 'walker-walk', frameW: 32, frameH: 32, frames: 2, fps: 6, bodyW: 24, bodyH: 26 };

export function preloadEnemyArt(scene: Phaser.Scene): void {
  for (const s of Object.values(SKINS)) {
    scene.load.spritesheet(s.texture, `assets/${s.texture}.png`, { frameWidth: s.frameW, frameHeight: s.frameH });
  }
}

export function registerEnemyAnims(scene: Phaser.Scene): void {
  for (const s of Object.values(SKINS)) {
    if (!scene.textures.exists(s.texture) || scene.anims.exists(s.anim)) continue;
    scene.anims.create({
      key: s.anim,
      frames: scene.anims.generateFrameNumbers(s.texture, { start: 0, end: s.frames - 1 }),
      frameRate: s.fps,
      repeat: -1,
    });
  }
}

export function resolveSkin(scene: Phaser.Scene, key: SkinKey): Skin {
  return scene.textures.exists(SKINS[key].texture) ? SKINS[key] : FALLBACK;
}

/** Size the body to the skin, with its feet on the frame's bottom edge. */
export function fitBody(sprite: Phaser.Physics.Arcade.Sprite, skin: Skin): void {
  sprite.body?.setSize(skin.bodyW, skin.bodyH);
  sprite.body?.setOffset((skin.frameW - skin.bodyW) / 2, skin.frameH - skin.bodyH);
}
