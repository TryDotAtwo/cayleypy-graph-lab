/* Group the existing state vertices by their alternating matching cycles. */
window.GalleryRapaportLayout = (() => {
  "use strict";

  function matchingFrames(even, odd) {
    const size = even.length;
    const frames = [];
    const byFirstSlot = Array.from({length: size}, () => []);
    let frame = even.map((_, slot) => slot);
    // The product of the two matchings is an n-cycle. Alternating the
    // individual moves walks the corresponding dihedral cycle of length 2n.
    for (let phase = 0; phase < 2 * size; phase++) {
      frames.push(frame);
      byFirstSlot[frame[0]].push(phase);
      frame = (phase % 2 ? odd : even).map(slot => frame[slot]);
    }
    return {frames, byFirstSlot};
  }

  function orbit(state, {frames, byFirstSlot}) {
    let minimum = 0;
    for (let slot = 1; slot < state.length; slot++) {
      if (state[slot] < state[minimum]) minimum = slot;
    }
    // Of the two frames bringing the smallest token to slot 0, choose
    // the one with the lexicographically smaller resulting permutation.
    let [phase, other] = byFirstSlot[minimum];
    for (let slot = 1; slot < state.length; slot++) {
      const a = state[frames[phase][slot]], b = state[frames[other][slot]];
      if (a === b) continue;
      if (b < a) phase = other;
      break;
    }
    const key = frames[phase].map(slot => state[slot]).join(",");
    // We found the frame from state to the representative. Its inverse
    // takes the representative back to state. The odd phases are reflections.
    const inverse = phase % 2 ? phase : (frames.length - phase) % frames.length;
    return {key, phase: inverse};
  }

  function rowPosition(index, columns, count) {
    const row = Math.floor(index / columns);
    const width = Math.min(columns, count - row * columns);
    const column = index % columns;
    const across = (row % 2 ? width - 1 - column : column) - (width - 1) / 2;
    return [across, row - (Math.ceil(count / columns) - 1) / 2];
  }

  function edgeColor(source, target, dark) {
    // Odd leaves slot 0 fixed. Of the two moves that change it, only Even also changes slot 2.
    if (source[0] === target[0]) return dark ? "#ad93dc" : "#6b51a0";
    if (source[2] !== target[2]) return dark ? "#e58a6e" : "#ad462e";
    return null;
  }

  function place(graph, {nodes}) {
    const [, even, odd] = graph.generator_permutations;
    const matching = matchingFrames(even, odd);
    const groups = new Map();
    for (const {id, state} of nodes) {
      const {key, phase} = orbit(state, matching);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({id, phase});
    }

    const net = [], solid = [];
    const columns = Math.ceil(Math.sqrt(groups.size));
    const side = Math.ceil(Math.cbrt(groups.size));
    const deckCapacity = side * side;
    let groupIndex = 0;
    for (const group of groups.values()) {
      const [x, y] = rowPosition(groupIndex, columns, groups.size);
      const deck = Math.floor(groupIndex / deckCapacity);
      const deckSize = Math.min(deckCapacity, groups.size - deck * deckCapacity);
      const [sx, sy] = rowPosition(groupIndex % deckCapacity, side, deckSize);
      const z = (deck - (Math.ceil(groups.size / deckCapacity) - 1) / 2) * 1.1;
      const offset = deck % 2 ? .2 : 0;
      // The first state discovered on this cycle starts at the top.
      const startPhase = group[0].phase;
      for (const {id, phase} of group) {
        const angle = (phase - startPhase) * Math.PI / even.length - Math.PI / 2;
        const dx = .42 * Math.cos(angle), dy = .42 * Math.sin(angle);
        net[id] = [x + dx, y + dy];
        solid[id] = [sx + dx + offset, sy + dy + offset, z];
      }
      groupIndex++;
    }
    // Slots 0 and 1 are adjacent in the product's n-cycle. Conjugating Swap
    // by that cycle gives neighboring transpositions that generate all S_n.
    const totalStates = even.reduce((total, _, slot) => total * (slot + 1), 1);
    return {net, solid, edgeColor, totalStates, initialDepth: even.length,
      caption: "Even and Odd trace each ring. Swap connects rings."};
  }

  return {place};
})();
