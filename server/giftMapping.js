/**
 * giftMapping.js
 * ---------------------------------------------------------------------------
 * Configuración central: QUÉ regalo de TikTok spawnea QUÉ ítem y en qué cantidad.
 *
 * Este archivo es editable a mano: puedes agregar/quitar regalos, cambiar el
 * ítem que generan o la cantidad, SIN tocar la lógica del juego ni del servidor.
 *
 * - `items`  -> catálogo de tipos de ítem que el juego entiende.
 * - `gifts`  -> mapa: nombre del regalo (en minúsculas) -> acción a ejecutar.
 * - `defaultGift` -> qué hacer cuando llega un regalo que no está mapeado.
 *
 * NOTA sobre los nombres: TikTok entrega el nombre del regalo en inglés
 * (ej: "Rose", "Finger Heart", "Confetti"...). Aquí se comparan en minúsculas
 * y sin espacios extra. Se aceptan alias en español para pruebas del modo demo.
 * ---------------------------------------------------------------------------
 */

// Tipos de ítem disponibles en el juego. El "type" lo usa el frontend (Phaser)
// para decidir el comportamiento (fruta = crecer, bomba = explotar, etc.).
const items = {
  apple: { type: 'fruit', label: 'Manzana' },
  bomb: { type: 'bomb', label: 'Bomba' },
  star: { type: 'powerup', label: 'Estrella (power-up)' },
};

/**
 * Mapeo principal regalo -> acción.
 * Clave: nombre del regalo en minúsculas (y también algún alias en español).
 * Valor: { item, amount, emoji }
 *   - item:   clave dentro de `items`
 *   - amount: cuántos ítems spawnea (se multiplica por el "combo"/repeatCount)
 *   - emoji:  ícono para el HUD y el panel de demo
 */
const gifts = {
  // --- Ejemplos pedidos en el brief ---
  rose: { item: 'apple', amount: 4, emoji: '🌹' },
  rosa: { item: 'apple', amount: 4, emoji: '🌹' }, // alias ES

  confetti: { item: 'apple', amount: 350, emoji: '🎉' },
  confeti: { item: 'apple', amount: 350, emoji: '🎉' }, // alias ES

  envelope: { item: 'apple', amount: 60, emoji: '✉️' },
  sobre: { item: 'apple', amount: 60, emoji: '✉️' }, // alias ES

  bouquet: { item: 'bomb', amount: 15, emoji: '💐' },
  ramo: { item: 'bomb', amount: 15, emoji: '💐' }, // alias ES

  // --- Regalos comunes de TikTok (ajusta cantidades a tu gusto) ---
  'finger heart': { item: 'apple', amount: 2, emoji: '🫰' },
  'gg': { item: 'apple', amount: 1, emoji: '🎁' },
  'tiktok': { item: 'apple', amount: 5, emoji: '🎵' },
  'heart me': { item: 'apple', amount: 3, emoji: '💗' },
  'perfume': { item: 'star', amount: 1, emoji: '✨' },
  'galaxy': { item: 'star', amount: 3, emoji: '🌌' },
  'doughnut': { item: 'bomb', amount: 3, emoji: '🍩' },
};

// Acción por defecto para regalos NO mapeados: al menos genera 1 manzana
// para que ningún regalo pase desapercibido en pantalla.
const defaultGift = { item: 'apple', amount: 1, emoji: '🎁' };

/**
 * Normaliza el nombre del regalo para buscarlo en el mapa.
 */
function normalize(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Resuelve un regalo a su acción configurada.
 * @param {string} giftName
 * @returns {{ item: string, amount: number, emoji: string }}
 */
function resolveGift(giftName) {
  const key = normalize(giftName);
  return gifts[key] || defaultGift;
}

/**
 * Construye los payloads listos para emitir por Socket.IO a partir de un regalo.
 * Lo usan TANTO el conector real de TikTok COMO el modo demo, para que ambos
 * pasen por exactamente la misma tubería.
 *
 * @param {string} giftName  Nombre del regalo (ej: "Rose")
 * @param {number} count     Combo/repeticiones del regalo (repeatCount)
 * @param {object|null} user Info del remitente { uniqueId, nickname, profilePictureUrl }
 * @returns {{ gift: object, spawn: object }}
 */
function buildGiftEvents(giftName, count, user) {
  const rule = resolveGift(giftName);
  const combo = Number(count) > 0 ? Number(count) : 1;
  const amount = rule.amount * combo;

  return {
    // Evento informativo (para HUD, contadores, feed, etc.)
    gift: {
      name: giftName,
      emoji: rule.emoji,
      count: combo,
      item: rule.item,
      amount,
      user: user || null,
      at: Date.now(),
    },
    // Evento accionable para el juego: "spawnea `amount` ítems de tipo `item`"
    spawn: {
      item: rule.item,
      amount,
      giftName,
    },
  };
}

/**
 * Lista compacta de regalos configurados (sin alias duplicados por item+amount)
 * para construir el panel de demo y la leyenda del HUD en el frontend.
 */
function getConfigForClient() {
  const seen = new Set();
  const list = [];
  for (const [name, rule] of Object.entries(gifts)) {
    const sig = `${rule.item}:${rule.amount}:${rule.emoji}`;
    if (seen.has(sig)) continue; // evita mostrar "rose" y "rosa" por separado
    seen.add(sig);
    list.push({ name, emoji: rule.emoji, item: rule.item, amount: rule.amount });
  }
  return { gifts: list, items };
}

module.exports = {
  items,
  gifts,
  defaultGift,
  resolveGift,
  buildGiftEvents,
  getConfigForClient,
};
