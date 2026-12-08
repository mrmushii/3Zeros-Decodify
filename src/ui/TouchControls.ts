import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { bus } from '@/core/EventBus';
import { gameState } from '@/systems/GameState';
import { input, type TouchAction } from '@/systems/InputManager';

const TAP_BOMB_KEY = 'decodify.tapBomb.v1';

/** True when running on a touch-capable device. */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    'ontouchstart' in window
  );
}

/** Whether tapping anywhere on the playable screen drops a bomb on touch devices (ON by default). */
export function isTapBombEnabled(): boolean {
  try {
    return localStorage.getItem(TAP_BOMB_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setTapBombEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(TAP_BOMB_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore storage errors */
  }
}

interface TouchButton {
  action: TouchAction;
  circle: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  baseRadius: number;
  pointers: Set<number>;
}

/**
 * On-screen controls for touch devices.
 *
 * They talk to the same InputManager as the keyboard, so the player code does
 * not know or care which one is in use. Adapts to landscape and portrait sizes.
 */
export class TouchControls {
  private buttons = new Map<TouchAction, TouchButton>();
  private unsubscribeInventory?: () => void;

  constructor(private scene: Phaser.Scene) {
    scene.input.addPointer(3);

    this.makeButton(38, '◀', 'left');
    this.makeButton(38, '▶', 'right');
    this.makeButton(46, '⤒', 'jump');
    this.makeButton(32, 'X', 'bomb');

    this.refreshBombState();
    this.unsubscribeInventory = bus.on('inventory:changed', () => this.refreshBombState());
    this.layout(scene.scale.width, scene.scale.height);
  }

  private makeButton(baseRadius: number, glyph: string, action: TouchAction): void {
    const circle = this.scene.add
      .circle(0, 0, baseRadius, 0xffffff, 0.16)
      .setStrokeStyle(2, 0xffffff, 0.35)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: false });

    const label = this.scene.add
      .text(0, 0, glyph, {
        fontFamily: GAME.FONT,
        fontSize: `${Math.round(baseRadius * 0.78)}px`,
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    const pointers = new Set<number>();
    const sync = (): void => {
      const down = pointers.size > 0;
      input.setTouch(action, down);
      circle.setFillStyle(0xffffff, down ? 0.34 : 0.16);
    };

    circle.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointers.add(pointer.id);
      sync();
    });
    const release = (pointer: Phaser.Input.Pointer): void => {
      if (pointers.delete(pointer.id)) sync();
    };
    circle.on('pointerup', release);
    circle.on('pointerout', release);
    circle.on('pointerupoutside', release);

    this.buttons.set(action, { action, circle, label, baseRadius, pointers });
  }

  private refreshBombState(): void {
    const bomb = this.buttons.get('bomb');
    if (!bomb) return;
    const alpha = gameState.bombs > 0 ? 1 : 0.38;
    bomb.circle.setAlpha(alpha);
    bomb.label.setAlpha(alpha);
  }

  layout(width: number, height: number): void {
    const portrait = height > width;
    const compact = Math.min(width, height) < 420;
    const moveR = compact ? 32 : 38;
    const jumpR = compact ? 38 : 46;
    const bombR = compact ? 28 : 32;
    const margin = compact ? 18 : 28;
    const bottomY = height - (portrait ? 78 : 64);

    this.place('left', margin + moveR, bottomY, moveR);
    this.place('right', margin + moveR * 3 + 14, bottomY, moveR);

    const jumpX = width - margin - jumpR;
    const jumpY = bottomY - 6;
    this.place('jump', jumpX, jumpY, jumpR);

    if (width < 390) {
      // Narrow portrait: stack bomb cleanly above jump so it never crowds D-pad.
      this.place('bomb', jumpX, jumpY - jumpR - bombR - 14, bombR);
    } else {
      this.place('bomb', jumpX - jumpR - bombR - 18, bottomY + 4, bombR);
    }
  }

  private place(action: TouchAction, x: number, y: number, radius: number): void {
    const btn = this.buttons.get(action);
    if (!btn) return;
    const scale = radius / btn.baseRadius;
    btn.circle.setPosition(x, y).setScale(scale);
    btn.label.setPosition(x, y).setScale(scale);
  }

  destroy(): void {
    this.unsubscribeInventory?.();
    this.unsubscribeInventory = undefined;
    for (const action of ['left', 'right', 'jump', 'bomb'] as const) {
      input.setTouch(action, false);
    }
    for (const btn of this.buttons.values()) {
      btn.circle.destroy();
      btn.label.destroy();
    }
    this.buttons.clear();
  }
}
