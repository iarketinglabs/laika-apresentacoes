/* motion.js: revelacao por etapas nos slides de diagrama (section com data-steps).
   Etapa 0 = intro: toca sozinha ao abrir o slide (entrando para frente). Etapas 1..n: uma por avanço.
   data-step="n": ganha .on quando a etapa atual >= n.
   data-off-step="n": ganha .off quando a etapa atual >= n (sai ou se move naquela etapa).
   data-cur: etapa atual no <section>; o CSS usa para trocar geometria (ex.: 2026 no slide 3).
   data-val-off / data-val-on (+ data-val-step): numero que conta ao mudar de etapa.
   data-count-delay: atraso da contagem, so na intro.
   .mx-ball: bolinha tracejada com Web Animations (slide 4).
   data-morph-to / data-morph-step: clona o bloco de origem, arrasta ate o destino e reordena os blocos (slide 8).
   player.js chama DeckMotion.step(slide, +1/-1) antes de trocar de slide e DeckMotion.enter(slide, dir) ao entrar.
   Voltando a um slide: mostra o estado final, sem animacao. */
(() => {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const machines = new Map();
  const MORPH_MS = 1300;

  // Tempos da bolinha em ms: E = sai do CUT; H = anda na horizontal ate o ponto da coluna;
  // A = segue a direcao da seta ate a posicao final; F = some quando a bolha nasce.
  function timing(pts) {
    const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
    const E = 200;
    const H = 240 + 0.7 * dist(pts[0], pts[1]);
    const A = 220 + 1.2 * dist(pts[1], pts[2]);
    const F = 260;
    return { E, H, A, F, T: E + H + A + F };
  }

  function cancelBall(ball) {
    (ball._mxAnims || []).forEach(a => a.cancel());
    ball._mxAnims = null;
  }

  function playBall(ball) {
    cancelBall(ball);
    const pts = JSON.parse(ball.dataset.path);
    const t = timing(pts);
    const at = (p, s) => `translate(${p[0]}px, ${p[1]}px) scale(${s})`;
    const k1 = t.E / t.T;
    const k2 = (t.E + t.H) / t.T;
    const k3 = (t.E + t.H + t.A) / t.T;
    const frames = [
      { offset: 0, transform: at(pts[0], 0.4), opacity: 0, easing: 'cubic-bezier(.22,.8,.24,1)' },
      { offset: k1, transform: at(pts[0], 1), opacity: 1, easing: 'cubic-bezier(.45,0,.35,1)' },
      { offset: k2, transform: at(pts[1], 1), opacity: 1, easing: 'cubic-bezier(.4,0,.2,1)' },
      { offset: k3, transform: at(pts[2], 1), opacity: 1, easing: 'ease-in' },
      { offset: 1, transform: at(pts[2], 0.6), opacity: 0 }
    ];
    const anims = [ball.animate(frames, { duration: t.T, fill: 'forwards' })];
    const circle = ball.querySelector('circle');
    if (circle) {
      // o tracejado "corre" enquanto a bolinha anda
      anims.push(circle.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -8 }], { duration: 300, iterations: Infinity }));
    }
    ball._mxAnims = anims;
  }

  // Sincroniza os atrasos do grafico (seta, bolha, rotulo) com a trajetoria da bolinha do mesmo grupo.
  function wireTiming(ball) {
    const pts = JSON.parse(ball.dataset.path);
    const t = timing(pts);
    const group = ball.parentElement;
    const set = (sel, prop, value) => {
      const el = group.querySelector(sel);
      if (el) el.style.setProperty(prop, value);
    };
    set('.mx-shaft', '--d', (t.E + t.H) + 'ms');
    set('.mx-shaft', '--dur', t.A + 'ms');
    set('.mx-ahead', '--d', (t.E + t.H + t.A - 80) + 'ms');
    set('.mx-bub', '--d', (t.E + t.H + t.A) + 'ms');
    set('.mx-lbl', '--d', (t.E + t.H + t.A + 140) + 'ms');
  }

  function count(el, to, instant, delay = 0) {
    cancelAnimationFrame(el._mxRaf);
    const suffix = el.dataset.suffix || '';
    const from = parseFloat(el.textContent) || 0;
    if (instant || reduce.matches || from === to) {
      el.textContent = to + suffix;
      return;
    }
    const start = performance.now() + delay;
    const dur = 950;
    const tick = now => {
      const k = Math.min(1, Math.max(0, (now - start) / dur));
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * eased) + suffix;
      if (k < 1) el._mxRaf = requestAnimationFrame(tick);
    };
    el._mxRaf = requestAnimationFrame(tick);
  }

  // Aplica a etapa sem transicao (entrada para tras, impressao). Forca o estado antes de liberar as transicoes.
  function setInstant(slide, fn) {
    slide.classList.add('mx-instant');
    fn();
    void slide.offsetWidth;
    slide.classList.remove('mx-instant');
  }

  // ── Morph (slide 8): o bloco de origem vira um clone, desliza ate o destino e os blocos se reordenam ──
  function undoMorph(mo) {
    clearTimeout(mo.timer);
    if (mo.wrap) mo.wrap.remove();
    mo.wrap = null;
    mo.dst.classList.remove('on');
  }

  function finishMorph(mo) {
    clearTimeout(mo.timer);
    if (mo.wrap) mo.wrap.remove();
    mo.wrap = null;
    mo.dst.classList.add('on');
  }

  function startMorph(mo) {
    const { src, dst } = mo;
    const content = src.closest('.content');
    const srcPanel = src.parentElement;
    const dstPanel = dst.parentElement;
    const mt = parseFloat(getComputedStyle(src).marginTop) || 0;
    const dx = dstPanel.offsetLeft - srcPanel.offsetLeft;
    const dy = dst.offsetTop - src.offsetTop;

    const wrap = document.createElement('div');
    wrap.className = 'tf-morph tf-old';
    wrap.style.left = srcPanel.offsetLeft + 'px';
    wrap.style.top = (src.offsetTop - mt) + 'px';
    wrap.style.width = srcPanel.offsetWidth + 'px';
    const clone = src.cloneNode(true);
    ['id', 'data-morph-to', 'data-morph-step'].forEach(a => clone.removeAttribute(a));
    wrap.appendChild(clone);
    content.appendChild(wrap);
    mo.wrap = wrap;

    const scale = wrap.getBoundingClientRect().width / wrap.offsetWidth || 1;
    const ulOld = clone.querySelector('ul');
    const liOld = [...ulOld.children];
    const first = liOld.map(li => li.getBoundingClientRect());
    const headOld = clone.querySelector('.tf-head');
    const headNew = dst.querySelector('.tf-head');
    const ulNew = dst.querySelector('ul');
    const liNew = [...dst.querySelectorAll('li')];
    const anims = [];

    // 1) troca para o layout de 2027 (cores, altura, colunas) e para os textos do destino
    wrap.classList.replace('tf-old', 'tf-new');
    ulOld.className = ulNew.className;
    liOld.forEach((li, i) => {
      li.textContent = liNew[i].textContent;
      li.classList.toggle('hl', liNew[i].classList.contains('hl'));
    });
    for (let i = liOld.length; i < liNew.length; i++) {
      const li = liNew[i].cloneNode(true);
      li.removeAttribute('data-step');
      li.removeAttribute('style');
      ulOld.appendChild(li);
    }
    if (headOld && headNew) headOld.textContent = headNew.textContent;

    // 2) reordena: cada bloco antigo desliza da posicao antiga para a nova (FLIP); os que faltam caem no lugar
    [...ulOld.children].forEach((li, i) => {
      if (i < liOld.length) {
        const f = first[i];
        const l = li.getBoundingClientRect();
        const ix = (f.left - l.left) / scale;
        const iy = (f.top - l.top) / scale;
        if (Math.abs(ix) > 0.5 || Math.abs(iy) > 0.5) {
          anims.push(li.animate([{ transform: `translate(${ix}px, ${iy}px)` }, { transform: 'translate(0px, 0px)' }],
            { duration: 950, delay: i * 40, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'backwards' }));
        }
        anims.push(li.animate([{ opacity: 0.2 }, { opacity: 1 }],
          { duration: 700, delay: i * 40 + 220, easing: 'ease-out', fill: 'backwards' }));
      } else {
        const k = i - liOld.length;
        anims.push(li.animate([{ opacity: 0, transform: 'translateY(-22px)' }, { opacity: 1, transform: 'translateY(0px)' }],
          { duration: 600, delay: 560 + k * 150, easing: 'cubic-bezier(.34,1.45,.64,1)', fill: 'backwards' }));
      }
    });
    if (headOld) anims.push(headOld.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 650, delay: 250, fill: 'backwards' }));

    // 3) arrasta o clone ate a posicao do bloco de 2027
    anims.push(wrap.animate([{ transform: 'translate(0px, 0px)' }, { transform: `translate(${dx}px, ${dy}px)` }],
      { duration: MORPH_MS, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' }));
    mo.anims = anims;
    mo.timer = setTimeout(() => {
      dst.classList.add('on');
      if (mo.wrap) mo.wrap.remove();
      mo.wrap = null;
    }, MORPH_MS);
  }

  function render(m, cur, instant, intro = false) {
    const apply = () => {
      m.cur = cur;
      m.slide.dataset.cur = String(cur);
      m.items.forEach(el => {
        const on = Number(el.dataset.step) <= cur;
        if (on !== el._mxOn) {
          el._mxOn = on;
          el.classList.toggle('on', on);
        }
        if (el.dataset.offStep !== undefined) el.classList.toggle('off', cur >= Number(el.dataset.offStep));
      });
      m.counters.forEach(el => {
        const vs = el.dataset.valStep !== undefined ? Number(el.dataset.valStep) : Number(el.dataset.step);
        const to = Number(cur >= vs ? el.dataset.valOn : el.dataset.valOff);
        const delay = intro && el.dataset.countDelay ? Number(el.dataset.countDelay) : 0;
        count(el, to, instant, delay);
      });
    };
    if (instant) setInstant(m.slide, apply);
    else apply();

    m.balls.forEach(ball => {
      const on = Number(ball.dataset.step) <= cur;
      if (on === ball._mxBall) return;
      ball._mxBall = on;
      if (on && !instant && !reduce.matches) playBall(ball);
      else cancelBall(ball);
    });

    m.morphs.forEach(mo => {
      const want = cur >= mo.step;
      if (want === mo.on) return;
      mo.on = want;
      if (want && !instant && !reduce.matches) startMorph(mo);
      else if (want) finishMorph(mo);
      else undoMorph(mo);
    });
    m.slide.dispatchEvent(new CustomEvent('mxstep', { detail: { cur, instant } }));
  }

  function init() {
    document.querySelectorAll('.slide[data-steps]').forEach(slide => {
      const m = {
        slide,
        total: Number(slide.dataset.steps),
        cur: 0,
        items: [...slide.querySelectorAll('[data-step]')],
        counters: [...slide.querySelectorAll('[data-val-on]')],
        balls: [...slide.querySelectorAll('.mx-ball')],
        morphs: [...slide.querySelectorAll('[data-morph-to]')]
          .map(src => ({ src, dst: document.getElementById(src.dataset.morphTo), step: Number(src.dataset.morphStep),
            on: false, wrap: null, timer: null, anims: [] }))
          .filter(mo => mo.dst)
      };
      m.balls.forEach(wireTiming);
      machines.set(slide, m);
    });
  }

  const DeckMotion = {
    enter(slide, dir) {
      const m = machines.get(slide);
      if (!m) return;
      if (dir < 0) {
        render(m, m.total, true);
      } else {
        render(m, -1, true);
        m.counters.forEach(el => {
          if (el.dataset.countDelay !== undefined) el.textContent = '0' + (el.dataset.suffix || '');
        });
        render(m, 0, false, true);
      }
    },
    step(slide, dir) {
      const m = machines.get(slide);
      if (!m) return false;
      if (dir > 0 && m.cur < m.total) {
        render(m, m.cur + 1, false);
        return true;
      }
      if (dir < 0 && m.cur > 0) {
        render(m, m.cur - 1, false);
        return true;
      }
      return false;
    }
  };

  window.DeckMotion = DeckMotion;
  window.addEventListener('beforeprint', () => machines.forEach(m => {
    m._saved = m.cur;
    render(m, m.total, true);
  }));
  window.addEventListener('afterprint', () => machines.forEach(m => {
    if (m._saved !== undefined) render(m, m._saved, true);
  }));

  init();
})();
