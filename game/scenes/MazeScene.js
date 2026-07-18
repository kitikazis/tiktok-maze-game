/**
 * MazeScene.js
 * ---------------------------------------------------------------------------
 * Tablero ABIERTO estilo snake (sin muros interiores). El gusano se mueve
 * libre y los bordes envuelven (wrap-around): al salir por un lado, entra por
 * el opuesto. Aquí solo se dibuja el fondo del tablero y una cuadrícula sutil.
 *
 * Guarda en el registry lo que GameScene necesita: grilla (toda transitable),
 * tamaño de celda y offsets. Luego lanza GameScene por encima.
 * ---------------------------------------------------------------------------
 */

// Dimensiones del tablero en celdas (campo abierto, sin paredes).
// Menos celdas pero MÁS GRANDES: el tablero se ve más grande en pantalla.
const BOARD_COLS = 33;
const BOARD_ROWS = 20;

class MazeScene extends Phaser.Scene {
  constructor() {
    super('MazeScene');
  }

  create() {
    const W = BOARD_COLS;
    const H = BOARD_ROWS;

    // Grilla completamente abierta: todas las celdas son transitables (0).
    const grid = Array.from({ length: H }, () => Array(W).fill(0));

    // Reservar zonas para el HUD para que los paneles NO tapen el tablero:
    //  - barra superior (vida + puntuación, centradas)
    //  - columna derecha (ranking, regalos, feed)
    const TOP_BAR = 82;
    const RIGHT_COL = 248;
    const PAD = 12;
    const regionX = PAD;
    const regionY = TOP_BAR + PAD;
    const regionW = this.scale.width - RIGHT_COL - PAD * 2;
    const regionH = this.scale.height - TOP_BAR - PAD * 2;

    const cell = Math.floor(Math.min(regionW / W, regionH / H));
    const boardW = cell * W;
    const boardH = cell * H;
    const offsetX = regionX + Math.floor((regionW - boardW) / 2);
    const offsetY = regionY + Math.floor((regionH - boardH) / 2);

    this.registry.set('maze', { grid, W, H, cell, offsetX, offsetY });

    this.drawBoard(W, H, cell, offsetX, offsetY);
    this.scene.launch('GameScene');
  }

  /**
   * Fondo: espacio limpio con estrellas. El tablero es el propio espacio,
   * enmarcado por un MURO ROJO (mortal: tocarlo = perder una vida).
   */
  drawBoard(W, H, cell, offsetX, offsetY) {
    const boardW = cell * W;
    const boardH = cell * H;
    const w = this.scale.width;
    const h = this.scale.height;
    const g = this.add.graphics();

    // Espacio profundo en toda la escena
    g.fillStyle(0x06060e, 1);
    g.fillRect(0, 0, w, h);

    // Estrellas estáticas: pequeños puntos de brillo variable
    for (let i = 0; i < 180; i++) {
      const sx = Math.random() * w;
      const sy = Math.random() * h;
      const r = Math.random() * 1.1 + 0.3;
      const a = Math.random() * 0.55 + 0.25;
      g.fillStyle(0xffffff, a);
      g.fillCircle(sx, sy, r);
    }

    // Unas pocas estrellas que titilan suavemente (objetos con tween)
    for (let i = 0; i < 16; i++) {
      const star = this.add.circle(
        Math.random() * w,
        Math.random() * h,
        Math.random() * 1.2 + 0.8,
        0xffffff,
        1
      );
      this.tweens.add({
        targets: star,
        alpha: { from: 0.2, to: 0.9 },
        duration: 900 + Math.random() * 1600,
        yoyo: true,
        repeat: -1,
        delay: Math.random() * 1200,
      });
    }

    // Muro mortal (marco): halo + línea sólida roja de peligro
    g.lineStyle(14, 0xfe2c55, 0.14);
    g.strokeRoundedRect(offsetX - 3, offsetY - 3, boardW + 6, boardH + 6, 16);
    g.lineStyle(5, 0xfe2c55, 0.95);
    g.strokeRoundedRect(offsetX - 1, offsetY - 1, boardW + 2, boardH + 2, 12);
  }
}
