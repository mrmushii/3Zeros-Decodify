import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { Button } from '@/ui/Button';
import { SoundControl } from '@/ui/SoundControl';
import { isTapBombEnabled, isTouchDevice, setTapBombEnabled } from '@/ui/TouchControls';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';

/** Pause overlay. Runs above the frozen game scene. */
export class PauseScene extends Phaser.Scene {
  private levelId = '1-1';
  private backdrop!: Phaser.GameObjects.Rectangle;
  private heading!: Phaser.GameObjects.Text;
  private resumeBtn!: Button;
  private restartBtn!: Button;
  private quitBtn!: Button;
  private soundControl!: SoundControl;
  private tapBombToggle?: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.PAUSE);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? '1-1';
    input.clearTransient();

    // Leave the 44px top HUD bar uncovered so its voice/pause controls stay clickable.
    this.backdrop = this.add
      .rectangle(0, 44, this.scale.width, Math.max(100, this.scale.height - 44), 0x05080d, 0.72)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.overlay - 1)
      .setInteractive();

    this.heading = this.add
      .text(0, 0, 'PAUSED', {
        fontFamily: GAME.FONT,
        fontSize: '52px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1220',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.resumeBtn = new Button(this, 0, 0, 'Resume', {
      primary: true,
      onClick: () => this.resume(),
    });
    this.restartBtn = new Button(this, 0, 0, 'Restart level', { onClick: () => this.restart() });
    this.quitBtn = new Button(this, 0, 0, 'Quit to level select', { onClick: () => this.quit() });
    this.soundControl = new SoundControl(this, 0, 0);

    if (isTouchDevice()) {
      this.tapBombToggle = this.add
        .text(0, 0, '', {
          fontFamily: GAME.MONO,
          fontSize: '12px',
          padding: { x: 10, y: 6 },
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          setTapBombEnabled(!isTapBombEnabled());
          this.refreshTapBombToggle();
        });
      this.refreshTapBombToggle();
    }

    this.hintText = this.add
      .text(0, 0, 'ESC / P resume  ·  R restart  ·  Q quit', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#c9d6e8',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.layout(this.scale.width, this.scale.height);
    const onResize = (gameSize: Phaser.Structs.Size): void => {
      this.layout(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    this.input.keyboard?.on('keydown-ESC', () => this.resume());
    this.input.keyboard?.on('keydown-P', () => this.resume());
    this.input.keyboard?.on('keydown-R', () => this.restart());
    this.input.keyboard?.on('keydown-Q', () => this.quit());
  }

  private layout(w: number, h: number): void {
    const cx = w / 2;
    const compact = h < 440 || w < 480;

    this.backdrop.setPosition(0, 44).setSize(w, Math.max(100, h - 44));
    this.heading
      .setPosition(cx, Math.max(92, Math.round(h * 0.22)))
      .setFontSize(compact ? 38 : 52);

    const firstY = Math.max(132, Math.round(h * 0.34));
    const step = compact ? 52 : 58;
    this.resumeBtn.setPosition(cx, firstY);
    this.restartBtn.setPosition(cx, firstY + step);
    this.quitBtn.setPosition(cx, firstY + step * 2);

    const soundY = firstY + step * 2 + (compact ? 42 : 48);
    this.soundControl.setPosition(cx, soundY);

    if (this.tapBombToggle) {
      this.tapBombToggle.setPosition(cx, soundY + (compact ? 36 : 40));
    }

    const hintOffset = this.tapBombToggle ? (compact ? 70 : 76) : (compact ? 34 : 40);
    this.hintText
      .setPosition(cx, Math.max(soundY + hintOffset, h - 22))
      .setFontSize(compact ? 11 : 13)
      .setWordWrapWidth(Math.max(220, w - 32));
  }

  private refreshTapBombToggle(): void {
    if (!this.tapBombToggle) return;
    const on = isTapBombEnabled();
    this.tapBombToggle
      .setText(`Tap anywhere to bomb: ${on ? 'ON' : 'OFF'}`)
      .setColor(on ? '#7ef2d0' : '#ffb4b4')
      .setBackgroundColor(on ? '#123c2f' : '#331b22');
  }

  private resume(): void {
    input.clearTransient();
    this.scene.resume(SCENES.GAME);
    this.scene.stop();
  }

  private restart(): void {
    input.clearTransient();
    // Never restart into a run that has no lives left.
    if (gameState.lives <= 0) gameState.startRun(this.levelId);
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.GAME, { levelId: this.levelId });
  }

  private quit(): void {
    input.clearTransient();
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.LEVEL_SELECT);
  }
}
