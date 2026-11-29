(() => {
  "use strict";

  const panel = document.getElementById("example-lights-panel");
  if (!panel) return;
  const graph = panel.querySelector("#lights-graph");
  const board = panel.querySelector("#lights-board");
  const lamps = Array.from(board.querySelectorAll("[data-lamp]"));
  const picker = panel.querySelector("#lights-state");
  const status = panel.querySelector("#lights-status");
  const step = panel.querySelector("#lights-step");
  const namespace = "http://www.w3.org/2000/svg";
  const initial = 0b1001;
  // Bits run left to right, top row first. A press toggles its lamp and both side neighbors.
  const switches = [0b1110, 0b1101, 0b1011, 0b0111];
  const word = state => state.toString(2).padStart(4, "0");
  const linked = (a, b) => switches.includes(a ^ b);
  const neighbors = state => switches.map(mask => state ^ mask);

  const distance = Array(16).fill(-1);
  const queue = [0];
  distance[0] = 0;
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    for (const next of neighbors(current)) {
      if (distance[next] !== -1) continue;
      distance[next] = distance[current] + 1;
      queue.push(next);
    }
  }

  function element(tag, attributes) {
    const el = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    return el;
  }

  const layers = Array.from({length: Math.max(...distance) + 1}, () => []);
  queue.forEach(state => layers[distance[state]].push(state));
  const points = [];
  layers.forEach((layer, depth) => layer.forEach((state, index) => {
    points[state] = {x: 23 + 73 * depth, y: 122 + (index - (layer.length - 1) / 2) * 39};
  }));
  const edges = [];
  points.forEach((a, state) => {
    for (const next of neighbors(state)) {
      if (next <= state) continue;
      const b = points[next];
      const line = element("line", {class: "lights-edge", x1: a.x, y1: a.y, x2: b.x, y2: b.y});
      graph.append(line);
      edges.push({line, a: state, b: next});
    }
  });

  let selected = initial;
  let previous = null;
  let preview = null;
  const panelStates = [];
  const tabOrder = layers.flat();
  points.forEach((point, state) => {
    picker.add(new Option(word(state), word(state)));
    const node = element("g", {
      class: "lights-node", "data-state": word(state), role: "button",
      "aria-label": "Show light pattern " + word(state), tabindex: "-1",
      transform: "translate(" + point.x + " " + point.y + ")"
    });
    node.append(element("rect", {x: -18, y: -18, width: 36, height: 36, fill: "transparent"}));
    node.append(element("rect", {class: "node-shell", x: -13, y: -13, width: 26, height: 26, rx: 5}));
    for (let i = 0; i < 4; i++) {
      const on = Boolean(state & (8 >> i));
      node.append(element("circle", {class: "node-led" + (on ? " on" : ""), cx: i % 2 ? 5 : -5, cy: i < 2 ? -5 : 5, r: 2.6}));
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
        return;
      }
      const index = tabOrder.indexOf(state);
      const target = {
        ArrowRight: (index + 1) % tabOrder.length,
        ArrowLeft: (index + tabOrder.length - 1) % tabOrder.length,
        Home: 0, End: tabOrder.length - 1
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      panelStates[tabOrder[target]].focus();
    });
    graph.append(node);
    panelStates[state] = node;
  });

  function render() {
    const displayed = preview ?? selected;
    const bits = word(displayed);
    board.dataset.state = bits;
    board.dataset.selectedState = word(selected);
    graph.dataset.state = word(selected);
    for (const view of [board, graph]) {
      if (preview === null) delete view.dataset.preview;
      else view.dataset.preview = bits;
    }
    lamps.forEach((lamp, i) => lamp.setAttribute("aria-pressed", String(bits[i] === "1")));
    board.setAttribute("aria-label", "Lights, top row first: " + bits);
    panelStates.forEach((node, state) => {
      node.classList.toggle("is-current", state === selected);
      node.classList.toggle("is-near", linked(state, selected));
      node.classList.toggle("is-preview", state === preview);
      node.setAttribute("aria-pressed", String(state === selected));
      node.setAttribute("tabindex", state === selected ? "0" : "-1");
    });
    edges.forEach(({line, a, b}) => {
      line.classList.toggle("is-near", a === selected || b === selected);
      line.classList.toggle("is-arrival", (a === selected && b === previous) || (b === selected && a === previous));
    });
    const remaining = distance[selected];
    const text = remaining ? remaining + " " + (remaining === 1 ? "press" : "presses") + " to all off" : "All lights off";
    if (status.textContent !== text) status.textContent = text;
    picker.value = word(selected);
    step.disabled = selected === 0;
    graph.setAttribute("aria-label", "Lights Out graph. Selected " + word(selected) + ". Arrow keys explore patterns. Enter selects.");
  }

  function showPreview(state) {
    const next = state === selected ? null : state;
    if (next === preview) return;
    preview = next;
    render();
  }
  function commit(next) {
    previous = linked(selected, next) ? selected : null;
    selected = next;
    preview = null;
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
  const solve = window.PuzzleSolve.mount(panel.querySelector("#lights-goal"), {
    beforeStart: walk.stop,
    advance() {
      const next = nextTowardGoal();
      if (next === undefined) return false;
      commit(next);
      return selected !== 0;
    }
  });
  lamps.forEach((lamp, i) => lamp.addEventListener("click", () => choose(selected ^ switches[i])));
  picker.addEventListener("change", () => choose(parseInt(picker.value, 2)));
  step.addEventListener("click", () => {
    const next = nextTowardGoal();
    if (next !== undefined) choose(next);
  });
  panel.querySelector("#lights-reset").addEventListener("click", () => choose(initial));
  panel.addEventListener("puzzlehide", () => showPreview(null));
  render();
})();
