/* Follow legal moves indefinitely while keeping a bounded, merged trail in view. */
window.GalleryOverviewWalk = (() => {
  "use strict";

  const SVG = "http://www.w3.org/2000/svg";
  const TRAIL_LENGTH = 29;
  const STEP_MS = 1150;
  const WIDTH = 420, HEIGHT = 168;
  const stateKey = state => state.join(",");
  const format = new Intl.NumberFormat("en");

  function svg(tag, attributes) {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function button(label, className) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.className = className;
    return node;
  }

  function place(count, index) {
    const columns = Math.min(count, 8);
    const rows = Math.ceil(count / columns);
    const row = Math.floor(index / columns);
    const column = index % columns;
    const step = Math.min(48, 354 / Math.max(1, columns - 1));
    const across = row % 2 ? columns - 1 - column : column;
    const offset = rows === 1 ? Math.sin(column * Math.PI / 2.5) * 16 : (column % 2 ? 5 : -5);
    return {x: WIDTH / 2 + (across - (columns - 1) / 2) * step,
      y: HEIGHT / 2 + (row - (rows - 1) / 2) * 33 + offset};
  }

  function edgePath(from, to, returnArc) {
    const {x, y} = from;
    if (from === to) return `M${x - 4} ${y - 4}c-13 -19 21 -19 8 0`;
    if (!returnArc) return `M${x} ${y}L${to.x} ${to.y}`;
    const rise = Math.min(34, Math.hypot(to.x - x, to.y - y) * .18);
    return `M${x} ${y}Q${(x + to.x) / 2} ${(y + to.y) / 2 - rise} ${to.x} ${to.y}`;
  }

  function create(host, onSelect, onPreview) {
    host.classList.add("state-walk");
    const toolbar = document.createElement("div");
    toolbar.className = "walk-toolbar";
    const stats = document.createElement("div");
    const count = document.createElement("strong"), scope = document.createElement("span");
    count.className = "walk-count";
    scope.className = "walk-scope";
    stats.append(count, scope);
    const actions = document.createElement("div");
    actions.className = "walk-actions";
    const play = button("Play", "walk-play");
    const random = button("Random step", "walk-random");
    actions.append(play, random);
    toolbar.append(stats, actions);

    const plot = svg("svg", {class: "walk-plot", viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: "group",
      "aria-label": "Visited states and traversed moves"});
    const movesArea = document.createElement("div");
    movesArea.className = "walk-move-controls";
    const movesLabel = document.createElement("span");
    movesLabel.textContent = "Next move";
    movesLabel.className = "walk-moves-label";
    const list = document.createElement("div");
    list.className = "walk-move-list";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Choose a legal move");
    movesArea.append(movesLabel, list);
    host.append(toolbar, plot, movesArea);

    let graph, generators, origin, originKey, goalKey, pending;
    let active = false, timer = null, steps = 0, previewed = -1;
    let trail = [], choices = [], buttons = [], points = new Map(), previewLayer;

    function pause() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      play.textContent = "Play";
      play.setAttribute("aria-label", "Play random walk");
    }

    function route(generator) {
      const choice = choices[generator];
      if (!active || !choice) return null;
      return {graphId: graph.id, source: origin, target: choice.state, moves: [generator], distance: 1};
    }

    function currentLabel(node) {
      if (node.key === goalKey) return "Goal";
      if (graph.kind === "permutation" && node.state.length <= 8) return node.state.map(value => value + 1).join("");
      return `State ${node.index + 1}`;
    }

    function paintPreview() {
      if (!previewLayer || !points.size) return;
      previewLayer.replaceChildren();
      if (previewed < 0) return;
      const from = points.get(originKey);
      const to = points.get(choices[previewed].key);
      if (to) {
        previewLayer.append(svg("path", {class: "walk-preview-edge", d: edgePath(from, to, true)}));
        previewLayer.append(svg("circle", {class: "walk-preview-node", cx: to.x, cy: to.y, r: 10}));
      } else {
        const ghost = {x: from.x + (from.x > WIDTH / 2 ? -38 : 38), y: from.y + (from.y > HEIGHT / 2 ? -20 : 20)};
        previewLayer.append(svg("path", {class: "walk-preview-edge", d: edgePath(from, ghost, false)}));
        previewLayer.append(svg("circle", {class: "walk-preview-node is-ghost", cx: ghost.x, cy: ghost.y, r: 7}));
      }
    }

    function showPreview(generator) {
      const preview = route(generator);
      const next = preview ? generator : -1;
      if (next === previewed) return;
      buttons[previewed]?.classList.remove("is-preview");
      previewed = next;
      buttons[previewed]?.classList.add("is-preview");
      paintPreview();
      onPreview(preview);
    }

    function clearPreview() { showPreview(-1); }

    function takeStep(generator) {
      const move = route(generator);
      if (!move || pending) return;
      clearPreview();
      pending = move;
      try {
        onSelect(move);
      } finally {
        // The gallery acknowledges the step through update in the same action.
        if (pending === move) {
          pending = null;
          pause();
        }
      }
    }

    function randomStep() {
      if (choices.length) takeStep(Math.floor(Math.random() * choices.length));
    }

    function manualStep(generator) {
      pause();
      takeStep(generator);
    }

    function bindMove(node, generator) {
      node.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch" && timer === null) showPreview(generator);
      });
      node.addEventListener("focus", () => { if (timer === null) showPreview(generator); });
      node.addEventListener("pointerleave", () => { if (previewed === generator) clearPreview(); });
      node.addEventListener("blur", () => { if (previewed === generator) clearPreview(); });
      node.addEventListener("click", () => manualStep(generator));
    }

    function drawTrail() {
      points = new Map();
      for (const item of trail) {
        if (!points.has(item.key)) points.set(item.key, {...item, index: points.size});
      }
      for (const point of points.values()) Object.assign(point, place(points.size, point.index));
      const available = new Map();
      choices.forEach((choice, id) => { if (!available.has(choice.key)) available.set(choice.key, id); });
      const links = svg("g", {"aria-hidden": "true"});
      const pairs = new Map();
      for (let i = 1; i < trail.length; i++) {
        const from = points.get(trail[i - 1].key), to = points.get(trail[i].key);
        const key = Math.min(from.index, to.index) + ":" + Math.max(from.index, to.index);
        const edge = pairs.get(key) || {from, to, isLatest: false, bends: false};
        edge.isLatest ||= i === trail.length - 1;
        edge.bends ||= Math.abs(from.index - to.index) > 1;
        pairs.set(key, edge);
      }
      for (const link of pairs.values()) {
        links.append(svg("path", {class: link.isLatest ? "walk-edge is-latest" : "walk-edge",
          d: edgePath(link.from, link.to, link.bends)}));
      }

      previewLayer = svg("g", {"aria-hidden": "true"});
      const nodes = svg("g", {});
      for (const point of points.values()) {
        const there = point.key === originKey;
        const generator = available.get(point.key);
        const label = currentLabel(point);
        const classes = ["walk-node", there ? "is-current" : "", point.key === goalKey ? "is-goal" : ""];
        const mark = svg("g", {class: classes.filter(Boolean).join(" "), transform: `translate(${point.x} ${point.y})`});
        mark.append(svg("circle", {class: "walk-target", r: 14}));
        mark.append(svg("circle", {class: "walk-dot", r: there ? 7 : 5}));
        // Current, solved, and directly reachable nodes have different meanings.
        const description = there ? `Current position, ${label}` : label;
        const title = svg("title", {});
        title.textContent = description;
        mark.append(title);
        if (!there && generator !== undefined) {
          mark.setAttribute("role", "button");
          mark.setAttribute("aria-label", `${label}, ${graph.generator_names[generator]}`);
          mark.setAttribute("tabindex", "0");
          bindMove(mark, generator);
          mark.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            manualStep(generator);
            random.focus({preventScroll: true});
          });
        }
        if (there) {
          const text = svg("text", {class: "walk-current-label", x: 0, y: -13});
          text.textContent = "Here";
          mark.append(text);
        }
        nodes.append(mark);
      }
      plot.replaceChildren(links, previewLayer, nodes);
      plot.setAttribute("aria-label", `${points.size} recent states and the moves walked between them`);
      count.textContent = `${format.format(steps)} ${steps === 1 ? "step" : "steps"}`;
      scope.textContent = steps >= TRAIL_LENGTH ? `Last ${TRAIL_LENGTH - 1} steps shown` :
        `${format.format(points.size)} visited ${points.size === 1 ? "state" : "states"}`;
    }

    function renderButtons() {
      buttons = choices.map((_, generator) => {
        const name = graph.generator_names[generator];
        const node = button(name, "walk-move");
        node.dataset.generator = String(generator);
        bindMove(node, generator);
        return node;
      });
      list.replaceChildren(...buttons);
    }

    play.addEventListener("click", () => {
      if (timer !== null) { pause(); return; }
      if (!active || !choices.length) return;
      clearPreview();
      timer = setInterval(randomStep, STEP_MS);
      play.textContent = "Pause";
      play.setAttribute("aria-label", "Pause random walk");
      randomStep();
    });
    random.addEventListener("click", () => { pause(); randomStep(); });
    pause();

    return {
      update(nextGraph, state) {
        const key = stateKey(state);
        const changed = graph !== nextGraph || generators !== nextGraph.generator_permutations;
        if (!changed && key === originKey && !pending) return;
        clearPreview();
        const accepted = !changed && pending && pending.graphId === nextGraph.id &&
          stateKey(pending.source) === originKey && stateKey(pending.target) === key;
        const entry = {state: state.slice(), key};
        if (accepted) {
          trail.push(entry);
          if (trail.length > TRAIL_LENGTH) trail.shift();
          steps++;
        } else {
          pause();
          trail = [entry];
          steps = 0;
        }
        pending = null;
        graph = nextGraph;
        generators = graph.generator_permutations;
        origin = entry.state;
        originKey = key;
        goalKey = stateKey(graph.central_state.flat());
        choices = Array.from({length: ExhibitMoves.available(graph)}, (_, generator) => {
          const target = ExhibitMoves.apply(graph, origin, generator);
          return {state: target, key: stateKey(target)};
        });
        if (changed || buttons.length !== choices.length) renderButtons();
        play.disabled = random.disabled = !choices.length;
        drawTrail();
      },
      clearPreview,
      pause,
      setActive(value) {
        active = Boolean(value);
        if (!active) {
          pause();
          clearPreview();
          pending = null;
        }
      }
    };
  }

  return {create};
})();
