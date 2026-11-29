(() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const pieceColors = ["#ff9c78", "#b49ddc", "#eac377", "#94b3de", "#a1c6a5", "#eaa2ba", "#86c3c4", "#d6aa89", "#c3aedd", "#f0ad7c"];
  const palettes = {
    light: {ink: "#42384f", muted: "#655b73", track: "#b3a5c4", well: "#ddd5e9", accent: "#b3432c", second: "#6852a0", band: "#eed0c2", otherBand: "#dfd5ee"},
    dark: {ink: "#eee8f5", muted: "#c4b9d1", track: "#786a88", well: "#3b3348", accent: "#ffa180", second: "#c7a9fc", band: "#68483e", otherBand: "#51435f"}
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const point = (x, y) => ({x, y});
  const circlePoint = (x, y, radius, angle) => point(x + radius * Math.cos(angle), y + radius * Math.sin(angle));

  function stroke(ctx, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function rect(ctx, x, y, width, height, radius, fill, border, weight = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, Math.min(radius, height / 2, width / 2));
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (border) stroke(ctx, border, weight);
  }
  function text(ctx, value, x, y, size, color, monospace = false) {
    ctx.font = (monospace ? "500 " : "650 ") + size + "px " + (monospace ? "Consolas, monospace" : "Bricolage, system-ui, sans-serif");
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(value), x, y);
  }
  function piece(ctx, value, at, size, square = false) {
    const r = size / 2;
    rect(ctx, at.x - r, at.y - r, size, size, square ? r * .38 : r, pieceColors[value % pieceColors.length], "#493e51", 1.35);
    text(ctx, value + 1, at.x, at.y, Math.min(19, size * .48), "#2c2631");
  }
  function arrow(ctx, at, angle, color, size = 5) {
    ctx.save();
    ctx.translate(at.x, at.y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size, -size * .67); ctx.lineTo(-size, size * .67); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.restore();
  }
  // Both the guide and the moving token sample the same directed curve.
  function quadratic(a, b, control, t) {
    const q = 1 - t;
    return point(q*q*a.x + 2*q*t*control.x + t*t*b.x, q*q*a.y + 2*q*t*control.y + t*t*b.y);
  }
  function route(ctx, a, b, control, color, tip = .6) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(control.x, control.y, b.x, b.y);
    stroke(ctx, color, 1.6);
    const tangent = point(mix(control.x - a.x, b.x - control.x, tip), mix(control.y - a.y, b.y - control.y, tip));
    arrow(ctx, quadratic(a, b, control, tip), Math.atan2(tangent.y, tangent.x), color, 4);
  }
  function rowMetrics(w, n) {
    const pitch = Math.min(77, (w - 22) / n);
    const left = (w - (n - 1) * pitch) / 2;
    return {pitch, x: i => left + i * pitch};
  }
  function rail(ctx, row, n, y, size, colors) {
    const x = row.x(0) - size * .64;
    const width = row.x(n - 1) - x + size * .64;
    rect(ctx, x, y - size * .65, width, size * 1.3, size * .28, colors.well, colors.track);
    for (let i = 0; i < n; i++) text(ctx, i, row.x(i), y + size * .97, Math.min(12, row.pitch * .37), colors.muted, true);
  }
  function bracket(ctx, x1, x2, y, color) {
    ctx.beginPath(); ctx.moveTo(x1, y - 4); ctx.lineTo(x1, y); ctx.lineTo(x2, y); ctx.lineTo(x2, y - 4);
    stroke(ctx, color, 2);
  }

  function drawRow(d) {
    const {ctx, w, h, n, before, dest, edge, id, t, colors} = d;
    const row = rowMetrics(w, n);
    const size = Math.min(42, h * .2, row.pitch * .76);
    const y = h * .49;
    rail(ctx, row, n, y, size, colors);
    const moved = dest.map((to, from) => from !== to ? from : -1).filter(i => i >= 0);
    const rotation = (id === "lrx" || id === "lx") && (edge === "L" || edge === "R") ||
      id === "larx" && edge === "g1" || id === "prefix_cycles" || id === "down_cycles";
    // Adjacent hops stay on the rail in a rotation. The wrapping token travels above it.
    const paths = [];
    for (let i = 0; i < n; i++) {
      const j = dest[i], a = point(row.x(i), y), b = point(row.x(j), y);
      const jump = Math.abs(j - i);
      const lift = Math.min(h * .66, size * 3.0);
      const offset = rotation && moved.length > 2 ? (jump > 1 ? -lift : 0) : Math.sign(i - j) * lift * .82;
      const control = point((a.x + b.x) / 2, y + offset);
      if (i !== j) route(ctx, a, b, control, colors.accent);
      paths.push(quadratic(a, b, control, t));
    }
    if (moved.length && (id === "prefix_cycles" || id === "down_cycles")) {
      bracket(ctx, row.x(moved[0]) - size * .42, row.x(moved.at(-1)) + size * .42, y + size * 1.35, colors.second);
    }
    const square = id === "coxeter" || id === "larx";
    before.forEach((value, i) => piece(ctx, value, paths[i], size, square));
  }

  function drawBlocks(d) {
    const {ctx, w, h, n, before, dest, t, id, colors} = d;
    const row = rowMetrics(w, n), y = h * .5;
    const size = Math.min(39, row.pitch * .76, h * .16);
    rail(ctx, row, n, y, size, colors);
    // Each maximal run with one displacement is a block that travels intact.
    for (let start = 0; start < n; ) {
      const delta = dest[start] - start;
      let end = start + 1;
      while (end < n && dest[end] - end === delta) end++;
      const shift = delta * row.pitch * t;
      const lift = id === "transposons" ? (delta > 0 ? -1 : 0) : -Math.sign(delta);
      const by = y + lift * Math.sin(Math.PI * t) * Math.min(h * .26, size * 1.55);
      if (delta) {
        const left = row.x(start) + shift - size * .6;
        const width = row.x(end - 1) - row.x(start) + size * 1.2;
        rect(ctx, left, by - size * .62, width, size * 1.24, size * .24,
          delta > 0 ? colors.band : colors.otherBand, delta > 0 ? colors.accent : colors.second, 2);
      }
      for (let i = start; i < end; i++) piece(ctx, before[i], point(row.x(i) + shift, by), size * .89, true);
      start = end;
    }
  }

  function drawPancakes(d) {
    const {ctx, w, h, n, before, dest, t, colors} = d;
    const pitch = Math.min(34, (h - 45) / (n + 1));
    const maxWidth = Math.min(w * .53, h * .77, 257);
    const cx = w * .48, base = (h + n * pitch) / 2;
    const y = i => base - (i + .5) * pitch;
    const moved = dest.map((to, i) => to !== i ? i : -1).filter(i => i >= 0);
    const low = moved[0], high = moved.at(-1);
    const rotating = moved.length > 0;
    // The middle pancake of an odd reversal also belongs to the rigid body.
    const mid = rotating ? (y(low) + y(high)) / 2 : 0;
    const angle = t * Math.PI;
    const swing = Math.sin(angle);
    const liftX = Math.min(maxWidth * .45, w * .16) * swing;
    const liftY = (h / 2 - mid) * swing;
    rect(ctx, cx - maxWidth * .57, base + 3, maxWidth * 1.14, 5, 2.5, colors.track);
    if (rotating) {
      const x = cx - maxWidth * .55 - 5;
      ctx.beginPath(); ctx.moveTo(x + 4, y(high) - pitch * .42); ctx.lineTo(x, y(high) - pitch * .42);
      ctx.lineTo(x, y(low) + pitch * .42); ctx.lineTo(x + 4, y(low) + pitch * .42); stroke(ctx, colors.accent, 2);
    }
    const draw = (value, i, flip) => {
      const width = maxWidth * (.34 + .66 * value / Math.max(1, n - 1));
      const thickness = pitch * .82;
      const localY = y(i) - mid;
      const x = flip ? cx + liftX - localY * Math.sin(angle) : cx;
      const yy = flip ? mid + liftY + localY * Math.cos(angle) : y(i);
      ctx.save(); ctx.translate(x, yy);
      if (flip) ctx.rotate(angle);
      rect(ctx, -width / 2, -thickness / 2, width, thickness, thickness / 2, "#dba064", "#9b643f", 1.4);
      rect(ctx, -width / 2 + 1, -thickness / 2 + 1, width - 2, thickness * .67, thickness / 2, "#f1c787");
      ctx.restore();
      text(ctx, value + 1, x, yy, Math.min(17, pitch * .54), "#442f25");
    };
    before.forEach((value, i) => { if (!rotating || i < low || i > high) draw(value, i, false); });
    if (rotating) for (let i = low; i <= high; i++) draw(before[i], i, true);
  }

  function drawCycles(d) {
    const {ctx, w, h, n, before, dest, t, id, colors} = d;
    const cx = w / 2, cy = h / 2;
    const radius = Math.min(w * .33, h * .34, 122);
    const points = before.map((_, i) => circlePoint(cx, cy, radius, -Math.PI / 2 + TAU * i / n));
    const size = Math.min(42, radius * .43, 1.48 * radius * Math.sin(Math.PI / n));
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); stroke(ctx, colors.track, 1.65);
    const moving = [];
    for (let i = 0; i < n; i++) {
      const theta = -Math.PI / 2 + TAU * i / n;
      const label = circlePoint(cx, cy, radius + size * .57 + 8, theta);
      text(ctx, i, label.x, label.y, Math.min(12, size * .4), id === "01i" && i < 2 ? colors.accent : colors.muted, true);
      const a = points[i], b = points[dest[i]];
      const dx = b.x - a.x, dy = b.y - a.y;
      const control = point((a.x + b.x) / 2 - dy * .25, (a.y + b.y) / 2 + dx * .25);
      if (i !== dest[i]) route(ctx, a, b, control, colors.accent);
      moving.push(quadratic(a, b, control, t));
    }
    before.forEach((v, i) => piece(ctx, v, moving[i], size));
  }

  function drawTopSpin(d) {
    const {ctx, w, h, n, before, dest, edge, t, colors} = d;
    const k = Math.min(n, 4);
    const rx = Math.min(w * .31, h * .30, 107);
    const cx = w / 2, cy = h * .405;
    const pitch = 2 * rx / (k - 1);
    const ry = Math.min(h - cy - 22, rx * 1.49);
    const size = Math.min(34, pitch * .65, Math.min(rx, ry) * 2 * Math.sin(Math.PI / (2 * (n - k + 1))) * .8);
    // Slots 0…k−1 form a straight diameter on the turntable. The return rail
    // joins the two ends underneath. A full rotation follows this closed rail.
    function at(index) {
      index = (index % n + n) % n;
      if (index <= k - 1) return point(cx - rx + pitch * index, cy);
      const theta = (index - k + 1) * Math.PI / (n - k + 1);
      return point(cx + rx * Math.cos(theta), cy + ry * Math.sin(theta));
    }
    const flip = edge === "Rk";
    ctx.beginPath(); ctx.arc(cx, cy, rx + size * .18, 0, TAU); ctx.fillStyle = colors.well; ctx.fill();
    stroke(ctx, flip ? colors.accent : colors.track, flip ? 2.6 : 1.3);
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); stroke(ctx, colors.track, 2.5);
    const theta = flip ? t * Math.PI : 0;
    const a = circlePoint(cx, cy, rx, theta), b = circlePoint(cx, cy, rx, theta + Math.PI);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); stroke(ctx, flip ? colors.accent : colors.muted, 2.5);
    if (edge === "L" || edge === "R") arrow(ctx, point(cx, cy + ry), edge === "L" ? 0 : Math.PI, colors.accent, 6);
    for (let i = 0; i < n; i++) {
      let pos = at(i);
      if (flip && i < k) {
        const x = (i - (k - 1) / 2) * pitch;
        pos = point(cx + x * Math.cos(theta), cy + x * Math.sin(theta));
      } else if (edge === "L" || edge === "R") {
        pos = at(i + (edge === "L" ? -t : t));
      }
      if (t === 1) pos = at(dest[i]);
      piece(ctx, before[i], pos, size);
    }
  }

  function drawWiring(d) {
    const {ctx, w, h, n, before, after, edge, id, t, colors} = d;
    const row = rowMetrics(w, n);
    const top = h * .31, bottom = h * .70;
    const size = Math.min(38, row.pitch * .69, h * .17);
    // An idle diagram compares the goal order to this position. For a move both
    // rows instead refer to its source and destination.
    const source = edge ? before : before.map((_, i) => i);
    const dest = source.map(value => after.indexOf(value));
    const groups = new Map();
    let nextGroup = 0;
    source.forEach((_, i) => {
      if (groups.has(i)) return;
      for (let j = i; !groups.has(j); j = dest[j]) groups.set(j, nextGroup);
      if (dest[i] !== i) nextGroup++;
    });
    const wires = [colors.accent, colors.second, colors.muted];
    const yName = top - size * .9;
    text(ctx, edge ? "Before" : "Goal", w / 2, yName, 12, colors.muted);
    text(ctx, edge ? "After" : "Current", w / 2, bottom + size * .94, 12, colors.muted);
    source.forEach((value, i) => {
      const x0 = row.x(i), x1 = row.x(dest[i]);
      ctx.beginPath(); ctx.moveTo(x0, top); ctx.bezierCurveTo(x0, mix(top,bottom,.56), x1, mix(top,bottom,.44), x1, bottom);
      const color = dest[i] === i ? colors.track : wires[(id === "conjugacy_class" ? groups.get(i) : i) % wires.length];
      stroke(ctx, color, dest[i] === i ? 1.1 : 2);
    });
    source.forEach((value, i) => {
      const x0 = row.x(i), x1 = row.x(dest[i]);
      piece(ctx, value, point(x0,top), size * .67, true);
      const u = edge ? t : 1, smooth = u*u*(3-2*u);
      const y = top*(1-u)**3 + 3*(1-u)**2*u*mix(top,bottom,.56) + 3*(1-u)*u*u*mix(top,bottom,.44) + bottom*u**3;
      piece(ctx, value, point(mix(x0,x1,smooth), y), size, true);
    });
  }

  function drawRings(d) {
    const {ctx, w, h, before, dest, edge, t, graph, colors} = d;
    const hr = graph.hr_layout;
    const layout = window.CayleyClient.layoutHungarianRings(hr.left_size, hr.left_index, hr.right_size, hr.right_index, hr.full_size, w, h);
    const active = /^-?[LR]$/.test(edge) ? edge.slice(-1) : null;
    const activeRing = layout.rings[active];
    const size = Math.min(37, Math.max(20, Math.min(w, h) * .105));
    for (const name of ["L","R"]) {
      const ring = layout.rings[name], other = layout.rings[name === "L" ? "R" : "L"];
      const side = name === "L" ? -1 : 1;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, ring.radius, 0, TAU);
      stroke(ctx, name === active ? colors.accent : colors.muted, name === active ? 3 : 2);
      const x = (ring.x + side * ring.radius + other.x + side * other.radius) / 2;
      text(ctx, name, x, ring.y, 13, name === active ? colors.accent : colors.muted, true);
    }
    before.forEach((value, i) => {
      let at = layout.positions[i];
      if (activeRing && dest[i] !== i) {
        const angle = Math.atan2(at.y - activeRing.y, at.x - activeRing.x);
        at = circlePoint(activeRing.x, activeRing.y, activeRing.radius, angle + (edge[0] === "-" ? 1 : -1) * t * TAU / activeRing.slots.length);
      }
      piece(ctx, value, at, size);
    });
  }

  function draw(p, graph, before, after, progress, edge, preview) {
    if (preview?.target?.length === after.length) {
      before = after; after = preview.target; edge = preview.edge; progress = 0;
    }
    const ctx = p.drawingContext, id = graph.id;
    const colors = palettes[document.documentElement.dataset.theme] || palettes.light;
    const d = {ctx, graph, id, colors, before, after, edge, t: progress, n: before.length,
      dest: before.map(v => after.indexOf(v)), w: p.width, h: p.height};
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    if (id === "hungarian_rings") drawRings(d);
    else if (id === "top_spin") drawTopSpin(d);
    else if (id === "pancake" || id === "full_reversals") drawPancakes(d);
    else if (id === "block_interchange" || id === "transposons") drawBlocks(d);
    else if (id === "rand_generators" || id === "conjugacy_class") drawWiring(d);
    else if (graph.visual.theme === "orbit" && id !== "down_cycles") drawCycles(d);
    else drawRow(d);
    ctx.restore();
  }
  window.CayleyPermutationDiagrams = {draw};
})();
