/**
 * main.js
 * ---------------------------------------------------------------------------
 * Configuración y arranque de Phaser.
 * - Tamaño de diseño 1280x720 (16:9), ideal para capturar en OBS.
 * - Scale.FIT: se adapta manteniendo proporción a cualquier tamaño de fuente.
 * - ?transparent=1 en la URL -> fondo transparente (para superponer en OBS).
 * - Escenas: BootScene (texturas) -> MazeScene (laberinto) -> GameScene (juego).
 * ---------------------------------------------------------------------------
 */

const params = new URLSearchParams(location.search);
const transparent = params.get('transparent') === '1';

const config = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 1280,
  height: 720,
  backgroundColor: transparent ? 'rgba(0,0,0,0)' : '#0d0d12',
  transparent,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
    roundPixels: false,
  },
  scene: [BootScene, MazeScene, GameScene],
};

// eslint-disable-next-line no-new
window.game = new Phaser.Game(config);
