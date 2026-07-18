/**
 * tiktokConnector.js
 * ---------------------------------------------------------------------------
 * Conexión con TikTok LIVE usando `tiktok-live-connector` (librería NO oficial).
 * - Se conecta solo con el @username del streamer (sin credenciales).
 * - Escucha: gift, chat, like, follow, subscribe (+ connected/disconnected).
 * - Traduce cada evento a payloads limpios y los reenvía por Socket.IO.
 * - Reconexión automática con backoff: si se cae la conexión, reintenta solo
 *   sin tumbar el servidor Express.
 *
 * La resolución "regalo -> ítem/cantidad" NO vive aquí: se delega a
 * giftMapping.buildGiftEvents(), para mantener responsabilidades separadas.
 * ---------------------------------------------------------------------------
 */

const { WebcastPushConnection } = require('tiktok-live-connector');
const { buildGiftEvents } = require('./giftMapping');

class TikTokManager {
  /**
   * @param {(event: string, payload: any) => void} broadcast
   *        Función que empuja eventos a todos los clientes conectados (io.emit).
   */
  constructor(broadcast) {
    this.broadcast = broadcast;

    /** @type {import('tiktok-live-connector').WebcastPushConnection|null} */
    this.connection = null;
    this.username = null;

    this.connected = false;
    this.shouldRun = false; // true mientras el usuario quiera estar conectado
    this.reconnectTimer = null;
    this.reconnectDelay = 5000; // ms; crece con backoff hasta un máximo
    this.maxReconnectDelay = 60000;
  }

  /** Estado actual (para /api/status y para clientes que se conectan). */
  getStatus() {
    return {
      connected: this.connected,
      username: this.username,
      running: this.shouldRun,
    };
  }

  /** Emite el estado de conexión hacia el frontend (barra de estado del HUD). */
  _emitStatus(state, message) {
    this.broadcast('status', {
      state, // 'connecting' | 'connected' | 'disconnected' | 'error'
      username: this.username,
      message: message || '',
      at: Date.now(),
    });
  }

  /**
   * Inicia (o reinicia con otro usuario) la conexión a un LIVE.
   * @param {string} username @username del streamer (con o sin @)
   */
  async connect(username) {
    // Si ya había una conexión previa, ciérrala limpio.
    if (this.connection) {
      this.disconnect();
    }

    this.username = String(username || '').replace(/^@/, '').trim();
    if (!this.username) {
      this._emitStatus('error', 'No se configuró un usuario de TikTok.');
      console.warn('[TikTok] Usuario vacío: no se intenta conectar.');
      return;
    }

    this.shouldRun = true;
    this.reconnectDelay = 5000;
    await this._doConnect();
  }

  /** Intento real de conexión (usado por connect() y por el reintento). */
  async _doConnect() {
    if (!this.shouldRun) return;

    this._emitStatus('connecting', `Conectando a @${this.username}...`);
    console.log(`[TikTok] Conectando al LIVE de @${this.username}...`);

    // Nueva instancia de conexión por cada intento (evita estados sucios).
    this.connection = new WebcastPushConnection(this.username, {
      // Trae info extendida del regalo (nombre, imagen, etc.).
      enableExtendedGiftInfo: true,
      // Reintento interno de la librería para el long-polling.
      requestPollingIntervalMs: 2000,
    });

    this._attachListeners();

    try {
      const state = await this.connection.connect();
      this.connected = true;
      this.reconnectDelay = 5000; // reset backoff al conectar bien
      console.log(`[TikTok] ✅ Conectado. roomId=${state.roomId}`);
      this._emitStatus('connected', `Conectado a @${this.username}`);
    } catch (err) {
      this.connected = false;
      console.error(`[TikTok] ❌ Error al conectar: ${err.message}`);
      this._emitStatus('error', `No se pudo conectar: ${err.message}`);
      // El streamer puede no estar en vivo todavía: reintentamos.
      this._scheduleReconnect();
    }
  }

  /** Registra todos los listeners de eventos de TikTok. */
  _attachListeners() {
    const c = this.connection;

    // ---- Ciclo de vida de la conexión ----
    c.on('disconnected', () => {
      this.connected = false;
      console.warn('[TikTok] ⚠️  Desconectado del LIVE.');
      this._emitStatus('disconnected', 'Desconectado del LIVE.');
      this._scheduleReconnect();
    });

    c.on('streamEnd', () => {
      this.connected = false;
      console.warn('[TikTok] ⏹️  El LIVE terminó.');
      this._emitStatus('disconnected', 'El LIVE terminó.');
      this._scheduleReconnect();
    });

    // La librería puede emitir 'error' en fallos de polling; no debe tumbar nada.
    c.on('error', (err) => {
      console.error('[TikTok] error interno:', err && err.message ? err.message : err);
    });

    // ---- REGALOS (el evento clave) ----
    c.on('gift', (data) => this._handleGift(data));

    // ---- CHAT ----
    c.on('chat', (data) => {
      this.broadcast('chat', {
        comment: data.comment,
        user: this._user(data),
        at: Date.now(),
      });
    });

    // ---- LIKES ----
    c.on('like', (data) => {
      this.broadcast('like', {
        likeCount: data.likeCount,
        totalLikeCount: data.totalLikeCount,
        user: this._user(data),
        at: Date.now(),
      });
    });

    // ---- FOLLOW / SHARE (llegan dentro de 'social') ----
    c.on('social', (data) => {
      const type = (data.displayType || '').toLowerCase();
      if (type.includes('follow')) {
        this.broadcast('follow', { user: this._user(data), at: Date.now() });
      } else if (type.includes('share')) {
        this.broadcast('share', { user: this._user(data), at: Date.now() });
      }
    });

    // Algunas versiones emiten 'follow' directamente: lo cubrimos por si acaso.
    c.on('follow', (data) => {
      this.broadcast('follow', { user: this._user(data), at: Date.now() });
    });

    // ---- SUSCRIPCIONES ----
    c.on('subscribe', (data) => {
      this.broadcast('subscribe', { user: this._user(data), at: Date.now() });
    });
  }

  /**
   * Maneja un regalo, resolviendo combos/streaks correctamente.
   *
   * En TikTok los regalos "streakables" (giftType === 1) llegan repetidos
   * mientras el usuario mantiene el combo; solo hay que contarlos UNA vez,
   * cuando el combo termina (repeatEnd === true). Los no-streakables se
   * cuentan de inmediato.
   */
  _handleGift(data) {
    const isStreakable = data.giftType === 1;
    if (isStreakable && !data.repeatEnd) {
      return; // combo en progreso: aún no contabilizamos
    }

    const giftName =
      data.giftName ||
      (data.extendedGiftInfo && data.extendedGiftInfo.name) ||
      (data.gift && data.gift.name) ||
      `Gift#${data.giftId}`;

    const count = data.repeatCount || 1;
    const user = this._user(data);

    // Toda la lógica "regalo -> ítem/cantidad" vive en giftMapping.
    const { gift, spawn } = buildGiftEvents(giftName, count, user);

    console.log(
      `[TikTok] 🎁 ${user.nickname || user.uniqueId} envió "${giftName}" x${count} -> ${spawn.amount} ${spawn.item}`
    );

    this.broadcast('gift', gift);   // para HUD/contadores
    this.broadcast('spawn', spawn); // para que el juego genere ítems
  }

  /** Extrae info de usuario común a todos los eventos. */
  _user(data) {
    return {
      uniqueId: data.uniqueId,
      nickname: data.nickname,
      profilePictureUrl:
        data.profilePictureUrl ||
        (data.userDetails && data.userDetails.profilePictureUrls
          ? data.userDetails.profilePictureUrls[0]
          : undefined),
    };
  }

  /** Programa un reintento de conexión con backoff exponencial suave. */
  _scheduleReconnect() {
    if (!this.shouldRun) return;
    if (this.reconnectTimer) return; // ya hay un reintento en cola

    const delay = this.reconnectDelay;
    console.log(`[TikTok] 🔁 Reintentando en ${Math.round(delay / 1000)}s...`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      // Backoff: aumenta el delay hasta el máximo.
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, this.maxReconnectDelay);
      this._doConnect();
    }, delay);
  }

  /** Desconecta manualmente y detiene los reintentos. */
  disconnect() {
    this.shouldRun = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connection) {
      try {
        this.connection.disconnect();
      } catch (_) {
        /* noop */
      }
      this.connection = null;
    }
    this.connected = false;
    this._emitStatus('disconnected', 'Desconexión manual.');
    console.log('[TikTok] Desconectado manualmente.');
  }
}

module.exports = { TikTokManager };
