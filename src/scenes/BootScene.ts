import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { loadTuningOverrides } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { registerAnimations } from '@/core/animations';
import { createBackground } from '@/core/background';
import { createGameTextures } from '@/core/textures';
import { PLAYER_SPEC } from '@/content/player';
import { save } from '@/systems/SaveManager';
import { preloadAudio } from '@/audio/AudioManager';
import { preloadEnemyArt, registerEnemyAnims } from '@/content/enemyArt';
import { addFullscreenButton } from '@/ui/fullscreen';
import { SoundControl } from '@/ui/SoundControl';

/**
 * Boot: build the generated art and restore tuning, then move on.
 * Nothing is drawn here — this scene exists so the rest of the game can assume
 * textures already exist. Animations are registered at the end of preload, so
 * custom spritesheets have loaded by then.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.BOOT);
  }

  create(): void {
    loadTuningOverrides();
    createGameTextures(this);
    this.scene.start(SCENES.PRELOAD);
  }
}

/**
 * Preload: the place to load external files.
 *
 * The starter has none, so this scene is instant. It is still here because
 * every workshop participant eventually adds a sprite, and this is where it
 * goes. See docs/CHARACTERS.md for the full draw → export → load walkthrough.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENES.PRELOAD);
  }

  preload(): void {
    preloadAudio(this);
    preloadEnemyArt(this);
    // Ready-made examples live in public/assets/demo-*.png. Uncomment to try
    // them before drawing your own (see docs/CHARACTERS.md).
    // this.load.spritesheet('demo-hero', 'assets/demo-hero.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    // this.load.image('demo-npc', 'assets/demo-npc.png');
    // this.load.spritesheet('demo-enemy', 'assets/demo-enemy.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    //
    // Your hero: an 8-frame strip, 32×32 per frame (256×32 total).
    // this.load.spritesheet('my-hero', 'assets/hero.png', {
    //   frameWidth: 32,
    //   frameHeight: 32,
    // });
    //
    // NPC or single sprite: a 32×32 PNG with a transparent background.
    // this.load.image('npc-smith', 'assets/npc-smith.png');
    //
    // Then point `PLAYER_SPEC.texture` (src/content/player.ts) or the level
    // object's `"texture"` at the new key.
  }

  create(): void {
    // Animations are registered *after* preload, so a custom hero sheet is
    // guaranteed to exist when the animation frames are resolved.
    registerAnimations(this, PLAYER_SPEC);
    registerEnemyAnims(this);
    this.scene.start(SCENES.TITLE);
  }
}

const TITLE_FOOTER_TEXT = 'Press R twice to reset saved progress';

export class TitleScene extends Phaser.Scene {
  private resetArmed = false;
  private hitArea!: Phaser.GameObjects.Rectangle;
  private titleText!: Phaser.GameObjects.Text;
  private subtitleText!: Phaser.GameObjects.Text;
  private hero!: Phaser.GameObjects.Sprite;
  private heroTween?: Phaser.Tweens.Tween;
  private ctaText!: Phaser.GameObjects.Text;
  private footerBg!: Phaser.GameObjects.Rectangle;
  private footerLine!: Phaser.GameObjects.Rectangle;
  private controlsText!: Phaser.GameObjects.Text;
  private footer!: Phaser.GameObjects.Text;
  private fsButton!: Phaser.GameObjects.Text;
  private soundControl!: SoundControl;

  constructor() {
    super(SCENES.TITLE);
  }

  create(): void {
    const theme = resolveTheme('meadow');
    createBackground(this, theme, GAME.WIDTH, { watchResize: true });

    this.hitArea = this.add
      .rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.play());

    this.titleText = this.add
      .text(0, 0, 'DECODIFY', {
        fontFamily: GAME.FONT,
        fontSize: '72px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1b2430',
        strokeThickness: 10,
      })
      .setOrigin(0.5)
      .setShadow(0, 6, '#00000055', 12);

    this.subtitleText = this.add
      .text(0, 0, 'Lost Jungle Edition', {
        fontFamily: GAME.FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f2f7ff',
        backgroundColor: '#0b1220cc',
        padding: { x: 16, y: 5 },
      })
      .setOrigin(0.5);

    this.hero = this.add.sprite(0, 0, PLAYER_SPEC.texture, 0).setScale(3);
    this.hero.play('player-run');

    this.ctaText = this.add
      .text(0, 0, 'Press ENTER or tap to play', {
        fontFamily: GAME.FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffd166',
        stroke: '#1b2430',
        strokeThickness: 6,
        align: 'center',
      })
      .setOrigin(0.5)
      .setShadow(0, 3, '#00000066', 6);

    this.footerBg = this.add.rectangle(0, 0, 100, 84, 0x0b1220, 0.82).setOrigin(0);
    this.footerLine = this.add.rectangle(0, 0, 100, 1, 0x2d3d56, 0.9).setOrigin(0);

    this.controlsText = this.add
      .text(
        0,
        0,
        'A/D move  ·  Space jump  ·  X bomb  ·  M sound  ·  V voice  ·  Esc pause  ·  ~ tuning',
        {
          fontFamily: GAME.MONO,
          fontSize: '12px',
          color: '#e6f0ff',
          align: 'center',
        },
      )
      .setOrigin(0.5);

    this.footer = this.add
      .text(0, 0, TITLE_FOOTER_TEXT, {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#b9c9dd',
        align: 'center',
      })
      .setOrigin(0.5);

    this.fsButton = addFullscreenButton(this, DEPTH.hud, this.scale.width - 24, 24);
    this.soundControl = new SoundControl(this, 102, 24, true);

    this.layout(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => {
      this.layout(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    this.input.keyboard?.on('keydown-ENTER', () => this.play());
    this.input.keyboard?.on('keydown-SPACE', () => this.play());
    this.input.keyboard?.on('keydown-R', () => this.resetProgress());
  }

  private layout(w: number, h: number): void {
    const cx = w / 2;
    const compact = w < 640 || h < 440;
    const narrow = w < 520;

    this.hitArea.setSize(w, h);
    this.fsButton.setPosition(w - 24, 24);
    this.soundControl.setPosition(w < 420 ? 92 : 104, 24);

    const titleSize = Phaser.Math.Clamp(Math.round(w * 0.11), 38, 72);
    const titleY = Math.round(Math.min(146, h * 0.24));
    this.titleText.setPosition(cx, titleY).setFontSize(titleSize);

    this.subtitleText
      .setPosition(cx, titleY + (compact ? 46 : 66))
      .setFontSize(compact ? 15 : 18);

    this.controlsText
      .setText(
        narrow
          ? 'Touch controls: Move, Jump & Bomb  ·  Tap anywhere to bomb'
          : 'A/D move  ·  Space jump  ·  X bomb  ·  M sound  ·  V voice  ·  Esc pause  ·  ~ tuning',
      )
      .setFontSize(compact ? 11 : 12)
      .setWordWrapWidth(Math.max(220, w - 24));
    this.footer
      .setFontSize(compact ? 11 : 12)
      .setWordWrapWidth(Math.max(220, w - 24));

    const footerH = Math.max(compact ? 84 : 80, Math.ceil(this.controlsText.height + this.footer.height + 28));
    this.footerBg.setPosition(0, h - footerH).setSize(w, footerH);
    this.footerLine.setPosition(0, h - footerH).setSize(w, 1);
    this.controlsText.setPosition(cx, h - footerH + 12 + this.controlsText.height / 2);
    this.footer.setPosition(cx, h - 10 - this.footer.height / 2);

    const heroY = Math.round(h * 0.5);
    this.heroTween?.stop();
    this.hero.setPosition(cx, heroY).setScale(compact ? 2.4 : 3);
    this.heroTween = this.tweens.add({
      targets: this.hero,
      y: heroY - 16,
      duration: 420,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.ctaText
      .setPosition(cx, Math.round(Math.min(h - footerH - 30, h * 0.69)))
      .setFontSize(compact ? 18 : 24)
      .setWordWrapWidth(Math.max(220, w - 36));
  }

  private play(): void {
    this.scene.start(SCENES.LEVEL_SELECT);
  }

  private resetProgress(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.footer.setText('Press R again to erase saved progress').setColor('#ffb4b4');
      this.time.delayedCall(2500, () => {
        this.resetArmed = false;
        this.footer.setText(TITLE_FOOTER_TEXT).setColor('#b9c9dd');
      });
      return;
    }

    save.reset();
    this.resetArmed = false;
    this.footer.setText('Progress erased.').setColor('#b7f0c8');
  }
}
