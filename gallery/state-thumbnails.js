(() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const pieceColors = [
    "#ff9c78", "#b49ddc", "#eac377", "#94b3de", "#a1c6a5", "#eaa2ba",
    "#86c3c4", "#d6aa89", "#c3aedd", "#f0ad7c", "#a8bd75", "#d8859c",
  ];
  const matrixColors = ["#303046", "#66579a", "#a04e3d", "#3d795f", "#84466d", "#836323", "#3e618a"];
  const solidIds = new Set(["mini_pyramorphix", "rubik_222", "rubik_333", "pyraminx"]);
  const blockIds = new Set(["coxeter", "larx", "block_interchange", "transposons"]);

  function roundedRect(ctx, x, y, w, h, radius, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function dot(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
  }

  function label(ctx, value, x, y, size, color) {
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(value, x, y);
  }

  function piece(ctx, value, x, y, size, block = false) {
    const radius = size / 2;
    const fill = pieceColors[value % pieceColors.length];
    if (block) {
      roundedRect(ctx, x - radius, y - radius, size, size, size * .17, fill, "#493e51");
    } else {
      dot(ctx, x, y, radius);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = "#493e51";
      ctx.stroke();
    }
    if (size >= (value >= 9 ? 13 : 9)) label(ctx, value + 1, x, y, size * .60, "#2c2631");
  }

  function row(ctx, state, w, h, track, block) {
    const pitch = Math.min(w / state.length, h * .55);
    const size = pitch * .84;
    const left = (w - (state.length - 1) * pitch) / 2;
    const y = h / 2;
    ctx.strokeStyle = track;
    ctx.beginPath();
    ctx.moveTo(left - size / 2, y);
    ctx.lineTo(w - left + size / 2, y);
    ctx.stroke();
    state.forEach((value, i) => piece(ctx, value, left + i * pitch, y, size, block));
  }

  function pancakes(ctx, state, w, h, track) {
    const pitch = h / (state.length + 1);
    const width = Math.min(w * .90, h * 1.16);
    const bottom = (h + state.length * pitch) / 2;
    const baseHeight = Math.max(.5, pitch * .20);
    roundedRect(ctx, (w - width * 1.10) / 2, bottom, width * 1.10, baseHeight, baseHeight / 2, track);
    state.forEach((value, i) => {
      const diameter = width * (.34 + .66 * value / Math.max(1, state.length - 1));
      const left = (w - diameter) / 2;
      const y = bottom - (i + .92) * pitch;
      roundedRect(ctx, left, y, diameter, pitch * .77, pitch * .38, "#dba064", "#9b643f");
      if (pitch > 4) roundedRect(ctx, left + .6, y + .42, diameter - 1.2, pitch * .48, pitch * .23, "#f1c787");
    });
  }

  function orbit(ctx, state, w, h, track) {
    const radius = Math.min(w, h) * .34;
    const size = Math.min(radius * .48, 1.55 * radius * Math.sin(Math.PI / state.length));
    dot(ctx, w / 2, h / 2, radius);
    ctx.strokeStyle = track;
    ctx.stroke();
    state.forEach((value, i) => {
      const angle = -Math.PI / 2 + TAU * i / state.length;
      piece(ctx, value, w / 2 + radius * Math.cos(angle), h / 2 + radius * Math.sin(angle), size);
    });
  }

  function topSpin(ctx, state, w, h, track) {
    const cx = w / 2, cy = h * .40;
    const rx = Math.min(w * .36, h * .30), ry = h * .44;
    const k = Math.min(state.length, 4);
    const pitch = 2 * rx / Math.max(1, k - 1);
    const arcSteps = state.length - k + 1;
    const size = Math.min(pitch * .77, 1.5 * Math.min(rx, ry) * Math.sin(Math.PI / (2 * arcSteps)));
    ctx.strokeStyle = track;
    dot(ctx, cx, cy, rx + size * .18);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(cx + rx, cy);
    ctx.stroke();
    state.forEach((value, i) => {
      const angle = (i - k + 1) * Math.PI / arcSteps;
      const x = cx + (i < k ? -rx + i * pitch : rx * Math.cos(angle));
      const y = cy + (i < k ? 0 : ry * Math.sin(angle));
      piece(ctx, value, x, y, size);
    });
  }

  function hungarianRings(ctx, graph, state, w, h, track) {
    const layout = graph.hr_layout;
    const { rings, positions } = window.CayleyClient.layoutHungarianRings(
      layout.left_size, layout.left_index, layout.right_size, layout.right_index, layout.full_size, w, h,
    );
    ctx.strokeStyle = track;
    for (const ring of [rings.L, rings.R]) {
      dot(ctx, ring.x, ring.y, ring.radius);
      ctx.stroke();
    }
    const size = Math.min(w * .16, h * .20,
      1.4 * rings.L.radius * Math.sin(Math.PI / rings.L.slots.length),
      1.4 * rings.R.radius * Math.sin(Math.PI / rings.R.slots.length));
    state.forEach((value, i) => piece(ctx, value, positions[i].x, positions[i].y, size));
  }

  function wiring(ctx, state, w, h) {
    const pitch = Math.min(w / state.length, h * .58);
    const size = Math.min(pitch * .63, h * .26);
    const left = (w - (state.length - 1) * pitch) / 2;
    const top = h * .24, bottom = h * .76;
    state.forEach((value, i) => {
      const x0 = left + value * pitch, x1 = left + i * pitch;
      ctx.beginPath();
      ctx.moveTo(x0, top);
      ctx.bezierCurveTo(x0, h * .55, x1, h * .45, x1, bottom);
      ctx.strokeStyle = pieceColors[value % pieceColors.length];
      ctx.stroke();
    });
    state.forEach((value, i) => {
      piece(ctx, value, left + value * pitch, top, size * .75, true);
      piece(ctx, value, left + i * pitch, bottom, size, true);
    });
  }

  function matrix(ctx, state, w, h) {
    const nested = Array.isArray(state[0]);
    const columns = nested ? state[0].length : Math.round(Math.sqrt(state.length));
    const rows = nested ? state.length : Math.ceil(state.length / columns);
    const cell = Math.min(w / columns, h / rows);
    const gap = cell * .10;
    const left = (w - cell * columns) / 2, top = (h - cell * rows) / 2;
    const values = nested ? state.flat() : state;
    values.forEach((value, i) => {
      const x = left + (i % columns) * cell + gap / 2;
      const y = top + Math.floor(i / columns) * cell + gap / 2;
      roundedRect(ctx, x, y, cell - gap, cell - gap, cell * .16, matrixColors[value], "#6c6584");
      if (cell >= 6.5) label(ctx, value, x + (cell - gap) / 2, y + (cell - gap) / 2, cell * .68, "#fff");
    });
  }

  // Coordinates are the center of the allocated bounds. Each illustration draws
  // the given position, using the same slot order as the large puzzle panel.
  function draw(ctx, graph, state, x, y, width, height) {
    if (!state?.length || width <= 2 || height <= 2) return;
    const w = width - 2, h = height - 2;
    if (solidIds.has(graph.id)) {
      window.Puzzle3d.drawThumbnail(ctx, graph, state, x, y, w, h);
      return;
    }
    const id = graph.id;
    const track = document.documentElement.dataset.theme === "dark" ? "#a494b6" : "#8d7d9f";
    ctx.save();
    ctx.translate(x - w / 2, y - h / 2);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(.45, Math.min(w, h) * .027);
    if (graph.renderer) graph.renderer.draw(ctx, state, w, h, graph.ui, {
      dark: document.documentElement.dataset.theme === "dark", labels: false
    });
    else if (graph.kind === "matrix") matrix(ctx, state, w, h);
    else if (id === "pancake" || id === "full_reversals") pancakes(ctx, state, w, h, track);
    else if (id === "hungarian_rings") hungarianRings(ctx, graph, state, w, h, track);
    else if (id === "top_spin") topSpin(ctx, state, w, h, track);
    else if (id === "rand_generators" || id === "conjugacy_class") wiring(ctx, state, w, h);
    else if (graph.visual?.theme === "orbit" && id !== "down_cycles") orbit(ctx, state, w, h, track);
    else row(ctx, state, w, h, track, blockIds.has(id));
    ctx.restore();
  }

  window.GalleryStateThumbnails = { draw };
})();
