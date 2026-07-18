/**
 * index.js
 * ---------------------------------------------------------------------------
 * Servidor principal:
 *   - Express: sirve el juego (carpeta /game) y la librería de Phaser.
 *   - Socket.IO: canal en tiempo real backend <-> juego (navegador/OBS).
 *   - TikTokManager: conecta al LIVE y reenvía eventos por Socket.IO.
 *   - Modo demo: simula regalos sin estar en vivo (consola, API o botones).
 * ---------------------------------------------------------------------------
 */

require('dotenv').config();

const path = require('path');
const http = require('http');
const readline = require('readline');
const express = require('express');
const { Server } = require('socket.io');

const { TikTokManager } = require('./tiktokConnector');
const { buildGiftEvents, getConfigForClient } = require('./giftMapping');

// ---------------------------------------------------------------------------
// Configuración desde .env
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
const TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || '';
const AUTO_CONNECT = String(process.env.AUTO_CONNECT || 'true').toLowerCase() === 'true';

// ---------------------------------------------------------------------------
// Express + HTTP + Socket.IO
// ---------------------------------------------------------------------------
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());

// Servir el juego estático. La raíz "/" abre game/index.html.
const GAME_DIR = path.join(__dirname, '..', 'game');
app.use(express.static(GAME_DIR));

// Servir Phaser desde node_modules (así funciona OFFLINE, sin CDN).
app.get('/vendor/phaser.min.js', (req, res) => {
  try {
    res.sendFile(require.resolve('phaser/dist/phaser.min.js'));
  } catch (err) {
    res.status(404).send('// Phaser no encontrado. Ejecuta: npm install');
  }
});

// ---------------------------------------------------------------------------
// Broadcast helper + TikTokManager
// ---------------------------------------------------------------------------
function broadcast(event, payload) {
  io.emit(event, payload);
}

const tiktok = new TikTokManager(broadcast);

// Nombres de prueba para que el ranking de gifters se vea realista en demo.
const DEMO_NAMES = ['nova', 'leo_23', 'kira', 'sol.mx', 'andre', 'mia', 'zeke', 'luna'];

/**
 * Simula un regalo (modo demo). Pasa por la MISMA tubería que un regalo real:
 * resuelve ítem/cantidad y emite 'gift' + 'spawn' a todos los clientes.
 */
function simulateGift(giftName, count = 1) {
  const nick = DEMO_NAMES[Math.floor(Math.random() * DEMO_NAMES.length)];
  const user = { uniqueId: nick, nickname: nick, profilePictureUrl: '' };
  const { gift, spawn } = buildGiftEvents(giftName, count, user);
  console.log(`[DEMO] 🎁 "${giftName}" x${count} -> ${spawn.amount} ${spawn.item}`);
  broadcast('gift', gift);
  broadcast('spawn', spawn);
}

// ---------------------------------------------------------------------------
// API REST (control + demo)
// ---------------------------------------------------------------------------
app.get('/api/status', (req, res) => res.json(tiktok.getStatus()));

app.get('/api/config', (req, res) => res.json(getConfigForClient()));

app.post('/api/connect', (req, res) => {
  const username = (req.body && req.body.username) || TIKTOK_USERNAME;
  tiktok.connect(username);
  res.json({ ok: true, username });
});

app.post('/api/disconnect', (req, res) => {
  tiktok.disconnect();
  res.json({ ok: true });
});

// Demo por REST: POST /api/demo/gift  { "gift": "Rose", "count": 1 }
app.post('/api/demo/gift', (req, res) => {
  const gift = (req.body && req.body.gift) || 'Rose';
  const count = (req.body && req.body.count) || 1;
  simulateGift(gift, count);
  res.json({ ok: true, gift, count });
});

// ---------------------------------------------------------------------------
// Socket.IO: nuevos clientes (juego / OBS)
// ---------------------------------------------------------------------------
io.on('connection', (socket) => {
  console.log(`[Socket] Cliente conectado: ${socket.id}`);

  // Enviar configuración inicial (mapa de regalos + estado de conexión).
  socket.emit('config', getConfigForClient());
  socket.emit('status', {
    state: tiktok.connected ? 'connected' : 'disconnected',
    username: tiktok.username,
    message: '',
    at: Date.now(),
  });

  // El panel de demo del navegador emite 'demoGift' -> lo simulamos en server.
  socket.on('demoGift', ({ gift, count } = {}) => {
    simulateGift(gift || 'Rose', count || 1);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Cliente desconectado: ${socket.id}`);
  });
});

// ---------------------------------------------------------------------------
// Consola interactiva (modo demo por terminal)
// Escribe comandos mientras el servidor corre:
//   gift <nombre> [cantidad]   -> simula un regalo (ej: gift Confetti 1)
//   connect [usuario]          -> conecta a un LIVE
//   disconnect                 -> desconecta
//   status                     -> muestra el estado
//   help                       -> ayuda
// ---------------------------------------------------------------------------
function startConsole() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const help = [
    '',
    'Comandos disponibles:',
    '  gift <nombre> [cantidad]   Simula un regalo. Ej: gift Rose  |  gift Confetti 2',
    '  connect [usuario]          Conecta a un LIVE (usa .env si se omite)',
    '  disconnect                 Desconecta del LIVE',
    '  status                     Muestra el estado de conexión',
    '  help                       Muestra esta ayuda',
    '',
  ].join('\n');

  console.log(help);
  rl.setPrompt('> ');
  rl.prompt();

  rl.on('line', (line) => {
    const [cmd, ...rest] = line.trim().split(/\s+/);
    switch ((cmd || '').toLowerCase()) {
      case 'gift': {
        // El último token puede ser la cantidad; el resto es el nombre.
        let count = 1;
        let nameParts = rest;
        const last = rest[rest.length - 1];
        if (rest.length > 1 && /^\d+$/.test(last)) {
          count = parseInt(last, 10);
          nameParts = rest.slice(0, -1);
        }
        const name = nameParts.join(' ') || 'Rose';
        simulateGift(name, count);
        break;
      }
      case 'connect':
        tiktok.connect(rest.join(' ') || TIKTOK_USERNAME);
        break;
      case 'disconnect':
        tiktok.disconnect();
        break;
      case 'status':
        console.log(tiktok.getStatus());
        break;
      case 'help':
      case '?':
        console.log(help);
        break;
      case '':
        break;
      default:
        console.log(`Comando desconocido: "${cmd}". Escribe "help".`);
    }
    rl.prompt();
  });
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
server.listen(PORT, () => {
  console.log('=======================================================');
  console.log(`🎮  TikTok Maze Game escuchando en http://localhost:${PORT}`);
  console.log(`     Abre esa URL en el navegador o en OBS (Browser Source).`);
  console.log('=======================================================');

  if (AUTO_CONNECT && TIKTOK_USERNAME) {
    tiktok.connect(TIKTOK_USERNAME);
  } else {
    console.log('[TikTok] AUTO_CONNECT desactivado o sin usuario. Usa "connect" o modo demo.');
  }

  startConsole();
});

// No dejar que un error no capturado tumbe el servidor (robustez para el LIVE).
process.on('uncaughtException', (err) => {
  console.error('[FATAL evitado] uncaughtException:', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('[FATAL evitado] unhandledRejection:', err && err.message ? err.message : err);
});
