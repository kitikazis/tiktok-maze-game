/**
 * net.js
 * ---------------------------------------------------------------------------
 * Capa de red del cliente. Crea un único socket compartido por todo el juego
 * (HUD y escenas de Phaser lo leen como `window.socket`).
 * ---------------------------------------------------------------------------
 */

// io() es global gracias a /socket.io/socket.io.js
window.socket = io();

window.socket.on('connect', () => {
  console.log('[net] Conectado al servidor:', window.socket.id);
});

window.socket.on('disconnect', () => {
  console.log('[net] Desconectado del servidor. Reintentando...');
});
