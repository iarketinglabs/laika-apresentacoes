/* funil-anel.js: andares do funil do slide 12 como anéis (troncos de cone) que giram em torno do eixo vertical.
   A cor de cada anel é fixa. O texto fica na superfície: entra pela borda, vem da face de trás e para na posição
   de repouso (que é o mesmo layout de sempre). Cada <g class="s12-ring" data-step="n" data-k="k"> é um andar;
   o motion.js liga a classe .on na etapa n e dispara 'mxstep' no slide (detail: { cur, instant }). */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const CX = 810, E = 22, H = 124, Y0 = 128;          // mesmos números do topo elíptico (crown)
  const HW_TOP = 500, HW_BOT = 320;                   // meia-largura no topo e na base do funil
  const N = 60, R_CORNER = 11, MERIDIANS = 10;
  const Y_END = Y0 + 4 * H;
  const TAU = Math.PI * 2;
  const DUR_IN = 1500, DUR_OUT = 1000;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const TIERS = [
    { label: '1 · DOCUMENT', bullets: ['Every workflow, tool and use', 'Informal and shadow AI included',
                                       'Replay last Tuesday, hour by hour'], color: '#67BBC0' },
    { label: '2 · MAP', bullets: ['Value stream, step by step', 'Time, waiting, rework',
                                  'Where work waits for people'], color: '#9ED9DC' },
    { label: '3 · PRIORITIZE', bullets: ['Impact against readiness', 'Two to four workflows',
                                        'Park the rest, with a note'], color: '#D2EEEF' },
    { label: '4 · ROADMAP', bullets: ['30, 60 and 90 days', 'One human owner per workflow',
                                      'A stop rule for every pilot'], color: '#FCCA29' },
  ];

  const hw = y => HW_TOP - (y - Y0) * (HW_TOP - HW_BOT) / (Y_END - Y0);
  const fmt = v => String(Math.round(v * 100) / 100);
  const el = (tag, attrs, parent) => {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  };
  const polyPath = pts => 'M' + pts.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' L');

  // Contorno fechado com quinas arredondadas (só nos índices de "corners")
  function roundedClosed(poly, corners, r) {
    const m = poly.length, info = {};
    for (const i of corners) {
      const P = poly[i], Pp = poly[(i - 1 + m) % m], Pn = poly[(i + 1) % m];
      const d1 = Math.hypot(Pp[0] - P[0], Pp[1] - P[1]), d2 = Math.hypot(Pn[0] - P[0], Pn[1] - P[1]);
      const c1 = Math.min(r, d1 / 2), c2 = Math.min(r, d2 / 2);
      info[i] = [
        [P[0] + (Pp[0] - P[0]) / d1 * c1, P[1] + (Pp[1] - P[1]) / d1 * c1],
        P,
        [P[0] + (Pn[0] - P[0]) / d2 * c2, P[1] + (Pn[1] - P[1]) / d2 * c2],
      ];
    }
    const q = p => `${fmt(p[0])},${fmt(p[1])}`;
    const parts = ['M' + q(info[0] ? info[0][0] : poly[0])];
    for (let i = 1; i < m; i++) {
      if (info[i]) {
        const [A, P, B] = info[i];
        parts.push('L' + q(A), 'Q' + q(P) + ' ' + q(B));
      } else {
        parts.push('L' + q(poly[i]));
      }
    }
    if (info[0]) {
      const [A, P, B] = info[0];
      parts.push('L' + q(A), 'Q' + q(P) + ' ' + q(B));
    }
    parts.push('Z');
    return parts.join(' ');
  }

  // Geometria do anel: arco superior e inferior (elipses frontais) e raios no topo e na base
  function geometry(k) {
    const yt = Y0 + k * H, yb = yt + H, rt = hw(yt), rb = hw(yb);
    const top = [], bot = [];
    for (let i = 0; i <= N; i++) {
      const th = -Math.PI / 2 + Math.PI * i / N;
      top.push([CX + rt * Math.sin(th), yt + E * Math.cos(th)]);
    }
    for (let i = 0; i <= N; i++) {
      const th = Math.PI / 2 - Math.PI * i / N;
      bot.push([CX + rb * Math.sin(th), yb + E * Math.cos(th)]);
    }
    return { yt, yb, rt, rb, top, bot };
  }

  // Mede a posição central de cada caractere de um texto plano (mesmo layout de antes)
  function measure(g, str, cls, x, y) {
    const t = el('text', { x: fmt(x), y: fmt(y), class: cls }, g);
    t.textContent = str;
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const s = t.getStartPositionOfChar(i), e = t.getEndPositionOfChar(i);
      out.push({ ch: str[i], X: (s.x + e.x) / 2 });
    }
    t.remove();
    return out;
  }

  function build(g, k) {
    const cfg = TIERS[k];
    const geo = geometry(k);
    const sil = roundedClosed(geo.top.concat(geo.bot), [N + 1, 2 * N + 1], R_CORNER);
    const gid = `s12-sh-${k}`;

    // corpo: cor fixa + sombreado cilíndrico (estático)
    const defs = el('defs', {}, g);
    const lg = el('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse',
      x1: fmt(CX - geo.rt), y1: 0, x2: fmt(CX + geo.rt), y2: 0 }, defs);
    [[0, '#1B1B1B', 0.16], [0.24, '#FFFFFF', 0], [0.5, '#FFFFFF', 0.30], [0.76, '#FFFFFF', 0], [1, '#1B1B1B', 0.2]]
      .forEach(([o, c, a]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a }, lg));
    el('path', { d: sil, fill: cfg.color }, g);
    el('path', { d: sil, fill: `url(#${gid})` }, g);
    const hlPts = geo.top.filter(([x]) => Math.abs(x - CX) <= geo.rt - 22).map(([x, y]) => [x, y + 6]);
    el('path', { d: polyPath(hlPts), fill: 'none', stroke: '#FFFFFF', 'stroke-opacity': 0.55,
      'stroke-width': 2.4, 'stroke-linecap': 'round' }, g);
    const bandPts = geo.bot.filter(([x]) => Math.abs(x - CX) <= geo.rb - 22).map(([x, y]) => [x, y - 5]);
    el('path', { d: polyPath(bandPts), fill: 'none', stroke: '#1B1B1B', 'stroke-opacity': 0.16,
      'stroke-width': 7, 'stroke-linecap': 'round' }, g);

    // meridianos: dão a sensação de rotação (dinâmicos)
    const merG = el('g', {}, g);
    const mers = [];
    for (let m = 0; m < MERIDIANS; m++) {
      mers.push({ a: TAU * (m + 0.5) / MERIDIANS,
        node: el('path', { fill: 'none', stroke: '#1B1B1B', 'stroke-opacity': 0.16, 'stroke-width': 1.2 }, merG) });
    }

    // texto e marcadores: cada caractere é um item projetado a cada quadro
    const glyphG = el('g', {}, g);
    const items = [];
    const addItem = (node, X, Y) => {
      const r = hw(Y);
      const a0 = Math.asin(Math.max(-1, Math.min(1, (X - CX) / r)));
      items.push({ node, Y, r, a0, ca0: Math.max(Math.cos(a0), 0.25) });
    };
    const yHead = geo.yt + 89;
    measure(g, cfg.label, 'fx-big', CX - hw(geo.yt + H / 2) + 64, yHead).forEach(({ ch, X }) => {
      if (ch === ' ') return;
      const node = el('g', {}, glyphG);
      const t = el('text', { x: 0, y: 0, 'text-anchor': 'middle', class: 'fx-big' }, node);
      t.textContent = ch;
      addItem(node, X, yHead);
    });
    cfg.bullets.forEach((line, i) => {
      const base = geo.yt + 54.5 + 26 * i;
      measure(g, line, 'fx-desc', 818, base).forEach(({ ch, X }) => {
        if (ch === ' ') return;
        const node = el('g', {}, glyphG);
        const t = el('text', { x: 0, y: 0, 'text-anchor': 'middle', class: 'fx-desc' }, node);
        t.textContent = ch;
        addItem(node, X, base);
      });
      const sq = el('g', {}, glyphG);
      el('rect', { x: -4, y: -4, width: 8, height: 8, fill: '#1B1B1B' }, sq);
      addItem(sq, 804, base - 5);
    });

    // contorno por cima (estático)
    el('path', { d: sil, fill: 'none', stroke: '#1B1B1B', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, g);

    return { g, rt: geo.rt, rb: geo.rb, yt: geo.yt, yb: geo.yb, mers, items,
      step: Number(g.dataset.step), phi: Math.PI, shown: false, raf: 0 };
  }

  // Projeção: ângulo de tela = ângulo da superfície + rotação (phi). Repouso (phi = 0) = layout original.
  function render(ring, phi) {
    for (const it of ring.items) {
      const th = it.a0 + phi, c = Math.cos(th);
      if (c <= 0.002) { it.node.style.display = 'none'; continue; }
      it.node.style.display = '';
      const X = CX + it.r * Math.sin(th);
      const Y = it.Y + E * (c - it.ca0);
      const sx = Math.min(1, c / it.ca0);          // foreshortening só durante o giro
      it.node.setAttribute('transform', `translate(${fmt(X)} ${fmt(Y)}) scale(${fmt(sx)} 1)`);
    }
    for (const m of ring.mers) {
      const th = m.a + phi, c = Math.cos(th);
      if (c <= 0.002) { m.node.setAttribute('d', ''); continue; }
      const s = Math.sin(th);
      m.node.setAttribute('d', `M${fmt(CX + ring.rt * s)},${fmt(ring.yt + E * c)} ` +
        `L${fmt(CX + ring.rb * s)},${fmt(ring.yb + E * c)}`);
    }
  }

  function animate(ring, to, dur) {
    cancelAnimationFrame(ring.raf);
    const from = ring.phi, t0 = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // easeInOutCubic
      ring.phi = from + (to - from) * e;
      render(ring, ring.phi);
      ring.raf = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    ring.raf = requestAnimationFrame(tick);
  }

  function setState(ring, shown, instant) {
    if (ring.shown === shown) return;
    ring.shown = shown;
    const to = shown ? 0 : Math.PI;
    if (instant || reduce.matches) {
      cancelAnimationFrame(ring.raf);
      ring.raf = 0;
      ring.phi = to;
      render(ring, to);
    } else {
      animate(ring, to, shown ? DUR_IN : DUR_OUT);
    }
  }

  // Constrói (ou reconstrói, quando as fontes chegam) os anéis; o estado atual vem de data-cur do slide
  let rings = null, slide = null, listening = false;
  function buildAll() {
    const stage = document.querySelector('.s12-stage');
    if (!stage) return;
    slide = stage.closest('.slide');
    rings = [...stage.querySelectorAll('.s12-ring')]
      .map(g => { while (g.firstChild) g.removeChild(g.firstChild); return build(g, Number(g.dataset.k)); })
      .sort((a, b) => a.step - b.step);
    const cur = slide.dataset.cur !== undefined ? Number(slide.dataset.cur) : -1;
    rings.forEach(r => { render(r, r.phi); setState(r, r.step <= cur, true); });
    if (!listening) {
      listening = true;
      slide.addEventListener('mxstep', ev => {
        if (!rings) return;
        const { cur: c, instant } = ev.detail;
        rings.forEach(r => setState(r, c >= r.step, instant));
      });
    }
  }

  buildAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildAll);
})();
