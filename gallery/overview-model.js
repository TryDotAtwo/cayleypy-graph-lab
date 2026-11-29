/* The overview uses the same directed moves as the playable puzzle. */
window.GalleryOverviewModel = (() => {
  "use strict";

  const MAX_VERTICES = 1000;
  const stateKey = state => state.join(",");

  async function build(graph, start, {maxVertices = MAX_VERTICES, signal} = {}) {
    if (signal?.aborted) return null;
    const vertexLimit = Number.isFinite(maxVertices) ? Math.max(1, Math.min(MAX_VERTICES, Math.floor(maxVertices))) : MAX_VERTICES;
    // Changing an exhibit can replace its generators while this build is yielding.
    const {id, kind, generator_names, generator_permutations} = graph;
    const moves = {id, kind, generator_names, generator_permutations};
    const degree = ExhibitMoves.available(moves);
    const root = {id: 0, state: start.slice(), depth: 0, parent: -1, generator: -1};
    const nodes = [root];
    const ids = new Map([[stateKey(root.state), 0]]);
    const connections = new Map();
    const layerCounts = [1], layerEnds = [1];
    let movesExamined = 0;
    let layerStart = 0;
    let limit = null;
    let sliceStart = performance.now();

    while (layerStart < nodes.length) {
      const layerEnd = nodes.length;
      const nextDepth = layerCounts.length;
      for (let head = layerStart; head < layerEnd; head++) {
        const node = nodes[head];
        for (let generator = 0; generator < degree; generator++) {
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
            if (limit) continue;
            if (nodes.length === vertexLimit) {
              limit = "vertices";
              continue;
            }
            target = nodes.length;
            nodes.push({id: target, state, depth: nextDepth, parent: head, generator});
            ids.set(key, target);
          }
          // Finish scanning the accepted layer even after detecting overflow so
          // its connections to itself and earlier layers are all represented.
          if (limit && target >= layerEnd) continue;
          const pair = Math.min(head, target) * vertexLimit + Math.max(head, target);
          const existing = connections.get(pair);
          if (existing) {
            if (existing.source !== head) existing.bidirectional = true;
          } else {
            connections.set(pair, {source: head, target, bidirectional: head === target});
          }
        }
      }
      if (limit) {
        nodes.length = layerEnd;
        break;
      }
      if (nodes.length === layerEnd) break;
      layerCounts.push(nodes.length - layerEnd);
      layerEnds.push(nodes.length);
      layerStart = layerEnd;
    }

    // Edges to the unfinished next layer may have been found before it overflowed.
    const edges = Array.from(connections.values()).filter(edge => edge.target < nodes.length);
    return {nodes, edges, complete: limit === null, limit, depthReached: layerCounts.length - 1,
      layerCounts, layerEnds, movesExamined};
  }

  return {build};
})();
