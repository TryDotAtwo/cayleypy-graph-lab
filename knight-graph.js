(() => {
  "use strict";

  // The knight may move to any point of Z² reached by one of these offsets.
  const forwardMoves = [[1, 2], [2, 1], [2, -1], [1, -2]];
  const moves = [...forwardMoves, ...forwardMoves.map(([dx, dy]) => [-dx, -dy])];
  const goal = [0, 0];
  const ns = "http://www.w3.org/2000/svg";
  const key = point => point.join(",");
  const label = point => "(" + point.join(", ") + ")";

  function add([x, y], [dx, dy]) {
    return [x + dx, y + dy];
  }

  function offset([x, y], [ox, oy]) {
    return [x - ox, y - oy];
  }

  // Das and Chatterji, Knight's distance in digital geometry (1988).
  // https://doi.org/10.1016/0167-8655(88)90105-5
  function distance([x, y]) {
    const a = Math.max(Math.abs(x), Math.abs(y));
    const b = Math.min(Math.abs(x), Math.abs(y));
    if (a === 1 && b === 0) return 3;
    if (a === 2 && b === 2) return 4;
    // A move covers at most two on either axis and three in total, and switches square color.
    const lower = Math.max(Math.ceil(a / 2), Math.ceil((a + b) / 3));
    return lower + (lower + a + b) % 2;
  }

  function svg(tag, attrs = {}) {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    return element;
  }

  function button(className, text = "") {
    const element = document.createElement("button");
    element.type = "button";
    element.className = className;
    element.textContent = text;
    return element;
  }

  // Every point within two moves of the current position, with all edges between them.
  function neighborhood() {
    const layers = [[{delta: goal, parent: null}], [], []];
    const nodes = new Map([[key(goal), layers[0][0]]]);
    for (let depth = 0; depth < 2; depth++) {
      for (const parent of layers[depth]) {
        for (const move of moves) {
          const delta = add(parent.delta, move);
          if (nodes.has(key(delta))) continue;
          const node = {delta, parent};
          nodes.set(key(delta), node);
          layers[depth + 1].push(node);
        }
      }
    }
    const sites = layers.flatMap((ring, depth) => {
      ring.sort((a, b) => Math.atan2(-a.delta[1], a.delta[0]) - Math.atan2(-b.delta[1], b.delta[0]));
      return ring.map((site, i) => {
        const angle = -Math.PI + 2 * Math.PI * (i + .5) / ring.length;
        const radius = [0, 54, 111][depth];
        site.x = 138 + radius * Math.cos(angle);
        site.y = 127 + radius * Math.sin(angle);
        site.depth = depth;
        return site;
      });
    });
    return {nodes, sites};
  }

  function drawNetwork(graph, interact) {
    const {nodes, sites} = neighborhood();
    const links = svg("path", {class: "knight-network-edges"});
    const near = svg("path", {class: "knight-network-near"});
    const travel = svg("path", {class: "knight-network-travel"});
    const segment = (a, b) => "M " + a.x + " " + a.y + " L " + b.x + " " + b.y;
    const segments = [];
    for (const node of sites) {
      for (const move of forwardMoves) {
        const next = nodes.get(key(add(node.delta, move)));
        if (next) segments.push(segment(node, next));
      }
    }
    links.setAttribute("d", segments.join(" "));
    near.setAttribute("d", sites.filter(node => node.depth === 1).map(node => segment(node.parent, node)).join(" "));
    graph.append(links, near, travel);
    for (const node of sites) {
      const attrs = {
        class: "knight-node knight-node-depth-" + node.depth,
        transform: "translate(" + node.x + " " + node.y + ")",
        role: "button",
        tabindex: node.depth === 0 ? 0 : -1
      };
      const size = [7, 5, 3.6][node.depth];
      node.element = svg("g", attrs);
      node.element.append(
        svg("circle", {r: Math.max(size + 4, 10), fill: "transparent"}),
        svg("circle", {r: size, class: "knight-node-dot"})
      );
      interact(node.element);
      graph.append(node.element);
    }
    const controls = sites.map(site => site.element);
    graph.addEventListener("keydown", event => {
      const index = controls.indexOf(event.target);
      if (index === -1) return;
      const next = {
        ArrowRight: (index + 1) % controls.length,
        ArrowLeft: (index + controls.length - 1) % controls.length,
        Home: 0, End: controls.length - 1
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      controls[next].focus();
    });

    return {
      positions(current) {
        return sites.map(node => add(current, node.delta));
      },
      update(current) {
        for (const node of sites) {
          const state = add(current, node.delta);
          node.element.dataset.position = key(state);
          node.element.classList.toggle("is-goal", key(state) === key(goal));
          node.element.setAttribute("aria-label", "Set position " + label(state));
          node.element.setAttribute("aria-pressed", String(node.depth === 0));
        }
      },
      highlight(current, preview, previous) {
        const target = preview ?? previous;
        const selected = target && nodes.get(key(offset(target, current)));
        const segments = [];
        for (let node = selected; node?.parent; node = node.parent) {
          segments.push(segment(node.parent, node));
        }
        travel.setAttribute("d", segments.join(" "));
        travel.classList.toggle("is-preview", Boolean(preview));
        for (const {element} of sites) element.classList.toggle("is-preview", Boolean(preview) && element === selected?.element);
      },
      focusCurrent() {
        controls[0].focus({preventScroll: true});
      }
    };
  }

  function mount(host) {
    const graph = host.querySelector("#knight-network");
    const compact = host.hasAttribute("data-compact");
    const radius = compact ? 3 : 4;
    const count = 2 * radius + 1;
    const initial = graph ? [4, 2] : [3, 2];
    const initialCenter = [2, 1];
    host.classList.add("knight-graph");
    let current = initial;
    let center = initialCenter;
    let displayedCenter = center;
    let previous = null;
    let preview = null;
    let clickedPointer = null;

    const board = document.createElement("div");
    board.className = "knight-board";
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "Knight moves on an infinite chessboard");
    board.style.setProperty("--knight-cells", count);

    const artwork = svg("svg", {viewBox: "0 0 " + count + " " + count, "aria-hidden": "true"});
    const squareLayer = svg("g", {class: "knight-squares"});
    const mesh = svg("path", {class: "knight-mesh"});
    const routeLayer = svg("g", {class: "knight-routes"});
    const origin = svg("rect", {class: "knight-origin", width: ".77", height: ".77", rx: ".13"});
    const svgEdges = moves.map(() => svg("line", {class: "knight-route"}));
    routeLayer.append(...svgEdges);
    if (graph) artwork.append(squareLayer, origin);
    else artwork.append(squareLayer, mesh, origin, routeLayer);
    board.append(artwork);

    const piece = document.createElement("span");
    piece.className = "knight-piece";
    piece.textContent = "♞︎";
    piece.setAttribute("aria-hidden", "true");
    const ghost = piece.cloneNode(true);
    ghost.classList.add("knight-ghost");
    ghost.hidden = true;

    function interactive(element, isGraphNode = false) {
      const state = () => element.dataset.position.split(",").map(Number);
      element.addEventListener("click", event => {
        clickedPointer = event.detail ? [event.clientX, event.clientY] : null;
        choose(state());
      });
      element.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch" && !clickedPointer) show(state());
      });
      element.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;
        if (clickedPointer?.[0] === event.clientX && clickedPointer?.[1] === event.clientY) return;
        clickedPointer = null;
        show(state());
      });
      const clear = () => { if (preview && key(preview) === element.dataset.position) show(null); };
      element.addEventListener("pointerleave", clear);
      element.addEventListener("focus", () => { if (element.matches(":focus-visible")) show(state()); });
      element.addEventListener("blur", clear);
      if (isGraphNode) {
        element.addEventListener("keydown", event => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          choose(state());
          network.focusCurrent();
        });
      }
      return element;
    }

    const destinations = moves.map(() => interactive(button("knight-destination")));
    board.addEventListener("pointerleave", () => { clickedPointer = null; });
    graph?.addEventListener("pointerleave", () => { clickedPointer = null; });
    board.append(...destinations, piece, ghost);
    (host.querySelector("#knight-board") ?? host).append(board);

    const network = graph ? drawNetwork(graph, node => interactive(node, true)) : null;
    const status = host.querySelector("#knight-status") ?? document.createElement("output");
    status.className = "knight-status";
    status.setAttribute("aria-live", "polite");
    const step = host.querySelector("#knight-step") ?? button("knight-step", "Step toward goal");
    const reset = host.querySelector("#knight-reset") ?? button("knight-reset", "Reset");
    const picker = host.querySelector("#knight-state");
    const walkButton = host.querySelector("#knight-walk");
    const walk = walkButton && window.PuzzleWalk.mount(walkButton, () => {
      commit(add(current, moves[Math.floor(Math.random() * moves.length)]));
    });
    step.addEventListener("click", () => {
      const remaining = distance(current);
      const next = moves.find(move => distance(add(current, move)) < remaining);
      if (next) choose(add(current, next));
    });
    reset.addEventListener("click", () => {
      walk?.stop();
      current = initial;
      center = initialCenter;
      previous = null;
      render();
    });
    picker?.addEventListener("change", () => choose(picker.value.split(",").map(Number)));
    if (graph) {
      host.addEventListener("puzzlehide", () => show(null));
    } else {
      const controls = document.createElement("div");
      controls.className = "knight-controls";
      controls.append(status, step, reset);
      const note = document.createElement("p");
      note.className = "knight-note";
      note.textContent = "Reach the orange square at (0, 0). The view follows the knight.";
      host.append(controls, note);
    }

    function square([x, y]) {
      return [x - displayedCenter[0] + radius, displayedCenter[1] + radius - y];
    }

    function place(element, state) {
      const [column, row] = square(state);
      if (column < 0 || column >= count || row < 0 || row >= count) return false;
      element.style.gridColumn = column + 1;
      element.style.gridRow = row + 1;
      return true;
    }

    function fitCenter(state, margin) {
      const inset = radius - margin;
      return state.map((coordinate, axis) => Math.max(
        coordinate - inset, Math.min(coordinate + inset, center[axis])
      ));
    }

    function commit(next) {
      if (key(current) !== key(next)) previous = current;
      current = next;
      center = fitCenter(current, 2);
      render();
    }

    function choose(next) {
      walk?.stop();
      commit(next);
    }

    function show(state) {
      const next = state && key(state) !== key(current) ? state : null;
      if (key(next ?? []) === key(preview ?? [])) return;
      preview = next;
      const wantedCenter = preview ? fitCenter(preview, 0) : center;
      if (key(wantedCenter) !== key(displayedCenter)) paintBoard(wantedCenter);
      paintPreview();
    }

    function paintPreview() {
      const moveIndex = preview ? moves.findIndex(move => key(add(current, move)) === key(preview)) : -1;
      for (const [index, destination] of destinations.entries()) {
        destination.classList.toggle("is-preview", index === moveIndex);
        svgEdges[index].classList.toggle("is-preview", index === moveIndex);
      }
      ghost.hidden = !preview || !place(ghost, preview);
      piece.classList.toggle("is-previewing", Boolean(preview));
      if (preview) board.dataset.preview = key(preview);
      else delete board.dataset.preview;
      network?.highlight(current, preview, previous);
    }

    function paintBoard(viewCenter) {
      displayedCenter = viewCenter;
      const squares = document.createDocumentFragment();
      const links = [];
      for (let row = 0; row < count; row += 1) {
        for (let column = 0; column < count; column += 1) {
          const x = displayedCenter[0] + column - radius;
          const y = displayedCenter[1] + radius - row;
          squares.append(svg("rect", {
            x: column, y: row, width: 1, height: 1,
            class: (x + y) % 2 === 0 ? "knight-cell-light" : "knight-cell-dark"
          }));
          if (!graph) {
            for (const [dx, dy] of forwardMoves) {
              const nextColumn = column + dx;
              const nextRow = row - dy;
              if (nextColumn >= count || nextRow < 0 || nextRow >= count) continue;
              links.push("M", column + .5, row + .5, "L", nextColumn + .5, nextRow + .5);
            }
          }
        }
      }
      squareLayer.replaceChildren(squares);
      mesh.setAttribute("d", links.join(" "));
      const [ox, oy] = square(goal);
      origin.setAttribute("x", ox + .115);
      origin.setAttribute("y", oy + .115);
      const [column, row] = square(current);
      place(piece, current);
      for (let index = 0; index < moves.length; index += 1) {
        const target = add(current, moves[index]);
        const [tx, ty] = square(target);
        const edge = svgEdges[index];
        edge.setAttribute("x1", column + .5);
        edge.setAttribute("y1", row + .5);
        edge.setAttribute("x2", tx + .5);
        edge.setAttribute("y2", ty + .5);
        const destination = destinations[index];
        destination.hidden = !place(destination, target);
        destination.classList.toggle("is-goal", distance(target) === 0);
        destination.setAttribute("aria-label", "Move to " + label(target));
        destination.dataset.position = key(target);
      }
    }

    function render() {
      preview = null;
      paintBoard(center);
      paintPreview();
      const left = distance(current);
      board.dataset.position = key(current);
      status.textContent = (graph ? "" : label(current) + " · ") +
        (left === 0 ? "At goal" : left + (left === 1 ? " move to goal" : " moves to goal"));
      step.disabled = left === 0;
      if (network) {
        network.update(current);
        picker.replaceChildren(...network.positions(current).map(point => new Option(label(point), key(point))));
        picker.value = key(current);
      }
    }

    render();
  }

  document.querySelectorAll("[data-knight-graph]").forEach(mount);
})();
