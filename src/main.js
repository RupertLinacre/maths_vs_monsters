import Phaser from 'phaser';
import { needsLandscape } from './device.js';
import BootScene from './scenes/BootScene.js';
import MenuScene from './scenes/MenuScene.js';
import GameScene from './scenes/GameScene.js';
import GameOverScene from './scenes/GameOverScene.js';
import PauseScene from './scenes/PauseScene.js';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from './config.js';

const config = {
  type: Phaser.AUTO,
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  parent: 'game',
  // Resolve Phaser assets from the game root even on a nested Vite fallback URL.
  loader: { baseURL: import.meta.env.BASE_URL },
  transparent: true,
  scale: {
    mode: Phaser.Scale.FIT,          // Scale to fit while maintaining aspect ratio
    autoCenter: Phaser.Scale.CENTER_BOTH  // Center horizontally and vertically
  },
  physics: {
    default: 'arcade',
    arcade: {
      debug: false  // Enable to visualize physics bodies
    }
  },
  scene: [BootScene, MenuScene, GameScene, PauseScene, GameOverScene]
};

function updateOrientation() {
  const blocked = needsLandscape();
  document.querySelector('#rotate').hidden = !blocked;
  document.querySelector('#play').inert = blocked;
}
matchMedia('(orientation: portrait)').addEventListener('change', updateOrientation);
updateOrientation();

const game = new Phaser.Game(config);

// Some mobile browsers deliver the orientation event before the board resizes.
// Measure the final space so Phaser doesn't keep the portrait canvas width.
const board = document.querySelector('#game');
const resize = new ResizeObserver(([{ contentRect }]) => {
  game.scale.setParentSize(contentRect.width, contentRect.height);
});
game.events.once(Phaser.Core.Events.READY, () => resize.observe(board));
game.events.once(Phaser.Core.Events.DESTROY, () => resize.disconnect());
