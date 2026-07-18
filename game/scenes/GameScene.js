/**
 * GameScene.js
 * ---------------------------------------------------------------------------
 * Lógica del juego (control MANUAL estilo snake):
 *   - El jugador mueve el gusano con FLECHAS o WASD.
 *   - Tablero abierto con WRAP-AROUND (los bordes envuelven).
 *   - Si el gusano CHOCA consigo mismo, o lo alcanza una bomba, PIERDE 1 vida.
 *   - Se empieza con 3 VIDAS. Al llegar a 0 -> GAME OVER (ESPACIO reinicia).
 *   - Los regalos de TikTok spawnean ítems (evento 'spawn' del socket):
 *       fruta = crecer + score · bomba = peligro · estrella = velocidad.
 *   - Efectos: partículas + sonido al recolectar/explotar.
 * ---------------------------------------------------------------------------
 */

// Catálogo de ítems del lado del juego (comportamiento visual/mecánico).
const ITEM_DEFS = {
  apple: { texture: 'apple', type: 'fruit', points: 1, grow: 1 },
  bomb: { texture: 'bomb', type: 'bomb', points: 0, grow: 0 },
  star: { texture: 'star', type: 'powerup', points: 5, grow: 0 },
};

const STEP_MS = 130; // tiempo por paso del gusano (menor = más rápido)
const STEP_MS_BOOST = 80; // con power-up de velocidad
const MAX_LEN = 120; // largo máximo del gusano
const BOMB_FUSE_MS = 5000; // tiempo hasta que explota una bomba
const BOMB_RADIUS = 1; // radio de explosión en celdas
const START_LIVES = 3; // vidas iniciales
const INVULN_MS = 1600; // invulnerabilidad tras revivir
// Dificultad: producción de manzanas LENTA y escasa por defecto.
// (Los regalos de TikTok siguen añadiendo ítems en ráfaga por encima de esto.)
const MIN_APPLES = 3; // tope de manzanas base en el tablero
const APPLE_REFILL_MS = 3500; // cada cuánto aparece 1 manzana nueva (a mayor, más difícil)

// Color del gusano: cambia poco a poco y lento (ciclo continuo de tono).
const WORM_HUE_CYCLE_MS = 26000; // duración de una vuelta completa de color (lento)
const WORM_HUE_SPREAD = 5; // desfase de tono entre segmentos (degradado que fluye)
const WORM_SAT = 0.72; // saturación (0..1)
const WORM_LIGHT = 0.56; // luminosidad (0..1)

// HSL -> entero 0xRRGGBB sin crear objetos (se llama cada frame por segmento).
function hslToInt(h, s, l) {
  let r;
  let g;
  let b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  create() {
    const maze = this.registry.get('maze');
    this.grid = maze.grid;
    this.W = maze.W;
    this.H = maze.H;
    this.cell = maze.cell;
    this.offsetX = maze.offsetX;
    this.offsetY = maze.offsetY;

    // Todas las celdas son transitables (tablero abierto).
    this.passages = [];
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        if (this.grid[y][x] === 0) this.passages.push({ x, y });
      }
    }

    // Estado
    this.itemsByCell = new Map();
    this.bombs = new Map();
    this.score = 0;
    this.lives = START_LIVES;
    this.pendingGrow = 0;
    this.stepMs = STEP_MS;
    this.boostUntil = 0;
    this.invulnUntil = 0;
    this.gameover = false;
    this.dir = { x: 1, y: 0 };
    this.nextDir = { x: 1, y: 0 };
    this.hue = 0; // tono base del gusano (avanza lento en update)
    this.moveTick = false; // alterna el tono del sonido de movimiento

    // Partículas para efectos
    this.fx = this.add.particles(0, 0, 'particle', {
      lifespan: 400,
      speed: { min: 40, max: 140 },
      scale: { start: 0.9, end: 0 },
      quantity: 0,
      emitting: false,
    });

    this.respawnWorm();
    this.setupInput();
    this.setupSocket();

    this.moveTimer = this.time.addEvent({
      delay: this.stepMs,
      loop: true,
      callback: () => this.step(),
    });

    this.spawnItems('apple', 3);

    // Reposición LENTA: aparece 1 manzana cada APPLE_REFILL_MS hasta MIN_APPLES.
    // (Los regalos añaden ítems en ráfaga POR ENCIMA de este mínimo.)
    this.appleTimer = this.time.addEvent({
      delay: APPLE_REFILL_MS,
      loop: true,
      callback: () => this.ensureApples(),
    });

    if (window.HUD) window.HUD.setLives(this.lives);
    this.updateHud();
  }

  // Añade 1 manzana por tick (goteo lento) mientras haya menos de MIN_APPLES.
  ensureApples() {
    if (this.gameover) return;
    let fruit = 0;
    for (const item of this.itemsByCell.values()) {
      if (item.type === 'fruit') fruit += item.count;
    }
    if (fruit < MIN_APPLES) this.spawnItems('apple', 1);
  }

  // =========================================================================
  //  Utilidades de grilla
  // =========================================================================
  key(x, y) {
    return `${x},${y}`;
  }
  cellToPx(x, y) {
    return {
      px: this.offsetX + x * this.cell + this.cell / 2,
      py: this.offsetY + y * this.cell + this.cell / 2,
    };
  }
  randomPassage() {
    return this.passages[Math.floor(Math.random() * this.passages.length)];
  }

  // =========================================================================
  //  Gusano
  // =========================================================================
  respawnWorm() {
    // Limpiar sprites previos
    if (this.segments) this.segments.forEach((s) => s.destroy());
    this.segments = [];

    // Reaparece cerca del centro (lejos de los muros) en horizontal.
    const cx = Math.floor(this.W / 2);
    const cy = Math.floor(this.H / 2);
    this.dir = Phaser.Utils.Array.GetRandom([
      { x: 1, y: 0 },
      { x: -1, y: 0 },
    ]);
    this.nextDir = { ...this.dir };

    // Cuerpo de largo 3 extendido hacia atrás (opuesto a la dirección).
    this.body = [];
    for (let i = 0; i < 3; i++) {
      this.body.push({ x: cx - this.dir.x * i, y: cy });
    }
    this.body.forEach((c, i) => this.addSegmentSprite(c, i === 0));
    this.segments[0].rotation = Math.atan2(this.dir.y, this.dir.x);

    // Ojos: capa propia encima de la cabeza (nunca se tiñe, siguen visibles).
    if (this.eyes) this.eyes.destroy();
    this.eyes = this.add.image(0, 0, 'wormEyes').setDepth(4);
    this.eyes.setScale(this.segments[0].scaleX, this.segments[0].scaleY);

    this.pendingGrow = 0;
    this.invulnUntil = this.time.now + INVULN_MS;
    this.updateHud();
  }

  addSegmentSprite(cell, isHead) {
    const { px, py } = this.cellToPx(cell.x, cell.y);
    const sprite = this.add.image(px, py, isHead ? 'wormHead' : 'wormBody');
    sprite.setScale((this.cell / 28) * (isHead ? 1.05 : 0.92));
    sprite.setDepth(isHead ? 3 : 2);
    sprite.tx = px;
    sprite.ty = py;
    this.segments.push(sprite);
    return sprite;
  }

  // Un paso de simulación (control por dirección del jugador).
  step() {
    if (this.gameover) return;

    // Fin del boost de velocidad
    if (this.boostUntil && this.time.now > this.boostUntil) {
      this.boostUntil = 0;
      this.setStepDelay(STEP_MS);
    }

    // Aplicar la dirección buffered si no es un giro de 180°.
    if (!(this.nextDir.x === -this.dir.x && this.nextDir.y === -this.dir.y)) {
      this.dir = this.nextDir;
    }

    const head = this.body[0];
    const next = { x: head.x + this.dir.x, y: head.y + this.dir.y };

    // ¿Choca? Contra el MURO (fuera del tablero) o contra su propio cuerpo.
    const outOfBounds =
      next.x < 0 || next.x >= this.W || next.y < 0 || next.y >= this.H;

    // La cola se moverá salvo que crezcamos este paso.
    const willGrow = this.pendingGrow > 0 && this.body.length < MAX_LEN;
    const checkLen = willGrow ? this.body.length : this.body.length - 1;
    let selfHit = false;
    if (!outOfBounds) {
      for (let i = 0; i < checkLen; i++) {
        if (this.body[i].x === next.x && this.body[i].y === next.y) {
          selfHit = true;
          break;
        }
      }
    }

    if (outOfBounds || selfHit) {
      // Durante la invulnerabilidad no muere ni avanza (se queda quieto).
      if (this.time.now < this.invulnUntil) return;
      this.loseLife();
      return;
    }

    // Avanzar
    this.body.unshift(next);
    if (willGrow) {
      this.pendingGrow--;
      this.addSegmentSprite(this.body[this.body.length - 1], false);
    } else {
      this.body.pop();
    }

    // Orientar la cabeza hacia donde se mueve
    this.segments[0].rotation = Math.atan2(this.dir.y, this.dir.x);

    // Reasignar destinos de cada segmento
    for (let i = 0; i < this.body.length; i++) {
      const { px, py } = this.cellToPx(this.body[i].x, this.body[i].y);
      const s = this.segments[i];
      if (s) {
        s.tx = px;
        s.ty = py;
      }
    }

    // Click de tecla al avanzar (alterna el tono para sonar como teclado).
    this.moveTick = !this.moveTick;
    if (window.SFX) window.SFX.key(this.moveTick);

    this.collectAt(next);
  }

  // =========================================================================
  //  Vidas / Game Over
  // =========================================================================
  loseLife() {
    if (this.gameover || this.time.now < this.invulnUntil) return;

    this.lives = Math.max(0, this.lives - 1);
    if (window.HUD) window.HUD.setLives(this.lives);

    this.burst(this.body[0], 0xffffff, 22);
    this.cameras.main.shake(240, 0.012);
    window.SFX && window.SFX.explode();

    if (this.lives <= 0) {
      this.gameOver();
    } else {
      this.respawnWorm();
    }
  }

  gameOver() {
    this.gameover = true;
    if (this.moveTimer) this.moveTimer.paused = true;
    this.showGameOverOverlay();
    // Reinicio automático (para que el stream siga), o ESPACIO manual.
    this.time.delayedCall(7000, () => {
      if (this.gameover) this.restartGame();
    });
  }

  showGameOverOverlay() {
    const w = this.scale.width;
    const h = this.scale.height;
    const c = this.add.container(0, 0).setDepth(1000);
    const bg = this.add.rectangle(0, 0, w, h, 0x0a0a10, 0.78).setOrigin(0);
    const t1 = this.add
      .text(w / 2, h / 2 - 56, 'GAME OVER', {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '72px',
        color: '#fe2c55',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const t2 = this.add
      .text(w / 2, h / 2 + 14, `Score  ${this.score.toLocaleString('en-US')}`, {
        fontFamily: 'Arial, sans-serif',
        fontSize: '28px',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const t3 = this.add
      .text(w / 2, h / 2 + 68, 'Pulsa ESPACIO para reiniciar', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '20px',
        color: '#9aa0ab',
      })
      .setOrigin(0.5);
    this.tweens.add({ targets: t3, alpha: 0.3, yoyo: true, repeat: -1, duration: 600 });
    c.add([bg, t1, t2, t3]);
    this.goContainer = c;
  }

  restartGame() {
    if (this.goContainer) {
      this.goContainer.destroy();
      this.goContainer = null;
    }
    // Limpiar ítems del tablero
    for (const k of [...this.itemsByCell.keys()]) this.removeItem(k);

    this.score = 0;
    this.lives = START_LIVES;
    this.gameover = false;
    if (window.HUD) window.HUD.setLives(this.lives);

    this.respawnWorm();
    this.spawnItems('apple', 3);
    if (this.moveTimer) this.moveTimer.paused = false;
    this.updateHud();
  }

  // =========================================================================
  //  Ítems (apilables por celda)
  // =========================================================================
  setupSocket() {
    window.socket.on('spawn', (data) => this.spawnItems(data.item, data.amount));
  }

  spawnItems(itemKey, amount) {
    const def = ITEM_DEFS[itemKey];
    if (!def) return;
    amount = Math.max(1, Math.floor(amount));

    const cells = Phaser.Utils.Array.Shuffle(this.passages.slice());
    let i = 0;
    let placed = 0;
    while (placed < amount) {
      const cell = cells[i % cells.length];
      i++;
      const k = this.key(cell.x, cell.y);
      const existing = this.itemsByCell.get(k);
      if (existing && existing.type !== def.type) continue;
      // No spawnear justo sobre la cabeza del gusano.
      if (cell.x === this.body[0].x && cell.y === this.body[0].y) continue;
      this.addItem(cell.x, cell.y, itemKey, def);
      placed++;
      if (i > cells.length * (amount + 2)) break;
    }
  }

  addItem(x, y, itemKey, def) {
    const k = this.key(x, y);
    let item = this.itemsByCell.get(k);

    if (item) {
      item.count++;
      if (!item.label) {
        item.label = this.add
          .text(0, 0, '', {
            fontFamily: 'Arial',
            fontSize: `${Math.round(this.cell * 0.32)}px`,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(5);
        this.positionLabel(item);
      }
      item.label.setText(`x${item.count}`);
    } else {
      const { px, py } = this.cellToPx(x, y);
      const sprite = this.add.image(px, py, def.texture).setDepth(1);
      sprite.setScale(0.1);
      this.tweens.add({ targets: sprite, scale: this.cell / 48, duration: 180, ease: 'Back.Out' });

      item = { type: def.type, itemKey, count: 1, sprite, label: null, x, y };
      this.itemsByCell.set(k, item);
      if (def.type === 'bomb') this.armBomb(x, y, item);
    }
  }

  positionLabel(item) {
    const { px, py } = this.cellToPx(item.x, item.y);
    item.label.setPosition(px + this.cell * 0.25, py - this.cell * 0.28);
  }

  removeItem(k) {
    const item = this.itemsByCell.get(k);
    if (!item) return;
    if (item.sprite) item.sprite.destroy();
    if (item.label) item.label.destroy();
    this.itemsByCell.delete(k);
    if (this.bombs.has(k)) {
      const b = this.bombs.get(k);
      if (b.fuseEvent) b.fuseEvent.remove(false);
      this.bombs.delete(k);
    }
  }

  collectAt(cell) {
    const k = this.key(cell.x, cell.y);
    const item = this.itemsByCell.get(k);
    if (!item) return;
    const def = ITEM_DEFS[item.itemKey];

    if (item.type === 'fruit') {
      this.score += def.points * item.count;
      this.pendingGrow += def.grow * item.count;
      this.burst(cell, 0xff4d6d, Math.min(item.count, 12));
      window.SFX && window.SFX.collect();
      this.removeItem(k);
      this.updateHud();
      // Sin reposición instantánea: las manzanas reaparecen despacio (timer).
    } else if (item.type === 'powerup') {
      this.score += def.points * item.count;
      this.activateBoost();
      this.burst(cell, 0xffe34d, 14);
      window.SFX && window.SFX.powerup();
      this.removeItem(k);
      this.updateHud();
    }
    // Las bombas no se recolectan al pisarlas: explotan por su mecha.
  }

  // =========================================================================
  //  Bombas
  // =========================================================================
  armBomb(x, y, item) {
    const k = this.key(x, y);
    this.tweens.add({
      targets: item.sprite,
      scale: { from: this.cell / 48, to: (this.cell / 48) * 1.15 },
      yoyo: true,
      repeat: -1,
      duration: 350,
    });
    const fuseEvent = this.time.delayedCall(BOMB_FUSE_MS, () => this.explodeBomb(x, y));
    this.bombs.set(k, { fuseEvent, sprite: item.sprite });
  }

  explodeBomb(x, y) {
    const k = this.key(x, y);
    if (!this.itemsByCell.has(k)) return;

    this.burst({ x, y }, 0xff7a1a, 24);
    this.cameras.main.shake(180, 0.006);
    window.SFX && window.SFX.explode();

    // Destruir ítems dentro del radio.
    for (let dy = -BOMB_RADIUS; dy <= BOMB_RADIUS; dy++) {
      for (let dx = -BOMB_RADIUS; dx <= BOMB_RADIUS; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= this.W || ny < 0 || ny >= this.H) continue;
        const kk = this.key(nx, ny);
        if (this.itemsByCell.has(kk)) this.removeItem(kk);
      }
    }

    // ¿El gusano está en el radio? -> pierde una vida.
    const hit = this.body.some(
      (seg) => Math.abs(seg.x - x) <= BOMB_RADIUS && Math.abs(seg.y - y) <= BOMB_RADIUS
    );
    if (hit) this.loseLife();
  }

  // =========================================================================
  //  Power-up de velocidad
  // =========================================================================
  activateBoost() {
    this.boostUntil = this.time.now + 5000;
    this.setStepDelay(STEP_MS_BOOST);
  }
  setStepDelay(ms) {
    this.stepMs = ms;
    if (this.moveTimer) {
      const wasPaused = this.moveTimer.paused;
      this.moveTimer.reset({ delay: ms, loop: true, callback: () => this.step() });
      this.moveTimer.paused = wasPaused;
    }
  }

  // =========================================================================
  //  Efectos y HUD
  // =========================================================================
  burst(cell, color, qty) {
    const { px, py } = this.cellToPx(cell.x, cell.y);
    this.fx.setParticleTint(color);
    this.fx.emitParticleAt(px, py, qty);
  }

  updateHud() {
    if (window.HUD) {
      window.HUD.setScore(this.score);
      window.HUD.setLength(this.body.length);
    }
  }

  // Movimiento suave + color que cambia lento + ojos siguiendo la cabeza.
  update(time, delta) {
    // Avance lento y continuo del tono base.
    this.hue = (this.hue + (delta / WORM_HUE_CYCLE_MS) * 360) % 360;

    const inv = this.time.now < this.invulnUntil && !this.gameover;
    const alpha = inv && Math.floor(this.time.now / 110) % 2 === 0 ? 0.35 : 1;

    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      if (s.tx === undefined) continue;
      s.x = Phaser.Math.Linear(s.x, s.tx, 0.3);
      s.y = Phaser.Math.Linear(s.y, s.ty, 0.3);
      s.alpha = alpha;
      // Cada segmento con un tono ligeramente distinto -> degradado que fluye.
      const h = ((this.hue + i * WORM_HUE_SPREAD) % 360) / 360;
      s.setTint(hslToInt(h, WORM_SAT, WORM_LIGHT));
    }

    // Los ojos siguen a la cabeza (posición, giro, escala y transparencia).
    const head = this.segments[0];
    if (this.eyes && head) {
      this.eyes.setPosition(head.x, head.y);
      this.eyes.rotation = head.rotation;
      this.eyes.setScale(head.scaleX, head.scaleY);
      this.eyes.alpha = alpha;
    }
  }

  // =========================================================================
  //  Controles del jugador
  // =========================================================================
  setupInput() {
    const setDir = (x, y) => {
      this.nextDir = { x, y };
    };
    const k = this.input.keyboard;

    // Flechas
    k.on('keydown-UP', () => setDir(0, -1));
    k.on('keydown-DOWN', () => setDir(0, 1));
    k.on('keydown-LEFT', () => setDir(-1, 0));
    k.on('keydown-RIGHT', () => setDir(1, 0));
    // WASD
    k.on('keydown-W', () => setDir(0, -1));
    k.on('keydown-S', () => setDir(0, 1));
    k.on('keydown-A', () => setDir(-1, 0));
    k.on('keydown-D', () => setDir(1, 0));

    // Reiniciar tras Game Over
    k.on('keydown-SPACE', () => {
      if (this.gameover) this.restartGame();
    });

    // Teclas rápidas de prueba (spawns sin socket):
    //   1 -> 4 manzanas · 2 -> 1 bomba · 3 -> 1 estrella · 0 -> 350 manzanas
    k.on('keydown-ONE', () => this.spawnItems('apple', 4));
    k.on('keydown-TWO', () => this.spawnItems('bomb', 1));
    k.on('keydown-THREE', () => this.spawnItems('star', 1));
    k.on('keydown-ZERO', () => this.spawnItems('apple', 350));
  }
}
