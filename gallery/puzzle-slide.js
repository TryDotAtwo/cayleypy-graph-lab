(() => {
  "use strict";

  const directions = [
    {name: "L", row: 0, col: -1, inverse: 1, label: "left"},
    {name: "R", row: 0, col: 1, inverse: 0, label: "right"},
    {name: "U", row: -1, col: 0, inverse: 3, label: "up"},
    {name: "D", row: 1, col: 0, inverse: 2, label: "down"},
  ];

  function build(n = 2, k = 2) {
    const rows = Number(n);
    const columns = Number(k);
    if (![rows, columns].every(size => Number.isInteger(size) && size >= 2 && size <= 6)) {
      throw new RangeError("Sliding Tiles needs 2 to 6 rows and 2 to 6 columns.");
    }

    const goal = Array.from({length: rows * columns}, (_, i) => (i + 1) % (rows * columns));
    const moves = directions.map(direction => direction.name);

    function apply(state, moveIndex) {
      const direction = directions[moveIndex];
      const blank = state.indexOf(0);
      if (!direction || blank < 0) return null;
      const row = Math.floor(blank / columns) + direction.row;
      const col = blank % columns + direction.col;
      if (row < 0 || col < 0 || row >= rows || col >= columns) return null;
      const target = row * columns + col;
      const next = state.slice();
      [next[blank], next[target]] = [state[target], 0];
      return next;
    }

    // Follow the perimeter once. The larger boards then put the gap one row
    // and one column away from the lower-right corner.
    const pattern = "U".repeat(rows - 1) + "L".repeat(columns - 1) +
      "D".repeat(rows - 1) + "R".repeat(columns - 1) + (rows * columns > 4 ? "UL" : "");
    const startMoves = [...pattern].map(name => moves.indexOf(name));
    const start = startMoves.reduce(apply, goal);

    return {
      goal, start, moves, apply, startMoves,
      inverse: moveIndex => directions[moveIndex].inverse,
      describe: moveIndex => "Move the empty square " + directions[moveIndex].label + ".",
    };
  }

  function roundedRect(ctx, x, y, width, height, radius, fill) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  const tileColors = Array.from({length: 36}, (_, value) => {
    const hue = (18 + (value - 1) * 137) % 360;
    const saturation = 52 + value % 3 * 7;
    const lightness = 69 + Math.floor((value - 1) / 5) % 3 * 4;
    return {
      face: `hsl(${hue} ${saturation}% ${lightness}%)`,
      highlight: `hsl(${hue} ${saturation}% ${lightness + 14}%)`,
      rim: `hsl(${hue} ${saturation - 5}% ${lightness - 20}%)`,
    };
  });

  function drawTile(ctx, value, centerX, centerY, size) {
    const x = centerX - size / 2;
    const y = centerY - size / 2;
    const radius = size * .11;
    const colors = tileColors[value];

    if (size >= 12) {
      const rim = Math.max(.8, size * .045);
      roundedRect(ctx, x, y + rim, size, size, radius, colors.rim);
      const face = ctx.createLinearGradient(x, y, x + size, y + size);
      face.addColorStop(0, colors.highlight);
      face.addColorStop(.7, colors.face);
      roundedRect(ctx, x, y, size, size, radius, face);
    } else {
      roundedRect(ctx, x, y, size, size, radius, colors.face);
    }

    if (size < (value < 10 ? 7 : 9)) return;
    ctx.fillStyle = "#282631";
    ctx.font = `700 ${size * .66}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(value, centerX, centerY, size * .89);
  }

  function slidingTile(before, after, columns, progress) {
    if (!before || before.length !== after.length || progress >= 1) return null;
    const to = before.indexOf(0);
    const from = after.indexOf(0);
    const distance = Math.abs(Math.floor(to / columns) - Math.floor(from / columns)) +
      Math.abs(to % columns - from % columns);
    if (distance !== 1 || !before.every((value, index) =>
      value === after[index === from ? to : index === to ? from : index])) return null;
    return {to, from, progress: Math.max(0, progress)};
  }

  // Bounds start at (0, 0). Callers may translate the context to draw a thumbnail.
  function draw(ctx, state, width, height, {n = 2, k = 2} = {}, {before, progress = 1} = {}) {
    const rows = Number(n);
    const columns = Number(k);
    if (!state || state.length !== rows * columns || width <= 2 || height <= 2) return;

    const cell = Math.min(width / (columns + .44), height / (rows + .44));
    const frame = cell * .13;
    const boardWidth = columns * cell;
    const boardHeight = rows * cell;
    const left = (width - boardWidth) / 2;
    const top = (height - boardHeight) / 2;
    const radius = cell * .18;
    const tileSize = cell * .89;
    const moving = slidingTile(before, state, columns, progress);
    const centerX = index => left + (index % columns + .5) * cell;
    const centerY = index => top + (Math.floor(index / columns) + .5) * cell;

    ctx.save();
    const outline = ctx.createLinearGradient(left, top, left + boardWidth, top + boardHeight);
    outline.addColorStop(0, "#f5dab0");
    outline.addColorStop(1, "#b88761");
    roundedRect(ctx, left - frame, top - frame, boardWidth + frame * 2, boardHeight + frame * 2, radius, outline);
    roundedRect(ctx, left, top, boardWidth, boardHeight, radius * .52, "#96765d");

    state.forEach((value, index) => {
      if (!value || moving?.to === index) return;
      drawTile(ctx, value, centerX(index), centerY(index), tileSize);
    });
    if (moving) {
      const {from, to, progress} = moving;
      const x = centerX(from) + (centerX(to) - centerX(from)) * progress;
      const y = centerY(from) + (centerY(to) - centerY(from)) * progress;
      drawTile(ctx, state[to], x, y, tileSize);
    }
    ctx.restore();
  }

  window.GallerySlide = {build, draw};
})();
