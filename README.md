# 🎮 TikTok Snake Game — Tablero interactivo con Gifting de TikTok LIVE

Juego 2D **estilo snake** que **tú controlas** (flechas / WASD) sobre un fondo de
**espacio con estrellas**, enmarcado por un **muro rojo mortal**: si tocas el
borde, chocas contigo mismo o te pilla una bomba, **pierdes una vida**. Empiezas
con **3 vidas**; al llegar a 0 hay **Game Over**. El gusano tiene la cabeza con
ojos (mira hacia donde va) y el cuerpo con degradado cian→azul. Los **regalos
(gifts)** de un TikTok LIVE spawnean ítems en tiempo real (manzanas, bombas,
power-ups). La interfaz imita los overlays de los juegos de gifting reales:
**ranking de TOP GIFTERS con avatares**, vidas, barra de meta y feed de eventos.
Pensado para capturarse en **OBS** como *Browser Source* y transmitirse a TikTok.

## 🎮 Controles

| Tecla | Acción |
|---|---|
| **Flechas** o **WASD** | Mover el gusano |
| **ESPACIO** | Reiniciar tras Game Over |
| **G** | Mostrar/ocultar el panel de demo |
| **1 / 2 / 3 / 0** | Spawnear a mano: 4 manzanas / 1 bomba / 1 estrella / 350 manzanas |

- **Fruta** (manzana): crece y suma score. · **Estrella**: velocidad temporal. ·
  **Bomba**: explota tras unos segundos; si te pilla, pierdes una vida.

- **Backend:** Node.js + Express
- **Eventos de TikTok LIVE:** [`tiktok-live-connector`](https://www.npmjs.com/package/tiktok-live-connector) (no oficial, solo con el `@username`, sin credenciales)
- **Tiempo real:** Socket.IO
- **Motor del juego:** Phaser 3 (Canvas/WebGL) en el navegador

> ⚠️ `tiktok-live-connector` es una librería **no oficial**. Úsala de forma
> responsable, respetando los Términos de Servicio de TikTok.

---

## 📁 Estructura del proyecto

```
tiktok-maze-game/
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── server/
│   ├── index.js            → Servidor Express + Socket.IO + modo demo (consola/API)
│   ├── tiktokConnector.js  → Conexión a TikTok LIVE, mapeo de eventos y reconexión
│   └── giftMapping.js       → CONFIG editable: qué regalo spawnea qué ítem y cuánto
└── game/
    ├── index.html          → Página del juego + overlay HUD + panel demo
    ├── style.css           → Estilos neón del HUD (overlay para OBS)
    ├── net.js              → Socket.IO del cliente (window.socket)
    ├── sfx.js              → Sonidos sintetizados (sin archivos de audio)
    ├── hud.js              → Contadores de regalos, score, feed y botones demo
    ├── main.js             → Configuración de Phaser (escala, escenas)
    ├── scenes/
    │   ├── BootScene.js    → Genera las texturas por código
    │   ├── MazeScene.js    → Fondo de espacio con estrellas + muro rojo mortal
    │   └── GameScene.js    → Control manual + muros mortales + vidas/Game Over, ítems
    └── assets/             → (opcional) sprites propios; por defecto no hace falta
```

### ¿Qué hace cada archivo?

| Archivo | Responsabilidad |
|---|---|
| `server/index.js` | Levanta Express + Socket.IO, sirve el juego y Phaser, expone API REST y el **modo demo** (comandos por consola y `/api/demo/gift`). |
| `server/tiktokConnector.js` | Se conecta al LIVE, escucha `gift/chat/like/follow/subscribe`, dedupe de combos, **reconexión automática con backoff**, y reenvía todo por Socket.IO. |
| `server/giftMapping.js` | **Configuración central editable**: mapea cada regalo a un ítem + cantidad. Cambia aquí sin tocar la lógica del juego. |
| `game/scenes/MazeScene.js` | Dibuja el fondo de espacio con estrellas y el muro rojo mortal que enmarca el tablero. |
| `game/scenes/GameScene.js` | Control manual del gusano (flechas/WASD) con **muros mortales**, sistema de **vidas + Game Over**, colisión consigo mismo, spawnea ítems por los `spawn` del socket, explota bombas y activa power-ups. |
| `game/hud.js` | Overlay DOM estilo TikTok LIVE: ranking TOP GIFTERS con avatares, score, barra de meta, contadores por regalo, feed y panel de demo. |

---

## 🚀 Instalación y ejecución (local)

Requisitos: **Node.js 18+**.

### 1) Instalar dependencias

```bash
cd tiktok-maze-game
npm install
```

### 2) Configurar el `.env`

Copia la plantilla y edítala con tu usuario de TikTok:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env

# Windows (CMD)
copy .env.example .env

# Linux / Mac
cp .env.example .env
```

Edita `.env`:

```dotenv
TIKTOK_USERNAME=tu_usuario_tiktok   # sin el @
PORT=3000
AUTO_CONNECT=true                   # false si solo quieres modo demo
```

### 3) Levantar el servidor

```bash
npm run dev      # con recarga automática (nodemon)
# o
npm start        # producción
```

Abre **http://localhost:3000** en el navegador. Verás el tablero abierto y el
gusano moviéndose libre. Si el usuario está EN VIVO, sus regalos empezarán a
spawnear ítems y el ranking de TOP GIFTERS se irá llenando.

---

## 🧪 Modo demo (probar sin estar en vivo)

Tienes **tres** formas de simular regalos sin un LIVE real:

1. **Botones en pantalla:** pulsa la tecla **`G`** en el juego para mostrar el
   panel de demo y clickear regalos.
2. **Teclas rápidas dentro del juego:** `1` = 4 manzanas · `2` = 1 bomba ·
   `3` = 1 estrella · `0` = 350 manzanas.
3. **Consola del servidor:** en la terminal donde corre el server escribe:
   ```
   gift Rose
   gift Confetti 2
   gift Ramo
   connect otro_usuario
   status
   help
   ```
4. **API REST:**
   ```bash
   curl -X POST http://localhost:3000/api/demo/gift \
     -H "Content-Type: application/json" \
     -d "{\"gift\":\"Confetti\",\"count\":1}"
   ```

---

## 🎁 Configurar qué regalo spawnea qué (giftMapping.js)

Todo el mapeo vive en [`server/giftMapping.js`](server/giftMapping.js). Ejemplo:

```js
const gifts = {
  rose:     { item: 'apple', amount: 4,   emoji: '🌹' },  // Rosa → 4 manzanas
  confetti: { item: 'apple', amount: 350, emoji: '🎉' },  // Confeti → 350 manzanas
  envelope: { item: 'apple', amount: 60,  emoji: '✉️' },  // Sobre → 60 manzanas
  bouquet:  { item: 'bomb',  amount: 15,  emoji: '💐' },  // Ramo → 15 bombas
};
```

- `item` puede ser `apple` (fruta), `bomb` (bomba) o `star` (power-up).
- `amount` se multiplica por el **combo** (`repeatCount`) del regalo.
- Los nombres se comparan en minúsculas; hay alias en español para el demo.
- Cualquier regalo no listado usa `defaultGift` (1 manzana).

Para añadir un nuevo tipo de ítem, defínelo en `giftMapping.js` (`items`) y en
`game/scenes/GameScene.js` (`ITEM_DEFS`) con su textura y comportamiento.

---

## 📺 Agregar la fuente de navegador en OBS

1. En OBS: **Fuentes → + → Navegador (Browser Source)**.
2. **URL:** `http://localhost:3000`
   - Para una captura **limpia** (solo el juego, sin HUD): `http://localhost:3000/?clean=1`
   - Para **fondo transparente** y superponer sobre otra escena: `http://localhost:3000/?transparent=1`
   - Se pueden combinar: `http://localhost:3000/?clean=1&transparent=1`
3. **Ancho:** `1280` · **Alto:** `720` (coincide con el diseño del juego).
4. (Opcional) Marca **"Apagar la fuente cuando no esté visible"** = desactivado,
   para que el socket siga recibiendo eventos.
5. Ajusta y posiciona la fuente en tu escena.

> El servidor debe estar corriendo (`npm run dev`) mientras usas OBS.

---

## 🔴 Transmitir a TikTok con TikTok LIVE Studio (RTMP)

Para que los regalos que ves en OBS se envíen a tu LIVE, transmites tu escena de
OBS hacia TikTok. La forma soportada por TikTok para PC es **TikTok LIVE Studio**
o el acceso a **LIVE por RTMP** (requiere cumplir los requisitos de la cuenta,
p. ej. seguidores mínimos según región/política de TikTok):

1. En tu móvil/PC, inicia un **LIVE** eligiendo la opción de **streaming por
   terceros / RTMP** (a veces llamada "LIVE Studio" o "Conectar OBS").
2. TikTok te dará dos datos:
   - **Server URL (RTMP):** ej. `rtmp://...tiktok.../live/`
   - **Stream Key (clave):** una cadena secreta (¡no la compartas!).
3. En **OBS → Ajustes → Emisión (Stream):**
   - **Servicio:** `Personalizado...`
   - **Servidor:** pega la *Server URL* de TikTok.
   - **Clave de retransmisión:** pega la *Stream Key* de TikTok.
4. **Aplicar → Aceptar** y pulsa **Iniciar transmisión** en OBS.
5. Mientras el LIVE está activo, este proyecto (con `TIKTOK_USERNAME` = tu
   usuario y `AUTO_CONNECT=true`) escuchará los regalos y los mostrará en el
   juego capturado por OBS.

> Nota: la disponibilidad de RTMP/LIVE Studio y los requisitos (edad, número de
> seguidores) dependen de TikTok y de tu cuenta/región. Si no ves la opción RTMP,
> usa **TikTok LIVE Studio** (app de escritorio oficial) y añade OBS como fuente,
> o transmite directamente desde LIVE Studio capturando la ventana del juego.

---

## 🧠 Cómo fluye un regalo (resumen técnico)

```
TikTok LIVE ──► tiktok-live-connector ──► tiktokConnector.js
                                              │  (resuelve regalo con giftMapping)
                                              ▼
                                     Socket.IO  io.emit('gift'|'spawn')
                                              │
                     ┌────────────────────────┴───────────────────────┐
                     ▼                                                  ▼
              hud.js (contadores)                         GameScene.js (spawnItems)
```

---

## 🛠️ Solución de problemas

- **No conecta al LIVE:** verifica que el usuario esté **realmente EN VIVO** y
  que `TIKTOK_USERNAME` sea correcto (sin `@`). El conector reintenta solo.
- **`tiktok-live-connector` da error de firma/sign:** la librería a veces
  necesita actualizarse (`npm i tiktok-live-connector@latest`) cuando TikTok
  cambia su API. Si actualizas a la v2, cambia `WebcastPushConnection` por la
  API nueva en `tiktokConnector.js`.
- **No se ve Phaser / pantalla negra:** asegúrate de haber hecho `npm install`
  (Phaser se sirve desde `node_modules`). Revisa la consola del navegador (F12).
- **No hay sonido:** los navegadores requieren un clic/tecla antes de reproducir
  audio. Haz clic en la ventana del juego una vez.

---

## 📜 Licencia

MIT. Proyecto educativo/demostrativo. Marcas y regalos de TikTok pertenecen a
sus respectivos dueños.
