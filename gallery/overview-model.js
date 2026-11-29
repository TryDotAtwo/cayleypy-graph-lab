/* The overview uses the same directed moves as the playable puzzle. */
window.GalleryOverviewModel = (() => {
  "use strict";

  const MAX_VERTICES = 1500;
  const MAX_MOVES = 60000;
  const MAX_EDGES = 10000;
  const stateKey = state => state.join(",");

  function bounded(value, min, max, fallback) {
    return Number.isNaN(Number(value)) ? fallback : Math.min(max, Math.max(min, Math.floor(value)));
  }

  async function build(graph, start, {
    depth = 4, maxVertices = 1200, maxMoves = 50000, maxEdges = 7000, signal
  } = {}) {
    if (signal?.aborted) return null;
    const depthLimit = bounded(depth, 0, Infinity, 4);
    const vertexLimit = bounded(maxVertices, 1, MAX_VERTICES, 1200);
    const moveLimit = bounded(maxMoves, 1, MAX_MOVES, 50000);
    const edgeLimit = bounded(maxEdges, 0, MAX_EDGES, 7000);
    // Changing an exhibit can replace its generators while this build is yielding.
    const {id, kind, generator_names, generator_permutations} = graph;
    const moves = {id, kind, generator_names, generator_permutations};
    const degree = ExhibitMoves.available(moves);
    const root = {id: 0, state: start.slice(), depth: 0, parent: -1, generator: -1};
    const nodes = [root];
    const ids = new Map([[stateKey(root.state), 0]]);
    const connections = new Map();
    let depthReached = 0;
    let movesExamined = 0;
    let crossedDepth = false;
    let reachedVertexLimit = false;
    let reachedMoveLimit = false;
    let sliceStart = performance.now();

    search: for (let head = 0; head < nodes.length; head++) {
      const node = nodes[head];
      for (let generator = 0; generator < degree; generator++) {
        if (movesExamined >= moveLimit) {
          reachedMoveLimit = true;
          break search;
        }
        if ((movesExamined & 127) === 0 && performance.now() - sliceStart >= 7) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (signal?.aborted) return null;
          sliceStart = performance.now();
        }
        movesExamined++;
        const state = ExhibitMoves.apply(moves, node.state, generator);
        const key = stateKey(state);
        let target = ids.get(key);
        if (target === undefined) {
          // A boundary vertex still contributes any edges to already included states.
          if (node.depth >= depthLimit) { crossedDepth = true; continue; }
          if (nodes.length >= vertexLimit) { reachedVertexLimit = true; continue; }
          target = nodes.length;
          depthReached = node.depth + 1;
          nodes.push({id: target, state, depth: depthReached, parent: head, generator});
          ids.set(key, target);
        }
        if (target === head) continue;
        const pair = Math.min(head, target) * vertexLimit + Math.max(head, target);
        const existing = connections.get(pair);
        if (existing) {
          if (existing.source !== head) existing.bidirectional = true;
        } else {
          connections.set(pair, {source: head, target, bidirectional: false});
        }
      }
    }

    const limit = reachedMoveLimit ? "moves" : reachedVertexLimit ? "vertices" : crossedDepth ? "depth" : null;
    // Keep the discovery tree visible even when dense graphs need fewer cross-edges.
    const edgesTruncated = connections.size > edgeLimit;
    const edges = [...connections.values()];
    if (edgesTruncated) {
      edges.sort((a, b) => Number(nodes[b.target].parent === b.source) - Number(nodes[a.target].parent === a.source));
      edges.length = edgeLimit;
    }
    return {nodes, edges, complete: limit === null, limit, depthReached, movesExamined, edgesTruncated};
  }

  return {build};
})();
