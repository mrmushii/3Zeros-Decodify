import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import type { Theme } from '@/types';

export interface BackgroundOptions {
  /** Base Y reference for hills (`GAME.HEIGHT` for levels; current screen height for menus). */
  baseHeight?: number;
  /** Redraw/reposition on `scale.resize` (for full-screen menu scenes). */
  watchResize?: boolean;
}

/**
 * Cheap parallax backdrop: three layers of shapes at different scroll factors.
 * No textures, no assets. Swap in tile sprites if you want a richer look.
 */
export function createBackground(
  scene: Phaser.Scene,
  theme: Theme,
  widthPx: number,
  options: BackgroundOptions = {},
): void {
  scene.cameras.main.setBackgroundColor(theme.sky);

  // Sun / moon, pinned to the camera.
  const sun = scene.add
    .graphics()
    .setScrollFactor(0)
    .setDepth(DEPTH.hills - 1);
  sun.fillStyle(0xffffff, 0.18);
  sun.fillCircle(0, 0, 80);
  sun.fillStyle(0xffffff, 0.3);
  sun.fillCircle(0, 0, 52);

  const far = scene.add.graphics().setScrollFactor(0.25).setDepth(DEPTH.hills);
  const near = scene.add
    .graphics()
    .setScrollFactor(0.45)
    .setDepth(DEPTH.hills + 1);
  const clouds = scene.add.graphics().setScrollFactor(0.1).setDepth(DEPTH.clouds);

  const draw = (w: number, h: number): void => {
    const viewW = Math.max(w, GAME.WIDTH);
    const baseH = options.baseHeight ?? h;

    sun.setPosition(Math.max(96, w - 150), Math.min(110, Math.max(72, h * 0.2)));

    far.clear();
    far.fillStyle(theme.hillFar, 1);
    const farWidth = widthPx * 0.25 + viewW;
    for (let x = -80; x < farWidth + 240; x += 180) {
      far.fillEllipse(x, baseH - 6, 340, 220);
    }

    near.clear();
    near.fillStyle(theme.hillNear, 1);
    const nearWidth = widthPx * 0.45 + viewW;
    for (let x = 40; x < nearWidth + 240; x += 240) {
      near.fillEllipse(x, baseH + 18, 420, 210);
    }

    clouds.clear();
    clouds.fillStyle(theme.cloud, 0.75);
    const cloudWidth = widthPx * 0.1 + viewW;
    let seed = 3;
    for (let x = 0; x < cloudWidth + 300; x += 260) {
      const y = 70 + ((seed = (seed * 7 + 5) % 11) / 11) * 110;
      clouds.fillEllipse(x, y, 150, 34);
      clouds.fillEllipse(x + 50, y - 12, 100, 30);
    }
  };

  draw(scene.scale.width, scene.scale.height);

  if (options.watchResize) {
    const onResize = (gameSize: Phaser.Structs.Size): void => {
      draw(gameSize.width, gameSize.height);
    };
    scene.scale.on('resize', onResize);
    scene.events.once('shutdown', () => scene.scale.off('resize', onResize));
  }
}
