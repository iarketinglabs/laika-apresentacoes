/* sistema-vivo.js: fluxos do slide 20 (sistema vivo). As rotas (pontos densos) vêm de <script id="s19-config">,
   gerado no build. Partículas percorrem os tubos (entradas em teal, leituras em teal claro, respostas em amarelo).
   Cada rodada escolhe uma pessoa (Marketing Ops, Copywriter, Social Media): ela envia o pedido ao chat único e fica
   destacada enquanto digita. Etapa 3 (painel da interface): só esse ciclo, pessoa a pessoa, com o chat e a aprovação.
   Etapa 4 (modelos): ciclo completo, com o pedido seguindo ao AIOS, a documentação (.md), o roteamento, o modelo e a
   resposta de volta. Com movimento reduzido, fica parado na primeira pessoa. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cfgEl = document.getElementById('s19-config');
  const stage = document.querySelector('.s19-stage');
  if (!cfgEl || !stage) return;
  const cfg = JSON.parse(cfgEl.textContent);
  const slide = stage.closest('.slide');
  const layer = stage.querySelector('.s19-particles');
  const q = sel => stage.querySelector(sel);

  // ---- rotas: comprimento acumulado para amostrar a posição no tempo
  const infos = {};
  function info(key) {
    if (infos[key]) return infos[key];
    const pts = cfg.routes[key];
    if (!pts || pts.length < 2) return null;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    infos[key] = { pts, cum, L: cum[cum.length - 1] };
    return infos[key];
  }
  function at(inf, d) {
    const { pts, cum, L } = inf;
    if (d <= 0) return pts[0];
    if (d >= L) return pts[pts.length - 1];
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    const seg = cum[hi] - cum[lo] || 1;
    const u = (d - cum[lo]) / seg;
    const a = pts[lo], b = pts[hi];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  const ease = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

  // ---- partículas
  const particles = [];
  let rafId = 0;
  function spawn(key, delay, dur) {
    const inf = info(key);
    if (!inf || !layer) return;
    const el = document.createElementNS(NS, 'circle');
    const cls = cfg.color[key] || 'req';
    el.setAttribute('r', '5.5');
    el.setAttribute('class', `s19-dot s19-dot-${cls}`);
    el.setAttribute('opacity', '0');
    layer.appendChild(el);
    particles.push({ inf, el, t0: performance.now() + delay, dur });
    if (!rafId) rafId = requestAnimationFrame(tick);
  }
  function tick(now) {
    rafId = 0;
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      const p = (now - pt.t0) / pt.dur;
      if (p < 0) continue;
      if (p >= 1) {
        pt.el.remove();
        particles.splice(i, 1);
        continue;
      }
      const [x, y] = at(pt.inf, ease(p) * pt.inf.L);
      pt.el.setAttribute('cx', x.toFixed(2));
      pt.el.setAttribute('cy', y.toFixed(2));
      pt.el.setAttribute('opacity', Math.min(1, p * 8, (1 - p) * 8).toFixed(3));
    }
    if (particles.length) rafId = requestAnimationFrame(tick);
  }
  function clearParticles() {
    particles.forEach(pt => pt.el.remove());
    particles.length = 0;
  }

  // ---- rodadas (linha do tempo em ms, a partir do início de cada rodada)
  let running = false;
  let timers = [];
  let roundNo = 0;
  let step = 0;                 // etapa atual do slide (motion.js)
  let mode = null;              // 'people' (etapa 3) ou 'full' (etapa 4)
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const people = () => Array.from(stage.querySelectorAll('.s20-persona'));
  function hot(el, ms) {
    if (!el) return;
    el.classList.add('hot');
    later(ms, () => el.classList.remove('hot'));
  }
  function swapText(el, text) {
    if (!el) return;
    el.classList.add('swap');
    later(260, () => {
      el.textContent = text;
      el.classList.remove('swap');
    });
  }
  // Pessoa que envia: destaque amarelo e reticências por 1,2 s.
  function setPersona(k) {
    const list = people();
    list.forEach((el, i) => {
      el.classList.toggle('s20-act', i === k);
      el.classList.remove('s20-typing');
    });
    const card = list[k];
    if (!card) return;
    card.classList.add('s20-typing');
    later(1200, () => card.classList.remove('s20-typing'));
  }
  function runRound() {
    if (!running) return;
    if (!slide.classList.contains('active')) {
      stop();
      return;
    }
    const n = roundNo++;
    const k = n % 3;                                   // pessoa que envia e modelo escolhido pelo roteamento
    setPersona(k);
    swapText(q('.s19-user'), cfg.prompts[k]);          // 0: pedido entra no chat
    spawn(`pers${k}`, 0, 900);                         // a pessoa envia do cartão ao chat

    if (step < 4) {                                    // etapa 3: só pessoas e chat, uma de cada vez
      later(1500, () => {
        swapText(q('.s19-agent'), cfg.answers[k]);     // resposta aparece no chat
        hot(q('.s19-approval'), 1200);                 // uma pessoa aprova
      });
      later(cfg.personaMs, runRound);
      return;
    }

    const rowEl = q(`.s19-row[data-row="${cfg.readRows[n % cfg.readRows.length]}"]`);
    const chip = q(`.s19-chip[data-k="${k}"]`);
    const llm = q('.s19-node[data-node="llm"]');
    const doc = q('.s19-node[data-node="doc"]');
    const hub = q('.s19-hub');
    const approval = q('.s19-approval');

    spawn('req', 0, 1000);                                                        // pedido sai do chat
    later(1000, () => { hot(hub, 900); spawn('hub_doc', 0, 650); });              // AIOS -> documentação
    later(1650, () => { hot(doc, 1500); spawn('doc_tree', 0, 1000); });           // lê a árvore .md
    later(2650, () => { hot(rowEl, 1600); spawn('tree_doc', 0, 900); });          // contexto volta
    later(3550, () => { spawn('doc_hub', 0, 650); });
    later(4200, () => { hot(hub, 800); spawn('hub_llm', 0, 600); });              // roteamento
    later(4800, () => { hot(llm, 1000); spawn(`llm_chip${k}`, 0, 650); });        // escolhe o modelo
    later(5450, () => { hot(chip, 1500); spawn(`ans${k}`, 0, 2100); });           // resposta volta
    later(7550, () => {                                                            // chega à interface
      swapText(q('.s19-agent'), cfg.answers[k]);
      hot(approval, 1200);
      hot(hub, 500);
    });
    later(cfg.roundMs, runRound);
  }
  function startRounds() {
    if (running) return;
    if (reduce.matches) {                              // movimento reduzido: quadro parado na primeira pessoa
      people().forEach((el, i) => el.classList.toggle('s20-act', i === 0));
      return;
    }
    running = true;
    runRound();
  }
  function stop() {
    running = false;
    timers.forEach(clearTimeout);
    timers = [];
    clearParticles();
    stage.querySelectorAll('.hot').forEach(el => el.classList.remove('hot'));
    people().forEach(el => el.classList.remove('s20-act', 's20-typing'));
  }

  slide.addEventListener('mxstep', ev => {
    step = ev.detail.cur;
    if (step < 3) {
      stop();
      mode = null;
      return;
    }
    const next = step >= 4 ? 'full' : 'people';
    if (running && next !== mode) stop();             // troca de modo: recomeça com o ciclo certo
    mode = next;
    startRounds();
  });
})();
