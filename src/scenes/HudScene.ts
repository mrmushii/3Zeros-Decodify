import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { mossy } from '@/ai/mossy';
import { voice } from '@/ai/voice';
import { audio } from '@/audio/AudioManager';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { getLevel } from '@/levels/worlds';
import type { GameScene } from '@/scenes/GameScene';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { TouchControls } from '@/ui/TouchControls';

const HUD_HEIGHT = 44;
const HUD_CENTER_Y = HUD_HEIGHT / 2;

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * Notifications stay strictly in the non-playable top/bottom margins so they
 * never block the hero, floor enemies, spikes, or jump arcs.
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
  private mossyVisible = false;
  private bossActive = false;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    this.mossyVisible = false;
    this.bossActive = false;
    const level = getLevel(this.levelId);

    this.add
      .rectangle(0, 0, GAME.WIDTH, HUD_HEIGHT, 0x0b1220, 0.86)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    this.add
      .rectangle(0, HUD_HEIGHT, GAME.WIDTH, 1, 0x2d3d56, 0.9)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    this.add.image(22, HUD_CENTER_Y, TEX.coin).setScrollFactor(0).setDepth(DEPTH.hud);

    this.coinsText = this.add
      .text(38, HUD_CENTER_Y, '', { fontFamily: GAME.FONT, fontSize: '16px', color: '#ffe9a8' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.scoreText = this.add
      .text(96, HUD_CENTER_Y, '', { fontFamily: GAME.MONO, fontSize: '13px', color: '#dbe7ff' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);

    this.keyIcon = this.add.image(208, HUD_CENTER_Y, TEX.key).setScrollFactor(0).setDepth(DEPTH.hud);
    this.bombIcon = this.add
      .image(240, HUD_CENTER_Y, TEX.bomb)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);
    this.bombHint = this.add
      .text(256, HUD_CENTER_Y, 'X', { fontFamily: GAME.MONO, fontSize: '12px', color: '#ffd9a0' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    this.refreshInventory();

    this.add
      .text(GAME.WIDTH / 2, HUD_CENTER_Y, level?.name ?? '', {
        fontFamily: GAME.FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setShadow(0, 1, '#00000099', 2);

    this.mossyBadge = this.add
      .text(GAME.WIDTH - 134, HUD_CENTER_Y, '', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#c5d8f5',
        backgroundColor: '#172234',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        bus.emit('sfx', { key: 'ui-click' });
        void voice.toggle();
      });
    this.refreshBadge();

    this.livesText = this.add
      .text(GAME.WIDTH - 48, HUD_CENTER_Y, '', {
        fontFamily: GAME.FONT,
        fontSize: '19px',
        color: '#ff8ba5',
      })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH.hud);

    this.add
      .text(GAME.WIDTH - 20, HUD_CENTER_Y, '❚❚', {
        fontFamily: GAME.MONO,
        fontSize: '15px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    // Mossy speaks in a slim emerald pill tucked cleanly beneath the top HUD bar.
    this.mossyText = this.add
      .text(GAME.WIDTH / 2, HUD_HEIGHT + 4, '', {
        fontFamily: GAME.FONT,
        fontSize: '13px',
        color: '#d6ffe9',
        backgroundColor: '#0e2c23e0',
        padding: { x: 10, y: 4 },
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    // Hints & action toasts live in the bottom underground margin (y = 512..536),
    // safely below the ground floor so they never cover the player or enemies.
    this.toast = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 4, '', {
        fontFamily: GAME.FONT,
        fontSize: '13px',
        color: '#f2f7ff',
        backgroundColor: '#0b1220e0',
        padding: { x: 12, y: 4 },
        align: 'center',
        wordWrap: { width: 880 },
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    const barW = 320;
    this.bossLabel = this.add
      .text(0, -14, '', {
        fontFamily: GAME.FONT,
        fontSize: '12px',
        color: '#ffd9d0',
        stroke: '#0b1220',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1);
    const bossBack = this.add
      .rectangle(0, 0, barW + 6, 14, 0x1a0f0f, 0.92)
      .setStrokeStyle(2, 0xffffff, 0.5);
    this.bossFill = this.add.rectangle(-barW / 2, 0, barW, 8, 0xff5a4a).setOrigin(0, 0.5);
    this.bossBar = this.add
      .container(GAME.WIDTH / 2, GAME.HEIGHT - 16, [bossBack, this.bossFill, this.bossLabel])
      .setDepth(DEPTH.hud)
      .setVisible(false);

    this.refreshStats();

    this.unsubscribers.push(
      bus.on('mossy:line', ({ text }) => this.showMossy(text)),
      bus.on('inventory:changed', () => this.refreshInventory()),
      bus.on('boss:hp', (boss) => this.showBoss(boss)),
      bus.on('mossy:status', () => this.refreshBadge()),
      bus.on('voice:status', () => this.refreshBadge()),
      bus.on('audio:muted', () => this.refreshBadge()),
      bus.on('coins:changed', () => this.refreshStats()),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('toast', ({ text }) => this.showToast(text)),
    );

    // A death restarts the scene a moment after Mossy spoke: keep the line alive.
    const recent = mossy.current;
    if (recent && Date.now() - recent.at < 3500) this.showMossy(recent.text);

    if (level?.hint) {
      this.time.delayedCall(350, () => this.showToast(level.hint ?? ''));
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
    this.mossyVisible = true;
    this.positionToast();
    this.tweens.add({
      targets: this.mossyText,
      alpha: 1,
      duration: 160,
      hold: 3400,
      yoyo: true,
      onComplete: () => {
        this.mossyVisible = false;
        this.positionToast();
      },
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
    this.bossActive = active;
    this.bossBar.setVisible(active);
    this.bossLabel.setText(name);
    this.positionToast();
    this.tweens.add({ targets: this.bossFill, displayWidth: 320 * (hp / max), duration: 220 });
  }

  private refreshInventory(): void {
    this.keyIcon.setVisible(gameState.hasKey);
    this.bombIcon.setVisible(gameState.bombs > 0);
    this.bombHint.setVisible(gameState.bombs > 0);
  }

  private refreshBadge(): void {
    const ai = mossy.online === null ? '...' : mossy.online ? 'AI' : 'Off';
    const name = voice.mode === 'groq' ? 'Groq' : 'Vapi';
    let talk: string;
    let color: string;
    let bg: string;

    if (audio.muted) {
      talk = 'Muted (M)';
      color = '#ffb4b4';
      bg = '#331b22';
    } else if (voice.mode === 'off') {
      talk = 'V: Voice';
      color = '#c5d8f5';
      bg = '#172234';
    } else if (voice.state === 'on') {
      talk = `Voice: ${name}`;
      color = '#7ef2d0';
      bg = '#123c2f';
    } else if (voice.state === 'connecting') {
      talk = `Voice: ${name}...`;
      color = '#ffe082';
      bg = '#2c2a14';
    } else if (voice.state === 'failed') {
      talk = 'Web Voice';
      color = '#8cd8ff';
      bg = '#162d3d';
    } else {
      talk = 'V: Voice';
      color = '#c5d8f5';
      bg = '#172234';
    }

    this.mossyBadge.setText(`${ai} · ${talk}`).setColor(color).setBackgroundColor(bg);
    const hitArea = this.mossyBadge.input?.hitArea as Phaser.Geom.Rectangle | undefined;
    hitArea?.setSize(this.mossyBadge.width, this.mossyBadge.height);
  }

  /**
   * Keep toasts out of the boss HP bar AND never overlapping Mossy's banner.
   */
  private positionToast(): void {
    if (this.bossActive) {
      const y = this.mossyVisible ? Math.ceil(this.mossyText.y + this.mossyText.height + 4) : HUD_HEIGHT + 4;
      this.toast.setOrigin(0.5, 0).setY(y);
    } else {
      this.toast.setOrigin(0.5, 1).setY(GAME.HEIGHT - 4);
    }
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    this.toastTimer?.remove(false);
    if (!text.trim()) {
      this.toast.setAlpha(0);
      return;
    }

    this.toast.setText(text).setAlpha(0);
    this.positionToast();

    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 160,
      onComplete: () => {
        this.toastTimer = this.time.delayedCall(3200, () => {
          this.tweens.add({ targets: this.toast, alpha: 0, duration: 320 });
        });
      },
    });
  }

  private pauseGame(): void {
    if (this.scene.isPaused(SCENES.GAME)) {
      bus.emit('sfx', { key: 'ui-click' });
      input.clearTransient();
      this.scene.stop(SCENES.PAUSE);
      this.scene.resume(SCENES.GAME);
      return;
    }
    const game = this.scene.get(SCENES.GAME) as GameScene;
    if (!game.canPause) return;
    bus.emit('sfx', { key: 'ui-click' });
    this.scene.pause(SCENES.GAME);
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelId });
  }
}
