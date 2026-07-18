/**
 * BootScene.js
 * ---------------------------------------------------------------------------
 * Escena de arranque. Genera TODAS las texturas por código (Graphics ->
 * generateTexture), así el juego corre sin necesidad de sprites en /assets.
 *
 * Si prefieres usar imágenes propias, borra la generación y usa this.load.image
 * en su lugar (ver game/assets/README.md).
 * ---------------------------------------------------------------------------
 */
class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    this.makeApple();
    this.makeBomb();
    this.makeStar();
    this.makeWormHead();
    this.makeWormBody();
    this.makeWormEyes();
    this.makeParticle();

    // Al terminar, arrancamos el laberinto (que a su vez lanza el juego).
    this.scene.start('MazeScene');
  }

  /** Crea un Graphics temporal, lo usa `draw`, exporta textura y lo destruye. */
  _texture(key, size, draw) {
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    draw(g);
    g.generateTexture(key, size, size);
    g.destroy();
  }

  makeApple() {
    this._texture('apple', 48, (g) => {
      // Contorno oscuro (da un look de icono "dibujado")
      g.fillStyle(0x7d0e22, 1);
      g.fillCircle(17.5, 27, 13.4);
      g.fillCircle(30.5, 27, 13.4);
      g.fillCircle(24, 30, 14.4);
      // Cuerpo (dos lóbulos + base) en rojo medio
      g.fillStyle(0xe4243f, 1);
      g.fillCircle(18, 26, 12);
      g.fillCircle(30, 26, 12);
      g.fillCircle(24, 29, 12.8);
      // Sombra inferior-derecha (volumen)
      g.fillStyle(0xbb1730, 1);
      g.fillCircle(30, 33, 8.5);
      // Brillo superior-izquierdo
      g.fillStyle(0xff6f86, 0.9);
      g.fillEllipse(17, 21, 8, 11);
      g.fillStyle(0xffd6dd, 0.85);
      g.fillEllipse(15, 18.5, 3.4, 6);
      // Hendidura superior (sombra suave)
      g.fillStyle(0x7d0e22, 0.5);
      g.fillEllipse(24, 15.5, 7, 3);
      // Tallo
      g.fillStyle(0x5c3a1e, 1);
      g.fillRect(22.6, 8, 3, 9);
      // Hoja con vena
      g.fillStyle(0x3fae57, 1);
      g.fillEllipse(31, 11, 12, 6);
      g.fillStyle(0x2c8a43, 1);
      g.fillEllipse(32, 11.5, 6, 2.4);
    });
  }

  makeBomb() {
    this._texture('bomb', 48, (g) => {
      // Contorno
      g.fillStyle(0x000206, 1);
      g.fillCircle(22, 29, 15.6);
      // Esfera con sombreado por capas (borde oscuro -> centro claro)
      g.fillStyle(0x171a24, 1);
      g.fillCircle(22, 29, 14);
      g.fillStyle(0x232838, 1);
      g.fillCircle(20, 27, 11.5);
      g.fillStyle(0x333a52, 1);
      g.fillCircle(18.5, 24.5, 7.5);
      // Brillo especular
      g.fillStyle(0x8890b0, 0.8);
      g.fillEllipse(16.5, 22.5, 5, 7);
      g.fillStyle(0xffffff, 0.5);
      g.fillCircle(15.5, 21, 2);
      // Tapa metálica
      g.fillStyle(0x2b2f3d, 1);
      g.fillRect(24, 12, 8, 6);
      g.fillStyle(0x474d63, 1);
      g.fillRect(24, 12, 8, 2);
      // Mecha
      g.fillStyle(0x7a5a30, 1);
      g.fillRect(31, 6, 3, 8);
      // Chispa encendida
      g.fillStyle(0xffd23f, 1);
      g.fillCircle(33, 5, 4);
      g.fillStyle(0xff7a1a, 1);
      g.fillCircle(33, 5, 2.3);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(32, 4, 1);
    });
  }

  makeStar() {
    this._texture('star', 48, (g) => {
      // Halo dorado tenue (dos capas)
      g.fillStyle(0xffd23f, 0.16);
      g.fillCircle(24, 24, 22);
      g.fillStyle(0xffd23f, 0.12);
      g.fillCircle(24, 24, 17);
      // Contorno dorado oscuro
      g.fillStyle(0xd97a06, 1);
      this._drawStar(g, 24, 24, 5, 21, 9);
      // Relleno
      g.fillStyle(0xffc42e, 1);
      this._drawStar(g, 24, 24, 5, 19, 8);
      // Luz superior
      g.fillStyle(0xffe27a, 1);
      this._drawStar(g, 24, 22, 5, 12, 5);
      // Núcleo brillante
      g.fillStyle(0xfff6cf, 0.95);
      this._drawStar(g, 24, 24, 5, 6, 3);
      // Destello
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(18, 18, 1.6);
    });
  }

  // Cabeza: cápsula gris (se TIÑE en el juego, para que cambie de color).
  // Los ojos van en una textura aparte (no se tiñen) para seguir visibles.
  makeWormHead() {
    this._texture('wormHead', 28, (g) => {
      g.fillStyle(0xdadada, 1);
      g.fillRoundedRect(2.5, 2.5, 23, 23, 9);
      g.fillStyle(0xffffff, 1);
      g.fillRoundedRect(6, 6, 10, 10, 4); // sheen (queda más claro al tintar)
    });
  }

  // Cuerpo: cápsula gris tintable (mismo criterio que la cabeza).
  makeWormBody() {
    this._texture('wormBody', 28, (g) => {
      g.fillStyle(0xd6d6d6, 1);
      g.fillRoundedRect(3, 3, 22, 22, 9);
      g.fillStyle(0xffffff, 1);
      g.fillRoundedRect(6, 6, 9, 9, 4); // pequeño brillo
    });
  }

  // Ojos: textura transparente con solo los ojos, mirando "al frente" (derecha).
  // Se dibuja encima de la cabeza y gira con ella, pero nunca se tiñe.
  makeWormEyes() {
    this._texture('wormEyes', 28, (g) => {
      g.fillStyle(0xffffff, 1);
      g.fillCircle(19, 9, 3.4);
      g.fillCircle(19, 19, 3.4);
      g.fillStyle(0x0b1620, 1); // pupilas mirando adelante
      g.fillCircle(20.6, 9, 1.7);
      g.fillCircle(20.6, 19, 1.7);
    });
  }

  makeParticle() {
    this._texture('particle', 10, (g) => {
      g.fillStyle(0xffffff, 1);
      g.fillCircle(5, 5, 4);
    });
  }

  /** Dibuja una estrella de N puntas. */
  _drawStar(g, cx, cy, points, outer, inner) {
    const step = Math.PI / points;
    g.beginPath();
    for (let i = 0; i < 2 * points; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = i * step - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillPath();
  }
}
