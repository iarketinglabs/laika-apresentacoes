/* Partículas-átomo da Atomica na capa da apresentação (port de atomica-particle-field para JS puro).

   Física e desenho seguem o componente de origem (núcleons ciano, elétrons amarelos/vermelhos,
   órbitas, rastros e quebra pelo ponteiro). Diferenças deliberadas para o modo escuro:
   - o rastro usa um cinza claro (o gunmetal #2A3439 do original desaparece sobre este fundo);
   - a simulação só roda com o slide de capa ativo e pausa nos demais;
   - não inicia com prefers-reduced-motion (o CSS também esconde o canvas).
*/
(function () {
  "use strict";

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var section = document.querySelector("section.cover");
  if (!section) return;
  var canvas = section.querySelector(".particulas-capa");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Canvas lógico do slide. A escala visual do deck é tratada no ponteiro (toSlide).
  var W = 1920, H = 1080;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  var COLORS = {
    ciano: "99, 190, 194",
    amarelo: "255, 185, 0",
    vermelho: "238, 110, 105"
  };
  var TRAIL_RGB = "200, 212, 215";
  var TRAIL_ALPHA = 0.09;

  // ── Física (mesmas constantes do componente de origem) ────────────────────
  var LJ_EQUILIBRIUM = 10, LJ_EPSILON = 0.012, LJ_ATTRACT_MAX = 38, LJ_FORCE_CLAMP = 0.12;
  var BOND_RADIUS = 30;
  var ORBIT_SPEED_MAX = 0.006, ORBIT_BASE = 28, ORBIT_SHELL_GAP = 10, ORBIT_CONVERGE = 0.005;
  var PTR_RADIUS = 155, PTR_PUSH_FREE = 0.10, PTR_PUSH_NUCLEUS = 0.55, PTR_PUSH_ELEC = 0.30, PTR_BREAK_THRESH = 0.12;
  var BREAK_COOLDOWN = 100;
  var ATOM_GRAVITY_G = 35, FUSION_APPROACH = 130, FUSION_MERGE = 24, ATOM_GRAVITY_MAX = 0.012;
  var ELEC_ATTRACT_G = 0.00018, ELEC_ATTRACT_MAX = 100, ELEC_MASS_MAX = 2.5;
  var VEL_DAMPING = 0.988, EXCITATION_DECAY = 0.97;
  var DRIFT_FORCE = 0.0022, DRIFT_ROT_SPEED = 0.008;
  var FORMATION_DELAY = 4000, FORMATION_RAMP = 10000;
  var TRAIL_LENGTH = 550, TRAIL_STEP_PX = 0.8;

  var particles = [];
  var pointer = { x: 0, y: 0, active: false };
  var agitation = 0;
  var idCounter = 0;
  var startTime = 0;
  var formationFactor = 0;
  var rafId = 0;
  var running = false;
  var started = false;

  function particleCount() {
    return Math.max(50, Math.min(130, Math.round((W * H) / 10000)));
  }

  function baseParticle(hue, radius, vxMax) {
    return {
      id: idCounter++,
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * vxMax,
      vy: (Math.random() - 0.5) * vxMax,
      radius: radius, hue: hue,
      atomId: null, role: "free",
      orbitAngle: 0, orbitSpeed: 0,
      orbitRadius: 0, orbitRadiusTarget: 0,
      inclination: 0, ascendingNode: 0,
      z: 0, excitation: 0, _depthScale: 1,
      breakCooldown: 0,
      driftAngle: Math.random() * Math.PI * 2,
      trail: []
    };
  }

  function makeCiano() {
    return baseParticle("ciano", Math.random() * 1.8 + 1.2, 0.03);
  }

  function makeElec(hue) {
    var p = baseParticle(hue, Math.random() * 1.2 + 0.8, 0.03);
    p.orbitAngle = Math.random() * Math.PI * 2;
    return p;
  }

  function createParticles() {
    idCounter = 0;
    var count = particleCount();
    var cianoCount = Math.round(count * 0.28);
    var elecTotal = count - cianoCount;
    var amarelCount = Math.round(elecTotal * 0.70);
    var vermelhoCount = elecTotal - amarelCount;
    particles = [];
    var i;
    for (i = 0; i < cianoCount; i++) particles.push(makeCiano());
    for (i = 0; i < amarelCount; i++) particles.push(makeElec("amarelo"));
    for (i = 0; i < vermelhoCount; i++) particles.push(makeElec("vermelho"));
  }

  // Union-Find: agrupa núcleons a menos de BOND_RADIUS no mesmo átomo.
  function buildAtoms(parts, byId) {
    var cianos = parts.filter(function (p) { return p.hue === "ciano" && p.breakCooldown <= 0; });
    var n = cianos.length;
    var parent = new Int32Array(n);
    var i, j;
    for (i = 0; i < n; i++) parent[i] = i;

    function find(k) {
      while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; }
      return k;
    }

    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        var dx = cianos[i].x - cianos[j].x;
        var dy = cianos[i].y - cianos[j].y;
        if (dx * dx + dy * dy < BOND_RADIUS * BOND_RADIUS) {
          var ri = find(i), rj = find(j);
          if (ri !== rj) {
            if (cianos[ri].id < cianos[rj].id) parent[rj] = ri;
            else parent[ri] = rj;
          }
        }
      }
    }

    var atomMap = new Map();
    for (i = 0; i < n; i++) {
      var leaderId = cianos[find(i)].id;
      if (!atomMap.has(leaderId)) {
        atomMap.set(leaderId, { id: leaderId, cx: 0, cy: 0, vx: 0, vy: 0, nucleusIds: [], electronIds: [] });
      }
      var atom = atomMap.get(leaderId);
      atom.nucleusIds.push(cianos[i].id);
      cianos[i].atomId = leaderId;
      cianos[i].role = "nucleus";
    }

    parts.forEach(function (p) {
      if (p.hue === "ciano" && p.breakCooldown > 0) { p.atomId = null; p.role = "free"; }
    });

    atomMap.forEach(function (atom) {
      var cx = 0, cy = 0, vx = 0, vy = 0;
      atom.nucleusIds.forEach(function (nid) {
        var np = byId.get(nid);
        cx += np.x; cy += np.y; vx += np.vx; vy += np.vy;
      });
      var len = atom.nucleusIds.length;
      atom.cx = cx / len; atom.cy = cy / len;
      atom.vx = vx / len; atom.vy = vy / len;
    });

    parts.forEach(function (p) {
      if (p.hue === "ciano" || p.role !== "electron") return;
      if (p.atomId !== null && atomMap.has(p.atomId)) atomMap.get(p.atomId).electronIds.push(p.id);
      else { p.atomId = null; p.role = "free"; }
    });

    return atomMap;
  }

  // Atrai elétrons livres suavemente ao átomo mais próximo (força cresce com a massa do núcleo).
  function attractFreeElectrons(parts, atoms, ff) {
    if (ff < 0.01 || atoms.size === 0) return;
    parts.forEach(function (p) {
      if (p.hue === "ciano" || p.role !== "free") return;
      var bestDist = Infinity, bestAtom = null;
      atoms.forEach(function (atom) {
        var dx = atom.cx - p.x, dy = atom.cy - p.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < ELEC_ATTRACT_MAX && d < bestDist) { bestDist = d; bestAtom = atom; }
      });
      if (bestAtom && bestDist > 1) {
        var dx2 = bestAtom.cx - p.x, dy2 = bestAtom.cy - p.y;
        var massFactor = Math.min(ELEC_MASS_MAX, 1 + (bestAtom.nucleusIds.length - 1) * 0.35);
        var acc = ELEC_ATTRACT_G * ff * (1 - bestDist / ELEC_ATTRACT_MAX) * massFactor;
        p.vx += (dx2 / bestDist) * acc;
        p.vy += (dy2 / bestDist) * acc;
      }
    });
  }

  // Captura elétrons livres que chegaram perto de um átomo, já no plano orbital (sem salto visível).
  function assignFreeElectrons(parts, atoms, ff) {
    if (ff < 0.01) return;
    parts.forEach(function (p) {
      if (p.hue === "ciano" || p.role !== "free") return;
      var bestDist = Infinity, bestAtom = null;
      atoms.forEach(function (atom) {
        var dx = p.x - atom.cx, dy = p.y - atom.cy;
        var d = Math.sqrt(dx * dx + dy * dy);
        var captureR = Math.min(ORBIT_BASE + ORBIT_SHELL_GAP * atom.electronIds.length + 12, 90);
        if (d < captureR && d < bestDist) { bestDist = d; bestAtom = atom; }
      });
      if (bestAtom && bestDist > 1) {
        var shellIdx = bestAtom.electronIds.length;
        p.atomId = bestAtom.id; p.role = "electron";
        p.orbitRadius = bestDist;
        p.orbitRadiusTarget = ORBIT_BASE + shellIdx * ORBIT_SHELL_GAP;
        p.inclination = (Math.random() - 0.5) * Math.PI * 0.6;
        p.ascendingNode = Math.random() * Math.PI * 2;

        var dx0 = p.x - bestAtom.cx, dy0 = p.y - bestAtom.cy;
        var cosN = Math.cos(p.ascendingNode), sinN = Math.sin(p.ascendingNode);
        var cosI = Math.cos(p.inclination);
        var projX = dx0 * cosN + dy0 * sinN;
        var projY = (-dx0 * sinN + dy0 * cosN) / Math.max(Math.abs(cosI), 0.3);
        p.orbitAngle = Math.atan2(projY, projX);

        // 3ª lei de Kepler: órbitas internas são mais rápidas.
        var speed = ORBIT_SPEED_MAX * Math.sqrt(ORBIT_BASE / p.orbitRadiusTarget);
        p.orbitSpeed = (Math.random() < 0.5 ? 1 : -1) * speed;

        p.excitation = 0;
        bestAtom.electronIds.push(p.id);
      }
    });
  }

  // Lennard-Jones intra-átomo + atração cruzada muito fraca entre núcleons.
  function applyLennardJones(parts, atoms, byId, ff) {
    var maxAttrStrain = LJ_ATTRACT_MAX - LJ_EQUILIBRIUM;

    atoms.forEach(function (atom) {
      var nids = atom.nucleusIds;
      for (var i = 0; i < nids.length; i++) {
        for (var j = i + 1; j < nids.length; j++) {
          var pi = byId.get(nids[i]), pj = byId.get(nids[j]);
          var dx = pj.x - pi.x, dy = pj.y - pi.y;
          var distSq = dx * dx + dy * dy;
          if (distSq < 0.25 || distSq > LJ_ATTRACT_MAX * LJ_ATTRACT_MAX) continue;
          var dist = Math.sqrt(distSq);
          var strain = dist - LJ_EQUILIBRIUM;
          var f;
          if (strain < 0) {
            f = LJ_EPSILON * (strain / LJ_EQUILIBRIUM);
          } else {
            var s = strain / maxAttrStrain;
            f = LJ_EPSILON * s * (1 - s) * 4;
          }
          f = Math.max(-LJ_FORCE_CLAMP, Math.min(LJ_FORCE_CLAMP, f)) * ff;
          pi.vx += (dx / dist) * f; pi.vy += (dy / dist) * f;
          pj.vx -= (dx / dist) * f; pj.vy -= (dy / dist) * f;
        }
      }
    });

    var cianos = parts.filter(function (p) { return p.hue === "ciano"; });
    var crossMaxR = 200;
    var crossStrength = 0.0001 * ff;
    for (var a = 0; a < cianos.length; a++) {
      for (var b = a + 1; b < cianos.length; b++) {
        var ci = cianos[a], cj = cianos[b];
        if (ci.atomId !== null && ci.atomId === cj.atomId) continue;
        var ddx = cj.x - ci.x, ddy = cj.y - ci.y;
        var dSq = ddx * ddx + ddy * ddy;
        if (dSq > crossMaxR * crossMaxR || dSq < LJ_EQUILIBRIUM * LJ_EQUILIBRIUM) continue;
        var dd = Math.sqrt(dSq);
        var acc = crossStrength * (1 - dd / crossMaxR);
        ci.vx += (ddx / dd) * acc; ci.vy += (ddy / dd) * acc;
        cj.vx -= (ddx / dd) * acc; cj.vy -= (ddy / dd) * acc;
      }
    }
  }

  function mergeAtoms(a, b, byId, atoms) {
    if (!atoms.has(a.id) || !atoms.has(b.id)) return;
    var survivor = a.nucleusIds.length >= b.nucleusIds.length ? a : b;
    var absorbed = survivor === a ? b : a;
    var mass = survivor.nucleusIds.length + absorbed.nucleusIds.length;
    var svx = (survivor.vx * survivor.nucleusIds.length + absorbed.vx * absorbed.nucleusIds.length) / mass;
    var svy = (survivor.vy * survivor.nucleusIds.length + absorbed.vy * absorbed.nucleusIds.length) / mass;

    absorbed.nucleusIds.forEach(function (nid) {
      var np = byId.get(nid);
      if (np) { np.atomId = survivor.id; np.vx = svx; np.vy = svy; }
      survivor.nucleusIds.push(nid);
    });
    survivor.nucleusIds.forEach(function (nid) {
      var np = byId.get(nid);
      if (np) { np.vx = svx; np.vy = svy; }
    });

    var allElec = survivor.electronIds.concat(absorbed.electronIds);
    survivor.electronIds = [];
    allElec.forEach(function (eid, i) {
      var ep = byId.get(eid);
      if (!ep) return;
      ep.atomId = survivor.id;
      ep.orbitRadiusTarget = ORBIT_BASE + i * ORBIT_SHELL_GAP;
      survivor.electronIds.push(eid);
    });

    atoms.delete(absorbed.id);
  }

  // Gravidade suave entre átomos; fusão quando se aproximam demais.
  function applyAtomGravity(atoms, byId, ff) {
    if (atoms.size > 20 || ff < 0.01) return;
    var arr = Array.from(atoms.values());
    for (var i = 0; i < arr.length; i++) {
      for (var j = i + 1; j < arr.length; j++) {
        var a = arr[i], b = arr[j];
        if (!atoms.has(a.id) || !atoms.has(b.id)) continue;
        var dx = b.cx - a.cx, dy = b.cy - a.cy;
        var distSq = dx * dx + dy * dy;
        if (distSq > FUSION_APPROACH * FUSION_APPROACH) continue;
        var dist = Math.sqrt(distSq);
        if (dist < 1) continue;
        if (dist < FUSION_MERGE) { mergeAtoms(a, b, byId, atoms); continue; }
        var totalMass = a.nucleusIds.length + b.nucleusIds.length;
        var acc = Math.min(ATOM_GRAVITY_MAX, (ATOM_GRAVITY_G / (distSq * totalMass)) * ff);
        var ax = (dx / dist) * acc, ay = (dy / dist) * acc;
        a.nucleusIds.forEach(function (nid) { var np = byId.get(nid); if (np) { np.vx += ax; np.vy += ay; } });
        b.nucleusIds.forEach(function (nid) { var np = byId.get(nid); if (np) { np.vx -= ax; np.vy -= ay; } });
      }
    }
  }

  // Avança as órbitas e projeta 3D → 2D.
  function updateElectrons(parts, atoms) {
    parts.forEach(function (p) {
      if (p.role !== "electron") return;
      if (p.atomId === null || !atoms.has(p.atomId)) {
        p.role = "free"; p.atomId = null; p._depthScale = 1; p.trail = [];
        p.vx = (Math.random() - 0.5) * 0.1; p.vy = (Math.random() - 0.5) * 0.1;
        return;
      }
      if (p.hue !== "ciano") {
        var prev = p.trail.length > 0 ? p.trail[p.trail.length - 1] : null;
        if (!prev) {
          p.trail.push({ x: p.x, y: p.y });
        } else {
          var tdx = p.x - prev.x, tdy = p.y - prev.y;
          if (tdx * tdx + tdy * tdy >= TRAIL_STEP_PX * TRAIL_STEP_PX) {
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > TRAIL_LENGTH) p.trail.shift();
          }
        }
      }
      var atom = atoms.get(p.atomId);
      p.orbitAngle += p.orbitSpeed * (1 + p.excitation * 0.3);
      p.orbitRadius = Math.max(1, p.orbitRadius + (p.orbitRadiusTarget - p.orbitRadius) * ORBIT_CONVERGE);
      p.excitation *= EXCITATION_DECAY;
      if (agitation > 0.1) p.excitation = Math.min(1, p.excitation + agitation * 0.03);

      var r = p.orbitRadius;
      var cosA = Math.cos(p.orbitAngle), sinA = Math.sin(p.orbitAngle);
      var cosI = Math.cos(p.inclination), sinI = Math.sin(p.inclination);
      var cosN = Math.cos(p.ascendingNode), sinN = Math.sin(p.ascendingNode);
      var xOrb = r * cosA;
      var yOrb = r * sinA * cosI;
      p.z = r * sinA * sinI;
      p.x = atom.cx + xOrb * cosN - yOrb * sinN;
      p.y = atom.cy + xOrb * sinN + yOrb * cosN;
      p._depthScale = 0.65 + 0.35 * ((p.z / r + 1) / 2);
    });
  }

  // Ponteiro: partículas livres são empurradas; tocar um núcleon quebra o átomo inteiro.
  function applyPointerForces(parts, atoms, byId) {
    if (!pointer.active) return;
    var brokenAtoms = new Set();

    parts.forEach(function (p) {
      var dx = p.x - pointer.x, dy = p.y - pointer.y;
      var distSq = dx * dx + dy * dy;
      if (distSq > PTR_RADIUS * PTR_RADIUS || distSq < 0.01) return;
      var dist = Math.sqrt(distSq);
      var proximity = 1 - dist / PTR_RADIUS;

      if (p.role === "nucleus" && p.atomId !== null && atoms.has(p.atomId)) {
        var atom = atoms.get(p.atomId);
        if (brokenAtoms.has(atom.id)) return;
        brokenAtoms.add(atom.id);

        atom.nucleusIds.forEach(function (nid) {
          var np = byId.get(nid);
          if (!np) return;
          np.atomId = null; np.role = "free"; np.excitation = 0.4;
          np.breakCooldown = BREAK_COOLDOWN;
          var ndx = np.x - pointer.x, ndy = np.y - pointer.y;
          var nd = Math.sqrt(ndx * ndx + ndy * ndy) || 1;
          np.vx = (ndx / nd) * PTR_PUSH_NUCLEUS + (Math.random() - 0.5) * 0.3;
          np.vy = (ndy / nd) * PTR_PUSH_NUCLEUS + (Math.random() - 0.5) * 0.3;
        });

        atom.electronIds.forEach(function (eid) {
          var ep = byId.get(eid);
          if (!ep) return;
          ep.atomId = null; ep.role = "free"; ep._depthScale = 1; ep.excitation = 0.3; ep.trail = [];
          var edx = ep.x - pointer.x, edy = ep.y - pointer.y;
          var ed = Math.sqrt(edx * edx + edy * edy) || 1;
          ep.vx = (edx / ed) * PTR_PUSH_ELEC + (Math.random() - 0.5) * 0.2;
          ep.vy = (edy / ed) * PTR_PUSH_ELEC + (Math.random() - 0.5) * 0.2;
        });

        atoms.delete(atom.id);
      } else if (p.role === "electron") {
        p.excitation = Math.min(1, p.excitation + proximity * 0.4);
        if (proximity > PTR_BREAK_THRESH) {
          p.role = "free"; p.atomId = null; p._depthScale = 1; p.trail = [];
          p.vx = (dx / dist) * PTR_PUSH_ELEC * proximity;
          p.vy = (dy / dist) * PTR_PUSH_ELEC * proximity;
        }
      } else {
        p.vx += (dx / dist) * proximity * PTR_PUSH_FREE;
        p.vy += (dy / dist) * proximity * PTR_PUSH_FREE;
      }
    });
  }

  // Corpo "liquid glass": aura difusa, corpo translúcido e reflexo especular.
  function drawParticle(p) {
    var rgb = COLORS[p.hue];
    var isElec = p.role === "electron";
    var ds = isElec ? Math.max(0.65, p._depthScale) : 1;
    var r = p.radius * (isElec ? ds : 1);

    var auraR = r * 18;
    var auraA = (isElec ? 0.062 : 0.038) * ds;
    var aura = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, auraR);
    aura.addColorStop(0, "rgba(" + rgb + ", " + auraA.toFixed(4) + ")");
    aura.addColorStop(0.32, "rgba(" + rgb + ", " + (auraA * 0.38).toFixed(4) + ")");
    aura.addColorStop(1, "rgba(" + rgb + ", 0)");
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(p.x, p.y, auraR, 0, Math.PI * 2); ctx.fill();

    var bodyR = r * 6.5;
    var bx = p.x - r * 0.22, by = p.y - r * 0.22;
    var wA = (0.22 * ds).toFixed(3);
    var cA = ((isElec ? 0.20 : 0.12) * ds).toFixed(3);
    var cA2 = ((isElec ? 0.07 : 0.04) * ds).toFixed(3);
    var body = ctx.createRadialGradient(bx, by, 0, p.x, p.y, bodyR);
    body.addColorStop(0, "rgba(255, 255, 255, " + wA + ")");
    body.addColorStop(0.20, "rgba(" + rgb + ", " + cA + ")");
    body.addColorStop(0.58, "rgba(" + rgb + ", " + cA2 + ")");
    body.addColorStop(1, "rgba(" + rgb + ", 0)");
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(p.x, p.y, bodyR, 0, Math.PI * 2); ctx.fill();

    var sx = p.x - r * 0.58, sy = p.y - r * 0.58;
    var specR = r * 1.8;
    var specA = (0.30 * ds).toFixed(3);
    var specA2 = (0.05 * ds).toFixed(3);
    var spec = ctx.createRadialGradient(sx, sy, 0, sx, sy, specR);
    spec.addColorStop(0, "rgba(255, 255, 255, " + specA + ")");
    spec.addColorStop(0.52, "rgba(255, 255, 255, " + specA2 + ")");
    spec.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = spec;
    ctx.beginPath(); ctx.arc(sx, sy, specR, 0, Math.PI * 2); ctx.fill();
  }

  function drawNuclearBonds(atoms, byId) {
    ctx.strokeStyle = "rgba(99, 190, 194, 0.07)";
    ctx.lineWidth = 0.5;
    var bondDistSq = Math.pow(LJ_EQUILIBRIUM * 2.4, 2);
    atoms.forEach(function (atom) {
      var nids = atom.nucleusIds;
      for (var i = 0; i < nids.length; i++) {
        for (var j = i + 1; j < nids.length; j++) {
          var pi = byId.get(nids[i]), pj = byId.get(nids[j]);
          if (!pi || !pj) continue;
          var dx = pi.x - pj.x, dy = pi.y - pj.y;
          if (dx * dx + dy * dy > bondDistSq) continue;
          ctx.beginPath(); ctx.moveTo(pi.x, pi.y); ctx.lineTo(pj.x, pj.y); ctx.stroke();
        }
      }
    });
  }

  // Rastro fino: cauda quase invisível, ponta mais visível.
  function drawTrail(p) {
    var len = p.trail.length;
    if (len < 2) return;
    ctx.lineCap = "round";
    for (var i = 1; i < len; i++) {
      var t = i / len;
      var alpha = t * t * TRAIL_ALPHA;
      ctx.beginPath();
      ctx.strokeStyle = "rgba(" + TRAIL_RGB + ", " + alpha.toFixed(4) + ")";
      ctx.lineWidth = 0.15 + 0.5 * t;
      ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y);
      ctx.lineTo(p.trail[i].x, p.trail[i].y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.strokeStyle = "rgba(" + TRAIL_RGB + ", " + TRAIL_ALPHA + ")";
    ctx.lineWidth = 0.65;
    ctx.moveTo(p.trail[len - 1].x, p.trail[len - 1].y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function tick() {
    if (!running) return;
    agitation *= 0.93;
    var speedMultiplier = 1 + agitation * 0.4;

    var elapsed = performance.now() - startTime;
    if (elapsed > FORMATION_DELAY) {
      formationFactor = Math.min(1, formationFactor + 16 / FORMATION_RAMP);
    }

    var byId = new Map();
    particles.forEach(function (p) { byId.set(p.id, p); });

    var atoms = buildAtoms(particles, byId);
    attractFreeElectrons(particles, atoms, formationFactor);
    assignFreeElectrons(particles, atoms, formationFactor);
    applyLennardJones(particles, atoms, byId, formationFactor);
    applyAtomGravity(atoms, byId, formationFactor);
    applyPointerForces(particles, atoms, byId);
    updateElectrons(particles, atoms);

    particles.forEach(function (p) {
      if (p.role === "electron") return;
      if (p.breakCooldown > 0) p.breakCooldown--;
      p.driftAngle += DRIFT_ROT_SPEED * (0.7 + Math.random() * 0.6);
      p.vx += Math.cos(p.driftAngle) * DRIFT_FORCE;
      p.vy += Math.sin(p.driftAngle) * DRIFT_FORCE;
      p.vx *= VEL_DAMPING; p.vy *= VEL_DAMPING;
      p.x += p.vx * speedMultiplier;
      p.y += p.vy * speedMultiplier;
      if (p.x < -20) p.x = W + 20;
      if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20;
      if (p.y > H + 20) p.y = -20;
    });

    ctx.clearRect(0, 0, W, H);
    drawNuclearBonds(atoms, byId);

    var order = particles.slice().sort(function (a, b) {
      var az = a.role === "electron" ? a.z : 0;
      var bz = b.role === "electron" ? b.z : 0;
      return az - bz;
    });

    order.forEach(function (p) {
      if (p.role === "electron" && p.hue !== "ciano" && p.atomId !== null) {
        var atom = atoms.get(p.atomId);
        if (atom && atom.nucleusIds.length >= 3) drawTrail(p);
      }
    });
    order.forEach(drawParticle);

    rafId = requestAnimationFrame(tick);
  }

  function toSlide(e) {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height),
      inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    };
  }

  window.addEventListener("pointermove", function (e) {
    var q = toSlide(e);
    if (!q) return;
    pointer = { x: q.x, y: q.y, active: q.inside };
  }, { passive: true });
  document.addEventListener("pointerleave", function () { pointer.active = false; });
  window.addEventListener("blur", function () { pointer.active = false; });

  function start() {
    if (running) return;
    if (!started) {
      createParticles();
      startTime = performance.now();
      formationFactor = 0;
      started = true;
    }
    running = true;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  function sync() {
    if (section.classList.contains("active")) start();
    else stop();
  }

  sync();
  new MutationObserver(sync).observe(section, { attributes: true, attributeFilter: ["class"] });
})();
