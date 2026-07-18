/**
 * sfx.js
 * ---------------------------------------------------------------------------
 * Efectos de sonido sintetizados con la Web Audio API (sin archivos binarios).
 * Expone: window.SFX.key(), collect(), powerup(), explode()
 * ---------------------------------------------------------------------------
 */
(function () {
  let ctx = null;
  let noise = null;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    }
    // Los navegadores suspenden el audio hasta una interacción del usuario.
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /** Buffer de ruido reutilizable (para el "clack" de la tecla). */
  function noiseBuf() {
    const c = ac();
    if (noise) return noise;
    const len = Math.floor(c.sampleRate * 0.06);
    noise = c.createBuffer(1, len, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  }

  /** Tono simple con envolvente de volumen. */
  function tone({ freq = 440, dur = 0.12, type = 'sine', gain = 0.15, slideTo = null }) {
    const c = ac();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    osc.connect(g).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + dur);
  }

  window.SFX = {
    // Click de teclado mecánico: "clack" (ruido) + "thock" grave. `alt` alterna
    // ligeramente el tono para que no suene monótono al moverse.
    key(alt) {
      const c = ac();
      const t = c.currentTime;

      // Clack: ruido filtrado con decaimiento rápido
      const src = c.createBufferSource();
      src.buffer = noiseBuf();
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = alt ? 2100 : 1650;
      bp.Q.value = 0.9;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.2, t);
      ng.gain.exponentialRampToValueAtTime(0.0004, t + 0.035);
      src.connect(bp).connect(ng).connect(c.destination);
      src.start(t);
      src.stop(t + 0.05);

      // Thock: cuerpo grave de la tecla
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(alt ? 175 : 150, t);
      const og = c.createGain();
      og.gain.setValueAtTime(0.1, t);
      og.gain.exponentialRampToValueAtTime(0.0004, t + 0.03);
      osc.connect(og).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.035);
    },
    // Sonidito agudo al comer fruta
    collect() {
      tone({ freq: 660, slideTo: 990, dur: 0.09, type: 'square', gain: 0.12 });
    },
    // Power-up: arpegio ascendente
    powerup() {
      tone({ freq: 520, slideTo: 1040, dur: 0.18, type: 'triangle', gain: 0.14 });
    },
    // Explosión: ruido grave descendente
    explode() {
      tone({ freq: 220, slideTo: 40, dur: 0.35, type: 'sawtooth', gain: 0.2 });
    },
  };

  // Desbloquear audio en el primer gesto (click o tecla) — requisito del navegador.
  const unlock = () => ac();
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
})();
