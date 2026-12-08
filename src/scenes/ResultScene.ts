import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';
import type { RunResult } from '@/types';

/** End-of-level / game-over screen. */
export class ResultScene extends Phaser.Scene {
  private result!: RunResult;
  private backdrop!: Phaser.GameObjects.Rectangle;
  private titleText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private statsText!: Phaser.GameObjects.Text;
  private bestText?: Phaser.GameObjects.Text;
  private primaryBtn!: Button;
  private secondaryBtn!: Button;
  private footerText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.RESULT);
  }

  create(data: RunResult): void {
    this.result = data;
    const complete = data.outcome === 'complete';
    const level = getLevel(data.levelId);
    const next = nextLevel(data.levelId);
    const best = save.bestFor(data.levelId);

    this.backdrop = this.add
      .rectangle(0, 0, this.scale.width, this.scale.height, complete ? 0x10251c : 0x26141a, 0.92)
      .setOrigin(0)
      .setDepth(DEPTH.background);

    this.titleText = this.add
      .text(0, 0, complete ? 'LEVEL COMPLETE' : 'GAME OVER', {
        fontFamily: GAME.FONT,
        fontSize: '54px',
        fontStyle: 'bold',
        color: complete ? '#b7f0c8' : '#ffb4b4',
        stroke: '#0b1220',
        strokeThickness: 8,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.levelText = this.add
      .text(0, 0, level?.name ?? data.levelId, {
        fontFamily: GAME.FONT,
        fontSize: '20px',
        color: '#eaf3ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    const lines = complete
      ? [
          `Crystals collected   ${data.coins}`,
          `Score                ${data.score}`,
          `Lives remaining      ${data.lives}`,
        ]
      : [`Crystals collected   ${data.coins}`, `Score                ${data.score}`];

    this.statsText = this.add
      .text(0, 0, lines.join('\n'), {
        fontFamily: GAME.MONO,
        fontSize: '17px',
        color: '#dbe7ff',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.overlay);

    this.bestText =
      complete && best
        ? this.add
            .text(
              0,
              0,
              `best on this level   ${best.coins} crystals  ·  ${best.score} pts`,
              {
                fontFamily: GAME.MONO,
                fontSize: '13px',
                color: '#9fb4cc',
                align: 'center',
              },
            )
            .setOrigin(0.5)
            .setDepth(DEPTH.overlay)
        : undefined;

    if (complete && next) {
      this.primaryBtn = new Button(this, 0, 0, `Next: ${next.name}`, {
        primary: true,
        onClick: () => this.startNext(next.id),
      });
      this.secondaryBtn = new Button(this, 0, 0, 'Retry this level', {
        onClick: () => this.retry(),
      });
    } else if (!complete) {
      this.primaryBtn = new Button(this, 0, 0, 'Try again', {
        primary: true,
        onClick: () => this.retry(),
      });
      this.secondaryBtn = new Button(this, 0, 0, 'Level select', {
        onClick: () => this.toSelect(),
      });
    } else {
      this.primaryBtn = new Button(this, 0, 0, 'Back to level select', {
        primary: true,
        onClick: () => this.toSelect(),
      });
      this.secondaryBtn = new Button(this, 0, 0, 'Retry this level', {
        onClick: () => this.retry(),
      });
    }

    const footerHint =
      complete && next
        ? 'ENTER  next      R  retry      ESC  level select'
        : !complete
          ? 'ENTER / R  try again      ESC  level select'
          : 'ENTER / ESC  level select      R  retry';

    this.footerText = this.add
      .text(0, 0, footerHint, {
        fontFamily: GAME.MONO,
        fontSize: '12px',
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

    this.input.keyboard?.on('keydown-ENTER', () => {
      if (complete && next) this.startNext(next.id);
      else if (!complete) this.retry();
      else this.toSelect();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.toSelect());
    this.input.keyboard?.on('keydown-R', () => this.retry());
  }

  private layout(w: number, h: number): void {
    const cx = w / 2;
    const compact = h < 450 || w < 480;

    this.backdrop.setSize(w, h);
    const titleY = Math.round(Math.min(118, h * 0.18));
    this.titleText
      .setPosition(cx, titleY)
      .setFontSize(compact ? 34 : 54)
      .setWordWrapWidth(Math.max(240, w - 32));
    this.levelText
      .setPosition(cx, titleY + (compact ? 42 : 54))
      .setFontSize(compact ? 17 : 20);

    const statsY = Math.round(Math.max(titleY + (compact ? 72 : 96), h * 0.38));
    this.statsText.setPosition(cx, statsY).setFontSize(compact ? 14 : 17);

    if (this.bestText) {
      this.bestText
        .setPosition(cx, statsY + (compact ? 68 : 82))
        .setFontSize(compact ? 11 : 13)
        .setWordWrapWidth(Math.max(220, w - 32));
    }

    const btnY = Math.round(Math.max(statsY + (this.bestText ? 98 : 74), h * 0.7));
    const step = compact ? 54 : 60;
    this.primaryBtn.setPosition(cx, btnY);
    this.secondaryBtn.setPosition(cx, btnY + step);

    this.footerText
      .setPosition(cx, Math.max(btnY + step + 42, h - 22))
      .setFontSize(compact ? 11 : 12)
      .setWordWrapWidth(Math.max(220, w - 32));
  }

  private startNext(levelId: string): void {
    gameState.startLevel(levelId);
    this.scene.start(SCENES.GAME, { levelId });
  }

  private retry(): void {
    gameState.startRun(this.result.levelId);
    this.scene.start(SCENES.GAME, { levelId: this.result.levelId });
  }

  private toSelect(): void {
    bus.emit('toast', { text: '' });
    gameState.reset();
    this.scene.start(SCENES.LEVEL_SELECT);
  }
}
