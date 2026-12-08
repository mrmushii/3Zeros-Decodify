import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { WORLDS, type World } from '@/levels/worlds';
import { save } from '@/systems/SaveManager';
import { gameState } from '@/systems/GameState';
import { addFullscreenButton } from '@/ui/fullscreen';
import type { LevelDef } from '@/types';

interface Card {
  level: LevelDef;
  container: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Rectangle;
  locked: boolean;
}

/**
 * Level select. Shows every level in the world, greys out locked ones, and
 * starts the chosen level. Progression is read from the save file.
 */
export class LevelSelectScene extends Phaser.Scene {
  private cards: Card[] = [];
  private selected = 0;
  private contentObjects: Phaser.GameObjects.GameObject[] = [];
  private maxScrollY = 0;
  private scrollY = 0;

  constructor() {
    super(SCENES.LEVEL_SELECT);
  }

  create(): void {
    this.cards = [];
    this.selected = 0;
    this.contentObjects = [];
    this.scrollY = 0;
    const theme = resolveTheme('meadow');
    createBackground(this, theme, GAME.WIDTH, { watchResize: true });

    this.buildLayout(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => {
      this.buildLayout(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    let dragStartY = 0;
    let dragScrollStart = 0;
    let dragging = false;
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      dragStartY = pointer.y;
      dragScrollStart = this.scrollY;
      dragging = false;
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || this.maxScrollY <= 0) return;
      const dy = pointer.y - dragStartY;
      if (Math.abs(dy) > 8) dragging = true;
      if (dragging) {
        this.scrollY = Phaser.Math.Clamp(dragScrollStart - dy, 0, this.maxScrollY);
        this.cameras.main.scrollY = this.scrollY;
      }
    });
    this.input.on('wheel', (_p: unknown, _go: unknown, _dx: number, dy: number) => {
      if (this.maxScrollY <= 0) return;
      this.scrollY = Phaser.Math.Clamp(this.scrollY + dy * 0.5, 0, this.maxScrollY);
      this.cameras.main.scrollY = this.scrollY;
    });

    this.input.keyboard?.on('keydown-LEFT', () => this.move(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.move(1));
    this.input.keyboard?.on('keydown-ENTER', () => this.startSelected());
    this.input.keyboard?.on('keydown-SPACE', () => this.startSelected());
    this.input.keyboard?.on('keydown-U', () => {
      save.unlockAll(WORLDS.flatMap((w) => w.levels.map((l) => l.id)));
      this.scene.restart();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start(SCENES.TITLE));
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      const match = /^Digit([1-9])$/.exec(event.code);
      if (!match) return;
      const index = Number(match[1]) - 1;
      if (index < this.cards.length) {
        this.select(index);
        this.startSelected();
      }
    });
  }

  private buildLayout(w: number, h: number): void {
    for (const obj of this.contentObjects) obj.destroy();
    this.contentObjects = [];
    this.cards = [];

    const cx = w / 2;
    const compact = w < 640 || h < 450;
    const footerH = compact ? 84 : 78;

    const backBtn = this.add
      .text(16, 22, '← Back', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#dbe7ff',
        backgroundColor: '#172234cc',
        padding: { x: 8, y: 5 },
      })
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.scene.start(SCENES.TITLE));

    const fsBtn = addFullscreenButton(this, DEPTH.hud, w - 24, 22);
    const unlockBtn = this.add
      .text(fsBtn.visible ? w - 48 : w - 16, 22, 'Unlock All', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#ffe9a8',
        backgroundColor: '#172234cc',
        padding: { x: 8, y: 5 },
      })
      .setOrigin(1, 0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        save.unlockAll(WORLDS.flatMap((world) => world.levels.map((l) => l.id)));
        this.scene.restart();
      });

    const heading = this.add
      .text(cx, compact ? 58 : 64, 'Choose a Level', {
        fontFamily: GAME.FONT,
        fontSize: compact ? '30px' : '42px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1b2430',
        strokeThickness: 8,
      })
      .setOrigin(0.5);

    const sub = this.add
      .text(cx, compact ? 98 : 114, 'Beat a level to unlock the next one', {
        fontFamily: GAME.FONT,
        fontSize: compact ? '13px' : '15px',
        color: '#f2f7ff',
        backgroundColor: '#0b1220cc',
        padding: { x: 14, y: 5 },
      })
      .setOrigin(0.5);

    this.contentObjects.push(backBtn, fsBtn, unlockBtn, heading, sub);

    let cursorY = compact ? 136 : 162;
    const cols = w < 360 ? 1 : w < 640 ? 2 : 5;
    const gap = w < 640 ? 12 : 16;
    const cardH = h < 450 ? 124 : w < 640 ? 136 : 168;

    for (const world of WORLDS) {
      const worldLabel = this.add
        .text(cx, cursorY, world.name, {
          fontFamily: GAME.MONO,
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#ffe9a8',
          backgroundColor: '#0b1220bb',
          padding: { x: 14, y: 4 },
        })
        .setOrigin(0.5);
      this.contentObjects.push(worldLabel);
      cursorY += 28;

      const rowCols = Math.min(cols, world.levels.length);
      const cardW = Math.min(230, Math.floor((w - 36 - gap * (rowCols - 1)) / rowCols));
      const rows = Math.ceil(world.levels.length / rowCols);

      world.levels.forEach((level, localIndex) => {
        const row = Math.floor(localIndex / rowCols);
        const col = localIndex % rowCols;
        const itemsInRow =
          row === rows - 1 && world.levels.length % rowCols !== 0
            ? world.levels.length % rowCols
            : rowCols;
        const rowWidth = itemsInRow * cardW + (itemsInRow - 1) * gap;
        const x = cx - rowWidth / 2 + cardW / 2 + col * (cardW + gap);
        const y = cursorY + cardH / 2 + row * (cardH + gap);
        this.createCard(world, level, x, y, cardW, cardH);
      });

      cursorY += rows * (cardH + gap) + 12;
    }

    const footerBg = this.add
      .rectangle(0, h - footerH, w, footerH, 0x0b1220, 0.82)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);
    const footerLine = this.add
      .rectangle(0, h - footerH, w, 1, 0x2d3d56, 0.9)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud - 1);

    const narrow = w < 560;
    const tip1 = this.add
      .text(
        cx,
        0,
        narrow
          ? 'Tap a level to play  ·  Swipe to scroll'
          : 'In a level:  A D move  ·  Space jump  ·  X bomb  ·  R restart  ·  Esc pause  ·  M sound  ·  V voice',
        {
          fontFamily: GAME.MONO,
          fontSize: compact ? '11px' : '12px',
          color: '#ffe9a8',
          align: 'center',
          wordWrap: { width: Math.max(220, w - 24) },
        },
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    const tip2 = this.add
      .text(
        cx,
        0,
        narrow
          ? 'Use Unlock All above to test any stage'
          : '← →  select  ·  ENTER  play  ·  1-9  quick play  ·  U  unlock all  ·  ESC  back',
        {
          fontFamily: GAME.MONO,
          fontSize: compact ? '11px' : '13px',
          color: '#e6f0ff',
          align: 'center',
          wordWrap: { width: Math.max(220, w - 24) },
        },
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);

    const dynamicFooterH = Math.max(footerH, Math.ceil(tip1.height + tip2.height + 24));
    footerBg.setPosition(0, h - dynamicFooterH).setSize(w, dynamicFooterH);
    footerLine.setPosition(0, h - dynamicFooterH).setSize(w, 1);
    tip1.setPosition(cx, h - dynamicFooterH + 10 + tip1.height / 2);
    tip2.setPosition(cx, h - 10 - tip2.height / 2);

    this.contentObjects.push(footerBg, footerLine, tip1, tip2);

    const totalH = cursorY + dynamicFooterH;
    this.maxScrollY = Math.max(0, totalH - h);
    this.scrollY = Phaser.Math.Clamp(this.scrollY, 0, this.maxScrollY);
    this.cameras.main.setBounds(0, 0, w, Math.max(h, totalH));
    this.cameras.main.scrollY = this.scrollY;

    this.select(Math.min(this.selected, Math.max(0, this.cards.length - 1)));
  }

  private createCard(
    _world: World,
    level: LevelDef,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const unlocked = save.isUnlocked(level.id);
    const frame = this.add.rectangle(0, 0, width, height, 0x16202e, 0.92).setOrigin(0.5);
    frame.setStrokeStyle(2, 0xffffff, 0.2);

    const number = this.add
      .text(0, -height / 2 + 8, level.id, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#9fb4cc',
      })
      .setOrigin(0.5, 0);

    const compactCard = width < 180;
    const name = this.add
      .text(0, compactCard ? -20 : -22, level.name, {
        fontFamily: GAME.FONT,
        fontSize: compactCard ? '16px' : '22px',
        color: unlocked ? '#ffffff' : '#7d8ea6',
        align: 'center',
        wordWrap: { width: width - 18 },
      })
      .setOrigin(0.5);

    const best = save.bestFor(level.id);
    const stats = this.add
      .text(0, compactCard ? 24 : 34, best ? `best ${best.coins} · ${best.score} pts` : 'not played yet', {
        fontFamily: GAME.MONO,
        fontSize: compactCard ? '10px' : '12px',
        color: '#b9c9dd',
        align: 'center',
        wordWrap: { width: width - 16 },
      })
      .setOrigin(0.5);

    const badge = this.add
      .text(0, height / 2 - (compactCard ? 20 : 26), unlocked ? 'PLAY' : 'LOCKED', {
        fontFamily: GAME.FONT,
        fontSize: compactCard ? '12px' : '14px',
        fontStyle: 'bold',
        color: unlocked ? '#7ef2d0' : '#c98a8a',
      })
      .setOrigin(0.5);

    const container = this.add.container(x, y, [frame, number, name, stats, badge]);
    container.setSize(width, height);
    container.setInteractive({ useHandCursor: true });

    const cardIndex = this.cards.length;
    container.on('pointerover', () => this.select(cardIndex));
    container.on('pointerdown', () => {
      this.select(cardIndex);
      this.startSelected();
    });

    this.contentObjects.push(container);
    this.cards.push({ level, container, frame, locked: !unlocked });
  }

  private select(index: number): void {
    if (this.cards.length === 0) return;
    this.selected = (index + this.cards.length) % this.cards.length;
    this.cards.forEach((card, i) => {
      const active = i === this.selected;
      card.frame.setStrokeStyle(active ? 3 : 2, active ? 0xffd166 : 0xffffff, active ? 0.95 : 0.2);
      card.frame.setFillStyle(active ? 0x1f2d40 : 0x16202e, 0.94);
    });
  }

  private move(delta: number): void {
    bus.emit('sfx', { key: 'ui-click' });
    this.select(this.selected + delta);
  }

  private startSelected(): void {
    const card = this.cards[this.selected];
    if (!card) return;
    bus.emit('sfx', { key: 'ui-click' });

    if (card.locked) {
      this.cameras.main.shake(120, 0.004);
      return;
    }

    gameState.startRun(card.level.id);
    this.scene.start(SCENES.GAME, { levelId: card.level.id });
  }
}
