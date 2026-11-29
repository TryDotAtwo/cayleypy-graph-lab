(() => {
  "use strict";

  const offsets = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const names = offsets.map(([x, y]) => `${x > 0 ? "R" : "L"}${Math.abs(x)}${y > 0 ? "U" : "D"}${Math.abs(y)}`);
  const files = "abcdefghijklmnopqrst";
  const light = {light: "#eeebfa", dark: "#ddd5ef", edge: "#9789ad", piece: "#252039", mark: "#655587"};
  const dark = {light: "#312d40", dark: "#3f374f", edge: "#7e6e91", piece: "#f7f2ff", mark: "#dacbf1"};

  function build(n = 8, k = 8) {
    if (![n, k].every(value => Number.isInteger(value) && value >= 4 && value <= 20)) {
      throw new RangeError("Knight boards need 4 to 20 rows and columns.");
    }
    const goal = [0, 0];
    const start = [Math.min(4, k - 1), 2];
    const span = Math.max(n - 1, k - 1);
    const onBoard = ([x, y]) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < k && y >= 0 && y < n;
    const slot = ([x, y]) => y * k + x;
    const inverse = index => (index + offsets.length / 2) % offsets.length;
    const distances = new Int16Array(n * k).fill(-1);
    const towardGoal = new Uint8Array(n * k);
    const queue = [goal];
    distances[slot(goal)] = 0;

    function apply(state, index) {
      const offset = offsets[index];
      if (!offset || !onBoard(state)) return null;
      const next = [state[0] + offset[0], state[1] + offset[1]];
      return onBoard(next) ? next : null;
    }

    for (let head = 0; head < queue.length; head++) {
      const state = queue[head];
      for (let move = 0; move < offsets.length; move++) {
        const next = apply(state, move);
        if (!next || distances[slot(next)] !== -1) continue;
        distances[slot(next)] = distances[slot(state)] + 1;
        towardGoal[slot(next)] = inverse(move);
        queue.push(next);
      }
    }
    const farthest = distances[slot(queue.at(-1))];

    function solve(state) {
      if (!onBoard(state) || distances[slot(state)] < 0) return null;
      const route = [];
      while (distances[slot(state)] > 0) {
        const move = towardGoal[slot(state)];
        route.push(move);
        state = apply(state, move);
      }
      return route;
    }

    function layout([x, y]) {
      return [(2 * x - k + 1) / span, (n - 1 - 2 * y) / span];
    }

    return {
      goal,
      start,
      startMoves: solve(start).map(inverse).reverse(),
      moves: names.slice(),
      apply,
      inverse,
      solve,
      layout,

      describe(index) {
        const [x, y] = offsets[index];
        return `Move ${Math.abs(x)} ${Math.abs(x) === 1 ? "file" : "files"} ${x > 0 ? "right" : "left"} and ` +
          `${Math.abs(y)} ${Math.abs(y) === 1 ? "rank" : "ranks"} ${y > 0 ? "up" : "down"}.`;
      },

      layout3d(state) {
        return [...layout(state), distances[slot(state)] / farthest - .5];
      }
    };
  }

  function label([x, y]) {
    return files[x] + (y + 1);
  }

  function draw(ctx, state, w, h, {n = 8, k = 8} = {}, options = {}) {
    if (w <= 0 || h <= 0 || !state) return;
    const useDark = options.dark ?? document.documentElement.dataset.theme === "dark";
    const palette = useDark ? dark : light;
    const padding = .025 * Math.min(w, h);
    const cell = Math.min((w - 2 * padding) / k, (h - 2 * padding) / n);
    const left = (w - cell * k) / 2;
    const top = (h - cell * n) / 2;
    const square = ([x, y]) => [left + x * cell, top + (n - 1 - y) * cell];
    const center = state => square(state).map(value => value + cell / 2);

    function dot(position, radius, color) {
      const [x, y] = center(position);
      ctx.beginPath();
      ctx.arc(x, y, radius * cell, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }

    function piece(position, color) {
      if (cell < 13) {
        dot(position, .37, palette.light);
        dot(position, .28, color);
        return;
      }
      const [x, y] = center(position);
      ctx.font = `600 ${.87 * cell}px "Segoe UI Symbol", "DejaVu Sans", "Noto Sans Symbols 2", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText("♞︎", x, y + cell * .025);
    }

    ctx.save();
    ctx.fillStyle = palette.light;
    ctx.fillRect(left, top, cell * k, cell * n);
    ctx.fillStyle = palette.dark;
    for (let y = 0; y < n; y++) {
      for (let x = y % 2; x < k; x += 2) ctx.fillRect(...square([x, y]), cell, cell);
    }
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = Math.min(1, .17 * cell);
    ctx.strokeRect(left, top, cell * k, cell * n);
    if (cell >= 6) {
      const [x, y] = square([0, 0]);
      ctx.strokeStyle = palette.mark;
      ctx.strokeRect(x + .13 * cell, y + .13 * cell, .74 * cell, .74 * cell);
    }
    for (const position of options.destinations ?? []) dot(position, .13, palette.mark);
    piece(state, palette.piece);
    if (options.preview) {
      ctx.globalAlpha *= .67;
      piece(options.preview, palette.mark);
    }
    ctx.restore();
  }

  window.GalleryKnight = {build, draw, label};
})();
