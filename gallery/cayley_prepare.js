/**
 * prepare_graph(name, n, kwargs) в браузере — генераторы как в cayleypy.graphs_lib.
 * Семантика cayleypy: new[i] = old[perm[i]].
 */
window.CayleyPrepare = (function () {
  "use strict";

  function range(a, b) {
    var o = [];
    for (var i = a; i < b; i++) o.push(i);
    return o;
  }

  function rangeDown(j, iStop) {
    var o = [];
    for (var t = j; t > iStop; t--) o.push(t);
    return o;
  }

  function inversePerm(p) {
    var n = p.length;
    var inv = new Array(n);
    for (var i = 0; i < n; i++) inv[p[i]] = i;
    return inv;
  }

  function transposition(n, i1, i2) {
    var perm = range(0, n);
    perm[i1] = i2;
    perm[i2] = i1;
    return perm;
  }

  function rapaportM2(n) {
    function matching(first) {
      var perm = range(0, n);
      for (var i = first; i + 1 < n; i += 2) {
        perm[i] = i + 1;
        perm[i + 1] = i;
      }
      return perm;
    }
    return {
      generators: [transposition(n, 0, 1), matching(0), matching(1)],
      names: ["(0,1)", "EvenDisjTrans", "OddDisjTrans"],
      central: range(0, n)
    };
  }

  function permutationFromCycles(n, cycles) {
    var perm = range(0, n);
    for (var c = 0; c < cycles.length; c++) {
      var cy = cycles[c];
      for (var i = 0; i < cy.length; i++) {
        if (perm[cy[i]] !== cy[i]) throw new Error("cycles intersect");
        perm[cy[i]] = cy[(i + 1) % cy.length];
      }
    }
    return perm;
  }

  function combinations(arr, k) {
    var out = [];
    function rec(start, acc) {
      if (acc.length === k) {
        out.push(acc.slice());
        return;
      }
      for (var i = start; i <= arr.length - (k - acc.length); i++) {
        acc.push(arr[i]);
        rec(i + 1, acc);
        acc.pop();
      }
    }
    rec(0, []);
    return out;
  }

  function permutationsOf(arr) {
    if (arr.length <= 1) return [arr.slice()];
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var rest = arr.slice(0, i).concat(arr.slice(i + 1));
      var sub = permutationsOf(rest);
      for (var j = 0; j < sub.length; j++) {
        out.push([arr[i]].concat(sub[j]));
      }
    }
    return out;
  }

  function pancake(n) {
    var generators = [];
    var names = [];
    for (var prefixLen = 2; prefixLen <= n; prefixLen++) {
      var perm = [];
      for (var a = prefixLen - 1; a >= 0; a--) perm.push(a);
      for (var b = prefixLen; b < n; b++) perm.push(b);
      generators.push(perm);
      names.push("R" + (prefixLen - 1));
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function lrx(n, k) {
    k = k === undefined ? 1 : k;
    return {
      generators: [range(1, n).concat([0]), [n - 1].concat(range(0, n - 1)), transposition(n, 0, k)],
      names: ["L", "R", "X"],
      central: range(0, n),
    };
  }

  function topSpin(n, k) {
    k = Math.min(k === undefined ? 4 : k, n);
    var revK = [];
    for (var a = k - 1; a >= 0; a--) revK.push(a);
    return {
      generators: [range(1, n).concat([0]), [n - 1].concat(range(0, n - 1)), revK.concat(range(k, n))],
      names: ["L", "R", "Rk"],
      central: range(0, n),
    };
  }

  function allTranspositions(n) {
    var generators = [];
    var names = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        generators.push(transposition(n, i, j));
        names.push("(" + i + "," + j + ")");
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function coxeterGens(n) {
    var generators = [];
    var names = [];
    for (var k = 0; k < n - 1; k++) {
      generators.push(transposition(n, k, k + 1));
      names.push("(" + k + "," + (k + 1) + ")");
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function fullReversals(n) {
    var generators = [];
    var names = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var mid = [];
        for (var t = j; t >= i; t--) mid.push(t);
        var perm = range(0, i).concat(mid).concat(range(j + 1, n));
        generators.push(perm);
        names.push("R[" + i + ".." + j + "]");
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function blockInterchange(n) {
    var generators = [];
    var names = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        for (var k = j; k < n; k++) {
          for (var l = k + 1; l <= n; l++) {
            var perm = range(0, i)
              .concat(range(k, l))
              .concat(range(j, k))
              .concat(range(i, j))
              .concat(range(l, n));
            generators.push(perm);
            names.push("I[" + i + ".." + (j - 1) + "," + k + ".." + (l - 1) + "]");
          }
        }
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function transposons(n) {
    var generators = [];
    var names = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        for (var k = j; k < n; k++) {
          var perm = range(0, i)
            .concat(range(j, k + 1))
            .concat(range(i, j))
            .concat(range(k + 1, n));
          generators.push(perm);
          names.push("T[" + i + ".." + (j - 1) + "," + k + "]");
        }
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function lx(n) {
    return {
      generators: [range(1, n).concat([0]), transposition(n, 0, 1)],
      names: ["L", "X"],
      central: range(0, n),
    };
  }

  function larx(n) {
    var perm1 = [1, 0].concat(range(2, n));
    var perm2 = [0].concat(range(2, n)).concat([1]);
    return {
      generators: [perm1, perm2],
      names: ["g0", "g1"],
      central: range(0, n),
    };
  }

  function allCycles(n) {
    var generators = [];
    var names = [];
    for (var k = 2; k <= n; k++) {
      var subs = combinations(range(0, n), k);
      for (var s = 0; s < subs.length; s++) {
        var subset = subs[s];
        var minElem = Math.min.apply(null, subset);
        var rest = subset.filter(function (x) {
          return x !== minElem;
        });
        var perms = permutationsOf(rest);
        for (var pi = 0; pi < perms.length; pi++) {
          var order = perms[pi];
          var cycle = range(0, n);
          var current = minElem;
          for (var t = 0; t < order.length; t++) {
            cycle[current] = order[t];
            current = order[t];
          }
          cycle[current] = minElem;
          generators.push(cycle);
          names.push("cycle_" + generators.length);
        }
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function threeCycles01i(n, addInverses) {
    addInverses = addInverses !== false;
    var generators = [];
    var names = [];
    for (var i = 2; i < n; i++) {
      var perm = permutationFromCycles(n, [[0, 1, i]]);
      generators.push(perm);
      names.push("(0 1 " + i + ")");
      if (addInverses) {
        generators.push(inversePerm(perm));
        names.push("(1 0 " + i + ")");
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function increasingKCycles(n, k) {
    var generators = [];
    var names = [];
    var subs = combinations(range(0, n), k);
    for (var s = 0; s < subs.length; s++) {
      var combo = subs[s];
      generators.push(permutationFromCycles(n, [combo]));
      names.push("(" + combo.join(",") + ")");
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function consecutiveKCycles(n, k) {
    var generators = [];
    var names = [];
    for (var i = 0; i <= n - k; i++) {
      var cyc = range(i, i + k);
      generators.push(permutationFromCycles(n, [cyc]));
      names.push("(" + cyc.join(",") + ")");
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function downCycles(n) {
    var generators = [];
    var names = [];
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var cyc = range(i, j + 1);
        generators.push(permutationFromCycles(n, [cyc]));
        names.push("(" + cyc.join(",") + ")");
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function prefixCycles(n) {
    var generators = [];
    var names = [];
    for (var j = 2; j <= n; j++) {
      var cyc = range(0, j);
      generators.push(permutationFromCycles(n, [cyc]));
      names.push("(" + cyc.join(",") + ")");
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function mulberry32(a) {
    return function () {
      var t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleInPlace(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = (rng() * (i + 1)) | 0;
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  function randGenerators(n, k, seed) {
    var rng = mulberry32((seed || 0) >>> 0);
    // There are only two distinct permutations on two positions.
    for (var size = 2, count = 1; size <= n && count < k; size++) count *= size;
    k = Math.min(k, count);
    var generators = [];
    var names = [];
    var seen = {};
    var perm = range(0, n);
    while (generators.length < k) {
      for (var i = 0; i < n; i++) perm[i] = i;
      shuffleInPlace(perm, rng);
      var key = perm.join(",");
      if (seen[key]) continue;
      seen[key] = true;
      generators.push(perm.slice());
      names.push("(" + perm.join(",") + ")");
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function permutationsWithCycleLengths(n, lengths) {
    if (lengths.reduce(function (sum, length) { return sum + length; }, 0) > n) return [];
    var sizes = lengths.filter(function (length) { return length > 1; }).sort(function (a, b) { return b - a; });
    var matches = [];
    function addCycle(slots, cycles) {
      var depth = cycles.length;
      if (depth === sizes.length) {
        matches.push(permutationFromCycles(n, cycles));
        return;
      }
      var size = sizes[depth];
      // Anchor each cycle at its smallest slot and order equal-length cycles.
      var previous = sizes[depth - 1] === size ? cycles[depth - 1][0] : -1;
      for (var positions of combinations(slots, size)) {
        if (positions[0] <= previous) continue;
        var remaining = slots.filter(function (slot) { return !positions.includes(slot); });
        for (var tail of permutationsOf(positions.slice(1))) {
          addCycle(remaining, cycles.concat([[positions[0]].concat(tail)]));
        }
      }
    }
    addCycle(range(0, n), []);
    return matches;
  }

  function conjugacyClasses(n, classesSpec, seed) {
    var generators = [];
    var names = [];
    var seed0 = seed || 0;
    for (var ci = 0; ci < classesSpec.length; ci++) {
      var entry = classesSpec[ci];
      var nSamples = entry[1];
      var matches = permutationsWithCycleLengths(n, entry[0]);
      if (nSamples === null || nSamples === undefined) {
        for (var m = 0; m < matches.length; m++) {
          generators.push(matches[m].slice());
          names.push("cc_" + ci + "_" + (m + 1));
        }
      } else {
        var rng = mulberry32(seed0 + ci * 9973);
        var used = {};
        var taken = 0;
        var guard2 = 0;
        while (taken < Math.min(nSamples, matches.length) && guard2 < matches.length * 50) {
          guard2++;
          var idx = (rng() * matches.length) | 0;
          var key = matches[idx].join(",");
          if (used[key]) continue;
          used[key] = true;
          generators.push(matches[idx].slice());
          names.push("cc_" + ci + "_" + (taken + 1));
          taken++;
        }
      }
    }
    return { generators: generators, names: names, central: range(0, n) };
  }

  function parseKwargs(kwargs) {
    if (!kwargs || typeof kwargs !== "object") return {};
    var out = {};
    for (var k in kwargs) {
      if (Object.prototype.hasOwnProperty.call(kwargs, k)) out[k] = kwargs[k];
    }
    if (out.classes && Array.isArray(out.classes)) {
      out.classes = out.classes.map(function (row) {
        return [row[0], row[1]];
      });
    }
    return out;
  }

  function intK(v, d) {
    var x = parseInt(v, 10);
    return isNaN(x) ? d : x;
  }

  function build(name, n, kwargs) {
    kwargs = parseKwargs(kwargs);
    if (name === "pancake") return pancake(n);
    if (name === "lrx") return lrx(n, 1);
    if (name.indexOf("lrx-") === 0) return lrx(parseInt(name.slice(4), 10), 1);
    if (name.indexOf("lx-") === 0) return lrx(parseInt(name.slice(3), 10), 1);
    if (name === "top_spin") return topSpin(n, kwargs.k !== undefined ? kwargs.k : 4);
    if (name === "all_transpositions") return allTranspositions(n);
    if (name === "coxeter") return coxeterGens(n);
    if (name === "rapaport_m2") return rapaportM2(n);
    if (name === "full_reversals") return fullReversals(n);
    if (name === "block_interchange") return blockInterchange(n);
    if (name === "transposons") return transposons(n);
    if (name === "lx") return lx(n);
    if (name === "all_cycles") return allCycles(n);
    if (name === "larx") return larx(n);
    if (name === "01i") return threeCycles01i(n, true);
    if (name === "increasing_k_cycles") return increasingKCycles(n, intK(kwargs.k, 2));
    if (name === "conjugacy_class")
      return conjugacyClasses(n, kwargs.classes || [[[2, 2], null]], kwargs.seed || 0);
    if (name === "consecutive_k_cycles") return consecutiveKCycles(n, intK(kwargs.k, 2));
    if (name === "down_cycles") return downCycles(n);
    if (name === "prefix_cycles") return prefixCycles(n);
    if (name === "rand_generators") return randGenerators(n, intK(kwargs.k, 3), kwargs.seed || 0);
    throw new Error("CayleyPrepare.build: unsupported name=" + name);
  }

  return {
    build: build,
    transposition: transposition,
    permutationFromCycles: permutationFromCycles,
    inversePerm: inversePerm,
  };
})();
