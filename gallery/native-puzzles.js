(() => {
  "use strict";

  function entry(id, title, renderer, n, k, hook, blurb) {
    return {
      id, title, kind: "puzzle", renderer, blurb, visual: {hook},
      ui: {
        show_n: true, n: n[0], n_min: n[1], n_max: n[2], n_name: n[3],
        k: k[0], k_min: k[1], k_max: k[2], k_name: k[3]
      }
    };
  }

  const graphs = [
    entry("hanoi", "Tower of Hanoi", window.GalleryHanoi, [3, 1, 20, "Disks"], [3, 3, 20, "Pegs"],
      "Move a top disk onto a larger disk or an empty peg.",
      "Each vertex assigns every disk to a peg. With three pegs, the net repeats in three corners as the disk count grows."),
    entry("knight", "Knight’s moves", window.GalleryKnight, [8, 4, 20, "Rows"], [8, 4, 20, "Columns"],
      "Move two squares along one axis and one along the other.",
      "In the net, every vertex is positioned at its square on the board. In 3D, height shows distance from a1."),
    entry("sliding_tiles", "Sliding tiles", window.GallerySlide, [2, 2, 6, "Rows"], [2, 2, 6, "Columns"],
      "Slide a neighboring tile into the gap.",
      "Graph layers show distance from the current position. Solve follows a recorded route to the ordered board."),
    entry("lights_out", "Lights Out", window.LightsOutModel, [2, 2, 8, "Rows"], [2, 2, 8, "Columns"],
      "Press a lamp to toggle it and its side neighbors.",
      "Graph layers show distance from the current position. Every press is its own inverse.")
  ];

  function materialize(graph) {
    const {n, k} = graph.ui;
    graph.puzzle = graph.renderer.build(n, k);
    const {goal, start, moves, solve, startMoves, inverse} = graph.puzzle;
    graph.central_state = goal;
    graph.generator_names = moves;
    const route = solve ? solve(start) : startMoves.slice().reverse().map(inverse);
    return ExhibitMoves.replay(graph, start, route.map(index => moves[index]));
  }

  window.GalleryNativePuzzles = {graphs, materialize};
})();
