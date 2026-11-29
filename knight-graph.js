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
  // A closed tour can be rotated to start at any square without repeating it.
  const closedTour = (
    "a1 b3 a5 b7 d8 f7 h8 g6 f8 h7 g5 h3 g1 e2 c1 a2 b4 a6 b8 c6 a7 c8 e7 g8 h6 g4 h2 f1 g3 h1 f2 d1 " +
    "b2 a4 c5 d7 e5 d3 e1 f3 h4 g2 f4 h5 f6 e4 d2 b1 c3 d5 b6 a8 c7 e6 g7 e8 d6 b5 a3 c4 e3 f5 d4 c2"
  ).split(" ").map(([file, rank]) => ["abcdefgh".indexOf(file), Number(rank) - 1]);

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

  function button(className) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = className;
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
    const initial = [4, 2];
    host.classList.add("knight-graph");
    let current = initial;
    let previous = null;
    let preview = null;
    let clickedPointer = null;
    let drag = null;
    let tour = null;

    const board = document.createElement("div");
    board.className = "knight-board";
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "Knight moves on an eight-by-eight chessboard");
    board.style.setProperty("--knight-cells", size);

    const viewBox = "0 0 " + size + " " + size;
    const artwork = svg("svg", {viewBox, "aria-hidden": "true"});
    const squareLayer = svg("g", {class: "knight-squares"});
    const origin = svg("rect", {class: "knight-origin", width: ".77", height: ".77", rx: ".13"});
    const tourPath = svg("polyline", {class: "knight-tour-path"});
    const tourLabels = svg("g", {class: "knight-tour-labels"});
    const numbering = svg("svg", {viewBox, class: "knight-tour-index", "aria-hidden": "true"});
    artwork.append(squareLayer, origin, tourPath);
    numbering.append(tourLabels);
    board.append(artwork, numbering);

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
        if (event.pointerType !== "touch" && !clickedPointer && !drag) show(state());
      });
      element.addEventListener("pointermove", event => {
        if (event.pointerType === "touch" || drag) return;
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
    graph.addEventListener("pointerleave", () => { clickedPointer = null; });
    board.append(...destinations, piece, ghost);
    host.querySelector("#knight-board").append(board);

    const network = drawNetwork(graph, node => interactive(node, true));
    const status = host.querySelector("#knight-status");
    status.className = "knight-status";
    status.setAttribute("aria-live", "polite");
    const step = host.querySelector("#knight-step");
    const goHome = host.querySelector("#knight-go");
    const tourButton = host.querySelector("#knight-tour");
    const reset = host.querySelector("#knight-reset");
    const picker = host.querySelector("#knight-state");
    const walkButton = host.querySelector("#knight-walk");
    const walk = window.PuzzleWalk.mount(walkButton, () => {
      solver.stop();
      clearTour();
      const legal = neighbors(current);
      commit(legal[Math.floor(Math.random() * legal.length)]);
    });
    const solver = window.PuzzleSolve.mount(goHome, {
      beforeStart() {
        walk.stop();
        clearTour();
        revealBoard();
      },
      advance() {
        const next = pathsToGoal.get(key(current)).parent;
        if (!next) return false;
        commit(next.state);
        return next.distance > 0;
      }
    });
    step.addEventListener("click", () => {
      const next = pathsToGoal.get(key(current)).parent;
      if (next) choose(next.state);
    });
    tourButton.addEventListener("click", () => {
      if (tour && tour.timer !== null) {
        stopTour();
        updateStatus();
      } else {
        startTour();
      }
    });
    reset.addEventListener("click", () => {
      solver.stop();
      walk.stop();
      clearTour();
      current = initial;
      previous = null;
      render();
    });
    picker.append(...squares.map(point => new Option(label(point), key(point))));
    picker.addEventListener("change", () => choose(picker.value.split(",").map(Number)));
    host.addEventListener("puzzlehide", () => {
      stopTour();
      updateStatus();
      show(null);
    });

    piece.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      solver.stop();
      walk.stop();
      stopTour();
      updateStatus();
      show(null);
      event.preventDefault();
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false};
      piece.setPointerCapture(event.pointerId);
    });
    piece.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
      drag.moved = true;
      board.classList.add("is-dragging");
      show(squareAt(event));
    });
    piece.addEventListener("pointerup", event => finishDrag(event, true));
    piece.addEventListener("pointercancel", event => finishDrag(event, false));
    piece.addEventListener("lostpointercapture", event => finishDrag(event, false));

    function squareAt(event) {
      const bounds = board.getBoundingClientRect();
      const column = Math.floor(size * (event.clientX - bounds.left - board.clientLeft) / board.clientWidth);
      const row = Math.floor(size * (event.clientY - bounds.top - board.clientTop) / board.clientHeight);
      const state = [column, size - 1 - row];
      return onBoard(state) ? state : null;
    }

    function finishDrag(event, drop) {
      if (drag?.id !== event.pointerId) return;
      const state = drop && drag.moved ? squareAt(event) : null;
      drag = null;
      board.classList.remove("is-dragging");
      clickedPointer = event.pointerType === "touch" ? null : [event.clientX, event.clientY];
      if (state && key(state) !== key(current)) choose(state);
      else show(null);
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
      if (key(current) !== key(next)) {
        previous = neighbors(current).some(state => key(state) === key(next)) ? current : null;
      }
      current = next;
      render();
    }

    function choose(next) {
      solver.stop();
      walk.stop();
      clearTour();
      commit(next);
    }

    function revealBoard() {
      const bounds = board.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const top = Math.max(viewportTop, document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0);
      const bottom = viewportTop + (viewport?.height ?? window.innerHeight);
      if (bounds.top >= top && bounds.bottom <= bottom) return;
      const gap = Math.max(0, (bottom - top - bounds.height) / 2);
      window.scrollBy({top: bounds.top - top - gap, behavior: "instant"});
    }

    function startTour() {
      solver.stop();
      walk.stop();
      clearTour();
      const start = closedTour.findIndex(state => key(state) === key(current));
      const route = closedTour.slice(start).concat(closedTour.slice(0, start));
      tour = {route, visited: 0, points: [], timer: null};
      board.classList.add("has-tour");
      revealBoard();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        route.forEach(recordVisit);
        commit(route.at(-1));
      } else {
        tour.timer = window.setInterval(advanceTour, 90);
        tourButton.textContent = "Stop tour";
        advanceTour();
      }
    }

    function recordVisit(state) {
      const [column, row] = square(state);
      const cx = column + .5;
      const cy = row + .5;
      tour.points.push(cx + "," + cy);
      tour.visited++;
      const marker = svg("g", {
        class: "knight-tour-label",
        transform: "translate(" + cx + " " + cy + ")",
        "data-position": key(state)
      });
      const number = svg("text", {"text-anchor": "middle", y: ".02", "dominant-baseline": "central"});
      number.textContent = String(tour.visited);
      const badge = svg("g", {class: "knight-tour-badge"});
      badge.append(svg("circle", {r: ".27"}), number);
      marker.append(badge);
      tourLabels.append(marker);
      tourPath.setAttribute("points", tour.points.join(" "));
    }

    function advanceTour() {
      const state = tour.route[tour.visited];
      recordVisit(state);
      if (tour.visited === tour.route.length) stopTour();
      commit(state);
    }

    function stopTour() {
      if (!tour || tour.timer === null) return;
      window.clearInterval(tour.timer);
      tour.timer = null;
      tourButton.textContent = "Tour all 64 squares";
    }

    function clearTour() {
      if (!tour) return;
      stopTour();
      tour = null;
      board.classList.remove("has-tour");
      tourLabels.replaceChildren();
      tourPath.removeAttribute("points");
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
      }
      ghost.hidden = !preview;
      if (preview) place(ghost, preview);
      if (preview) board.dataset.preview = key(preview);
      else delete board.dataset.preview;
      network.highlight(preview, previous);
    }

    function drawBoard() {
      const tiles = document.createDocumentFragment();
      for (const state of squares) {
        const [column, row] = square(state);
        tiles.append(svg("rect", {
          x: column, y: row, width: 1, height: 1,
          class: (state[0] + state[1]) % 2 === 0 ? "knight-cell-dark" : "knight-cell-light"
        }));
      }
      squareLayer.append(tiles);
      const [ox, oy] = square(goal);
      origin.setAttribute("x", ox + .115);
      origin.setAttribute("y", oy + .115);
    }

    function updateStatus() {
      status.setAttribute("aria-live", tour && tour.timer !== null ? "off" : "polite");
      if (tour) {
        status.textContent = tour.visited === size * size ? "Tour complete · 64 squares" : tour.visited + " / 64 squares visited";
        return;
      }
      const {distance} = pathsToGoal.get(key(current));
      status.textContent = distance === 0 ? "At a1" : distance + (distance === 1 ? " move to a1" : " moves to a1");
    }

    function render() {
      preview = null;
      place(piece, current);
      for (const [index, destination] of destinations.entries()) {
        const target = add(current, moves[index]);
        destination.hidden = !onBoard(target);
        if (destination.hidden) continue;
        place(destination, target);
        destination.classList.toggle("is-goal", key(target) === key(goal));
        destination.setAttribute("aria-label", "Move to " + label(target));
        destination.dataset.position = key(target);
      }
      board.dataset.position = key(current);
      updateStatus();
      step.disabled = goHome.disabled = key(current) === key(goal);
      network.update(current);
      picker.value = key(current);
      paintPreview();
    }

    drawBoard();
    render();
  }

  document.querySelectorAll("[data-knight-graph]").forEach(mount);
})();
