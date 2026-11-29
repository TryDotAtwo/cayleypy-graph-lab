/**
 * Расчёты графов Кэли в браузере (без Python у пользователя).
 * Семантика перестановок как в cayleypy: new[j] = old[perm[j]] (torch.gather по dim=1).
 */
window.CayleyClient = (function () {
  "use strict";

  function range(a, b) {
    var o = [];
    for (var i = a; i < b; i++) o.push(i);
    return o;
  }

  function circularShift(items, step) {
    var L = items.length;
    if (L === 0) return items.slice();
    step = ((step % L) + L) % L;
    return items.slice(step).concat(items.slice(0, step));
  }

  function getIntersections(left_index, right_index) {
    if (left_index === 0 && right_index === 0) return 1;
    if (left_index > 0 && right_index > 0) return 2;
    throw new Error("hungarian_rings: bad intersection indices");
  }

  function createRightRing(left_size, left_index, right_size, right_index, full_size) {
    var intersections = getIntersections(left_index, right_index);
    var right_ring;
    if (intersections === 2) {
      var second_intersection_index = left_size + right_size - right_index - 1;
      right_ring = [0].concat(range(left_size, second_intersection_index)).concat([left_index]);
      if (right_index > 1) {
        right_ring = right_ring.concat(range(second_intersection_index, full_size));
      }
    } else {
      right_ring = [0].concat(range(left_size, full_size));
    }
    if (right_ring.length !== right_size) {
      throw new Error("right_ring length " + right_ring.length + " != " + right_size);
    }
    return right_ring;
  }

  function hungarianRingsPermutations(left_size, left_index, right_size, right_index, step) {
    step = step === undefined ? 1 : step;
    var intersections = getIntersections(left_index, right_index);
    var full_size = left_size + right_size - intersections;
    var left_ring = range(0, left_size);
    var left_rotation = circularShift(left_ring, step).concat(range(left_size, full_size));

    var right_ring = createRightRing(left_size, left_index, right_size, right_index, full_size);
    var shifted_right_ring = circularShift(right_ring.slice(), step);
    var first_intersect_value = shifted_right_ring[0];
    shifted_right_ring.splice(0, 1);
    var second_intersect_value = null;
    if (intersections === 2) {
      second_intersect_value = shifted_right_ring[shifted_right_ring.length - right_index];
      var si = shifted_right_ring.indexOf(second_intersect_value);
      if (si >= 0) shifted_right_ring.splice(si, 1);
    }
    var right_rotation = left_ring.slice().concat(shifted_right_ring);
    right_rotation[0] = first_intersect_value;
    if (second_intersect_value !== null) {
      right_rotation[left_index] = second_intersect_value;
    }
    return { left: left_rotation, right: right_rotation, full_size: full_size };
  }

  function getSantaParametersFromN(n) {
    var right_size = ((n + 2) / 2) | 0;
    if (right_size < 4) throw new Error("n too small for hungarian rings");
    var left_size = n + 2 - right_size;
    var left_index = (right_size / 3) | 0;
    var right_index = left_index + 1;
    return { left_size: left_size, left_index: left_index, right_size: right_size, right_index: right_index };
  }

  function hungarianRingsGenerators(left_size, left_index, right_size, right_index) {
    var forth = hungarianRingsPermutations(left_size, left_index, right_size, right_index, 1);
    var back = hungarianRingsPermutations(left_size, left_index, right_size, right_index, -1);
    var generators = [forth.left, forth.right];
    var names = ["L", "R"];
    var i;
    var eq = true;
    for (i = 0; i < forth.left.length; i++) if (forth.left[i] !== back.left[i]) eq = false;
    if (!eq) {
      generators.push(back.left);
      names.push("-L");
    }
    eq = true;
    for (i = 0; i < forth.right.length; i++) if (forth.right[i] !== back.right[i]) eq = false;
    if (!eq) {
      generators.push(back.right);
      names.push("-R");
    }
    return { generators: generators, names: names };
  }

  function applyPerm(state, perm) {
    var n = state.length;
    var out = new Array(n);
    for (var j = 0; j < n; j++) out[j] = state[perm[j]];
    return out;
  }

  function stateKey(s) {
    return s.join(",");
  }

  function mulberry32(a) {
    return function () {
      var t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomWalkFromCenter(center, generators, seed, steps) {
    var rng = mulberry32(seed >>> 0);
    var st = center.slice();
    for (var t = 0; t < steps; t++) {
      var gid = (rng() * generators.length) | 0;
      st = applyPerm(st, generators[gid]);
    }
    return st;
  }

  /** Цепочка состояний для анимации случайного блуждания (тот же RNG, что randomWalkFromCenter). */
  function randomWalkTrace(center, generators, names, seed, steps) {
    var rng = mulberry32(seed >>> 0);
    var st = center.slice();
    var out = [{ state: st.slice(), edge: null }];
    var t;
    for (t = 0; t < steps; t++) {
      var gid = (rng() * generators.length) | 0;
      st = applyPerm(st, generators[gid]);
      out.push({
        state: st.slice(),
        edge: names && names[gid] !== undefined ? names[gid] : "g" + gid,
      });
    }
    return out;
  }

  function flattenStateForClient(state) {
    if (!state || !state.length) return [];
    if (typeof state[0] !== "object" || state[0] === null) {
      return state.slice();
    }
    var flat = [];
    var i;
    for (i = 0; i < state.length; i++) {
      var row = state[i];
      var j;
      for (j = 0; j < row.length; j++) flat.push(row[j]);
    }
    return flat;
  }

  /** Пересчёт вариантов поиска в браузере после смены start_state (векторные головоломки из Python). */
  function rematerializeVectorPuzzle(g) {
    if (!g || !g.generator_permutations || !g.generator_permutations.length) return;
    var center = flattenStateForClient(g.central_state);
    var start = flattenStateForClient(g.start_state);
    if (center.length !== start.length) return;
    var names = g.generator_names || [];
    var variants = buildFourVariants(start, center, g.generator_permutations, names, {
      graphId: g.id || "",
    });
    g.variants = variants;
    g.steps = variants[0].steps;
    g.path_gen_ids = variants[0].path_gen_ids;
    g.path_string = variants[0].path_string;
  }

  /** Как rematerializeVectorPuzzle, но без блокировки UI (для RW / сброса / восстановления сессии). */
  async function rematerializeVectorPuzzleAsync(g) {
    if (!g || !g.generator_permutations || !g.generator_permutations.length) return;
    var center = flattenStateForClient(g.central_state);
    var start = flattenStateForClient(g.start_state);
    if (center.length !== start.length) return;
    var names = g.generator_names || [];
    var variants = await buildFourVariantsAsync(start, center, g.generator_permutations, names, {
      graphId: g.id || "",
    });
    g.variants = variants;
    g.steps = variants[0].steps;
    g.path_gen_ids = variants[0].path_gen_ids;
    g.path_string = variants[0].path_string;
  }

  function hammingToCenter(state, center) {
    var d = 0;
    for (var i = 0; i < state.length; i++) if (state[i] !== center[i]) d++;
    return d;
  }

  function bfsPathToCenter(start, center, generators, maxNodes) {
    var r = bfsPathToCenterDetailed(start, center, generators, maxNodes);
    return r ? r.path : null;
  }

  /** BFS от центра; возвращает { path, layer_sizes } для визуализации фронта по слоям. */
  function bfsPathToCenterDetailed(start, center, generators, maxNodes) {
    maxNodes = maxNodes || 200000;
    var centerKey = stateKey(center);
    var targetKey = stateKey(start);
    if (centerKey === targetKey) return { path: [], layer_sizes: [1] };

    var visited = Object.create(null);
    visited[centerKey] = true;
    var parent = Object.create(null);
    var frontier = [center];
    var layer_sizes = [1];
    var explored = 0;

    while (frontier.length && explored < maxNodes) {
      var next = [];
      for (var fi = 0; fi < frontier.length; fi++) {
        var cur = frontier[fi];
        explored++;
        var curKey = stateKey(cur);
        for (var gid = 0; gid < generators.length; gid++) {
          var nxt = applyPerm(cur, generators[gid]);
          var nk = stateKey(nxt);
          if (visited[nk]) continue;
          visited[nk] = true;
          parent[nk] = { prev: curKey, gen: gid };
          if (nk === targetKey) {
            var path = [];
            var k = targetKey;
            while (k !== centerKey) {
              path.push(parent[k].gen);
              k = parent[k].prev;
            }
            path.reverse();
            layer_sizes.push(next.length + 1);
            return { path: path, layer_sizes: layer_sizes };
          }
          next.push(nxt);
        }
      }
      layer_sizes.push(next.length);
      frontier = next;
    }
    return null;
  }

  /** Двусторонний BFS: путь от старта к центру. При встрече сначала записываем ребро в дерево, иначе parentC[nk] ещё нет. */
  function bidirectionalPathSimple(start, center, generators, maxNodes) {
    maxNodes = maxNodes || 120000;
    var ck = stateKey(center);
    var tk = stateKey(start);
    if (ck === tk) return [];
    // Follow predecessors from the goal; the stored ID still moves forward to the parent.
    var inverseGenerators = generators.map(window.CayleyPrepare.inversePerm);
    var parentC = Object.create(null);
    var parentS = Object.create(null);
    var qc = [center];
    var qs = [start];
    parentC[ck] = { prev: null, gen: -1 };
    parentS[tk] = { prev: null, gen: -1 };
    var seenC = Object.create(null);
    var seenS = Object.create(null);
    seenC[ck] = true;
    seenS[tk] = true;
    var ic = 0;
    var is = 0;
    var nodes = 0;

    function extractMeeting(nk) {
      var pathC = [];
      var kk = nk;
      while (kk !== ck) {
        var pc = parentC[kk];
        if (!pc) return null;
        pathC.push(pc.gen);
        kk = pc.prev;
      }
      var pathS = [];
      kk = nk;
      while (kk !== tk) {
        var ps = parentS[kk];
        if (!ps) return null;
        pathS.push(ps.gen);
        kk = ps.prev;
      }
      return pathS.reverse().concat(pathC);
    }

    while ((ic < qc.length || is < qs.length) && nodes < maxNodes) {
      if (ic < qc.length && (is >= qs.length || qc.length - ic <= qs.length - is)) {
        var cur = qc[ic++];
        var curK = stateKey(cur);
        for (var g = 0; g < generators.length; g++) {
          var nx = applyPerm(cur, inverseGenerators[g]);
          var nk = stateKey(nx);
          nodes++;
          if (seenS[nk]) {
            if (!seenC[nk]) {
              parentC[nk] = { prev: curK, gen: g };
              seenC[nk] = true;
              qc.push(nx);
            }
            var ans = extractMeeting(nk);
            if (ans) return ans;
          } else if (!seenC[nk]) {
            seenC[nk] = true;
            parentC[nk] = { prev: curK, gen: g };
            qc.push(nx);
          }
        }
      } else if (is < qs.length) {
        var cur2 = qs[is++];
        var curK2 = stateKey(cur2);
        for (var g2 = 0; g2 < generators.length; g2++) {
          var nx2 = applyPerm(cur2, generators[g2]);
          var nk2 = stateKey(nx2);
          nodes++;
          if (seenC[nk2]) {
            if (!seenS[nk2]) {
              parentS[nk2] = { prev: curK2, gen: g2 };
              seenS[nk2] = true;
              qs.push(nx2);
            }
            var ans2 = extractMeeting(nk2);
            if (ans2) return ans2;
          } else if (!seenS[nk2]) {
            seenS[nk2] = true;
            parentS[nk2] = { prev: curK2, gen: g2 };
            qs.push(nx2);
          }
        }
      } else break;
    }
    return null;
  }

  function beamSearchPath(start, center, generators, beamWidth, maxSteps, maxNodes) {
    beamWidth = beamWidth || 32;
    maxSteps = maxSteps || 400;
    maxNodes = maxNodes || 80000;
    if (stateKey(start) === stateKey(center)) return { path: [], beam_trace: [] };
    var beam = [{ state: start.slice(), path: [] }];
    var nodes = 0;
    var trace = [];
    for (var step = 0; step < maxSteps; step++) {
      var bestH = 1e9;
      var pool = [];
      for (var b = 0; b < beam.length; b++) {
        var cur = beam[b].state;
        var path = beam[b].path;
        if (stateKey(cur) === stateKey(center)) return { path: path, beam_trace: trace };
        for (var gid = 0; gid < generators.length; gid++) {
          nodes++;
          if (nodes > maxNodes) return { path: null, beam_trace: trace };
          var nxt = applyPerm(cur, generators[gid]);
          var h = hammingToCenter(nxt, center);
          if (h < bestH) bestH = h;
          pool.push({ state: nxt, path: path.concat([gid]), h: h });
        }
      }
      pool.sort(function (a, b) {
        return a.h - b.h;
      });
      for (var pi = 0; pi < pool.length; pi++) {
        if (stateKey(pool[pi].state) === stateKey(center)) {
          return { path: pool[pi].path, beam_trace: trace };
        }
      }
      var nextBeam = pool.slice(0, beamWidth);
      trace.push({
        step: step,
        score: bestH,
        neighbors: pool.length,
        kept: nextBeam.length,
      });
      beam = nextBeam;
      if (!beam.length) break;
    }
    return { path: null, beam_trace: trace };
  }

  /** Уступка event loop, чтобы не блокировать отрисовку UI. */
  function yieldToMain() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 0);
    });
  }

  /** Beam search с периодической уступкой главному потоку. */
  async function beamSearchPathAsync(
    start,
    center,
    generators,
    beamWidth,
    maxSteps,
    maxNodes,
    yieldNodes
  ) {
    yieldNodes = yieldNodes || 4000;
    beamWidth = beamWidth || 32;
    maxSteps = maxSteps || 400;
    maxNodes = maxNodes || 80000;
    if (stateKey(start) === stateKey(center)) return { path: [], beam_trace: [] };
    var beam = [{ state: start.slice(), path: [] }];
    var nodes = 0;
    var trace = [];
    var step;
    for (step = 0; step < maxSteps; step++) {
      await yieldToMain();
      var bestH = 1e9;
      var pool = [];
      var b;
      for (b = 0; b < beam.length; b++) {
        var cur = beam[b].state;
        var path = beam[b].path;
        if (stateKey(cur) === stateKey(center)) return { path: path, beam_trace: trace };
        var gid;
        for (gid = 0; gid < generators.length; gid++) {
          nodes++;
          if (nodes % yieldNodes === 0) await yieldToMain();
          if (nodes > maxNodes) return { path: null, beam_trace: trace };
          var nxt = applyPerm(cur, generators[gid]);
          var h = hammingToCenter(nxt, center);
          if (h < bestH) bestH = h;
          pool.push({ state: nxt, path: path.concat([gid]), h: h });
        }
      }
      pool.sort(function (a, b) {
        return a.h - b.h;
      });
      var pi;
      for (pi = 0; pi < pool.length; pi++) {
        if (stateKey(pool[pi].state) === stateKey(center)) {
          return { path: pool[pi].path, beam_trace: trace };
        }
      }
      var nextBeam = pool.slice(0, beamWidth);
      trace.push({
        step: step,
        score: bestH,
        neighbors: pool.length,
        kept: nextBeam.length,
      });
      beam = nextBeam;
      if (!beam.length) break;
    }
    return { path: null, beam_trace: trace };
  }

  async function greedyHammingPathAsync(start, center, generators, maxSteps, yieldEvery) {
    maxSteps = maxSteps || 600;
    yieldEvery = yieldEvery || 50;
    var cur = start.slice();
    var path = [];
    var s;
    for (s = 0; s < maxSteps; s++) {
      if (s > 0 && s % yieldEvery === 0) await yieldToMain();
      if (stateKey(cur) === stateKey(center)) return path;
      var bestG = -1;
      var bestH = 1e9;
      var gid;
      for (gid = 0; gid < generators.length; gid++) {
        var nxt = applyPerm(cur, generators[gid]);
        var h = hammingToCenter(nxt, center);
        if (h < bestH) {
          bestH = h;
          bestG = gid;
        }
      }
      if (bestG < 0) break;
      cur = applyPerm(cur, generators[bestG]);
      path.push(bestG);
      if (bestH === 0) return path;
    }
    return null;
  }

  async function bidirectionalPathSimpleAsync(start, center, generators, maxNodes, yieldNodes) {
    maxNodes = maxNodes || 120000;
    yieldNodes = yieldNodes || 8000;
    var ck = stateKey(center);
    var tk = stateKey(start);
    if (ck === tk) return [];
    // Follow predecessors from the goal; the stored ID still moves forward to the parent.
    var inverseGenerators = generators.map(window.CayleyPrepare.inversePerm);
    var parentC = Object.create(null);
    var parentS = Object.create(null);
    var qc = [center];
    var qs = [start];
    parentC[ck] = { prev: null, gen: -1 };
    parentS[tk] = { prev: null, gen: -1 };
    var seenC = Object.create(null);
    var seenS = Object.create(null);
    seenC[ck] = true;
    seenS[tk] = true;
    var ic = 0;
    var is = 0;
    var nodes = 0;

    function extractMeeting(nk) {
      var pathC = [];
      var kk = nk;
      while (kk !== ck) {
        var pc = parentC[kk];
        if (!pc) return null;
        pathC.push(pc.gen);
        kk = pc.prev;
      }
      var pathS = [];
      kk = nk;
      while (kk !== tk) {
        var ps = parentS[kk];
        if (!ps) return null;
        pathS.push(ps.gen);
        kk = ps.prev;
      }
      return pathS.reverse().concat(pathC);
    }

    while ((ic < qc.length || is < qs.length) && nodes < maxNodes) {
      if (nodes > 0 && nodes % yieldNodes === 0) await yieldToMain();
      if (ic < qc.length && (is >= qs.length || qc.length - ic <= qs.length - is)) {
        var cur = qc[ic++];
        var curK = stateKey(cur);
        var g;
        for (g = 0; g < generators.length; g++) {
          var nx = applyPerm(cur, inverseGenerators[g]);
          var nk = stateKey(nx);
          nodes++;
          if (seenS[nk]) {
            if (!seenC[nk]) {
              parentC[nk] = { prev: curK, gen: g };
              seenC[nk] = true;
              qc.push(nx);
            }
            var ans = extractMeeting(nk);
            if (ans) return ans;
          } else if (!seenC[nk]) {
            seenC[nk] = true;
            parentC[nk] = { prev: curK, gen: g };
            qc.push(nx);
          }
        }
      } else if (is < qs.length) {
        var cur2 = qs[is++];
        var curK2 = stateKey(cur2);
        var g2;
        for (g2 = 0; g2 < generators.length; g2++) {
          var nx2 = applyPerm(cur2, generators[g2]);
          var nk2 = stateKey(nx2);
          nodes++;
          if (seenC[nk2]) {
            if (!seenS[nk2]) {
              parentS[nk2] = { prev: curK2, gen: g2 };
              seenS[nk2] = true;
              qs.push(nx2);
            }
            var ans2 = extractMeeting(nk2);
            if (ans2) return ans2;
          } else if (!seenS[nk2]) {
            seenS[nk2] = true;
            parentS[nk2] = { prev: curK2, gen: g2 };
            qs.push(nx2);
          }
        }
      } else break;
    }
    return null;
  }

  function greedyHammingPath(start, center, generators, maxSteps) {
    maxSteps = maxSteps || 600;
    var cur = start.slice();
    var path = [];
    for (var s = 0; s < maxSteps; s++) {
      if (stateKey(cur) === stateKey(center)) return path;
      var bestG = -1;
      var bestH = 1e9;
      for (var gid = 0; gid < generators.length; gid++) {
        var nxt = applyPerm(cur, generators[gid]);
        var h = hammingToCenter(nxt, center);
        if (h < bestH) {
          bestH = h;
          bestG = gid;
        }
      }
      if (bestG < 0) break;
      cur = applyPerm(cur, generators[bestG]);
      path.push(bestG);
      if (bestH === 0) return path;
    }
    return null;
  }

  function pathToSteps(start, path, generators, names) {
    var steps = [{ state: start.slice(), edge: null }];
    var st = start.slice();
    for (var i = 0; i < path.length; i++) {
      var gid = path[i];
      st = applyPerm(st, generators[gid]);
      steps.push({ state: st.slice(), edge: names[gid] || "g" + gid });
    }
    return steps;
  }

  function generatorHints(names, graphName) {
    return names.map(function (nm) {
      if (nm.length >= 2 && (nm[0] === "R" || nm[0] === "r") && /^\d+$/.test(nm.slice(1))) {
        return "Переворот префикса 0…" + nm.slice(1);
      }
      if (nm === "L" || nm === "l") return "Поворот левого кольца.";
      if (nm === "R" || nm === "r") return "Поворот правого кольца.";
      if (nm === "-L" || nm === "-l") return "Обратный поворот левого кольца.";
      if (nm === "-R" || nm === "-r") return "Обратный поворот правого кольца.";
      return "Генератор «" + nm + "» (" + graphName + ").";
    });
  }

  /** Позиции слотов для p5: два круга, пересечения усредняются. */
  function layoutHungarianRings(left_size, left_index, right_size, right_index, full_size, w, h) {
    var right_ring = createRightRing(left_size, left_index, right_size, right_index, full_size);
    var cxL = w * 0.34;
    var cxR = w * 0.66;
    var cy = h * 0.52;
    var R = Math.min(w, h) * 0.3;
    var pos = [];
    var k;
    for (k = 0; k < left_size; k++) {
      var ang = -Math.PI / 2 + (k / left_size) * 2 * Math.PI;
      pos[k] = { x: cxL + R * Math.cos(ang), y: cy + R * Math.sin(ang), ring: "L" };
    }
    for (k = 0; k < right_ring.length; k++) {
      var idx = right_ring[k];
      var angR = -Math.PI / 2 + (k / right_ring.length) * 2 * Math.PI;
      var p = { x: cxR + R * Math.cos(angR), y: cy + R * Math.sin(angR), ring: "R" };
      if (!pos[idx]) pos[idx] = p;
      else {
        pos[idx].x = (pos[idx].x + p.x) / 2;
        pos[idx].y = (pos[idx].y + p.y) / 2;
      }
    }
    for (var i = 0; i < full_size; i++) {
      if (!pos[i]) {
        pos[i] = { x: w * 0.5, y: h * 0.5, ring: "?" };
      }
    }
    return { positions: pos, right_ring_order: right_ring, left_size: left_size };
  }

  /** Один вариант — beam search (Hamming) + greedy; опционально двусторонний обход для кубов. searchOpts: { graphId }. */
  function buildFourVariants(start, center, gens, names, searchOpts) {
    searchOpts = searchOpts || {};
    var gid = searchOpts.graphId || "";
    if (stateKey(start) === stateKey(center)) {
      return [
        {
          id: "beam",
          title: "Beam search (Hamming)",
          blurb: "Beam search toward the goal using Hamming distance.",
          path_gen_ids: [],
          path_string: "",
          steps: [{ state: start.slice(), edge: null }],
          stats: {
            method: "beam",
            path_length: 0,
            path_found: true,
          },
          beam_trace: [],
          error: null,
        },
      ];
    }

    var L = start.length;
    var bw;
    var ms;
    var mn;
    if (gid === "rubik_222") {
      bw = 420;
      ms = 32000;
      mn = 25000000;
    } else if (gid === "rubik_333") {
      bw = 240;
      ms = 18000;
      mn = 14000000;
    } else if (gid === "pyraminx") {
      bw = 200;
      ms = 14000;
      mn = 10000000;
    } else if (L >= 48) {
      bw = 160;
      ms = 5000;
      mn = 3500000;
    } else if (L >= 20) {
      bw = 96;
      ms = 2500;
      mn = 1200000;
    } else if (L >= 12) {
      bw = 128;
      ms = 4500;
      mn = 1800000;
    } else if (L >= 8) {
      bw = 80;
      ms = 2800;
      mn = 900000;
    } else {
      bw = 32;
      ms = 500;
      mn = 220000;
    }
    var beamR = beamSearchPath(start, center, gens, bw, ms, mn);
    var pathBeam = beamR && beamR.path ? beamR.path : null;
    var beamTr = beamR && beamR.beam_trace ? beamR.beam_trace : [];
    if (!pathBeam && L >= 8) {
      var greedySteps = L >= 48 ? 12000 : L >= 12 ? 10000 : 7000;
      var greedy = greedyHammingPath(start, center, gens, greedySteps);
      if (greedy && greedy.length) pathBeam = greedy;
    }
    if (!pathBeam && L <= 14) {
      var biMax = L <= 10 ? 3000000 : 1200000;
      var bi = bidirectionalPathSimple(start, center, gens, biMax);
      if (bi && bi.length) pathBeam = bi;
    }
    if (!pathBeam && gid === "rubik_222") {
      var bi222 = bidirectionalPathSimple(start, center, gens, 18000000);
      if (bi222 && bi222.length) pathBeam = bi222;
    }
    if (!pathBeam && gid === "rubik_333") {
      var bi333 = bidirectionalPathSimple(start, center, gens, 10000000);
      if (bi333 && bi333.length) pathBeam = bi333;
    }
    if (!pathBeam && gid === "pyraminx") {
      var biP = bidirectionalPathSimple(start, center, gens, 6000000);
      if (biP && biP.length) pathBeam = biP;
    }

    function variant(id, title, blurb, path, stats, beamTrace, err) {
      var p = path || [];
      var ok = p.length > 0 || stateKey(start) === stateKey(center);
      return {
        id: id,
        title: title,
        blurb: blurb,
        path_gen_ids: ok ? p : null,
        path_string: ok
          ? p.map(function (i) {
              return names[i];
            }).join(" · ")
          : null,
        steps: pathToSteps(start, p, gens, names),
        stats: stats || {},
        beam_trace: beamTrace || [],
        error:
          err ||
          (!ok && stateKey(start) !== stateKey(center)
            ? "The search did not find a solution."
            : null),
      };
    }

    return [
      variant(
        "beam",
        "Beam search (Hamming)",
        "Beam search toward the goal using Hamming distance.",
        pathBeam,
        {
          method: "beam",
          path_length: pathBeam ? pathBeam.length : 0,
          path_found: !!pathBeam,
        },
        beamTr,
        pathBeam || stateKey(start) === stateKey(center) ? null : "The search did not find a solution."
      ),
    ];
  }

  /** То же, что buildFourVariants, но с уступками главному потоку (для UI при Play). */
  async function buildFourVariantsAsync(start, center, gens, names, searchOpts) {
    searchOpts = searchOpts || {};
    var gid = searchOpts.graphId || "";
    if (stateKey(start) === stateKey(center)) {
      return [
        {
          id: "beam",
          title: "Beam search (Hamming)",
          blurb: "Beam search toward the goal using Hamming distance.",
          path_gen_ids: [],
          path_string: "",
          steps: [{ state: start.slice(), edge: null }],
          stats: {
            method: "beam",
            path_length: 0,
            path_found: true,
          },
          beam_trace: [],
          error: null,
        },
      ];
    }

    var L = start.length;
    var bw;
    var ms;
    var mn;
    if (gid === "rubik_222") {
      bw = 420;
      ms = 32000;
      mn = 25000000;
    } else if (gid === "rubik_333") {
      bw = 240;
      ms = 18000;
      mn = 14000000;
    } else if (gid === "pyraminx") {
      bw = 200;
      ms = 14000;
      mn = 10000000;
    } else if (L >= 48) {
      bw = 160;
      ms = 5000;
      mn = 3500000;
    } else if (L >= 20) {
      bw = 96;
      ms = 2500;
      mn = 1200000;
    } else if (L >= 12) {
      bw = 128;
      ms = 4500;
      mn = 1800000;
    } else if (L >= 8) {
      bw = 80;
      ms = 2800;
      mn = 900000;
    } else {
      bw = 32;
      ms = 500;
      mn = 220000;
    }
    var beamR = await beamSearchPathAsync(start, center, gens, bw, ms, mn, 4000);
    var pathBeam = beamR && beamR.path ? beamR.path : null;
    var beamTr = beamR && beamR.beam_trace ? beamR.beam_trace : [];
    if (!pathBeam && L >= 8) {
      var greedySteps = L >= 48 ? 12000 : L >= 12 ? 10000 : 7000;
      var greedy = await greedyHammingPathAsync(start, center, gens, greedySteps, 50);
      if (greedy && greedy.length) pathBeam = greedy;
    }
    if (!pathBeam && L <= 14) {
      var biMax = L <= 10 ? 3000000 : 1200000;
      var bi = await bidirectionalPathSimpleAsync(start, center, gens, biMax, 6000);
      if (bi && bi.length) pathBeam = bi;
    }
    if (!pathBeam && gid === "rubik_222") {
      var bi222 = await bidirectionalPathSimpleAsync(start, center, gens, 18000000, 8000);
      if (bi222 && bi222.length) pathBeam = bi222;
    }
    if (!pathBeam && gid === "rubik_333") {
      var bi333 = await bidirectionalPathSimpleAsync(start, center, gens, 10000000, 8000);
      if (bi333 && bi333.length) pathBeam = bi333;
    }
    if (!pathBeam && gid === "pyraminx") {
      var biP = await bidirectionalPathSimpleAsync(start, center, gens, 6000000, 6000);
      if (biP && biP.length) pathBeam = biP;
    }

    function variant(id, title, blurb, path, stats, beamTrace, err) {
      var p = path || [];
      var ok = p.length > 0 || stateKey(start) === stateKey(center);
      return {
        id: id,
        title: title,
        blurb: blurb,
        path_gen_ids: ok ? p : null,
        path_string: ok
          ? p.map(function (i) {
              return names[i];
            }).join(" · ")
          : null,
        steps: pathToSteps(start, p, gens, names),
        stats: stats || {},
        beam_trace: beamTrace || [],
        error:
          err ||
          (!ok && stateKey(start) !== stateKey(center)
            ? "The search did not find a solution."
            : null),
      };
    }

    return [
      variant(
        "beam",
        "Beam search (Hamming)",
        "Beam search toward the goal using Hamming distance.",
        pathBeam,
        {
          method: "beam",
          path_length: pathBeam ? pathBeam.length : 0,
          path_found: !!pathBeam,
        },
        beamTr,
        pathBeam || stateKey(start) === stateKey(center) ? null : "The search did not find a solution."
      ),
    ];
  }

  function materializeHungarianRings(g) {
    var n = g.ui && g.ui.n ? g.ui.n : 6;
    var seed = g.shuffle_seed || 0;
    var p = getSantaParametersFromN(n);
    var hg = hungarianRingsGenerators(p.left_size, p.left_index, p.right_size, p.right_index);
    var gens = hg.generators;
    var names = hg.names;
    var fs = gens[0].length;
    var center = range(0, fs);

    var walkSteps = g._rw_steps !== undefined ? g._rw_steps : 5 + (seed % 11);
    var start;
    if (
      g._saved_start_state &&
      Array.isArray(g._saved_start_state) &&
      g._saved_start_state.length === center.length
    ) {
      start = g._saved_start_state.slice();
    } else {
      start = randomWalkFromCenter(center, gens, seed + 17, walkSteps);
    }
    g._saved_start_state = undefined;

    var variants = buildFourVariants(start, center, gens, names);

    g.kind = "permutation";
    g.hr_layout = {
      left_size: p.left_size,
      left_index: p.left_index,
      right_size: p.right_size,
      right_index: p.right_index,
      full_size: fs,
    };
    g.generator_names = names;
    g.generator_permutations = gens.map(function (x) {
      return x.slice();
    });
    g.generator_hints = generatorHints(names, "hungarian_rings");
    g.central_state = center;
    g.start_state = start;
    g.prepare_line = 'prepare_graph("hungarian_rings", n=' + n + ")  —  JS";
    g.variants = variants;
    g.path_gen_ids = variants[0].path_gen_ids;
    g.path_string = variants[0].path_string;
    g.steps = variants[0].steps;
  }

  function materializePrepareBrowser(g) {
    if (!window.CayleyPrepare) return;

    var n = g.ui && g.ui.n ? g.ui.n : 5;
    var seed = g.shuffle_seed || 0;
    var kw = g.kwargs ? JSON.parse(JSON.stringify(g.kwargs)) : {};

    if (g.prepare_name === "rand_generators") kw.seed = seed;
    if (g.prepare_name === "conjugacy_class") kw.seed = seed;

    var kCycles =
      g.id === "increasing_k_cycles" || g.id === "consecutive_k_cycles";
    if (kCycles && g.ui && g.ui.k != null && !isNaN(Number(g.ui.k))) {
      kw.k = Number(g.ui.k);
    } else if ("k" in kw) {
      delete kw.k;
    }

    var built = CayleyPrepare.build(g.prepare_name, n, kw);
    var gens = built.generators;
    var names = built.names;
    var center = built.central;

    var walkSteps = g._rw_steps !== undefined ? g._rw_steps : 5 + (seed % 11);
    var start;
    if (
      g._saved_start_state &&
      Array.isArray(g._saved_start_state) &&
      g._saved_start_state.length === center.length
    ) {
      start = g._saved_start_state.slice();
    } else {
      start = randomWalkFromCenter(center, gens, seed + 17, walkSteps);
    }

    g._saved_start_state = undefined;

    var variants = buildFourVariants(start, center, gens, names);

    g.kind = "permutation";
    g.hr_layout = null;
    g.generator_names = names;
    g.generator_permutations = gens.map(function (x) {
      return x.slice();
    });
    g.generator_hints = generatorHints(names, g.prepare_name || g.id);
    g.central_state = center;
    g.start_state = start;

    var pl = 'prepare_graph("' + (g.prepare_name || "") + '"';
    if (n != null && !isNaN(Number(n)) && Number(n) > 0) {
      pl += ", n=" + n;
    }
    if (kCycles && kw.k != null) {
      pl += ", k=" + kw.k;
    }
    pl += ")";
    g.prepare_line = pl;

    g.variants = variants;
    g.path_gen_ids = variants[0].path_gen_ids;
    g.path_string = variants[0].path_string;
    g.steps = variants[0].steps;
  }

  function materialize(g) {
    if (!g || !g.client_engine) return;
    if (g.prepare_name === "hungarian_rings" || g.client_engine === "hungarian_rings") {
      materializeHungarianRings(g);
      return;
    }
    if (g.client_engine === "browser") {
      materializePrepareBrowser(g);
    }
  }

  return {
    applyPerm: applyPerm,
    materialize: materialize,
    layoutHungarianRings: layoutHungarianRings,
    getSantaParametersFromN: getSantaParametersFromN,
    bfsPathToCenterDetailed: bfsPathToCenterDetailed,
    buildFourVariants: buildFourVariants,
    buildFourVariantsAsync: buildFourVariantsAsync,
    randomWalkTrace: randomWalkTrace,
    flattenStateForClient: flattenStateForClient,
    rematerializeVectorPuzzle: rematerializeVectorPuzzle,
    rematerializeVectorPuzzleAsync: rematerializeVectorPuzzleAsync,
  };
})();
