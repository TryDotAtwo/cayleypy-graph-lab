/* Assign coordinates to state IDs without changing the legal moves or distances. */
window.GalleryGraphLayouts = (() => {
  "use strict";

  function boardGrid(rows, columns, step = 1) {
    const left = -columns * step / 2, top = -rows * step / 2;
    const right = -left, bottom = -top;
    return [
      ...Array.from({length: columns + 1}, (_, i) => {
        const x = left + i * step;
        return [[x, top], [x, bottom]];
      }),
      ...Array.from({length: rows + 1}, (_, i) => {
        const y = top + i * step;
        return [[left, y], [right, y]];
      })
    ];
  }

  function slidingTiles(graph, {nodes, depthReached}) {
    const {n: rows, k: columns} = graph.ui;
    const groups = Array.from({length: rows * columns}, () => []);
    for (const node of nodes) groups[node.state.indexOf(0)].push(node);
    const net = [], solid = [];
    groups.forEach((group, square) => {
      const side = Math.ceil(Math.sqrt(group.length));
      const x = square % columns - (columns - 1) / 2;
      const y = Math.floor(square / columns) - (rows - 1) / 2;
      group.forEach(({id, depth}, i) => {
        const point = [x + .8 * ((i % side + .5) / side - .5),
          y + .8 * ((Math.floor(i / side) + .5) / side - .5)];
        net[id] = point;
        solid[id] = [...point, depth / Math.max(1, depthReached) * Math.max(rows, columns) * .65];
      });
    });
    const netGuides = boardGrid(rows, columns);
    return {net, solid, netGuides, solidGuides: netGuides,
      caption: "Grouped by the empty square. Height in 3D shows distance."};
  }

  function lightsOut(graph, {nodes}) {
    const origin = nodes[0].state;
    const count = origin.length;
    const netAxes = [[1, 0], [0, 1], [.43, .3], [.31, -.48]];
    const solidAxes = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.47, .41, .35]];
    const vectors = origin.map((_, i) => {
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const x = (1 + .13 * Math.sin(i + 1)) * Math.cos(angle);
      const y = (1 + .13 * Math.cos(i + 1)) * Math.sin(angle);
      return {net: count === 4 ? netAxes[i] : [x + .21 * y, .65],
        solid: count === 4 ? solidAxes[i] : [x, y, .48 + .17 * Math.sin(2 * angle)]};
    });
    const net = [], solid = [];
    for (const {id, state} of nodes) {
      const delta = state.map((on, i) => on ^ origin[i]);
      const presses = graph.puzzle.solve(delta);
      const xy = [0, 0], xyz = [0, 0, 0];
      for (const press of presses) {
        const axes = vectors[press];
        axes.net.forEach((value, i) => { xy[i] += value; });
        axes.solid.forEach((value, i) => { xyz[i] += value; });
      }
      net[id] = xy;
      solid[id] = xyz;
    }
    return {net, solid, caption: "Coordinates come from a basis of lamp presses."};
  }

  function place(graph, model) {
    const {nodes} = model;
    const puzzle = graph.puzzle;
    const {n, k} = graph.ui;
    if (graph.id === "sliding_tiles") return slidingTiles(graph, model);
    if (graph.id === "lights_out") return lightsOut(graph, model);
    if (graph.id === "hanoi") {
      const states = nodes.map(node => node.state);
      const fullScale = states.some(state => state[0] !== states[0][0]);
      const corners = fullScale ? Array.from({length: k}, (_, peg) => Array(n).fill(peg)) : [];
      const layout = (spatial) => puzzle.layoutVisible ? puzzle.layoutVisible(states, spatial) :
        states.map(spatial ? puzzle.layout3D : puzzle.layout);
      return {
        net: layout(false),
        solid: layout(true),
        netBounds: corners.map(puzzle.layout),
        totalStates: BigInt(k) ** BigInt(n),
        caption: fullScale ? "Corners group states by the largest disk's peg." :
          "Showing the region where the largest disk stays on its peg."
      };
    }
    if (graph.id === "knight") {
      const netGuides = boardGrid(n, k, 2 / (Math.max(n, k) - 1));
      return {
        net: nodes.map(node => puzzle.layout(node.state)),
        solid: nodes.map(node => puzzle.layout3d(node.state)),
        netGuides,
        solidGuides: netGuides.map(line => line.map(point => [...point, -.5])),
        totalStates: n * k,
        caption: "Vertices follow the board squares. Height in 3D shows distance from a1."
      };
    }
    if (graph.id === "rapaport_m2") return GalleryRapaportLayout.place(graph, model);
    if (graph.kind === "permutation") return GalleryPermutationLayouts.place(graph, model);
    if (graph.kind === "matrix") return GalleryMatrixLayouts.place(graph, model);
    return GalleryTwistyLayouts.place(graph, model);
  }

  return {place};
})();
