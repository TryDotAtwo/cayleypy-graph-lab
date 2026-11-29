(() => {
  "use strict";

  const panel = document.getElementById("example-lights-panel");
  if (!panel) return;
  const graph = panel.querySelector("#lights-graph");
  const board = panel.querySelector("#lights-board");
  const tray = board.querySelector(".lights-tray");
  const sizePicker = panel.querySelector("#lights-size");
  const picker = panel.querySelector("#lights-state");
  const status = panel.querySelector("#lights-status");
  const step = panel.querySelector("#lights-step");
  const goal = panel.querySelector("#lights-goal");
  const caption = panel.querySelector("#lights-graph-caption");
  const note = panel.querySelector("#lights-graph-note");
  const namespace = "http://www.w3.org/2000/svg";

  let size, cells, lamps, switches, distance, initial, selected;
  let previous = null;
  let preview = null;
  let edges = [];
  let nodes = new Map();

  // Bits run left to right, top row first.
  const bit = index => 1 << (cells - 1 - index);
  const word = state => state.toString(2).padStart(cells, "0");
  const linked = (a, b) => switches.includes(a ^ b);
  const neighbors = state => switches.map(mask => state ^ mask);

  function measureFrom(start, maxDepth, distances) {
    const layers = [[start]];
    distances[start] = 0;
    for (let depth = 0; depth < maxDepth && layers[depth].length; depth++) {
      const nextLayer = [];
      for (const state of layers[depth]) {
        for (const next of neighbors(state)) {
          if (distances[next] !== -1) continue;
          distances[next] = depth + 1;
          nextLayer.push(next);
        }
      }
      if (!nextLayer.length) break;
      layers.push(nextLayer);
    }
    return layers;
  }

  function element(tag, attributes) {
    const el = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    return el;
  }

  function graphPoints(layers) {
    const points = new Map();
    layers.forEach((layer, depth) => layer.forEach((state, index) => {
      if (size === 2) {
        points.set(state, {x: 23 + 73 * depth, y: 122 + (index - (layer.length - 1) / 2) * 39});
        return;
      }
      const angle = 2 * Math.PI * index / layer.length - Math.PI / 2;
      const radius = depth * 52 + (depth === 2 && index % 2 ? 8 : 0);
      points.set(state, {x: 169 + radius * Math.cos(angle), y: 122 + radius * Math.sin(angle)});
    }));
    return points;
  }

  function buildGraph(layers) {
    const points = graphPoints(layers);
    const fragment = document.createDocumentFragment();
    const positions = document.createDocumentFragment();
    const tabOrder = [...points.keys()];
    const detailed = size === 2;
    edges = [];
    nodes = new Map();
    for (const [state, a] of points) {
      for (const next of neighbors(state)) {
        if (next <= state || !points.has(next)) continue;
        const b = points.get(next);
        const line = element("line", {class: "lights-edge", x1: a.x, y1: a.y, x2: b.x, y2: b.y});
        fragment.append(line);
        edges.push({line, a: state, b: next});
      }
    }
    tabOrder.forEach((state, index) => {
      positions.append(new Option(word(state), word(state)));
      const {x, y} = points.get(state);
      const node = element("g", {
        class: "lights-node", "data-state": word(state), role: "button",
        "aria-label": "Show light pattern " + word(state), tabindex: "-1",
        transform: "translate(" + x + " " + y + ")"
      });
      if (detailed) {
        node.append(element("rect", {x: -18, y: -18, width: 36, height: 36, fill: "transparent"}));
        node.append(element("rect", {class: "node-shell", x: -13, y: -13, width: 26, height: 26, rx: 5}));
        for (let i = 0; i < cells; i++) {
          const on = Boolean(state & bit(i));
          node.append(element("circle", {class: "node-led" + (on ? " on" : ""), cx: i % 2 ? 5 : -5, cy: i < 2 ? -5 : 5, r: 2.6}));
        }
      } else {
        node.append(element("circle", {r: 5, fill: "transparent"}));
        node.append(element("circle", {class: "node-shell", r: state === selected ? 5 : linked(state, selected) ? 3.5 : 1.9}));
      }
      node.addEventListener("pointerenter", event => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") showPreview(state);
      });
      node.addEventListener("pointerleave", () => showPreview(null));
      node.addEventListener("click", () => choose(state));
      node.addEventListener("focus", () => showPreview(state));
      node.addEventListener("blur", () => showPreview(null));
      node.addEventListener("keydown", event => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          choose(state);
          nodes.get(state).focus({preventScroll: true});
          return;
        }
        const target = {
          ArrowRight: (index + 1) % tabOrder.length,
          ArrowLeft: (index + tabOrder.length - 1) % tabOrder.length,
          Home: 0, End: tabOrder.length - 1
        }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        nodes.get(tabOrder[target]).focus({preventScroll: true});
      });
      fragment.append(node);
      nodes.set(state, node);
    });
    graph.replaceChildren(fragment);
    picker.replaceChildren(positions);
  }

  function buildNeighborhood() {
    const localDistances = new Int16Array(1 << cells).fill(-1);
    buildGraph(measureFrom(selected, 2, localDistances));
  }

  function changeSize() {
    walk.stop();
    solve.stop();
    size = Number(sizePicker.value);
    cells = size * size;
    switches = Array.from({length: cells}, (_, index) =>
      LightsOutModel.affected(size, size, index).reduce((mask, cell) => mask | bit(cell), 0));
    initial = switches[0] ^ switches[cells - 1];
    selected = initial;
    previous = preview = null;
    distance = new Int16Array(1 << cells).fill(-1);
    const layers = measureFrom(0, Infinity, distance);
    const count = layers.reduce((total, layer) => total + layer.length, 0);
    caption.textContent = count.toLocaleString("en-US") + " light patterns";
    note.textContent = size === 2 ? "Each column is one press further from all lights off." :
      "The center is your position. Rings show patterns one and two presses away.";
    graph.toggleAttribute("data-local", size > 2);
    tray.style.setProperty("--lights-size", size);
    tray.toggleAttribute("data-dense", size > 2);
    lamps = Array.from({length: cells}, (_, index) => {
      const lamp = document.createElement("button");
      lamp.type = "button";
      lamp.dataset.lamp = index;
      lamp.setAttribute("aria-label", "Lamp, row " + (Math.floor(index / size) + 1) + ", column " + (index % size + 1));
      lamp.addEventListener("click", () => choose(selected ^ switches[index]));
      return lamp;
    });
    tray.replaceChildren(...lamps);
    if (size === 2) buildGraph(layers);
    else buildNeighborhood();
    render();
  }

  function render() {
    const bits = word(preview ?? selected);
    const selectedWord = word(selected);
    board.dataset.state = bits;
    board.dataset.selectedState = selectedWord;
    graph.dataset.state = selectedWord;
    for (const view of [board, graph]) {
      if (preview === null) delete view.dataset.preview;
      else view.dataset.preview = bits;
    }
    lamps.forEach((lamp, i) => lamp.setAttribute("aria-pressed", String(bits[i] === "1")));
    board.setAttribute("aria-label", size + " by " + size + " lights, top row first: " + bits);
    for (const [state, node] of nodes) {
      node.classList.toggle("is-current", state === selected);
      node.classList.toggle("is-near", linked(state, selected));
      node.classList.toggle("is-preview", state === preview);
      node.setAttribute("aria-pressed", String(state === selected));
      node.setAttribute("tabindex", state === selected ? "0" : "-1");
    }
    for (const {line, a, b} of edges) {
      line.classList.toggle("is-near", a === selected || b === selected);
      line.classList.toggle("is-arrival", (a === selected && b === previous) || (b === selected && a === previous));
    }
    const remaining = distance[selected];
    const text = remaining ? remaining + " " + (remaining === 1 ? "press" : "presses") + " to all off" : "All lights off";
    if (status.textContent !== text) status.textContent = text;
    picker.value = selectedWord;
    step.disabled = goal.disabled = selected === 0;
    graph.setAttribute("aria-label", "Lights Out graph. Selected " + selectedWord + ". Arrow keys explore patterns. Enter selects.");
  }

  function showPreview(state) {
    const next = state === selected ? null : state;
    if (next === preview) return;
    preview = next;
    render();
  }

  function commit(next) {
    const changed = selected !== next;
    previous = linked(selected, next) ? selected : null;
    selected = next;
    preview = null;
    if (size > 2 && changed) buildNeighborhood();
    render();
  }

  function choose(next) {
    walk.stop();
    solve.stop();
    commit(next);
  }

  function nextTowardGoal() {
    return neighbors(selected).find(state => distance[state] === distance[selected] - 1);
  }

  const walk = window.PuzzleWalk.mount(panel.querySelector("#lights-walk"), () => {
    solve.stop();
    commit(selected ^ switches[Math.floor(Math.random() * switches.length)]);
  });
  const solve = window.PuzzleSolve.mount(goal, {
    beforeStart: walk.stop,
    advance() {
      const next = nextTowardGoal();
      if (next === undefined) return false;
      commit(next);
      return selected !== 0;
    }
  });
  sizePicker.addEventListener("change", changeSize);
  picker.addEventListener("change", () => choose(parseInt(picker.value, 2)));
  step.addEventListener("click", () => {
    const next = nextTowardGoal();
    if (next !== undefined) choose(next);
  });
  panel.querySelector("#lights-reset").addEventListener("click", () => choose(initial));
  panel.addEventListener("puzzlehide", () => showPreview(null));
  changeSize();
})();
