(() => {
  "use strict";

  const size = 8;
  const forwardMoves = [[1, 2], [2, 1], [2, -1], [1, -2]];
  const moves = [...forwardMoves, ...forwardMoves.map(([dx, dy]) => [-dx, -dy])];
  const goal = [0, 0];
  const ns = "http://www.w3.org/2000/svg";
  const key = point => point.join(",");
  const label = ([x, y]) => "abcdefgh"[x] + (y + 1);
  const onBoard = ([x, y]) => x >= 0 && y >= 0 && x < size && y < size;

  function add([x, y], [dx, dy]) {
    return [x + dx, y + dy];
  }

  function neighbors(state) {
    return moves.map(move => add(state, move)).filter(onBoard);
  }

  // These shortest paths account for the finite board's edges and corners.
  function breadthFirst(start) {
    const queue = [{state: start, distance: 0, parent: null}];
    const visited = new Map([[key(start), queue[0]]]);
    for (let head = 0; head < queue.length; head++) {
      const parent = queue[head];
      for (const state of neighbors(parent.state)) {
        const id = key(state);
        if (visited.has(id)) continue;
        const node = {state, distance: parent.distance + 1, parent};
        visited.set(id, node);
        queue.push(node);
      }
    }
    return visited;
  }

  const pathsToGoal = breadthFirst(goal);
  const squares = [...pathsToGoal.values()].map(node => node.state).sort((a, b) => label(a).localeCompare(label(b)));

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

  function drawNetwork(graph, interact) {
    const layers = [];
    const radii = [0, 23, 43, 64, 83, 101, 116];
    for (const {state, distance} of pathsToGoal.values()) {
      (layers[distance] ??= []).push(state);
    }
    const sites = layers.flatMap((ring, depth) => {
      ring.sort(([ax, ay], [bx, by]) => Math.atan2(ay, ax) - Math.atan2(by, bx));
      return ring.map((state, index) => {
        const angle = 2 * Math.PI * index / ring.length - Math.PI / 2;
        const radius = radii[depth];
        return {state, x: 138 + radius * Math.cos(angle), y: 127 + radius * Math.sin(angle)};
      });
    });
    const sitesByKey = new Map(sites.map(site => [key(site.state), site]));
    const guides = svg("g", {class: "knight-network-guides", "aria-hidden": "true"});
    guides.append(...radii.slice(1).map(radius => svg("circle", {cx: 138, cy: 127, r: radius})));
    const links = svg("path", {class: "knight-network-edges"});
    const near = svg("path", {class: "knight-network-near"});
    const travel = svg("path", {class: "knight-network-travel"});
    const segment = (a, b) => "M " + a.x + " " + a.y + " L " + b.x + " " + b.y;
    const segments = [];
    let fromCurrent;
    let currentNode;
    for (const node of sites) {
      for (const move of forwardMoves) {
        const next = sitesByKey.get(key(add(node.state, move)));
        if (next) segments.push(segment(node, next));
      }
    }
    links.setAttribute("d", segments.join(" "));
    graph.append(guides, links, near, travel);
    for (const node of sites) {
      const element = svg("g", {
        class: "knight-node",
        transform: "translate(" + node.x + " " + node.y + ")",
        role: "button",
        tabindex: "-1",
        "data-position": key(node.state),
        "aria-label": "Set position " + label(node.state)
      });
      element.classList.toggle("is-goal", key(node.state) === key(goal));
      element.append(
        svg("circle", {r: "8.5", fill: "transparent"}),
        svg("circle", {r: "3.7", class: "knight-node-dot"})
      );
      node.element = element;
      interact(element);
      graph.append(element);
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
      update(current) {
        currentNode = sitesByKey.get(key(current));
        fromCurrent = breadthFirst(current);
        near.setAttribute("d", neighbors(current)
          .map(state => segment(currentNode, sitesByKey.get(key(state)))).join(" "));
        for (const site of sites) {
          const selected = site === currentNode;
          site.element.classList.toggle("is-current", selected);
          site.element.setAttribute("tabindex", selected ? "0" : "-1");
          site.element.setAttribute("aria-pressed", String(selected));
        }
      },
      highlight(preview, previous) {
        const target = preview ?? previous;
        const selected = target && fromCurrent.get(key(target));
        const active = preview && sitesByKey.get(key(preview));
        const route = [];
        for (let node = selected; node?.parent; node = node.parent) {
          route.push(segment(sitesByKey.get(key(node.parent.state)), sitesByKey.get(key(node.state))));
        }
        travel.setAttribute("d", route.join(" "));
        travel.classList.toggle("is-preview", Boolean(preview));
        for (const site of sites) site.element.classList.toggle("is-preview", site === active);
      },
      focusCurrent() {
        currentNode.element.focus({preventScroll: true});
      }
    };
  }

  function mount(host) {
    const graph = host.querySelector("#knight-network");
    const initial = graph ? [4, 2] : [3, 2];
    host.classList.add("knight-graph");
    let current = initial;
    let previous = null;
    let preview = null;
    let clickedPointer = null;

    const board = document.createElement("div");
    board.className = "knight-board";
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "Knight moves on an eight-by-eight chessboard");
    board.style.setProperty("--knight-cells", size);

    const artwork = svg("svg", {viewBox: "0 0 " + size + " " + size, "aria-hidden": "true"});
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
      const legal = neighbors(current);
      commit(legal[Math.floor(Math.random() * legal.length)]);
    });
    step.addEventListener("click", () => {
      const step = pathsToGoal.get(key(current)).parent;
      if (step) choose(step.state);
    });
    reset.addEventListener("click", () => {
      walk?.stop();
      current = initial;
      previous = null;
      render();
    });
    picker?.append(...squares.map(point => new Option(label(point), key(point))));
    picker?.addEventListener("change", () => choose(picker.value.split(",").map(Number)));
    if (graph) {
      host.addEventListener("puzzlehide", () => show(null));
    } else {
      const controls = document.createElement("div");
      controls.className = "knight-controls";
      controls.append(status, step, reset);
      const note = document.createElement("p");
      note.className = "knight-note";
      note.textContent = "Select a marked square to move the knight.";
      host.append(controls, note);
    }

    function square([x, y]) {
      return [x, size - 1 - y];
    }

    function place(element, state) {
      const [column, row] = square(state);
      element.style.gridColumn = column + 1;
      element.style.gridRow = row + 1;
    }

    function commit(next) {
      if (!onBoard(next)) return;
      if (key(current) !== key(next)) previous = current;
      current = next;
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
      paintPreview();
    }

    function paintPreview() {
      const moveIndex = preview ? moves.findIndex(move => key(add(current, move)) === key(preview)) : -1;
      for (const [index, destination] of destinations.entries()) {
        destination.classList.toggle("is-preview", index === moveIndex);
        svgEdges[index].classList.toggle("is-preview", index === moveIndex);
      }
      ghost.hidden = !preview;
      if (preview) place(ghost, preview);
      piece.classList.toggle("is-previewing", Boolean(preview));
      if (preview) board.dataset.preview = key(preview);
      else delete board.dataset.preview;
      network?.highlight(preview, previous);
    }

    function drawBoard() {
      const tiles = document.createDocumentFragment();
      const links = [];
      for (const state of squares) {
        const [column, row] = square(state);
        tiles.append(svg("rect", {
          x: column, y: row, width: 1, height: 1,
          class: (state[0] + state[1]) % 2 === 0 ? "knight-cell-dark" : "knight-cell-light"
        }));
        if (!graph) {
          for (const move of forwardMoves) {
            const target = add(state, move);
            if (!onBoard(target)) continue;
            const [nextColumn, nextRow] = square(target);
            links.push("M", column + .5, row + .5, "L", nextColumn + .5, nextRow + .5);
          }
        }
      }
      squareLayer.append(tiles);
      mesh.setAttribute("d", links.join(" "));
      const [ox, oy] = square(goal);
      origin.setAttribute("x", ox + .115);
      origin.setAttribute("y", oy + .115);
    }

    function render() {
      preview = null;
      place(piece, current);
      const [column, row] = square(current);
      for (const [index, destination] of destinations.entries()) {
        const target = add(current, moves[index]);
        destination.hidden = !onBoard(target);
        const edge = svgEdges[index];
        if (destination.hidden) {
          edge.setAttribute("display", "none");
          continue;
        }
        const [tx, ty] = square(target);
        edge.removeAttribute("display");
        edge.setAttribute("x1", column + .5);
        edge.setAttribute("y1", row + .5);
        edge.setAttribute("x2", tx + .5);
        edge.setAttribute("y2", ty + .5);
        place(destination, target);
        destination.classList.toggle("is-goal", key(target) === key(goal));
        destination.setAttribute("aria-label", "Move to " + label(target));
        destination.dataset.position = key(target);
      }
      board.dataset.position = key(current);
      const {distance} = pathsToGoal.get(key(current));
      status.textContent = (graph ? "" : label(current) + " · ") +
        (distance === 0 ? "At a1" : distance + (distance === 1 ? " move to a1" : " moves to a1"));
      step.disabled = distance === 0;
      network?.update(current);
      if (picker) picker.value = key(current);
      paintPreview();
    }

    drawBoard();
    render();
  }

  document.querySelectorAll("[data-knight-graph]").forEach(mount);
})();
