/* agents-rank.js: slide 17 (AI agents, ranked for marketing).
   As etapas são do motion.js (data-steps="8"; data-step nas faixas e nas linhas da tabela).
   Aqui fica o que se move:
   - o grupo de agentes no topo (.ar-pc): reorganiza-se a cada saída, centralizado, na ordem S -> E;
   - o voo de cada agente do grupo até a faixa do ranking (.ar-dest), em arco;
   - a linha da tabela (.ar-tr) que aparece logo depois do pouso.
   Ordem: do mais fraco (E) ao mais forte (S). Voltar uma etapa devolve o agente ao grupo. */
(() => {
  'use strict';

  const slide = document.querySelector('.slide.agents-rank');
  if (!slide) return;
  const pool = slide.querySelector('.ar-pool');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FLY = 1150;                 // duração do voo (ms)
  const LAND = FLY - 260;           // a faixa acende um pouco antes do fim do voo (crossfade)
  const ROW = FLY + 40;             // a linha da tabela aparece logo depois do pouso
  const LIFT = 36;                  // altura do arco do voo (px)
  const GAP = 12;                   // espaço entre os chips do grupo (px)
  const EASE = 'cubic-bezier(.45,0,.25,1)';
  const SETTLE = 'cubic-bezier(.22,.8,.24,1)';

  // um item por agente: chip no grupo (pc), chip na faixa (dest) e linha da tabela (row)
  const items = [...pool.querySelectorAll('.ar-pc')].map(pc => {
    const k = Number(pc.dataset.k);
    const dest = slide.querySelector('.ar-dest[data-step="' + k + '"]');
    const row = slide.querySelector('.ar-tr[data-step="' + k + '"]');
    dest.style.setProperty('--land', LAND + 'ms');
    row.style.setProperty('--land', ROW + 'ms');
    return { k, pc, dest, row, inPool: false, x: 0, flight: null };
  });
  let prev = -1;

  // retângulo em coordenadas do slide, sem a escala do palco
  function box(el) {
    const s = slide.getBoundingClientRect(), r = el.getBoundingClientRect();
    const k = s.width / slide.offsetWidth || 1;
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  }

  // centraliza no grupo os agentes que ainda não saíram, mantendo a ordem S -> E
  function layout(cur, forceQuiet) {
    const vis = items.filter(it => it.k > cur);
    const total = vis.reduce((a, it) => a + it.pc.offsetWidth, 0) + GAP * Math.max(0, vis.length - 1);
    let x = (pool.offsetWidth - total) / 2;
    const jump = [];
    vis.forEach(it => {
      const q = forceQuiet || !it.inPool;            // quem volta ao grupo entra sem deslizar
      if (q) jump.push(it);
      it.pc.style.transition = q ? 'none' : '';
      it.pc.style.setProperty('--x', x.toFixed(1) + 'px');
      it.x = x;
      x += it.pc.offsetWidth + GAP;
    });
    items.forEach(it => { it.inPool = vis.includes(it); });
    if (jump.length) {
      void pool.offsetWidth;                         // aplica a posição sem transição
      jump.forEach(it => { it.pc.style.transition = ''; });
    }
  }

  function showChip(it, delay, instant) {
    it.pc.style.transition = instant ? 'none' : 'opacity .5s ease ' + delay + 'ms, transform .9s ' + SETTLE;
    it.pc.style.opacity = '1';
  }

  function hideChip(it) {
    it.pc.style.transition = 'none';
    it.pc.style.opacity = '0';
  }

  // trajetória do voo: sai de a, sobe em arco e pousa em b; no fim some enquanto a faixa acende
  function keyframes(a, b) {
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - LIFT, w: (a.w + b.w) / 2, h: (a.h + b.h) / 2 };
    const at = (p, o) => ({ left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px', opacity: o });
    return [
      Object.assign(at(a, 1), { offset: 0, easing: EASE }),
      Object.assign(at(m, 1), { offset: 0.5, easing: EASE }),
      Object.assign(at(b, 1), { offset: 0.88, easing: 'linear' }),
      Object.assign(at(b, 0), { offset: 1 })
    ];
  }

  // clone do chip que voa; fwd = do grupo para a faixa; senão, da faixa de volta ao grupo
  function spawn(it, a, b, fwd) {
    const el = (fwd ? it.pc : it.dest).cloneNode(true);
    el.removeAttribute('style');
    el.removeAttribute('data-step');
    el.querySelectorAll('.ar-eu').forEach(n => n.remove());   // o selo EU aparece na faixa, no pouso
    el.classList.add('ar-fly');
    if (!fwd) el.style.minWidth = '0';
    Object.assign(el.style, { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px', height: a.h + 'px' });
    slide.appendChild(el);
    const f = { el, anim: null };
    f.anim = el.animate(keyframes(a, b), { duration: FLY, fill: 'forwards' });
    f.anim.onfinish = () => {
      el.remove();
      if (it.flight === f) it.flight = null;
      if (!fwd) { it.dest.style.transition = ''; it.dest.style.opacity = ''; }
    };
    return f;
  }

  // interrompe um voo em andamento e devolve onde o clone estava (o próximo voo parte dali)
  function cancelFlight(it) {
    const f = it.flight;
    if (!f) return null;
    const r = box(f.el);
    f.anim.cancel();
    f.el.remove();
    it.flight = null;
    return r;
  }

  // estado final sem animação (entrada para trás, impressão, reduzir movimento)
  function instant(cur) {
    items.forEach(it => {
      cancelFlight(it);
      it.dest.style.transition = '';
      it.dest.style.opacity = '';
    });
    if (cur < 0) {
      items.forEach(it => { it.inPool = false; hideChip(it); });
      return;
    }
    layout(cur, true);
    items.forEach(it => (it.inPool ? showChip(it, 0, true) : hideChip(it)));
  }

  slide.addEventListener('mxstep', e => {
    const cur = e.detail.cur, from = prev;
    prev = cur;
    if (e.detail.instant || reduce.matches || cur < 0) { instant(cur); return; }
    if (from < 0) {                                  // entrada: o grupo aparece em cascata
      layout(cur, true);
      items.forEach((it, i) => { if (it.inPool) showChip(it, 120 + i * 90, false); });
      return;
    }
    if (cur === from) return;
    const fwd = cur > from;
    const lo = Math.min(from, cur), hi = Math.max(from, cur);
    // onde cada agente está agora (antes de o grupo se reorganizar)
    const moving = items
      .filter(it => it.k > lo && it.k <= hi)
      .map(it => ({ it, start: cancelFlight(it) || box(fwd ? it.pc : it.dest) }));
    layout(cur, false);
    const pb = box(pool);
    moving.forEach(({ it, start }) => {
      if (fwd) {
        hideChip(it);                                // sai do grupo na hora; o clone assume
        it.dest.style.transition = '';
        it.dest.style.opacity = '';
        it.flight = spawn(it, start, box(it.dest), true);
      } else {
        it.dest.style.transition = 'none';           // a faixa apaga na hora; o clone volta ao grupo
        it.dest.style.opacity = '0';
        showChip(it, LAND, false);                   // o chip reaparece no grupo ao pousar
        it.flight = spawn(it, start, { x: pb.x + it.x, y: pb.y, w: it.pc.offsetWidth, h: it.pc.offsetHeight }, false);
      }
    });
  });
})();
