import Phaser from 'phaser';
import { GAME } from '@/config/game';

/**
 * Adds a compact top-right fullscreen toggle button (`⛶`).
 * On browsers without Fullscreen API (e.g. iOS Safari), hides cleanly.
 */
export function addFullscreenButton(
  scene: Phaser.Scene,
  depth: number,
  x: number,
  y: number,
): Phaser.GameObjects.Text {
  const supported =
    typeof document !== 'undefined' &&
    Boolean(document.fullscreenEnabled || scene.scale.fullscreen?.available);

  const btn = scene.add
    .text(x, y, '⛶', {
      fontFamily: GAME.MONO,
      fontSize: '16px',
      color: '#dbe7ff',
      backgroundColor: '#172234cc',
      padding: { x: 7, y: 4 },
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(depth)
    .setVisible(supported);

  if (supported) {
    btn.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      if (scene.scale.isFullscreen) {
        scene.scale.stopFullscreen();
      } else {
        scene.scale.startFullscreen();
      }
    });
  }

  return btn;
}

