(() => {
  "use strict";

  // The knight may move to any point of Z² reached by one of these offsets.
  const forwardMoves = [[1, 2], [2, 1], [2, -1], [1, -2]];
  const moves = [...forwardMoves, ...forwardMoves.map(([dx, dy]) => [-dx, -dy])];
  const goal = [0, 0];
  const initial = [3, 2];
  const ns = "http://www.w3.org/2000/svg";

  function add([x, y], [dx, dy]) {
    return [x + dx, y + dy];
  }

  // Das and Chatterji, Knight's distance in digital geometry (1988).
  // https://doi.org/10.1016/0167-8655(88)90105-5
  function distance([x, y]) {
    const a = Math.max(Math.abs(x), Math.abs(y));
    const b = Math.min(Math.abs(x), Math.abs(y));
    if (a === 1 && b === 0) return 3;
    if (a === 2 && b === 2) return 4;
    // One move covers at most two on either axis and at most three in total.
    // Each move switches square color. The two exceptional positions are above.
    const lower = Math.max(Math.ceil(a / 2), Math.ceil((a + b) / 3));
    return lower + (lower + a + b) % 2;
  }

  function svg(tag, attrs) {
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

  function mount(host) {
    const compact = host.hasAttribute("data-compact");
    const radius = compact ? 3 : 4;
    const count = 2 * radius + 1;
    host.classList.add("knight-graph");
    let current = initial;
    let center = [2, 1];
    let preview = -1;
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
    artwork.append(squareLayer, mesh, origin, routeLayer);
    board.append(artwork);

    const piece = document.createElement("span");
    piece.className = "knight-piece";
    piece.textContent = "♞︎";
    piece.setAttribute("aria-hidden", "true");
    const ghost = piece.cloneNode(true);
    ghost.classList.add("knight-ghost");
    ghost.hidden = true;

    const destinations = moves.map((_, index) => {
      const element = button("knight-destination");
      element.addEventListener("click", event => {
        clickedPointer = event.detail ? [event.clientX, event.clientY] : null;
        makeMove(index);
      });
      element.addEventListener("pointerenter", event => {
        if (event.pointerType !== "touch" && !clickedPointer) show(index);
      });
      element.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;
        if (clickedPointer?.[0] === event.clientX && clickedPointer?.[1] === event.clientY) return;
        clickedPointer = null;
        show(index);
      });
      element.addEventListener("pointerleave", () => { if (preview === index) show(-1); });
      element.addEventListener("focus", () => { if (element.matches(":focus-visible")) show(index); });
      element.addEventListener("blur", () => { if (preview === index) show(-1); });
      return element;
    });
    board.addEventListener("pointerleave", () => { clickedPointer = null; });
    board.append(...destinations, piece, ghost);

    const status = document.createElement("output");
    status.className = "knight-status";
    status.setAttribute("aria-live", "polite");
    const step = button("knight-step", "Step toward goal");
    step.addEventListener("click", () => {
      const remaining = distance(current);
      const next = moves.findIndex(move => distance(add(current, move)) < remaining);
      if (next !== -1) makeMove(next);
    });
    const reset = button("knight-reset", "Reset");
    reset.addEventListener("click", () => {
      current = initial;
      center = [2, 1];
      render();
    });
    const controls = document.createElement("div");
    controls.className = "knight-controls";
    controls.append(status, step, reset);
    const note = document.createElement("p");
    note.className = "knight-note";
    note.textContent = "Reach the orange square at (0, 0). The view follows the knight.";
    host.append(board, controls, note);

    function square([x, y]) {
      return [x - center[0] + radius, center[1] + radius - y];
    }

    function place(element, state) {
      const [column, row] = square(state);
      element.style.gridColumn = column + 1;
      element.style.gridRow = row + 1;
    }

    function keepMovesVisible([x, y]) {
      const inset = radius - 2;
      return [
        Math.max(x - inset, Math.min(x + inset, center[0])),
        Math.max(y - inset, Math.min(y + inset, center[1]))
      ];
    }

    function makeMove(index) {
      current = add(current, moves[index]);
      center = keepMovesVisible(current);
      render();
    }

    function show(index) {
      if (index === preview) return;
      svgEdges[preview]?.classList.remove("is-preview");
      destinations[preview]?.classList.remove("is-preview");
      preview = index;
      ghost.hidden = index < 0;
      if (index >= 0) {
        place(ghost, add(current, moves[index]));
        svgEdges[index].classList.add("is-preview");
        destinations[index].classList.add("is-preview");
      }
    }

    function render() {
      show(-1);
      const squares = document.createDocumentFragment();
      const links = [];
      for (let row = 0; row < count; row += 1) {
        for (let column = 0; column < count; column += 1) {
          const x = center[0] + column - radius;
          const y = center[1] + radius - row;
          squares.append(svg("rect", {
            x: column, y: row, width: 1, height: 1,
            class: (x + y) % 2 === 0 ? "knight-cell-light" : "knight-cell-dark"
          }));
          for (const [dx, dy] of forwardMoves) {
            const nextColumn = column + dx;
            const nextRow = row - dy;
            if (nextColumn >= count || nextRow < 0 || nextRow >= count) continue;
            links.push("M", column + .5, row + .5, "L", nextColumn + .5, nextRow + .5);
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
        place(destination, target);
        destination.classList.toggle("is-goal", distance(target) === 0);
        destination.setAttribute("aria-label", "Move to (" + target.join(", ") + ")");
        destination.dataset.position = target.join(",");
      }
      const left = distance(current);
      board.dataset.position = current.join(",");
      status.textContent = "(" + current.join(", ") + ") · " +
        (left === 0 ? "At goal" : left + (left === 1 ? " move to goal" : " moves to goal"));
      step.disabled = left === 0;
    }

    render();
  }

  document.querySelectorAll("[data-knight-graph]").forEach(mount);
})();
