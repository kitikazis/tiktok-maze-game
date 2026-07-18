/**
 * hud.js
 * ---------------------------------------------------------------------------
 * Overlay estilo "TikTok LIVE gifting game":
 *   - Estado LIVE + score + barra de meta.
 *   - Ranking TOP GIFTERS (por usuario) con avatar, total y barra proporcional.
 *   - Contadores compactos por tipo de regalo.
 *   - Feed discreto de eventos (regalo / chat / follow / etc.).
 *   - Panel de demo con botones para simular regalos.
 *
 * Escucha el socket directamente, así el HUD funciona aunque la escena de
 * Phaser aún no esté lista.
 * ---------------------------------------------------------------------------
 */
(function () {
  const socket = window.socket;

  const el = {
    statusPill: document.getElementById('status-pill'),
    statusText: document.getElementById('status-text'),
    score: document.getElementById('score'),
    length: document.getElementById('length'),
    lives: document.getElementById('lives'),
    goalFill: document.getElementById('goal-fill'),
    goalText: document.getElementById('goal-text'),
    counters: document.getElementById('gift-counters'),
    lbList: document.getElementById('lb-list'),
    lbEmpty: document.getElementById('lb-empty'),
    feed: document.getElementById('event-feed'),
    demoPanel: document.getElementById('demo-panel'),
    demoButtons: document.getElementById('demo-buttons'),
  };

  let currentScore = 0;
  let goal = 20000;
  const MAX_LIVES = 3;

  // Color por tipo de ítem (para los puntos que sustituyen a los emojis).
  const ITEM_COLOR = { apple: '#ef2540', bomb: '#ff7a1a', star: '#ffcf3f' };
  const itemColor = (item) => ITEM_COLOR[item] || '#9aa0ab';

  // Corazón dibujado en SVG (nítido, sin depender de emojis del sistema).
  function heartSVG(cls) {
    return (
      `<svg class="heart ${cls}" viewBox="0 0 24 24" aria-hidden="true">` +
      `<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3` +
      `c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5` +
      `c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`
    );
  }

  const giftTotals = {}; // nombre de regalo -> { count, node }
  const gifters = new Map(); // uniqueId -> { name, avatar, total }

  // ---- API pública para las escenas de Phaser ----
  window.HUD = {
    setScore(v) {
      currentScore = v;
      el.score.textContent = formatNum(v);
      // La meta sube (x2) cada vez que se alcanza, para que la barra siempre viva.
      while (currentScore >= goal) goal *= 2;
      const pct = Math.min(100, (currentScore / goal) * 100);
      el.goalFill.style.width = pct + '%';
      el.goalText.textContent = `${formatNum(currentScore)} / ${formatNum(goal)}`;
    },
    setLength(v) {
      el.length.textContent = v;
    },
    setLives(n) {
      const max = Math.max(MAX_LIVES, n);
      let html = '';
      for (let i = 0; i < max; i++) {
        html += heartSVG(i < n ? 'full' : 'lost');
      }
      el.lives.innerHTML = html;
      // Sacudida breve al perder una vida
      el.lives.classList.remove('hit');
      void el.lives.offsetWidth;
      el.lives.classList.add('hit');
    },
  };

  // Estado inicial de corazones
  window.HUD.setLives(MAX_LIVES);

  // ---- Estado de conexión ----
  socket.on('status', (s) => {
    el.statusPill.classList.remove('connected', 'connecting');
    if (s.state === 'connected') {
      el.statusPill.classList.add('connected');
      el.statusText.textContent = s.username ? `EN VIVO · @${s.username}` : 'EN VIVO';
    } else if (s.state === 'connecting') {
      el.statusPill.classList.add('connecting');
      el.statusText.textContent = 'Conectando…';
    } else {
      el.statusText.textContent = s.message || 'Sin conexión';
    }
  });

  // ---- Regalos ----
  socket.on('gift', (g) => {
    bumpGiftType(g.name, g.item, g.count || 1);
    addGifter(g.user, g.amount || g.count || 1);
    pushFeed(
      'gift',
      `<b>${escapeHtml(userName(g.user))}</b> envió <b>${escapeHtml(g.name)}</b> <span class="muted">×${g.count}</span>`
    );
  });

  // ---- Otros eventos ----
  socket.on('chat', (c) =>
    pushFeed('', `<b>${escapeHtml(userName(c.user))}</b> <span class="muted">${escapeHtml(c.comment)}</span>`)
  );
  socket.on('follow', (e) =>
    pushFeed('social', `<b>${escapeHtml(userName(e.user))}</b> <span class="muted">comenzó a seguir</span>`)
  );
  socket.on('subscribe', (e) =>
    pushFeed('social', `<b>${escapeHtml(userName(e.user))}</b> <span class="muted">se suscribió</span>`)
  );
  socket.on('like', (e) =>
    pushFeed('', `<b>${escapeHtml(userName(e.user))}</b> <span class="muted">+${e.likeCount} likes</span>`)
  );

  socket.on('config', (cfg) => buildDemoPanel(cfg.gifts || []));

  // -------------------------------------------------------------------------
  // Ranking TOP GIFTERS
  // -------------------------------------------------------------------------
  function addGifter(user, amount) {
    const id = (user && (user.uniqueId || user.nickname)) || 'anon';
    let g = gifters.get(id);
    if (!g) {
      g = {
        name: userName(user),
        avatar: (user && user.profilePictureUrl) || '',
        total: 0,
      };
      gifters.set(id, g);
    }
    g.total += amount;
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const top = [...gifters.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    el.lbEmpty.style.display = top.length ? 'none' : '';

    const max = top.length ? top[0].total : 1;
    el.lbList.innerHTML = '';

    top.forEach((g, i) => {
      const row = document.createElement('div');
      row.className = `lb-row top${i + 1}`;

      const prog = document.createElement('div');
      prog.className = 'prog';
      prog.style.width = `${Math.max(8, (g.total / max) * 100)}%`;

      const rank = document.createElement('div');
      rank.className = 'rank';
      rank.textContent = i + 1;

      const av = buildAvatar(g);

      const who = document.createElement('div');
      who.className = 'who';
      who.innerHTML =
        `<span class="name">${escapeHtml(g.name)}</span>` +
        `<span class="sub">${g.total === 1 ? '1 ítem' : formatNum(g.total) + ' ítems'}</span>`;

      const total = document.createElement('div');
      total.className = 'total';
      total.textContent = formatNum(g.total);

      row.append(prog, rank, av, who, total);
      el.lbList.appendChild(row);
    });
  }

  // Avatar: foto de TikTok si existe; si falla o no hay, iniciales con color.
  function buildAvatar(g) {
    const initials = g.name.trim().slice(0, 2).toUpperCase() || '?';
    const hue = hashHue(g.name);
    const fallbackBg = `hsl(${hue} 55% 42%)`;

    const av = document.createElement('div');
    av.className = 'av';
    av.style.background = fallbackBg;
    av.textContent = initials;

    if (g.avatar) {
      const img = new Image();
      img.className = 'av';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => av.replaceWith(img);
      img.onerror = () => {}; // se queda con las iniciales
      img.src = g.avatar;
    }
    return av;
  }

  // -------------------------------------------------------------------------
  // Contadores por tipo de regalo (tira compacta)
  // -------------------------------------------------------------------------
  function bumpGiftType(name, item, count) {
    if (!giftTotals[name]) {
      const row = document.createElement('div');
      row.className = 'gl-row';
      row.innerHTML =
        `<span class="gl-dot" style="background:${itemColor(item)}"></span>` +
        `<span class="gl-name">${escapeHtml(capitalize(name))}</span>` +
        `<span class="gl-count">0</span>`;
      el.counters.appendChild(row);
      giftTotals[name] = { count: 0, node: row };
    }
    const entry = giftTotals[name];
    entry.count += count;
    entry.node.querySelector('.gl-count').textContent = entry.count;
    entry.node.classList.remove('bump');
    void entry.node.offsetWidth;
    entry.node.classList.add('bump');
  }

  // -------------------------------------------------------------------------
  // Feed
  // -------------------------------------------------------------------------
  function pushFeed(kind, html) {
    const line = document.createElement('div');
    line.className = 'event-line' + (kind ? ' ' + kind : '');
    line.innerHTML = html;
    el.feed.appendChild(line);
    while (el.feed.children.length > 6) el.feed.removeChild(el.feed.firstChild);
  }

  // -------------------------------------------------------------------------
  // Panel de demo
  // -------------------------------------------------------------------------
  function buildDemoPanel(gifts) {
    el.demoButtons.innerHTML = '';
    gifts.forEach((g) => {
      const btn = document.createElement('button');
      btn.innerHTML =
        `<span class="db-dot" style="background:${itemColor(g.item)}"></span>` +
        `<span class="db-text">${escapeHtml(capitalize(g.name))}` +
        `<span class="amt">${g.amount} ${g.item}</span></span>`;
      btn.addEventListener('click', () => socket.emit('demoGift', { gift: g.name, count: 1 }));
      el.demoButtons.appendChild(btn);
    });
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function userName(u) {
    if (!u) return 'Alguien';
    return u.nickname || u.uniqueId || 'Alguien';
  }
  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function formatNum(n) {
    return Number(n).toLocaleString('en-US');
  }
  function hashHue(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // Atajos: G -> panel demo (la D ahora mueve el gusano)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'g' || e.key === 'G') el.demoPanel.classList.toggle('hidden');
  });

  // ---- Indicador WASD + sonido de tecla al presionar ----
  const keyEls = {
    up: document.querySelector('.key[data-k="up"]'),
    left: document.querySelector('.key[data-k="left"]'),
    down: document.querySelector('.key[data-k="down"]'),
    right: document.querySelector('.key[data-k="right"]'),
  };
  const KEYMAP = {
    w: 'up', a: 'left', s: 'down', d: 'right',
    arrowup: 'up', arrowleft: 'left', arrowdown: 'down', arrowright: 'right',
  };
  let altKey = false;
  window.addEventListener('keydown', (e) => {
    const dir = KEYMAP[e.key.toLowerCase()];
    if (!dir) return;
    if (keyEls[dir]) keyEls[dir].classList.add('active');
    // Sonido solo en la pulsación real (ignora la auto-repetición al mantener).
    if (!e.repeat && window.SFX) {
      altKey = !altKey;
      window.SFX.key(altKey);
    }
  });
  window.addEventListener('keyup', (e) => {
    const dir = KEYMAP[e.key.toLowerCase()];
    if (dir && keyEls[dir]) keyEls[dir].classList.remove('active');
  });

  const params = new URLSearchParams(location.search);
  if (params.get('clean') === '1') document.body.classList.add('clean');
  if (params.get('transparent') === '1') document.body.classList.add('transparent');
})();
