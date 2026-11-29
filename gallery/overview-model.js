/* The overview uses the same directed moves as the playable puzzle. */
window.GalleryOverviewModel = (() => {
  "use strict";

  const VERTEX_THRESHOLD = 10_000;
  const stateKey = state => state.join(",");

  async function build(graph, start, {maxVertices = VERTEX_THRESHOLD, signal} = {}) {
    if (signal?.aborted) return null;
    const vertexLimit = Number.isFinite(maxVertices) ?
      Math.max(1, Math.min(VERTEX_THRESHOLD, Math.floor(maxVertices))) : VERTEX_THRESHOLD;
    // Changing an exhibit can replace its generators while this build is yielding.
    const {id, kind, generator_names, generator_permutations, puzzle} = graph;
    const moves = {id, kind, generator_names, generator_permutations, puzzle};
    const allGenerators = Array.from({length: ExhibitMoves.available(moves)}, (_, index) => index);
    const root = {id: 0, state: start.slice(), depth: 0, parent: -1, generator: -1};
    const nodes = [root];
    const ids = new Map([[stateKey(root.state), 0]]);
    const connections = new Map();
    const layerCounts = [1], layerEnds = [1];
    let movesExamined = 0;
    let layerStart = 0;
    let nextLayerCount = 0;
    let sliceStart = performance.now();

    function connect(source, target) {
      const pair = Math.min(source, target) * vertexLimit + Math.max(source, target);
      const existing = connections.get(pair);
      if (existing) {
        if (existing.source !== source) existing.bidirectional = true;
      } else {
        connections.set(pair, {source, target, bidirectional: source === target});
      }
    }

    while (layerStart < nodes.length) {
      const layerEnd = nodes.length;
      const nextDepth = layerCounts.length;
      const layerIds = new Map();
      let draft = {nodes: [], edges: new Set()};
      for (let head = layerStart; head < layerEnd; head++) {
        const node = nodes[head];
        const generators = puzzle?.legal?.(node.state) ?? allGenerators;
        for (const generator of generators) {
          if ((movesExamined & 127) === 0 && performance.now() - sliceStart >= 7) {
            await new Promise(resolve => setTimeout(resolve, 0));
            if (signal?.aborted) return null;
            sliceStart = performance.now();
          }
          movesExamined++;
          const state = ExhibitMoves.apply(moves, node.state, generator);
          if (!state) continue;
          const key = stateKey(state);
          const accepted = ids.get(key);
          if (accepted !== undefined) {
            connect(head, accepted);
            continue;
          }
          if (!draft) {
            layerIds.set(key, null);
            continue;
          }
          let target = layerIds.get(key);
          if (target === undefined) {
            target = layerEnd + draft.nodes.length;
            if (target === vertexLimit) {
              // Reuse the draft's key index to count the whole overflow layer.
              // Its states and edges will not appear in the accepted ball.
              layerIds.set(key, null);
              draft = null;
              continue;
            }
            layerIds.set(key, target);
            draft.nodes.push({id: target, state, depth: nextDepth, parent: head, generator});
          }
          draft.edges.add(head * vertexLimit + target);
        }
      }
      if (!draft) {
        nextLayerCount = layerIds.size;
        break;
      }
      if (!draft.nodes.length) break;
      nodes.push(...draft.nodes);
      for (const [key, id] of layerIds) ids.set(key, id);
      for (const edge of draft.edges) connect(Math.floor(edge / vertexLimit), edge % vertexLimit);
      layerCounts.push(draft.nodes.length);
      layerEnds.push(nodes.length);
      layerStart = layerEnd;
    }

    if (signal?.aborted) return null;
    const complete = nextLayerCount === 0;
    return {nodes, edges: Array.from(connections.values()), complete, limit: complete ? null : "vertices",
      depthReached: layerCounts.length - 1, layerCounts, layerEnds, nextLayerCount, movesExamined};
  }

  return {build, VERTEX_THRESHOLD};
})();
