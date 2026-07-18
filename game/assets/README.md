# Assets

Por defecto **este proyecto NO necesita sprites externos**: todas las texturas
(gusano, manzana, bomba, estrella, partículas) se generan por código en
[`game/scenes/BootScene.js`](../scenes/BootScene.js) usando `Phaser.Graphics`.

Así el juego corre inmediatamente tras `npm install`, sin descargar nada.

## ¿Quieres usar tus propios sprites?

1. Coloca aquí tus PNG, por ejemplo:
   - `apple.png`, `bomb.png`, `star.png`, `worm-head.png`, `worm-body.png`
2. En `BootScene.js`, reemplaza el método `create()` para cargarlos con el
   loader de Phaser en vez de generarlos:

   ```js
   preload() {
     this.load.image('apple', 'assets/apple.png');
     this.load.image('bomb', 'assets/bomb.png');
     this.load.image('star', 'assets/star.png');
     this.load.image('wormHead', 'assets/worm-head.png');
     this.load.image('wormBody', 'assets/worm-body.png');
     this.load.image('particle', 'assets/particle.png');
   }

   create() {
     this.scene.start('MazeScene');
   }
   ```

   (Elimina/omite los métodos `makeApple`, `makeBomb`, etc.)

3. Los nombres de textura (`'apple'`, `'bomb'`, `'star'`, `'wormHead'`,
   `'wormBody'`, `'particle'`) deben mantenerse iguales para que el resto del
   juego los encuentre.
