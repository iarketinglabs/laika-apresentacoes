/* rocket.js: slide 11 (AI Change Management).
   O foguete decola da plataforma e segue UMA única curva em arco (subida quase vertical, depois cada vez
   mais suave). O topo das colunas é esse mesmo arco. Cada etapa (evento 'mxstep' do motion.js) leva o
   foguete ao canto superior direito da coluna da vez; a coluna é revelada pela passagem do foguete
   (da esquerda para a direita) e o texto aparece no fim. Fumaça de propulsão em canvas: rastro persistente
   ao longo do arco + baforadas da turbina; depois da decolagem, uma nuvem que se espalha por trás da torre.
   Vibração analógica constante. */
(() => {
  'use strict';

  const slide = document.querySelector('.slide[data-rocket]');
  if (!slide) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = slide.querySelector('.r11-smoke');
  const ctx = canvas.getContext('2d');
  const rocketG = slide.querySelector('.r11-rocket');
  const jitG = slide.querySelector('.r11-jit');
  const flameG = slide.querySelector('.r11-flame');
  const wipes = [1, 2, 3, 4, 5].map(k => slide.querySelector('.r11-wipe[data-k="' + k + '"]'));
  const texts = [1, 2, 3, 4, 5].map(k => slide.querySelector('.r11-txt[data-k="' + k + '"]'));

  // Geometria no palco (1620 x 612, mais OFF px acima: a última coluna fica mais alta que a figura).
  // Trajetória única: altura h(u) = AA*u + AB*ln(1 + u/BB), com u = x - XL. Sai vertical da plataforma,
  // curva para a direita e segue subindo cada vez mais suave. As mesmas constantes estão em build_s11_arc.py.
  const W = 1620, H = 612, OFF = 200;
  const XL = 118, YL = 560;                           // ponto de lançamento (topo da plataforma)
  const AA = 0.2331, AB = 53.85, BB = 2;              // forma do arco
  const COLX = [150, 408, 666, 924, 1182, 1440];      // bordas: plataforma | colunas 1 a 5
  const UE = COLX[5] - XL;                            // distância horizontal até a última coluna
  const N = 1800;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const u = UE * (i / N) * (i / N);                 // amostras mais densas perto da plataforma
    pts.push([XL + u, YL - (AA * u + AB * Math.log(1 + u / BB))]);
  }
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const TOTAL = cum[N];

  // comprimento de arco até a abscissa x (o caminho avança em x; a amostra i está em u = UE*(i/N)^2)
  function sAtX(x) {
    const u = Math.max(0, Math.min(UE, x - XL));
    const f = N * Math.sqrt(u / UE);
    const i = Math.min(N - 1, Math.floor(f));
    return cum[i] + (cum[i + 1] - cum[i]) * (f - i);
  }
  const cornerS = k => (k <= 0 ? 0 : sAtX(COLX[Math.min(5, k)]));   // topo direito da coluna k

  // posição e direção da curva no comprimento de arco S
  function at(S) {
    const s = Math.max(0, Math.min(TOTAL, S));
    let lo = 0, hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
    const a = pts[lo], b = pts[lo + 1];
    const L = cum[lo + 1] - cum[lo] || 1;
    const u = (s - cum[lo]) / L;
    return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, tx: (b[0] - a[0]) / L, ty: (b[1] - a[1]) / L };
  }

  const smooth = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const bump = (x, w) => (x >= 0 && x < w ? Math.sin(Math.PI * x / w) : 0);

  // aleatório com semente fixa (o rastro é sempre o mesmo)
  let seed = 20261216;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // sprites de fumaça: nuvens feitas de muitos gradientes radiais suaves
  const TINTS = ['255,255,252', '242,238,228', '196,189,176', '255,246,214'];
  function makeSprite(tint, n) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    let sd = n * 7919 + 13;
    const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 11; i++) {
      const x = 64 + (r() - 0.5) * 62, y = 66 + (r() - 0.5) * 46, rad = 18 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(' + tint + ',0.62)');
      gr.addColorStop(0.55, 'rgba(' + tint + ',0.3)');
      gr.addColorStop(1, 'rgba(' + tint + ',0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }
  // índices: 0-3 branco, 4-7 cinza claro, 8-11 sombra, 12-15 quente (começo da baforada)
  const SPR = [];
  TINTS.forEach((t, ti) => { for (let n = 0; n < 4; n++) SPR.push(makeSprite(t, ti * 4 + n)); });
  const WARM = [12, 13, 14, 15];

  // rastro persistente: baforadas distribuídas ao longo do arco, acima e rente ao topo das colunas
  const trail = [];
  for (let s = 0; s < TOTAL; s += 6) {
    const p = at(s);
    const horiz = Math.abs(p.tx) > Math.abs(p.ty);
    const nx = -p.ty, ny = p.tx;
    const off = horiz ? (-18 + rnd() * 24) : (-14 + rnd() * 28);
    const kind = rnd();
    trail.push({
      s: s + (rnd() - 0.5) * 3,
      x: p.x + nx * off, y: p.y + ny * off, tx: p.tx, ty: p.ty,
      r: (26 + rnd() * 30) * 0.7,
      a: 0.34 + rnd() * 0.42,
      ph: rnd() * 6.283, ph2: rnd() * 6.283,
      sp: kind < 0.6 ? Math.floor(rnd() * 4) : kind < 0.9 ? 4 + Math.floor(rnd() * 4) : 8 + Math.floor(rnd() * 4),
      hl: Math.floor(rnd() * 4),
      tEmit: -1
    });
  }

  // nuvem do pad: depois da decolagem, a fumaça da plataforma sobe e se espalha por trás da torre
  const ground = [];
  let liftT = -1, onPad = true, groundAcc = 0;
  function spawnGround() {
    ground.push({
      x: 84 + rnd() * 30, y: 546 + rnd() * 10,
      vx: -(10 + rnd() * 24), vy: -(8 + rnd() * 16),
      age: 0, life: 7 + rnd() * 5,
      r0: 14 + rnd() * 8, r1: 56 + rnd() * 30,
      a0: 0.42 + rnd() * 0.22,
      sp: rnd() < 0.6 ? Math.floor(rnd() * 4) : 4 + Math.floor(rnd() * 4)
    });
    if (ground.length > 260) ground.shift();
  }

  // baforadas da turbina
  const parts = [];
  let emitAcc = 0;
  function spawn(origin, dir) {
    const sp = 30 + rnd() * 36;
    const ang = (rnd() - 0.5) * 0.9;
    const c = Math.cos(ang), sn = Math.sin(ang);
    const warm = rnd() < 0.3;
    parts.push({
      x: origin.x + (rnd() - 0.5) * 6, y: origin.y + (rnd() - 0.5) * 4,
      vx: (dir.x * c - dir.y * sn) * sp, vy: (dir.x * sn + dir.y * c) * sp,
      age: 0, life: 1.6 + rnd() * 1.3,
      r0: (12 + rnd() * 10) * 0.7, r1: (52 + rnd() * 34) * 0.7,
      a0: 0.55 + rnd() * 0.3,
      sp: Math.floor(rnd() * 4) + (rnd() < 0.5 ? 0 : 4),
      warm: warm ? WARM[Math.floor(rnd() * 4)] : -1
    });
    if (parts.length > 420) parts.shift();
  }

  // direção da fumaça: contrária ao sentido do movimento; na plataforma, soprada para a direita
  function exhaustDir(S, P) {
    if (S < 1) return { x: 1, y: -0.32 };
    const L = Math.hypot(P.tx, P.ty) || 1;
    let x = -P.tx / L, y = -P.ty / L;
    const n = Math.hypot(x, y) || 1;
    return { x: x / n, y: y / n };
  }

  // estado
  let S = 0, tween = null, headingSm = -90;
  let last = performance.now(), t = 0;

  slide.addEventListener('mxstep', e => {
    const cur = e.detail.cur, instant = e.detail.instant;
    const target = cornerS(cur);
    if (instant || reduce.matches || Math.abs(target - S) < 0.5) {
      tween = null;
      S = target;
    } else {
      const dist = Math.abs(target - S);
      tween = { a: S, b: target, t0: performance.now(), d: 700 + dist * 1.1 };
    }
  });

  // canvas nítido em telas de alta densidade (o palco mantém 1620 x 612)
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = (H + OFF) * dpr;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!slide.classList.contains('active')) return;
    t += dt;

    if (tween) {
      const p = Math.min(1, (now - tween.t0) / tween.d);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      S = tween.a + (tween.b - tween.a) * e;
      if (p >= 1) tween = null;
    }
    const moving = !!tween;
    const P = at(S);
    // decolagem: a primeira saída da plataforma (durante um movimento) dispara a nuvem; voltar à plataforma a zera
    if (moving) { if (onPad && S >= 1) { onPad = false; liftT = t; } }
    else if (S < 1) { onPad = true; liftT = -1; }
    else onPad = false;

    // o corpo segue exatamente a direção da trajetória: nariz à frente, chama para trás
    headingSm = Math.atan2(P.ty, P.tx) * 180 / Math.PI;   // -90 = vertical na plataforma; depois se inclina para a direita
    const phi = headingSm + 90;
    const rad = phi * Math.PI / 180;
    rocketG.setAttribute('transform', 'translate(' + P.x.toFixed(2) + ' ' + P.y.toFixed(2) + ') rotate(' + phi.toFixed(2) + ')');

    // vibração de máquina analógica desgastada: constante, mesmo parado; de vez em quando um "tranco"
    const amp = reduce.matches ? 0 : (moving ? 1.35 : 1) * (1 + 0.9 * bump((t % 4.9), 0.22));
    const jx = amp * (0.9 * Math.sin(t * 2 * Math.PI * 5.3) + 0.5 * Math.sin(t * 2 * Math.PI * 9.1 + 1.3) + 0.3 * Math.sin(t * 2 * Math.PI * 14.7 + 2.9));
    const jy = amp * (0.8 * Math.sin(t * 2 * Math.PI * 6.7 + 0.6) + 0.45 * Math.sin(t * 2 * Math.PI * 11.9 + 2.2));
    const jr = amp * 0.22 * Math.sin(t * 2 * Math.PI * 4.3 + 0.9);
    jitG.setAttribute('transform', 'translate(' + jx.toFixed(2) + ' ' + jy.toFixed(2) + ') rotate(' + jr.toFixed(3) + ') scale(0.91)');

    // chama da turbina: pulsa levemente
    const fl = 1 + 0.08 * Math.sin(t * 29) + 0.05 * Math.sin(t * 53);
    flameG.setAttribute('transform', 'translate(0 10) scale(' + (fl * (moving ? 1.25 : 1)).toFixed(3) + ' ' + (fl * (moving ? 1.3 : 1)).toFixed(3) + ')');

    // colunas: a revelação acompanha o foguete em x (da esquerda para a direita); o texto aparece no fim
    for (let k = 1; k <= 5; k++) {
      const x0 = COLX[k - 1], x1 = COLX[k], Wk = x1 - x0;
      const w = Math.max(0, Math.min(Wk, P.x - x0));
      const f = w / Wk;
      if (wipes[k - 1]) wipes[k - 1].setAttribute('width', w.toFixed(2));
      const o = smooth(0.55, 1, f);
      if (texts[k - 1]) {
        texts[k - 1].setAttribute('opacity', o.toFixed(3));
        texts[k - 1].setAttribute('transform', 'translate(0 ' + ((1 - o) * 10).toFixed(2) + ')');
      }
    }

    // fumaça (canvas): sem recorte; a nuvem do pad pode passar por trás da torre
    ctx.setTransform(dpr, 0, 0, dpr, 0, OFF * dpr);
    ctx.clearRect(0, -OFF, W, H + OFF);

    const bl = reduce.matches ? 0 : 1;
    for (const q of trail) {
      const ageS = S - q.s;                              // quanto o foguete já se afastou desta baforada (px)
      if (ageS < -0.5) continue;
      if (q.tEmit < 0 && ageS >= 0) q.tEmit = t;         // instante em que o foguete passou por ela
      const v = smooth(0, 60, ageS);
      if (v <= 0) continue;
      // dissipação leve: as baforadas mais antigas (mais atrás) ficam mais finas, maiores e se espalham
      const old = smooth(160, 1100, ageS);
      const ageT = q.tEmit >= 0 ? t - q.tEmit : 0;
      const dis = (1 - 0.5 * old) * (1 - 0.22 * (1 - Math.exp(-ageT / 30)));
      const grow = 1 + 0.22 * old;
      const wob = bl * (1 + 0.6 * old);
      const along = wob * 4 * Math.sin(t * 0.33 + q.ph);
      const bx = q.x + wob * 3.4 * Math.sin(t * 0.55 + q.ph) + q.tx * along;
      const by = q.y + wob * 2.6 * Math.sin(t * 0.41 + q.ph2) + q.ty * along;
      const r = q.r * grow * (0.96 + 0.05 * Math.sin(t * 0.6 + q.ph2));
      const al = q.a * v * dis * (0.9 + 0.1 * Math.sin(t * 0.7 + q.ph));
      ctx.globalAlpha = al;
      ctx.drawImage(SPR[q.sp], bx - r, by - r, 2 * r, 2 * r);
      // realce claro, deslocado para cima e para a esquerda: some mais depressa nas partes antigas
      ctx.globalAlpha = al * 0.5 * (1 - 0.6 * old);
      ctx.drawImage(SPR[q.hl], bx - 0.78 * r, by - 0.82 * r, 1.24 * r, 1.24 * r);
    }

    // nuvem do pad: emissão forte logo após a decolagem; depois rarefaz e se dissipa devagar
    const since = liftT >= 0 ? t - liftT : -1;
    if (!reduce.matches && since >= 0 && since < 5) {
      groundAcc += 24 * (1 - smooth(0, 5, since)) * dt;
      while (groundAcc >= 1) { groundAcc -= 1; spawnGround(); }
    } else {
      groundAcc = 0;
    }
    for (let i = ground.length - 1; i >= 0; i--) {
      const g = ground[i];
      g.age += dt;
      if (g.age >= g.life) { ground.splice(i, 1); continue; }
      const drag = Math.exp(-0.7 * dt);
      g.vx *= drag;
      g.vy = g.vy * drag - 8 * dt;                   // ar quente: sobe devagar
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      const k = g.age / g.life;
      const r = g.r0 + (g.r1 - g.r0) * (1 - (1 - k) * (1 - k));
      const a = g.a0 * Math.pow(1 - k, 1.2) * Math.min(1, k / 0.05) * (1 - smooth(118, 150, g.x));
      if (a <= 0.002) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(SPR[g.sp], g.x - r, g.y - r, 2 * r, 2 * r);
    }

    if (!reduce.matches) {
      const rate = moving ? 78 : 11;
      emitAcc += rate * dt;
      const dir = exhaustDir(S, P);
      const origin = { x: P.x - Math.sin(rad) * 8.5, y: P.y + Math.cos(rad) * 8.5 };
      while (emitAcc >= 1) {
        emitAcc -= 1;
        spawn(origin, dir);
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }
      const drag = Math.exp(-1.2 * dt);
      p.vx = p.vx * drag + 4 * dt;      // vento leve para a direita
      p.vy = p.vy * drag - 9 * dt;      // ar quente sobe
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.age / p.life;
      const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) * (1 - k));
      const a = p.a0 * Math.pow(1 - k, 1.35) * Math.min(1, k / 0.08);
      const idx = (p.warm >= 0 && p.age < 0.45) ? p.warm : p.sp;
      ctx.globalAlpha = Math.max(0, a);
      ctx.drawImage(SPR[idx], p.x - r, p.y - r, 2 * r, 2 * r);
    }
    ctx.globalAlpha = 1;
    // a fumaça some suavemente na borda esquerda do palco, sem corte seco no limite do quadro
    ctx.globalCompositeOperation = 'destination-out';
    const edge = ctx.createLinearGradient(0, 0, 24, 0);
    edge.addColorStop(0, 'rgba(0,0,0,1)');
    edge.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, -OFF, 24, H + OFF);
    ctx.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(frame);
})();
