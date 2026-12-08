import Phaser from 'phaser';
import { audio } from '@/audio/AudioManager';
import { DEPTH, GAME } from '@/config/game';
import { bus } from '@/core/EventBus';

const STEP = 0.25;

/**
 * Compact `[-]  Sound: 100%  [+]` control usable by mouse, touch, or keyboard (`M`).
 * Clicking the center pill toggles mute; `[-]` and `[+]` adjust volume in 25% steps.
 */
export class SoundControl extends Phaser.GameObjects.Container {
  private label: Phaser.GameObjects.Text;
  private unsubscribe: () => void;

  constructor(scene: Phaser.Scene, x: number, y: number, compact = false) {
    super(scene, x, y);

    const btnStyle = {
      fontFamily: GAME.MONO,
      fontSize: compact ? '13px' : '15px',
      fontStyle: 'bold',
      color: '#ffffff',
      backgroundColor: '#243247',
      padding: { x: compact ? 8 : 10, y: 5 },
    };

    const minus = scene.add
      .text(compact ? -68 : -84, 0, '−', btnStyle)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        const next = audio.muted ? 0 : Math.max(0, audio.volume - STEP);
        audio.setVolume(next);
        bus.emit('sfx', { key: 'ui-click' });
        this.refresh();
      });

    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: GAME.MONO,
        fontSize: compact ? '11px' : '13px',
        color: '#dbe7ff',
        backgroundColor: '#172234',
        padding: { x: compact ? 8 : 10, y: 6 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        audio.toggleMute();
        bus.emit('sfx', { key: 'ui-click' });
        this.refresh();
      });

    const plus = scene.add
      .text(compact ? 68 : 84, 0, '+', btnStyle)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        const base = audio.muted ? 0 : audio.volume;
        audio.setVolume(Math.min(1, base + STEP));
        bus.emit('sfx', { key: 'ui-click' });
        this.refresh();
      });

    this.add([minus, this.label, plus]);
    this.setDepth(DEPTH.overlay);
    this.refresh();

    this.unsubscribe = bus.on('audio:muted', () => this.refresh());
    scene.events.once('shutdown', () => this.unsubscribe());
    scene.add.existing(this);
  }

  refresh(): void {
    const pct = Math.round(audio.volume * 100);
    if (audio.muted || pct <= 0) {
      this.label.setText('Sound: Muted').setColor('#ffb4b4').setBackgroundColor('#331b22');
    } else {
      this.label.setText(`Sound: ${pct}%`).setColor('#7ef2d0').setBackgroundColor('#123c2f');
    }
  }
}

