/* Legal moves from the catalog, shared by the position and graph views. */
window.ExhibitMoves = (() => {
  'use strict';

  const matrixRows = {
    x: [0, 1], y: [1, 2],
    e1: [0, 1], f1: [1, 0], e2: [1, 2], f2: [2, 1]
  };
  const matrixGraphs = new Set(['heisenberg', 'sl_fundamental']);
  const modulus = 7;

  function isMatrix(graph) {
    return graph.kind === 'matrix' && matrixGraphs.has(graph.id);
  }

  function available(graph) {
    if (graph.puzzle) return graph.puzzle.moves.length;
    return isMatrix(graph) ? graph.generator_names.length : graph.generator_permutations?.length || 0;
  }

  function apply(graph, state, id) {
    if (graph.puzzle) return graph.puzzle.apply(state, id);
    if (!isMatrix(graph)) return CayleyClient.applyPerm(state, graph.generator_permutations[id]);
    const name = graph.generator_names[id];
    const [to, from] = matrixRows[name.replace(/'$/, '')];
    const sign = name.endsWith("'") ? -1 : 1;
    const next = state.slice();
    for (let column = 0; column < 3; column++) {
      next[3 * to + column] = (state[3 * to + column] + sign * state[3 * from + column] + modulus) % modulus;
    }
    return next;
  }

  function reverse(graph, trace) {
    if (graph.puzzle) {
      const moves = trace.slice(1).reverse().map(({edge}) =>
        graph.generator_names[graph.puzzle.inverse(graph.generator_names.indexOf(edge))]);
      return replay(graph, trace.at(-1).state, moves);
    }
    if (!isMatrix(graph)) return CayleyClient.reverseTrace(trace, graph.generator_permutations, graph.generator_names);
    const moves = trace.slice(1).reverse().map(({edge}) => edge.endsWith("'") ? edge.slice(0, -1) : edge + "'");
    return replay(graph, trace.at(-1).state, moves);
  }

  function replay(graph, start, moves) {
    if (!Array.isArray(moves)) return null;
    const steps = [{state: start, edge: null}];
    for (const edge of moves) {
      const id = graph.generator_names.indexOf(edge);
      if (id < 0 || id >= available(graph)) return null;
      const state = apply(graph, steps.at(-1).state, id);
      if (!state) return null;
      steps.push({state, edge});
    }
    return steps;
  }

  function describe(graph, id, state, next) {
    if (graph.puzzle) return graph.puzzle.describe(id, state, next);
    const name = graph.generator_names[id];
    if (isMatrix(graph)) {
      const [to, from] = matrixRows[name.replace(/'$/, '')];
      const sign = name.endsWith("'") ? '−' : '+';
      return `Row ${to + 1} ← row ${to + 1} ${sign} row ${from + 1} (mod 7)`;
    }
    if (graph.kind === 'permutation') {
      const perm = graph.generator_permutations[id];
      const positions = perm.flatMap((source, target) => source === target ? [] : [target]);
      if (positions.length === 2) return `Swap slots ${positions[0]} and ${positions[1]}.`;
      if (graph.id === 'rapaport_m2') {
        const pairs = perm.flatMap((source, target) => target < source ? [`(${target}, ${source})`] : []);
        return `Swap pairs ${pairs.join(', ')} simultaneously.`;
      }
      if (positions.length === 0) return 'The position stays the same.';
      if (positions.length === perm.length) return 'Move every token.';
      if (positions.length <= 4) return `Move slots ${positions.join(', ')}.`;
      return `Move ${positions.length} of ${perm.length} tokens.`;
    }
    if (graph.id === 'mini_pyramorphix') {
      if (/^M_[DFLR]{2}$/.test(name)) return 'Turn one half of the puzzle by 180°.';
      if (/^M_[DFLR]{2}v$/.test(name)) return 'Rotate the whole puzzle by 180°.';
      return 'Rotate the whole puzzle by 120°.';
    }
    const changed = state.reduce((count, value, index) => count + Number(value !== next[index]), 0);
    if (changed === 0) return 'The visible sticker colors stay the same.';
    return `${changed} sticker positions change.`;
  }

  function legal(graph, state) {
    if (graph.puzzle?.legal) return graph.puzzle.legal(state);
    const ids = Array.from({length: available(graph)}, (_, index) => index);
    return graph.puzzle ? ids.filter(index => apply(graph, state, index)) : ids;
  }

  return {available, apply, reverse, replay, describe, legal};
})();
