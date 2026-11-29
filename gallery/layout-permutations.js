/* Coordinates use the existing state IDs. The overview supplies every edge. */
window.GalleryPermutationLayouts = (() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const compareStates = (a, b) => {
    for (let i = 0; i < a.state.length; i++) {
      if (a.state[i] !== b.state[i]) return a.state[i] - b.state[i];
    }
    return 0;
  };
  const polar = (angle, radius = 1) => [Math.cos(angle) * radius, Math.sin(angle) * radius];
  const add = ([x, y], [dx, dy]) => [x + dx, y + dy];

  function result(caption, draw) {
    const net = [], solid = [];
    draw((id, point, spatial) => {
      net[id] = point;
      solid[id] = spatial;
    });
    return {net, solid, caption};
  }

  function groupStates(nodes, keyOf, ordered = true) {
    const groups = new Map();
    for (const node of nodes) {
      const key = keyOf(node);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(node);
    }
    if (ordered) for (const group of groups.values()) group.sort(compareStates);
    return groups;
  }

  function disk(index, count, size) {
    if (count === 1) return [0, 0];
    if (count <= 8) return polar(TAU * index / count - Math.PI / 2, size);
    return polar(GOLDEN_ANGLE * index, size * Math.sqrt((index + .5) / count));
  }

  function grid(index, columns, count) {
    const row = Math.floor(index / columns);
    const columnsHere = Math.min(columns, count - row * columns);
    return [index % columns - (columnsHere - 1) / 2, row - (Math.ceil(count / columns) - 1) / 2];
  }

  function lattice(index, count) {
    const side = Math.ceil(Math.cbrt(count));
    const level = Math.floor(index / (side * side));
    const [x, y] = grid(index % (side * side), side, Math.min(side * side, count - level * side * side));
    return [x, y, level - (Math.ceil(count / (side * side)) - 1) / 2];
  }

  function inverse(state) {
    const positions = [];
    state.forEach((value, slot) => { positions[value] = slot; });
    return positions;
  }

  function cosineAxes(n, harmonics = [1, 2, 3].slice(0, n - 1)) {
    return harmonics.map(h =>
      Array.from({length: n}, (_, i) => Math.cos(Math.PI * (i + .5) * h / n)));
  }

  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);

  function breakCoincidences(points) {
    const dimension = points[0].length;
    const extent = Math.max(1, ...points.map(point => Math.hypot(...point)));
    const groups = new Map();
    points.forEach((point, id) => {
      const key = point.map(value => Math.round(value * 1e7)).join(",");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(id);
    });
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      ids.forEach((id, i) => {
        const offset = disk(i, ids.length, extent * .045);
        const point = points[id];
        points[id] = dimension === 2 ? add(point, offset) : [...add(point, offset), point[2]];
      });
    }
  }

  function projected(model, caption, coordinates, balance = false) {
    const layout = result(caption, put => {
      for (const {id, state} of model.nodes) {
        const [x, y = 0, z = 0] = coordinates(state);
        put(id, [x + .29 * z, y - .17 * z], [x, y, z]);
      }
    });
    if (balance) {
      const spread = [0, 1].map(axis => {
        const values = layout.net.map(point => point[axis]);
        return Math.max(...values) - Math.min(...values);
      });
      const extent = Math.max(...spread);
      const scales = spread.map(span => span > 1e-7 ? Math.min(2.4, extent / span) : 1);
      layout.net = layout.net.map(([x, y]) => [x * scales[0], y * scales[1]]);
    }
    breakCoincidences(layout.net);
    breakCoincidences(layout.solid);
    return layout;
  }

  function permutohedron(model) {
    const n = model.nodes[0].state.length;
    if (n > 4) {
      // Higher slot frequencies spread nearby states in large sparse balls.
      const harmonics = n >= 8 ? [2, Math.ceil(n / 2), n - 1] : undefined;
      const basis = cosineAxes(n, harmonics);
      return projected(model, "Projection of the permutohedron, with positions indexed by token.", state => {
        const slots = inverse(state);
        return basis.map(axis => dot(slots, axis));
      }, n >= 8);
    }
    return result(n === 4 ? "The 2D projection uses a hexagonal face of the four-token permutohedron." :
      "A token’s slot gives its permutohedron coordinate.", put => {
      for (const {id, state} of model.nodes) {
        const [a, b, c, d] = inverse(state);
        const x = (a - b) / Math.SQRT2;
        const y = n < 3 ? 0 : (a + b - 2 * c) / Math.sqrt(6);
        const z = n < 4 ? 0 : (a + b + c - 3 * d) / Math.sqrt(12);
        const factor = .62 / (.62 + a);
        const net = n < 4 ? [x, y] : [(b - c) * factor / Math.SQRT2, (b + c - 2 * d) * factor / Math.sqrt(6)];
        put(id, net, [x, y, z]);
      }
    });
  }

  function pancake(model) {
    const n = model.nodes[0].state.length;
    const groups = groupStates(model.nodes, ({state}) => state[n - 1]);
    return result("Clusters share a bottom pancake. Only a full flip can change it.", put => {
      for (const [bottom, members] of groups) {
        const anchor = polar(TAU * bottom / n - Math.PI / 2);
        members.forEach(({id, state}, i) => {
          const offset = disk(i, members.length, .76 * Math.sin(Math.PI / n));
          const [x, y] = add(anchor, offset);
          const next = n === 2 ? 0 : (state[n - 2] - (n - 1) / 2) / (n - 1);
          put(id, [x, y], [x, y, (bottom / (n - 1) - .5) * .85 + next * .55]);
        });
      }
    });
  }

  function orbitOf(state, slots) {
    const phase = slots.reduce((best, slot, index) => state[slot] < state[slots[best]] ? index : best, 0);
    const canonical = state.slice();
    slots.forEach((slot, index) => {
      canonical[slot] = state[slots[(index + phase) % slots.length]];
    });
    // Slot values are digits in base n. Even n=10 stays within exact integer range.
    const key = canonical.reduce((value, slot) => value * state.length + slot, 0);
    return {phase, key};
  }

  function generatorCycle(generator, first) {
    const slots = [first];
    if (!generator) return slots;
    for (let slot = generator[first]; slot !== first; slot = generator[slot]) slots.push(slot);
    return slots;
  }

  function orbits(graph, model, first, generator, caption) {
    const slots = generatorCycle(graph.generator_permutations[generator], first);
    const orbits = model.nodes.map(({state}) => orbitOf(state, slots));
    const groups = [...groupStates(model.nodes, ({id}) => orbits[id].key, false).entries()]
      .sort(([a], [b]) => a - b).map(([, group]) => group);
    const columns = Math.ceil(Math.sqrt(groups.length * 1.2));
    return result(caption, put => {
      groups.forEach((members, index) => {
        const center = grid(index, columns, groups.length);
        const [sx, sy, sz] = lattice(index, groups.length);
        members.forEach(({id}) => {
          const [dx, dy] = slots.length === 1 ? [0, 0] : polar(TAU * orbits[id].phase / slots.length - Math.PI / 2, .39);
          put(id, add(center, [dx, dy]), [sx + dx, sy + dy, sz]);
        });
      });
    });
  }

  function inversionCount(state) {
    let total = 0;
    for (let i = 1; i < state.length; i++) {
      for (let j = 0; j < i; j++) total += Number(state[j] > state[i]);
    }
    return total;
  }

  function breakpoints(state, absolute, circular = false) {
    if (circular) {
      return state.reduce((count, value, slot) =>
        count + Number((value + 1) % state.length !== state[(slot + 1) % state.length]), 0);
    }
    let count = 0;
    let previous = -1;
    for (const value of [...state, state.length]) {
      const gap = value - previous;
      count += Number((absolute ? Math.abs(gap) : gap) !== 1);
      previous = value;
    }
    return count;
  }

  function bands(model, bucket, caption, evenlySpaced = false) {
    const groups = [...groupStates(model.nodes, ({state}) => bucket(state))].sort(([a], [b]) => a - b);
    const rows = Math.max(...groups.map(([, group]) => Math.ceil(group.length / Math.ceil(Math.sqrt(group.length * .38)))));
    const extent = Math.max(groups.length, ...groups.map(([key]) => evenlySpaced ? 0 : key - groups[0][0]));
    const rowStep = Math.min(.82, (extent + 1) / rows);
    return result(caption, put => {
      groups.forEach(([key, group], index) => {
        const x = evenlySpaced ? index : key;
        const columns = Math.ceil(Math.sqrt(group.length * .38));
        const side = Math.ceil(Math.sqrt(group.length));
        const fullWidth = Math.max(1, groups.length);
        group.forEach(({id}, i) => {
          const [column, row] = grid(i, columns, group.length);
          const [sy, sz] = grid(i, side, group.length);
          const step = fullWidth / side;
          put(id, [x + .74 * column / columns, row * rowStep], [x, sy * step, sz * step]);
        });
      });
    });
  }

  function cycleType(state) {
    const seen = new Set();
    const lengths = [];
    for (let i = 0; i < state.length; i++) {
      if (seen.has(i)) continue;
      let length = 0;
      for (let slot = i; !seen.has(slot); slot = state[slot]) {
        seen.add(slot);
        length++;
      }
      lengths.push(length);
    }
    return lengths.sort((a, b) => b - a);
  }

  function cycles(model) {
    const groups = [...groupStates(model.nodes, ({state}) => cycleType(state).join(",")).entries()]
      .sort(([a], [b]) => a.localeCompare(b));
    return result("Clusters share cycle lengths. In 3D, depth shows the number of cycles.", put => {
      groups.forEach(([type, members], index) => {
        const center = groups.length === 1 ? [0, 0] : groups.length <= 8 ?
          polar(TAU * index / groups.length - Math.PI / 2) : grid(index, Math.ceil(Math.sqrt(groups.length)), groups.length);
        const radius = groups.length === 1 ? 1 : groups.length <= 8 ? .7 * Math.sin(Math.PI / groups.length) : .39;
        const height = type.split(",").length / model.nodes[0].state.length - .5;
        members.forEach(({id}, i) => {
          const [x, y] = add(center, disk(i, members.length, radius));
          put(id, [x, y], [x, y, height * (groups.length > 8 ? 2 : 1.2)]);
        });
      });
    });
  }

  function conjugacyClass(model) {
    const tetrahedron = model.complete && model.nodes.length === 4 && model.nodes.every(({state}) =>
      state.length === 4 && (state.every((value, slot) => value === slot) || cycleType(state).join(",") === "2,2"));
    if (!tetrahedron) return cycles(model);
    return result("The identity and the three double transpositions form a tetrahedron.", put => {
      [...model.nodes].sort(compareStates).forEach(({id}, i) => {
        const [x, y] = i === 0 ? [0, 0] : polar(TAU * (i - 1) / 3 - Math.PI / 2);
        put(id, [x, y], [x, y, i === 0 ? Math.sqrt(2) : 0]);
      });
    });
  }

  function randomGenerators(graph, model) {
    const n = model.nodes[0].state.length;
    const basis = [];
    const samples = graph.generator_permutations.slice(0, 3);
    for (const candidate of [...samples, ...cosineAxes(n)]) {
      const mean = candidate.reduce((sum, value) => sum + value) / n;
      const centered = candidate.map(value => value - mean);
      for (const axis of basis) {
        const weight = dot(centered, axis);
        axis.forEach((value, slot) => { centered[slot] -= value * weight; });
      }
      const norm = Math.hypot(...centered);
      if (norm > 1e-8) basis.push(centered.map(value => value / norm));
      if (basis.length === 3) break;
    }
    return projected(model, "Axes compare token positions with the sampled generators.",
      state => basis.map(axis => dot(state, axis)));
  }

  function hungarianRings(graph, model) {
    const {left_size, left_index, right_size, right_index, full_size} = graph.hr_layout;
    const {positions, rings} = window.CayleyClient.layoutHungarianRings(left_size, left_index, right_size, right_index, full_size, 4, 4);
    const first = rings.L.slots.find(slot => !rings.R.slots.includes(slot));
    const second = rings.R.slots.find(slot => !rings.L.slots.includes(slot));
    const coords = positions.map(({x, y}) => [x - 2, y - 2]);
    // Uneven ring slots need different amounts of space for their subclusters.
    const spacing = coords.map(([x, y]) => Math.min(...coords.map(([u, v]) =>
      Math.hypot(x - u, y - v)).filter(distance => distance > 1e-6)));
    const trackRadius = Math.max(...coords.map(point => Math.hypot(...point)));
    const groups = groupStates(model.nodes, ({state}) => state.indexOf(first) + full_size * state.indexOf(second));
    return result("One token fixes the ring slot. Offsets show a second token’s position.", put => {
      for (const [key, members] of groups) {
        const a = key % full_size, b = Math.floor(key / full_size);
        const [x, y] = coords[a], [u, v] = coords[b];
        const secondaryScale = .56 * spacing[a] / trackRadius;
        const spread = .49 * spacing[b] * secondaryScale;
        members.forEach(({id}, i) => {
          const [dx, dy] = disk(i, members.length, spread);
          put(id, [x + secondaryScale * u + dx, y + secondaryScale * v + dy],
            [x + u * secondaryScale * .6 + dx, y + v * secondaryScale * .6 + dy, u * .34 + v * .28]);
        });
      }
    });
  }

  function place(graph, model) {
    if (!model.nodes.length) return null;
    const lastGenerator = graph.generator_permutations.length - 1;
    const n = model.nodes[0].state.length;
    switch (graph.id) {
      case "coxeter": return permutohedron(model);
      case "pancake": return pancake(model);
      case "hungarian_rings": return hungarianRings(graph, model);
      case "all_transpositions":
        return bands(model, state => inversionCount(state) % 2,
          "Even and odd permutations occupy opposite sides. Every swap crosses.", true);
      case "full_reversals":
        return bands(model, state => breakpoints(state, true),
          "Bands count broken neighbors. Reversals keep undirected neighbors inside the interval.");
      case "block_interchange":
        return bands(model, state => breakpoints(state, false),
          "Bands count breaks in increasing runs. Block swaps preserve internal runs.");
      case "transposons":
        return bands(model, state => breakpoints(state, false, true),
          "Bands count broken successor pairs, including the last-to-first join.");
      case "conjugacy_class": return conjugacyClass(model);
      case "rand_generators": return randomGenerators(graph, model);
      case "all_cycles": return cycles(model);
      case "larx": return orbits(graph, model, 1, 1, "Each ring rotates the tail while keeping the first slot fixed.");
      case "prefix_cycles": return orbits(graph, model, 0, lastGenerator, "The full-prefix cycle runs around each ring. Shorter cycles connect rings.");
      case "down_cycles": return orbits(graph, model, 0, n - 2, "Cycling the whole interval runs around each ring. Shorter intervals connect rings.");
      case "01i": return orbits(graph, model, 0, 0, "Triangles follow the cycle on slots 0, 1 and 2. The other triples link triangles.");
      case "increasing_k_cycles":
      case "consecutive_k_cycles":
        return orbits(graph, model, 0, 0, "Rings repeat the cycle on the first block. Other cycles can link rings.");
      case "top_spin": return orbits(graph, model, 0, 0, "Turns move around each ring. Reversing the spinner block can link rings.");
      case "lrx":
      case "lx": return orbits(graph, model, 0, 0, "Rotations move around a ring. The swap can link different rings.");
      default: return null;
    }
  }

  return {place};
})();
