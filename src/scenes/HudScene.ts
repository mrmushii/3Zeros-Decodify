import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { mossy } from '@/ai/mossy';
import { voice } from '@/ai/voice';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { getLevel } from '@/levels/worlds';
import type { GameScene } from '@/scenes/GameScene';
import { gameState } from '@/systems/GameState';
import { TouchControls } from '@/ui/TouchControls';

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * It listens to the event bus rather than reaching into GameScene. That keeps
 * the HUD replaceable: delete this file and the game still runs.
 */
export class HudScene extends Phaser.Scene {
  private coinsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private mossyText!: Phaser.GameObjects.Text;
  private mossyBadge!: Phaser.GameObjects.Text;
  private bossBar!: Phaser.GameObjects.Container;
  private bossFill!: Phaser.GameObjects.Rectangle;
  private bossLabel!: Phaser.GameObjects.Text;
  private keyIcon!: Phaser.GameObjects.Image;
  private bombIcon!: Phaser.GameObjects.Image;
  private bombHint!: Phaser.GameObjects.Text;
  private touch?: TouchControls;
  private toastTimer?: Phaser.Time.TimerEvent;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    const level = getLevel(this.levelId);

    this.add
      .rectangle(0, 0, GAME.WIDTH, 54, 0x0b1220, 0.5)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    this.add.image(30, 27, TEX.coin).setScrollFactor(0).setDepth(DEPTH.hud);

    this.coinsText = this.add
      .text(48, 27, '', { fontFamily: GAME.FONT, fontSize: '18px', color: '#ffe9a8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.scoreText = this.add
      .text(136, 27, '', { fontFamily: GAME.MONO, fontSize: '14px', color: '#dbe7ff' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .text(GAME.WIDTH / 2, 16, level?.name ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '17px',
        color: '#ffffff',
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setShadow(0, 2, '#00000088', 3);

    this.livesText = this.add
      .text(GAME.WIDTH - 62, 27, '', { fontFamily: GAME.FONT, fontSize: '20px', color: '#ff8ba5' })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .text(GAME.WIDTH - 24, 27, '❚❚', {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    this.toast = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 74, '', {
        fontFamily: GAME.FONT,
        fontSize: '16px',
        color: '#ffffff',
        backgroundColor: '#0b1220cc',
        padding: { x: 14, y: 8 },
        align: 'center',
        wordWrap: { width: 620 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    const barW = 320;
    this.bossLabel = this.add
      .text(0, -16, '', { fontFamily: GAME.FONT, fontSize: '13px', color: '#ffd9d0' })
      .setOrigin(0.5, 1);
    const bossBack = this.add
      .rectangle(0, 0, barW + 6, 16, 0x1a0f0f, 0.9)
      .setStrokeStyle(2, 0xffffff, 0.5);
    this.bossFill = this.add.rectangle(-barW / 2, 0, barW, 10, 0xff5a4a).setOrigin(0, 0.5);
    this.bossBar = this.add
      .container(GAME.WIDTH / 2, GAME.HEIGHT - 26, [bossBack, this.bossFill, this.bossLabel])
      .setDepth(DEPTH.hud)
      .setVisible(false);

    this.keyIcon = this.add.image(262, 27, TEX.key).setScrollFactor(0).setDepth(DEPTH.hud);
    this.bombIcon = this.add.image(300, 27, TEX.bomb).setScrollFactor(0).setDepth(DEPTH.hud);
    this.bombHint = this.add
      .text(316, 27, 'X', { fontFamily: GAME.MONO, fontSize: '12px', color: '#ffd9a0' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    this.refreshInventory();

    // Mossy speaks in its own panel so it never fights the level hint toast.
    this.mossyText = this.add
      .text(GAME.WIDTH / 2, 74, '', {
        fontFamily: GAME.FONT,
        fontSize: '15px',
        color: '#d6ffe9',
        backgroundColor: '#12352bdd',
        padding: { x: 12, y: 7 },
        align: 'center',
        wordWrap: { width: 600 },
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    this.mossyBadge = this.add
      .text(12, GAME.HEIGHT - 10, '', { fontFamily: GAME.MONO, fontSize: '11px', color: '#9fb4d9' })
      .setOrigin(0, 1)
      .setDepth(DEPTH.hud);
    this.refreshBadge();

    this.refreshStats();

    this.unsubscribers.push(
      bus.on('mossy:line', ({ text }) => this.showMossy(text)),
      bus.on('inventory:changed', () => this.refreshInventory()),
      bus.on('boss:hp', (boss) => this.showBoss(boss)),
      bus.on('mossy:status', () => this.refreshBadge()),
      bus.on('voice:status', () => this.refreshBadge()),
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('toast', ({ text }) => this.showToast(text)),
    );

    // A death restarts the scene a moment after Mossy spoke: keep the line alive.
    const recent = mossy.current;
    if (recent && Date.now() - recent.at < 3500) this.showMossy(recent.text);

    if (level?.hint) {
      this.time.delayedCall(400, () => this.showToast(level.hint ?? ''));
    }

    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      this.touch = new TouchControls(this);
    }

    this.events.once('shutdown', () => {
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
      this.touch?.destroy();
      this.touch = undefined;
    });
  }

  private refreshStats(): void {
    this.coinsText.setText(`${gameState.coins}`);
    this.scoreText.setText(`SCORE ${gameState.score}`);
    const filled = '♥'.repeat(gameState.lives);
    const empty = '♡'.repeat(Math.max(0, 3 - gameState.lives));
    this.livesText.setText(filled + empty);
  }

  private showMossy(text: string): void {
    this.tweens.killTweensOf(this.mossyText);
    this.mossyText.setText(`Mossy: ${text}`).setAlpha(0);
    this.tweens.add({
      targets: this.mossyText,
      alpha: 1,
      duration: 160,
      hold: 4200,
      yoyo: true,
    });
  }

  private showBoss({
    name,
    hp,
    max,
    active,
  }: {
    name: string;
    hp: number;
    max: number;
    active: boolean;
  }): void {
    this.bossBar.setVisible(active);
    this.bossLabel.setText(name);
    this.tweens.add({ targets: this.bossFill, displayWidth: 320 * (hp / max), duration: 220 });
  }

  private refreshInventory(): void {
    this.keyIcon.setVisible(gameState.hasKey);
    this.bombIcon.setVisible(gameState.bombs > 0);
    this.bombHint.setVisible(gameState.bombs > 0);
  }

  private refreshBadge(): void {
    const state = mossy.online === null ? 'checking' : mossy.online ? 'AI' : 'offline';
    const name = voice.mode === 'groq' ? 'Groq' : 'Vapi';
    const talk =
      voice.mode === 'off'
        ? 'V: voice'
        : voice.state === 'connecting'
          ? `voice: ${name}...`
          : voice.state === 'failed'
            ? 'voice: browser'
            : `voice: ${name}`;
    this.mossyBadge.setText(`Mossy: ${state}  ·  ${talk}`);
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    this.toastTimer?.remove(false);
    this.toast.setText(text).setAlpha(0);

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.toastTimer = this.time.delayedCall(4200, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 400 });
        });
      },
    });
  }

  private pauseGame(): void {
    if (this.scene.isPaused(SCENES.GAME)) return;
    const game = this.scene.get(SCENES.GAME) as GameScene;
    if (!game.canPause) return;
    this.scene.pause(SCENES.GAME);
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelId });
  }
}
