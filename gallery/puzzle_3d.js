/* CayleyPy sticker states displayed as rigid puzzle pieces. Catalog indices use U,F,R,B,L,D. */
window.Puzzle3d = (() => {
  "use strict";

  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const normals = [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
    [0, 0, -1],
    [-1, 0, 0],
    [0, -1, 0],
  ];
  const colors = [
    [245, 243, 232],
    [20, 157, 89],
    [218, 56, 60],
    [49, 100, 191],
    [247, 137, 38],
    [244, 201, 61],
  ];
  // The tetrahedron vertices are the upper, rear, right and left tips.
  const tetraVertices = [
    [0, 1.5, 0],
    [0, -0.5, -Math.SQRT2],
    [Math.sqrt(1.5), -0.5, Math.SQRT1_2],
    [-Math.sqrt(1.5), -0.5, Math.SQRT1_2],
  ];
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const mul = (a, k) => a.map((x) => x * k);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const unit = (a) => mul(a, 1 / Math.hypot(...a));
  const center = (points) => mul(points.reduce(add, [0, 0, 0]), 1 / points.length);
  const key = (p) => p.map((v) => Math.round(v * 10000)).join(",");
  const viewStorageKey = "cayleypy-puzzle-view";
  let preferredView = "3D";
  try {
    if (window.localStorage.getItem(viewStorageKey) === "Net") preferredView = "Net";
  } catch {
    // The preference still lasts across exhibits when browser storage is unavailable.
  }
  const mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  const color = (rgb, lux) =>
    "rgb(" + rgb.map((v) => Math.round(Math.min(255, v * lux))).join(",") + ")";
  const netColors = colors.map((rgb) => color(rgb, 0.98));
  const models = new WeakMap();
  const nets = new WeakMap();
  let current = null;

  function rotate(point, axis, angle) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return add(add(mul(point, c), mul(cross(axis, point), s)), mul(axis, dot(axis, point) * (1 - c)));
  }

  // Catalog permutations gather source indices: next[dest] = old[perm[dest]].
  // Match a generator by its complete sticker permutation, even for uniformly
  // coloured faces. The 2x2 and 3x3 catalogs use different right-layer labels.
  function bindTurns(stickers, candidates, graph) {
    const slots = new Map(stickers.map((s, i) => [key(s.center), i]));
    const turns = new Map();
    for (const turn of candidates) {
      const perm = new Array(stickers.length);
      for (const [i, sticker] of stickers.entries()) {
        const dest = turn.affects(sticker)
          ? slots.get(key(rotate(sticker.center, turn.axis, turn.angle)))
          : i;
        perm[dest] = i;
      }
      turns.set(perm.join(","), turn);
    }
    return new Map(
      graph.generator_permutations.map((p, i) => {
        const turn = turns.get(p.join(","));
        if (!turn) throw new Error("Unknown physical turn " + graph.generator_names[i]);
        return [graph.generator_names[i], turn];
      }),
    );
  }

  function cube(graph, n) {
    const h = (n - 1) / 2;
    // Local directions increasing column and row on each face in catalog order.
    const columns = [
      [1, 0, 0],
      [1, 0, 0],
      [0, 0, -1],
      [-1, 0, 0],
      [0, 0, 1],
      [1, 0, 0],
    ];
    const rows = [
      [0, 0, 1],
      [0, -1, 0],
      [0, -1, 0],
      [0, -1, 0],
      [0, -1, 0],
      [0, 0, -1],
    ];
    const panels = [],
      stickers = new Array(6 * n * n);
    function addCubie(ix, iy, iz) {
      const piece = [ix - h, iy - h, iz - h];
      for (let face = 0; face < 6; face++) {
        const normal = normals[face],
          col = columns[face],
          row = rows[face];
        const middle = add(piece, mul(normal, 0.498));
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => add(middle, add(mul(col, a * 0.498), mul(row, b * 0.498))));
        const exterior = dot(piece, normal) === h;
        const index = exterior ? face * n * n + (dot(piece, row) + h) * n + dot(piece, col) + h : -1;
        const panel = { center: middle, normal, vertices: corners, piece, index, face };
        panels.push(panel);
        if (exterior) stickers[index] = panel;
      }
    }
    for (let ix = 0; ix < n; ix++) {
      for (let iy = 0; iy < n; iy++) {
        for (let iz = 0; iz < n; iz++) addCubie(ix, iy, iz);
      }
    }
    const candidates = [];
    for (const axis of axes) {
      for (let i = 0; i < n; i++) {
        const layer = i - h;
        for (const sign of [-1, 1]) {
          candidates.push({
            axis,
            angle: (sign * Math.PI) / 2,
            affects: (s) => dot(s.piece, axis) === layer,
          });
        }
      }
    }
    return {
      panels,
      turns: bindTurns(stickers, candidates, graph),
      radius: (n * Math.sqrt(3)) / 2,
      pigment: (id) => id,
      netSize: [4, 3],
      netPoint(face, point) {
        const [x, y] = [
          [1, 0],
          [1, 1],
          [2, 1],
          [3, 1],
          [0, 1],
          [1, 2],
        ][face];
        return [x + 0.5 + dot(point, columns[face]) / n, y + 0.5 + dot(point, rows[face]) / n];
      },
    };
  }

  // The downward face is unfolded into the central inverted triangle. Its
  // three neighbors remain joined along their shared physical edges.
  const tetraNetHeight = Math.sqrt(3);
  function tetraNetPoint(face, point) {
    const upper = [
      [0, 0],
      [1, 0],
      [0, tetraNetHeight],
      [2, tetraNetHeight],
    ][face];
    const coords = [upper, [1, tetraNetHeight], [1.5, tetraNetHeight / 2], [0.5, tetraNetHeight / 2]];
    return tetraVertices.reduce(
      (sum, vertex, i) => {
        if (i === face) return sum;
        const weight = (1 + (3 * dot(point, vertex)) / 2.25) / 4;
        return add(sum, mul(coords[i], weight));
      },
      [0, 0],
    );
  }

  function tetrahedron(graph) {
    // Vertices in CayleyPy tip order u,b,r,l. For each opposite face its nine
    // triangular cells are enumerated row-wise in barycentric coordinates.
    const verts = tetraVertices;
    const labels = [
      27, 15, 7, 21, 33, 10, 18, 5, 30, 24, 12, 0, 22, 34, 9, 20, 4, 32, 26, 14, 1, 23, 35, 2, 16, 6, 28,
      25, 13, 8, 19, 31, 3, 17, 11, 29,
    ];
    const panels = [],
      stickers = new Array(36),
      pigments = [];
    for (let f = 0; f < 4; f++) {
      const sides = [0, 1, 2, 3].filter((i) => i !== f),
        normal = mul(unit(verts[f]), -1);
      function point(i, j) {
        const w = [0, 0, 0, 0];
        w[sides[0]] = (3 - i - j) / 3;
        w[sides[1]] = i / 3;
        w[sides[2]] = j / 3;
        return { w, xyz: verts.reduce((sum, v, k) => add(sum, mul(v, w[k])), [0, 0, 0]) };
      }
      function tri(a, b, c) {
        const vertices = [a.xyz, b.xyz, c.xyz],
          index = labels[panels.length];
        const bary = a.w.map((v, k) => (v + b.w[k] + c.w[k]) / 3);
        const panel = { center: center(vertices), normal, vertices, index, bary, face: f };
        panels.push(panel);
        stickers[index] = panel;
        pigments[index] = [5, 1, 3, 2][f];
      }
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3 - i; j++) {
          tri(point(i, j), point(i + 1, j), point(i, j + 1));
          if (i + j < 2) tri(point(i + 1, j), point(i + 1, j + 1), point(i, j + 1));
        }
      }
    }
    const candidates = [];
    for (let i = 0; i < 4; i++) {
      const axis = unit(verts[i]);
      for (const tip of [true, false]) {
        const cut = verts.filter((_, k) => k !== i).map((v) => mix(v, verts[i], tip ? 2 / 3 : 1 / 3));
        for (const sign of [-1, 1]) {
          candidates.push({
            axis,
            angle: (sign * 2 * Math.PI) / 3,
            cut,
            capNormal: mul(axis, tip ? -1 : 1),
            affects: (s) => (tip ? s.bary[i] > 2 / 3 : s.bary[i] < 1 / 3),
          });
        }
      }
    }
    return {
      panels,
      turns: bindTurns(stickers, candidates, graph),
      radius: 1.5,
      pigment: (id) => pigments[id],
      tetra: true,
      netSize: [2, tetraNetHeight],
      netPoint: tetraNetPoint,
    };
  }

  function pyramorphix(graph) {
    // Twizzle's Pyramorphix, with orientCenters and addRotations enabled.
    // Face order below is D, F, L, R. The catalog uses inverse orientation
    // indices within each orbit (corner or center): 3 * ord + ((3 - ori) % 3).
    // Each center is one physical sticker, with three reference points.
    const faces = [
      {
        corners: [
          [1, 3],
          [2, 9],
          [3, 6],
        ],
        center: 15,
        markerEdges: [
          [1, 3],
          [1, 2],
          [2, 3],
        ],
        pigment: 5,
      },
      {
        corners: [
          [0, 0],
          [2, 11],
          [3, 7],
        ],
        center: 12,
        markerEdges: [
          [0, 2],
          [0, 3],
          [2, 3],
        ],
        pigment: 1,
      },
      {
        corners: [
          [0, 2],
          [1, 4],
          [3, 8],
        ],
        center: 18,
        markerEdges: [
          [1, 3],
          [0, 3],
          [0, 1],
        ],
        pigment: 2,
      },
      {
        corners: [
          [0, 1],
          [1, 5],
          [2, 10],
        ],
        center: 21,
        markerEdges: [
          [0, 2],
          [1, 2],
          [0, 1],
        ],
        pigment: 3,
      },
    ];
    const panels = [];
    const stickers = new Array(24);
    const pigments = [];
    const midpoint = (i, j) => mix(tetraVertices[i], tetraVertices[j], 0.5);
    for (const [face, spec] of faces.entries()) {
      const normal = mul(unit(tetraVertices[face]), -1);
      for (const [i, index] of spec.corners) {
        const vertices = [tetraVertices[i]];
        for (const [neighbor] of spec.corners) {
          if (neighbor !== i) vertices.push(midpoint(i, neighbor));
        }
        const panel = { face, normal, vertices, center: center(vertices), index };
        stickers[index] = panel;
        pigments[index] = spec.pigment;
        panels.push(panel);
      }
      const vertices = spec.markerEdges.map(([i, j]) => midpoint(i, j));
      const middle = center(vertices);
      const markers = vertices.map((v, i) => {
        const index = spec.center + i;
        const point = mix(middle, v, 0.45);
        stickers[index] = { center: point };
        pigments[index] = spec.pigment;
        return { index, point };
      });
      panels.push({ face, normal, vertices, center: middle, index: spec.center, markers });
    }
    const candidates = [];
    for (const tip of tetraVertices) {
      for (const sign of [-1, 1]) {
        candidates.push({ axis: unit(tip), angle: (sign * 2 * Math.PI) / 3, affects: () => true });
      }
    }
    for (const b of [1, 2, 3]) {
      const [c, d] = [1, 2, 3].filter((i) => i !== b);
      const axis = unit(midpoint(0, b));
      const cut = [midpoint(0, c), midpoint(c, b), midpoint(b, d), midpoint(d, 0)];
      candidates.push({ axis, angle: Math.PI, affects: () => true });
      for (const side of [-1, 1]) {
        candidates.push({
          axis,
          angle: Math.PI * side,
          cut,
          capNormal: mul(axis, -side),
          affects: (p) => side * dot(p.center, axis) > 0,
        });
      }
    }
    return {
      panels,
      turns: bindTurns(stickers, candidates, graph),
      radius: 1.5,
      pigment: (id) => pigments[id],
      tetra: true,
      netSize: [2, tetraNetHeight],
      netPoint: tetraNetPoint,
    };
  }

  function modelFor(graph) {
    if (models.has(graph)) return models.get(graph);
    const graphId = graph.id;
    let model;
    if (graphId === "pyraminx") model = tetrahedron(graph);
    else if (graphId === "mini_pyramorphix") model = pyramorphix(graph);
    else model = cube(graph, graphId === "rubik_222" ? 2 : 3);
    models.set(graph, model);
    return model;
  }

  function roundedPath(path, vertices, rounding) {
    for (let i = 0; i < vertices.length; i++) {
      const vertex = vertices[i];
      const prev = vertices[(i + vertices.length - 1) % vertices.length];
      const next = vertices[(i + 1) % vertices.length];
      const start = mix(vertex, prev, rounding), end = mix(vertex, next, rounding);
      if (i === 0) path.moveTo(...start);
      else path.lineTo(...start);
      path.quadraticCurveTo(...vertex, ...end);
    }
    path.closePath();
  }

  function netFor(model) {
    if (nets.has(model)) return nets.get(model);
    const backing = new Path2D();
    const stickers = [];
    for (const panel of model.panels) {
      if (panel.index < 0) continue;
      const project = (point) => model.netPoint(panel.face, point);
      roundedPath(backing, panel.vertices.map(project), 0.025);
      const path = new Path2D();
      roundedPath(path, panel.vertices.map((v) => project(mix(panel.center, v, 0.913))), 0.066);
      const markers = panel.markers?.map(({ index, point }) => ({ index, point: project(point) }));
      stickers.push({ index: panel.index, path, markers });
    }
    const net = { backing, stickers };
    nets.set(model, net);
    return net;
  }

  function drawThumbnail(ctx, graph, state, x, y, width, height) {
    const model = modelFor(graph);
    const [cols, rows] = model.netSize;
    const scale = Math.min(width / cols, height / rows);
    const { backing, stickers } = netFor(model);
    const radius = Math.max(0.62 / scale, 0.0325);
    ctx.save();
    ctx.translate(x - cols * scale / 2, y - rows * scale / 2);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#32323a";
    ctx.fill(backing);
    for (const { index, path, markers } of stickers) {
      ctx.fillStyle = netColors[model.pigment(state[index])];
      ctx.fill(path);
      const marker = markers?.find(({ index }) => state[index] % 3 === 0);
      if (marker) {
        ctx.beginPath();
        ctx.arc(...marker.point, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(26, 27, 34, 0.82)";
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function mount(host, { graphId, getState }) {
    dispose();
    const graph = window.__CAYLEY__.graphs.find((g) => g.id === graphId);
    const model = modelFor(graph);
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%;cursor:grab;touch-action:pan-y";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    const orientationHint = "Drag to rotate. Arrow keys rotate the view. Home resets the view.";
    const views = document.createElement("div");
    views.className = "solid-views";
    views.setAttribute("role", "group");
    views.setAttribute("aria-label", "Puzzle view");
    const hint = document.createElement("span");
    hint.className = "solid-hint";
    hint.setAttribute("aria-hidden", "true");
    const oldRole = host.getAttribute("role");
    host.setAttribute("role", "group");
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const initialYaw = model.tetra ? 1.02 : 0.6;
    const initialPitch = model.tetra ? 0.16 : 0.48;
    let yaw = initialYaw,
      pitch = initialPitch,
      drag = null,
      raf = 0,
      w = 0,
      h = 0;
    let mode = preferredView;
    const buttons = ["3D", "Net"].map((name) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.title = name === "Net" ? "Show all faces unfolded" : "Show the rotatable solid";
      button.addEventListener("click", () => {
        preferredView = name;
        try { window.localStorage.setItem(viewStorageKey, name); } catch { /* Keep the in-memory preference. */ }
        selectMode(name);
      });
      views.appendChild(button);
      return button;
    });
    function selectMode(name) {
      mode = name;
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.textContent === mode));
      }
      hint.textContent = mode === "3D" ? "Drag to rotate" : "All faces unfolded";
      canvas.title = mode === "3D" ? orientationHint : hint.textContent;
      canvas.style.cursor = mode === "3D" ? "grab" : "default";
      canvas.tabIndex = mode === "3D" ? 0 : -1;
      syncLabel();
      refresh();
    }
    const radius = model.radius,
      lens = radius * 10;
    const light = unit([-0.45, 0.93, 0.8]);

    function shape(vertices, fill, rounding) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      roundedPath(ctx, vertices, rounding);
      ctx.fill();
    }
    function drawOrientationMark(position, side) {
      ctx.beginPath();
      ctx.arc(position[0], position[1], Math.max(1.7, side * 0.065), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(26, 27, 34, 0.82)";
      ctx.fill();
    }
    function drawNet(state) {
      const [cols, rows] = model.netSize;
      const unit = Math.min((w - 28) / cols, (h - 58) / rows);
      const left = (w - unit * cols) / 2;
      const top = 34 + (h - 54 - unit * rows) / 2;
      for (const panel of model.panels) {
        if (panel.index < 0) continue;
        function project(point) {
          const [col, row] = model.netPoint(panel.face, point);
          return [left + col * unit, top + row * unit];
        }
        const corners = panel.vertices.map(project);
        shape(corners, "#32323a", 0.025);
        const inset = panel.vertices.map((v) => project(mix(panel.center, v, 0.913)));
        shape(inset, netColors[model.pigment(state[panel.index])], 0.066);
        if (panel.markers) {
          const active = panel.markers.find((marker) => state[marker.index] % 3 === 0);
          drawOrientationMark(project(active.point), unit * 0.5);
        }
      }
    }
    function paint() {
      raf = 0;
      if (!w || !h) return;
      const st = getState(),
        t = reduced.matches ? 1 : Math.max(0, Math.min(1, st.t));
      const turn = t < 1 ? model.turns.get(st.edge) : null;
      const state = turn ? st.s0 : st.s1;
      if (!state?.length) return;
      syncLabel(st);
      ctx.clearRect(0, 0, w, h);
      if (mode === "Net") {
        drawNet(st.s1);
        return;
      }
      const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const toward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
      const up = cross(toward, right),
        eye = mul(toward, lens);
      const scale = Math.min(w * 0.45, h * 0.44) / radius;
      function project(p) {
        const k = lens / (lens - dot(p, toward));
        return [w / 2 + scale * k * dot(p, right), h / 2 - scale * k * dot(p, up)];
      }
      const visible = [];
      for (const panel of model.panels) {
        const moving = turn && turn.affects(panel);
        const rotated = (p) => (moving ? rotate(p, turn.axis, turn.angle * t) : p);
        const middle = rotated(panel.center),
          normal = rotated(panel.normal);
        if (dot(normal, sub(eye, middle)) <= 0) continue;
        visible.push({
          middle,
          normal,
          depth: dot(middle, toward),
          index: panel.index,
          vertices: panel.vertices.map(rotated),
          marker: panel.markers && rotated(panel.markers.find((m) => state[m.index] % 3 === 0).point),
        });
      }
      if (turn?.cut && t > 0) {
        // During a turn the solid cut surfaces close the two tetrahedral parts.
        const middle = center(turn.cut),
          facing = dot(turn.capNormal, sub(eye, middle)) > 0;
        const moved = turn.cut.map((v) => rotate(v, turn.axis, turn.angle * t));
        const vertices = facing ? moved : turn.cut;
        const normal = facing ? turn.capNormal : mul(turn.capNormal, -1);
        visible.push({
          middle,
          normal,
          depth: dot(middle, toward),
          index: -1,
          vertices,
          coveredBy: facing ? turn.cut : moved,
        });
      }
      visible.sort((a, b) => a.depth - b.depth);
      for (const panel of visible) {
        const luminosity = Math.max(0, dot(panel.normal, light));
        const corners = panel.vertices.map(project);
        if (panel.coveredBy) {
          // Only the part of a cut outside the opposite cut can be visible.
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
          panel.coveredBy.map(project).forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
          ctx.closePath();
          ctx.clip("evenodd");
        }
        shape(corners, color([48, 47, 55], 0.72 + 0.4 * luminosity), model.tetra ? 0.012 : 0.046);
        if (panel.coveredBy) ctx.restore();
        if (panel.index < 0) continue;
        const pigment = colors[model.pigment(state[panel.index])];
        const sticker = panel.vertices.map((v) =>
          project(mix(panel.middle, v, model.tetra ? 0.91 : 0.908)),
        );
        const px = sticker.map((p) => p[0]),
          py = sticker.map((p) => p[1]);
        const grad = ctx.createLinearGradient(
          Math.min(...px),
          Math.min(...py),
          Math.max(...px),
          Math.max(...py),
        );
        grad.addColorStop(0, color(pigment, 0.87 + 0.17 * luminosity));
        grad.addColorStop(1, color(pigment, 0.82 + 0.16 * luminosity));
        shape(sticker, grad, model.tetra ? 0.055 : 0.1);
        if (panel.marker) {
          // A dot on one corner of the flat center tracks its orientation.
          const width = Math.max(...px) - Math.min(...px),
            height = Math.max(...py) - Math.min(...py);
          drawOrientationMark(project(panel.marker), Math.min(width, height));
        }
      }
      if (turn && !reduced.matches) refresh();
    }
    function refresh() {
      if (!raf) raf = requestAnimationFrame(paint);
    }
    function resize() {
      const box = host.getBoundingClientRect(),
        dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.max(1, Math.round(box.width * dpr));
      const pixelHeight = Math.max(1, Math.round(box.height * dpr));
      if (box.width === w && box.height === h && canvas.width === pixelWidth && canvas.height === pixelHeight) return;
      w = box.width;
      h = box.height;
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      refresh();
    }
    function tilt(dx, dy) {
      yaw -= dx;
      pitch = Math.max(-1.54, Math.min(1.54, pitch + dy));
      refresh();
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (mode !== "3D" || drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", (e) => {
      if (drag?.id !== e.pointerId) return;
      tilt((e.clientX - drag.x) * 0.012, (e.clientY - drag.y) * 0.012);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    const release = () => {
      drag = null;
      canvas.style.cursor = "grab";
    };
    canvas.addEventListener("lostpointercapture", release);
    canvas.addEventListener("keydown", (e) => {
      if (mode !== "3D") return;
      if (e.key === "Home") {
        e.preventDefault();
        yaw = initialYaw;
        pitch = initialPitch;
        refresh();
        return;
      }
      const delta = {
        ArrowLeft: [-0.17, 0],
        ArrowRight: [0.17, 0],
        ArrowUp: [0, 0.17],
        ArrowDown: [0, -0.17],
      }[e.key];
      if (delta) {
        e.preventDefault();
        tilt(...delta);
      }
    });
    function syncLabel(frame) {
      const text = frame?.preview ? graph.title + ". Preview. Position " + frame.s1.join(", ") :
        host.getAttribute("aria-label") || graph.title;
      const label = text + ". " + canvas.title;
      if (canvas.getAttribute("aria-label") !== label) canvas.setAttribute("aria-label", label);
    }
    const observer = new ResizeObserver(resize);
    reduced.addEventListener("change", refresh);
    host.replaceChildren(canvas, views, hint);
    observer.observe(host);
    current = {
      resize,
      refresh,
      dispose() {
        observer.disconnect();
        reduced.removeEventListener("change", refresh);
        cancelAnimationFrame(raf);
        canvas.remove();
        views.remove();
        hint.remove();
        if (oldRole) host.setAttribute("role", oldRole);
        else host.removeAttribute("role");
      },
    };
    selectMode(preferredView);
    resize();
  }
  function dispose() {
    current?.dispose();
    current = null;
  }
  return {
    mount,
    dispose,
    drawThumbnail,
    geometryFor: modelFor,
    resize: () => current?.resize(),
    refresh: () => current?.refresh(),
    isActive: () => !!current,
  };
})();
