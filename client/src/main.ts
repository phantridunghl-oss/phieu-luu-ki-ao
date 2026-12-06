import Phaser from 'phaser';
import './styles/main.css';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { WorldMapScene } from './scenes/WorldMapScene';
import { mobilePerf } from './systems/MobilePerfManager';
import { soundManager } from './systems/SoundManager';

mobilePerf.initBrowserListeners();
mobilePerf.registerBackgroundHooks({
  onHide: () => soundManager.setBackgroundPaused(true),
  onShow: () => soundManager.setBackgroundPaused(false),
});

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'phaser-container',
  backgroundColor: '#0b1220',
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  powerPreference: 'high-performance',
  fps: {
    target: 60,
    smoothStep: true,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  input: {
    activePointers: 3,
  },
  scene: [BootScene, TitleScene, WorldMapScene],
};

new Phaser.Game(config);
