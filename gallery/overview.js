/* Show the reachable states and the routes connecting them to the current puzzle. */
window.GalleryOverview = (() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const MAX_DRAWN_EDGES = 8500;
  const MAX_STATE_CARDS = 18;
  const ARROW_ROTATION = {ArrowLeft: [-.2, 0], ArrowRight: [.2, 0], ArrowUp: [0, -.2], ArrowDown: [0, .2]};
  const stateKey = state => state.join(",");
  const formatCount = new Intl.NumberFormat("en");

  function layout(model, width, height) {
    const depth = model.depthReached;
    const sparse = model.nodes.length <= MAX_STATE_CARDS;
    const rings = Array.from({length: depth + 1}, () => []);
    for (const node of model.nodes) rings[node.depth].push(node);
    const center = {x: width / 2, y: height / 2, angle: -Math.PI / 2};
    const radius = Math.max(1, Math.min(width, height) / 2 - (sparse ? 23 : 12));
    const points = [center];
    const boundaries = [0];
    const total = model.nodes.length - 1;
    let cumulative = 0;
    for (let level = 1; level <= depth; level++) {
      const ring = rings[level];
      const inside = boundaries.at(-1);
      cumulative += ring.length;
      const outside = radius * (0.52 * level / depth + 0.48 * Math.sqrt(cumulative / total));
      boundaries.push(outside);
      const middle = (inside + outside) / 2;
      const thickness = outside - inside;
      const rowCount = sparse ? 1 : Math.max(1, Math.round(Math.sqrt(ring.length * thickness / (TAU * middle))));
      const rows = sparse && rowCount === 1 ? [inside + thickness * .9] :
        Array.from({length: rowCount}, (_, i) => inside + thickness * (i + .65) / (rowCount + .3));
      const weight = rows.reduce((sum, r) => sum + r, 0);
      const slots = [];
      let accounting = 0;
      for (let row = 0; row < rows.length; row++) {
        const extent = rows[row];
        const count = (row === rows.length - 1) ? ring.length - slots.length :
          Math.round(ring.length * (accounting + extent) / weight) - slots.length;
        for (let i = 0; i < count; i++) {
          slots.push({angle: TAU * (i + row / rows.length) / count, radius: extent});
        }
        accounting += extent;
      }
      slots.sort((a, b) => a.angle - b.angle);
      ring.sort((a, b) => points[a.parent].angle - points[b.parent].angle);
      let sine = 0, cosine = 0;
      for (let i = 0; i < ring.length; i++) {
        const delta = points[ring[i].parent].angle - slots[i].angle;
        sine += Math.sin(delta);
        cosine += Math.cos(delta);
      }
      const offset = level === 1 ? -Math.PI / 2 : Math.atan2(sine, cosine);
      ring.forEach((node, i) => {
        const {radius: r, angle} = slots[i];
        const theta = angle + offset;
        points[node.id] = {angle: (theta + TAU) % TAU, x: center.x + r * Math.cos(theta), y: center.y + r * Math.sin(theta)};
      });
    }
    return {points, center, boundaries};
  }

  function netCoordinates(model, puzzle, spatial) {
    const position = spatial ? puzzle.layout3D ?? puzzle.layout3d ?? puzzle.layout : puzzle.layout;
    let coordinates;
    if (position) {
      coordinates = model.nodes.map(node => position(node.state));
    } else {
      const layers = Array.from({length: model.depthReached + 1}, () => []);
      for (const node of model.nodes) layers[node.depth].push(node);
      coordinates = [];
      layers.forEach((layer, depth) => {
        const columns = Math.max(1, Math.ceil(Math.sqrt(layer.length / layers.length)));
        const rows = Math.ceil(layer.length / columns);
        layer.forEach(({id}, index) => {
          const column = index % columns;
          const row = Math.floor(index / columns);
          coordinates[id] = [
            ((depth + .16 + .68 * (column + .5) / columns) / layers.length) * 2 - 1,
            rows === 1 ? 0 : row / (rows - 1) * 1.7 - .85,
            spatial ? .6 * (row % 2 - .5) + .22 * (column % 2 - .5) : 0
          ];
        });
      });
    }
    return coordinates.map(([x, y, z = 0]) => ({x, y, z: spatial ? z : 0}));
  }

  function centerCoordinates(points, radius) {
    const axes = ["x", "y", "z"];
    const center = axes.map(axis => {
      const values = points.map(point => point[axis]);
      return (Math.max(...values) + Math.min(...values)) / 2;
    });
    const centered = points.map(({x, y, z}) => ({x: x - center[0], y: y - center[1], z: z - center[2]}));
    const scale = radius / (Math.max(...centered.map(({x, y, z}) => Math.hypot(x, y, z))) || 1);
    return centered.map(({x, y, z}) => ({x: x * scale, y: y * scale, z: z * scale}));
  }

  function projectNet(model, puzzle, width, height) {
    const coordinates = netCoordinates(model, puzzle, false);
    const xs = coordinates.map(({x}) => x);
    const ys = coordinates.map(({y}) => y);
    const x0 = (Math.max(...xs) + Math.min(...xs)) / 2;
    const y0 = (Math.max(...ys) + Math.min(...ys)) / 2;
    const scale = Math.min(Math.max(1, width - 48) / (Math.max(...xs) - Math.min(...xs) || .001),
      Math.max(1, height - 48) / (Math.max(...ys) - Math.min(...ys) || .001));
    const points = coordinates.map(({x, y}) => ({x: width / 2 + (x - x0) * scale, y: height / 2 + (y - y0) * scale}));
    return {points, center: points[0], boundaries: []};
  }

  function dot(path, point, radius) {
    path.moveTo(point.x + radius, point.y);
    path.arc(point.x, point.y, radius, 0, TAU);
  }

  function segment(path, a, b) {
    path.moveTo(a.x, a.y);
    path.lineTo(b.x, b.y);
  }

  function arrow(path, a, b, size) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < size * 3) return;
    const ux = dx / length, uy = dy / length;
    const x = b.x - ux * Math.min(9, length * .24), y = b.y - uy * Math.min(9, length * .24);
    path.moveTo(x, y);
    path.lineTo(x - size * ux + size * .55 * uy, y - size * uy - size * .55 * ux);
    path.lineTo(x - size * ux - size * .55 * uy, y - size * uy + size * .55 * ux);
    path.closePath();
  }

  function insideCard(x, y, card, gap = 0) {
    return Math.abs(x - card.x) <= card.width / 2 + gap && Math.abs(y - card.y) <= card.height / 2 + gap;
  }

  function stateCards(points, width, height, goalId) {
    if (points.length > MAX_STATE_CARDS) return [];
    const cardWidth = Math.max(52, Math.min(76, width * .18, height * .2));
    const cardHeight = Math.max(42, cardWidth * .72);
    const order = points.map((_, id) => id).sort((a, b) => (points[b].z ?? 0) - (points[a].z ?? 0));
    const cards = [], placed = [];
    for (const id of new Set([0, ...(goalId > 0 ? [goalId] : []), ...order])) {
      const {x, y} = points[id];
      const card = {x, y, width: cardWidth, height: cardHeight};
      if (x < cardWidth / 2 + 3 || x > width - cardWidth / 2 - 3 ||
          y < cardHeight / 2 + 3 || y > height - cardHeight / 2 - 3) continue;
      if (points.some((point, other) => id !== other && insideCard(point.x, point.y, card, 5))) continue;
      if (placed.some(other => Math.abs(x - other.x) < cardWidth + 3 && Math.abs(y - other.y) < cardHeight + 3)) continue;
      cards[id] = card;
      placed.push(card);
    }
    return cards;
  }

  function cardEndpoint(point, toward, card) {
    if (!card) return point;
    const dx = toward.x - point.x, dy = toward.y - point.y;
    if (!dx && !dy) return point;
    const fraction = Math.min(card.width / 2 / Math.abs(dx), card.height / 2 / Math.abs(dy));
    return {x: point.x + dx * fraction, y: point.y + dy * fraction};
  }

  function previewCard(point, width, height, points) {
    const cardWidth = Math.min(94, width * .42), cardHeight = 68, gap = 14;
    const dx = cardWidth / 2 + gap, dy = cardHeight / 2 + gap;
    const clip = (value, size, edge) => Math.max(size / 2 + 5, Math.min(edge - size / 2 - 5, value));
    const choices = [[dx, 0], [-dx, 0], [0, dy], [0, -dy]].map(([x, y]) => ({
      x: clip(point.x + x, cardWidth, width),
      y: clip(point.y + y, cardHeight, height),
      width: cardWidth,
      height: cardHeight
    })).filter(card => !insideCard(point.x, point.y, card, gap - 1));
    let best = choices[0], coverage = Infinity;
    for (const card of choices) {
      const covered = points.reduce((count, other) => count + Number(insideCard(other.x, other.y, card, 2)), 0);
      if (covered >= coverage) continue;
      best = card;
      coverage = covered;
    }
    return best;
  }

  function parentEdge(nodes, {source, target}) {
    return nodes[target].parent === source || nodes[source].parent === target;
  }

  function visibleLayer(graph, distance) {
    const end = graph.layerEnds[distance];
    const nodes = graph.nodes.slice(0, end);
    const all = graph.edges.filter(({source, target}) => source !== target && source < end && target < end);
    if (all.length <= MAX_DRAWN_EDGES) return {nodes, edges: all, depthReached: distance, sampled: false};
    const tree = [], cross = [];
    for (const edge of all) (parentEdge(nodes, edge) ? tree : cross).push(edge);
    const take = MAX_DRAWN_EDGES - tree.length;
    // Retain a route to every vertex, then sample cross-edges across the whole list.
    for (let i = 0; i < take; i++) tree.push(cross[Math.floor((i + .5) * cross.length / take)]);
    return {nodes, edges: tree, depthReached: distance, sampled: true};
  }

  function create(host, onSelect, onPreview) {
    host.classList.add("state-overview");
    const toolbar = document.createElement("div");
    toolbar.className = "overview-toolbar";
    const stats = document.createElement("div");
    stats.className = "overview-stats";
    stats.setAttribute("role", "status");
    const count = document.createElement("strong"), scope = document.createElement("span");
    count.className = "overview-count";
    scope.className = "overview-scope";
    const constraints = document.createElement("span");
    constraints.className = "overview-constraints";
    stats.append(count, scope, constraints);
    const depths = document.createElement("div"), distanceHeading = document.createElement("div");
    depths.className = "overview-distance";
    distanceHeading.className = "overview-distance-heading";
    const depthInput = document.createElement("input"), depthTitle = document.createElement("label");
    depthInput.id = `${host.id}-distance`;
    depthInput.type = "range";
    depthInput.min = depthInput.max = depthInput.value = "0";
    depthInput.step = "1";
    depthInput.disabled = true;
    depthTitle.htmlFor = depthInput.id;
    depthTitle.textContent = "Distance";
    const depthLabel = document.createElement("output");
    depthLabel.setAttribute("for", depthInput.id);
    depthLabel.setAttribute("aria-live", "off");
    distanceHeading.append(depthTitle, depthLabel);
    depths.append(distanceHeading, depthInput);
    toolbar.append(stats, depths);
    const canvas = document.createElement("canvas");
    canvas.className = "overview-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "State graph. Use left and right arrows to preview a position, then Enter to follow its path.");
    const note = document.createElement("p");
    note.className = "overview-note";
    note.setAttribute("role", "status");
    host.append(toolbar, canvas, note);

    const ctx = canvas.getContext("2d");
    const layer = document.createElement("canvas");
    const background = layer.getContext("2d");
    const touch = matchMedia("(hover: none)");
    let graph, origin, originKey, generators, fullModel, model, build, geometry, colors;
    let baseWidth = 0, baseHeight = 0, focusId = 0, goalId = -1, frame = 0;
    let requestedDepth = 1, cards = [];
    let projection = "2d", spatial, yaw = .45, pitch = -.27, cameraFrame = 0;
    let drag = null, ignoreClick = false;

    function palette() {
      const style = getComputedStyle(host);
      const get = name => style.getPropertyValue("--" + name).trim();
      return {
        ring: get("overview-ring"), band: get("overview-band"), edge: get("overview-edge"),
        tree: get("overview-tree"), dot: get("overview-dot"), goal: get("overview-goal"),
        ink: get("ink"), surface: get("gallery-surface"), accent: get("accent"),
        card: get("paper"), cardEdge: get("gallery-edge"),
      };
    }

    function paintGuides() {
      const {center, boundaries, guides} = geometry;
      background.fillStyle = colors.band;
      background.strokeStyle = colors.ring;
      background.lineWidth = .8;
      for (let i = 0; i < boundaries.length; i++) {
        if (!boundaries[i]) continue;
        const ring = new Path2D();
        const radius = boundaries[i];
        dot(ring, center, radius);
        if (guides ? i === boundaries.length - 1 : i % 2 !== 0) {
          const inner = boundaries[i - 1];
          if (inner && !guides) dot(ring, center, inner);
          background.fill(ring, "evenodd");
        }
        background.stroke(ring);
      }
      if (!guides) return;
      const front = new Path2D(), back = new Path2D();
      for (const guide of guides) {
        for (let i = 1; i < guide.length; i++) {
          segment(guide[i - 1].z + guide[i].z >= 0 ? front : back, guide[i - 1], guide[i]);
        }
      }
      background.globalAlpha = .45;
      background.stroke(back);
      background.globalAlpha = 1;
      background.stroke(front);
    }

    function paintBase() {
      if (!model || !geometry) return;
      colors = palette();
      const {points, center} = geometry;
      cards = window.GalleryStateThumbnails ? stateCards(points, baseWidth, baseHeight, goalId) : [];
      background.clearRect(0, 0, baseWidth, baseHeight);
      paintGuides();
      const opacity = projection === "3d" ? [.28, .6, 1] : [1];
      const groups = opacity.map(() => ({links: new Path2D(), tree: new Path2D(), arrows: new Path2D(), dots: new Path2D()}));
      const diskEdges = new Map();
      const edgeColor = graph.puzzle?.edgeColor;
      const dark = document.documentElement.dataset.theme === "dark";
      const groupAt = z => groups.length === 1 ? groups[0] : groups[z < -.2 ? 0 : z > .2 ? 2 : 1];
      for (const {source, target, bidirectional} of model.edges) {
        const primary = parentEdge(model.nodes, {source, target});
        const a = points[source], b = points[target];
        const group = groupAt((a.z + b.z) / 2);
        const color = edgeColor?.(model.nodes[source].state, model.nodes[target].state, dark);
        if (color) {
          if (!diskEdges.has(color)) diskEdges.set(color, new Path2D());
          segment(diskEdges.get(color), a, b);
        } else segment(primary ? group.tree : group.links, a, b);
        if (points.length <= 90 && !bidirectional) {
          arrow(group.arrows, cardEndpoint(a, b, cards[source]), cardEndpoint(b, a, cards[target]), 4);
        }
      }
      let radius = points.length > 750 ? 1.45 : points.length > 230 ? 2 : points.length > 70 ? 2.6 : 3.7;
      if (graph.id === "hanoi" && graph.ui.k === 3 && projection === "2d" && model.edges.length) {
        const {source, target} = model.edges[0];
        const a = points[source], b = points[target];
        radius = Math.min(radius, Math.max(.65, .3 * Math.hypot(a.x - b.x, a.y - b.y)));
      }
      for (let i = 1; i < points.length; i++) {
        const point = points[i];
        if (i !== goalId && !cards[i]) dot(groupAt(point.z).dots, point, radius * (point.perspective ?? 1));
      }
      const linkOpacity = points.length > 700 ? .24 : points.length > 230 ? .45 : 1;
      const treeOpacity = points.length > 700 ? .55 : points.length > 230 ? .68 : 1;
      background.lineWidth = points.length > 230 ? .65 : 1;
      for (const [color, path] of diskEdges) {
        background.globalAlpha = treeOpacity;
        background.strokeStyle = color;
        background.stroke(path);
      }
      for (let i = 0; i < groups.length; i++) {
        const {links, tree, arrows, dots} = groups[i];
        background.globalAlpha = linkOpacity * opacity[i];
        background.strokeStyle = background.fillStyle = colors.edge;
        background.stroke(links);
        background.fill(arrows);
        background.globalAlpha = treeOpacity * opacity[i];
        background.strokeStyle = colors.tree;
        background.stroke(tree);
        background.globalAlpha = opacity[i];
        background.fillStyle = colors.dot;
        background.fill(dots);
      }
      background.globalAlpha = 1;
      if (goalId > 0 && !cards[goalId]) paintMark(background, points[goalId], colors.goal, 4);
      if (!cards[0]) paintMark(background, center, goalId === 0 ? colors.goal : colors.ink, 5);
      requestPaint();
    }

    function paintCard(id, card, active = false) {
      const {x, y, width, height} = card;
      const outline = new Path2D();
      outline.roundRect(x - width / 2, y - height / 2, width, height, 7);
      ctx.fillStyle = colors.card;
      ctx.fill(outline);
      ctx.strokeStyle = active ? colors.accent : id === goalId ? colors.goal : id === 0 ? colors.ink : colors.cardEdge;
      ctx.lineWidth = active || id === 0 ? 1.8 : 1;
      ctx.stroke(outline);
      GalleryStateThumbnails.draw(ctx, graph, model.nodes[id].state, x, y, width - 8, height - 8);
    }

    function paintMark(context, point, color, radius) {
      const mark = new Path2D();
      dot(mark, point, radius);
      context.lineWidth = 2;
      context.strokeStyle = colors.surface;
      context.stroke(mark);
      context.fillStyle = color;
      context.fill(mark);
    }

    function pathIds(id) {
      const path = [];
      for (let cursor = id; cursor >= 0; cursor = model.nodes[cursor].parent) path.push(cursor);
      return path.reverse();
    }

    function paintRoute() {
      const {points} = geometry;
      const highlighted = pathIds(focusId);
      const route = new Path2D(), tips = new Path2D();
      const start = points[0];
      route.moveTo(start.x, start.y);
      for (let i = 1; i < highlighted.length; i++) {
        const point = points[highlighted[i]];
        route.lineTo(point.x, point.y);
        const previous = points[highlighted[i - 1]];
        arrow(tips, cardEndpoint(previous, point, cards[highlighted[i - 1]]), cardEndpoint(point, previous, cards[highlighted[i]]), 5);
      }
      ctx.strokeStyle = colors.surface;
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.stroke(route);
      ctx.strokeStyle = ctx.fillStyle = colors.accent;
      ctx.lineWidth = 2.2;
      ctx.stroke(route);
      ctx.fill(tips);
      if (!cards[focusId]) paintMark(ctx, points[focusId], colors.accent, 5);
    }

    function paint() {
      frame = 0;
      if (!model || !geometry) return;
      ctx.clearRect(0, 0, baseWidth, baseHeight);
      ctx.drawImage(layer, 0, 0, baseWidth, baseHeight);
      if (focusId) paintRoute();
      cards.forEach((card, id) => paintCard(id, card, id === focusId && focusId > 0));
      if (!focusId || cards[focusId] || !window.GalleryStateThumbnails) return;
      const {points} = geometry, point = points[focusId];
      const card = previewCard(point, baseWidth, baseHeight, points);
      if (!card) return;
      const leader = new Path2D();
      segment(leader, point, cardEndpoint(card, point, card));
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = colors.accent;
      ctx.stroke(leader);
      paintCard(focusId, card, true);
    }

    function requestPaint() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function projectSpatial() {
      if (!spatial) spatial = graph.puzzle ?
        {positions: centerCoordinates(netCoordinates(model, graph.puzzle, true), 1), shells: []} :
        GalleryOverview3d.place(model);
      geometry = GalleryOverview3d.project(spatial, baseWidth, baseHeight, yaw, pitch);
    }

    function rotate(nextYaw, nextPitch) {
      yaw = nextYaw % TAU;
      pitch = Math.min(1.49, Math.max(-1.49, nextPitch));
      if (!cameraFrame) cameraFrame = requestAnimationFrame(() => {
        cameraFrame = 0;
        if (!model || projection !== "3d" || Math.min(baseWidth, baseHeight) < 30) return;
        projectSpatial();
        paintBase();
      });
    }

    function resize() {
      const {width, height} = canvas.getBoundingClientRect();
      if (!model || !ctx || !background || Math.min(width, height) < 30) return;
      baseWidth = width;
      baseHeight = height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || layer.width !== pixelWidth) canvas.width = layer.width = pixelWidth;
      if (canvas.height !== pixelHeight || layer.height !== pixelHeight) canvas.height = layer.height = pixelHeight;
      const sx = pixelWidth / width, sy = pixelHeight / height;
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      background.setTransform(sx, 0, 0, sy, 0, 0);
      if (projection === "3d") projectSpatial();
      else geometry = graph.puzzle ? projectNet(model, graph.puzzle, width, height) : layout(model, width, height);
      paintBase();
    }

    function payload(id) {
      const node = model.nodes[id];
      const moves = pathIds(id).slice(1).map(index => model.nodes[index].generator);
      return {graphId: graph.id, source: origin, target: node.state, moves, distance: node.depth};
    }

    function focus(id) {
      const next = model && id > 0 && id < model.nodes.length ? id : 0;
      if (focusId !== next) {
        focusId = next;
        onPreview(next ? payload(next) : null);
      }
      note.classList.toggle("is-preview", Boolean(next));
      canvas.toggleAttribute("data-has-target", Boolean(next));
      if (next) {
        const {state, depth, generator} = model.nodes[next];
        const label = next === goalId ? "Goal" : graph.kind === "permutation" && state.length <= 8 ?
          state.map(value => value + 1).join("") : `State ${next + 1}`;
        const move = depth === 1 ? graph.generator_names[generator] : "";
        note.textContent = `${move ? move + " · " : ""}${label} · ${depth} ${depth === 1 ? "move" : "moves"} from here`;
      } else {
        note.textContent = projection === "3d" ? (touch.matches ? "Drag to rotate · tap to move" : "Drag to rotate · click to move") :
          touch.matches ? "Tap a state to follow its path." : "Hover to preview · click to follow";
      }
      requestPaint();
    }

    function nearest(event, tolerance) {
      if (!model || !geometry) return 0;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      const cardId = cards.findIndex(card => card && insideCard(x, y, card));
      if (cardId >= 0) return cardId;
      let best = 0, distance = tolerance * tolerance;
      geometry.points.forEach((point, id) => {
        const candidate = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (candidate < distance || (candidate === distance && (point.z ?? 0) > (geometry.points[best].z ?? 0))) {
          best = id;
          distance = candidate;
        }
      });
      return best;
    }

    function select(id) {
      if (!model || !id) return;
      const destination = payload(id);
      focus(0);
      onSelect(destination);
    }

    function showDistance() {
      if (!fullModel) return;
      const distance = Math.min(requestedDepth, fullModel.depthReached);
      focus(0);
      model = visibleLayer(fullModel, distance);
      spatial = null;
      const goalKey = stateKey(graph.central_state.flat());
      goalId = model.nodes.findIndex(node => stateKey(node.state) === goalKey);
      count.textContent = `${formatCount.format(model.nodes.length)} ${model.nodes.length === 1 ? "state" : "states"}`;
      const last = distance === fullModel.depthReached;
      const next = last ? fullModel.nextLayerCount : fullModel.layerCounts[distance + 1];
      scope.textContent = next ?
        `Next at ${distance + 1} ${distance ? "moves" : "move"} · ${formatCount.format(next)} new ${next === 1 ? "state" : "states"}` :
        "All reachable states";
      const threshold = formatCount.format(GalleryOverviewModel.VERTEX_THRESHOLD);
      const capped = last && fullModel.limit === "vertices";
      constraints.textContent = [
        capped && `Next layer hits the ${threshold}-state limit`,
        model.sampled && "Edges sampled"
      ].filter(Boolean).join(" · ");
      const moves = `${distance} ${distance === 1 ? "move" : "moves"}`;
      depthLabel.textContent = moves;
      depthInput.min = String(fullModel.depthReached ? 1 : 0);
      depthInput.max = String(fullModel.depthReached);
      depthInput.value = String(distance);
      depthInput.setAttribute("aria-valuetext", `${moves} from the current position`);
      depthInput.disabled = fullModel.depthReached <= 1;
      if (ctx && background) resize();
      else note.textContent = "Graph drawing unavailable";
    }

    async function rebuild() {
      build?.abort();
      const request = build = new AbortController();
      focus(0);
      fullModel = model = geometry = spatial = null;
      depthInput.disabled = true;
      host.setAttribute("aria-busy", "true");
      count.textContent = "Mapping states…";
      scope.textContent = "";
      constraints.textContent = "";
      depthLabel.textContent = "";
      ctx?.clearRect(0, 0, baseWidth, baseHeight);
      try {
        const result = await GalleryOverviewModel.build(graph, origin, {signal: request.signal});
        if (!result || request.signal.aborted) return;
        fullModel = result;
        showDistance();
      } catch (error) {
        if (!request.signal.aborted) {
          count.textContent = "Graph unavailable";
          note.textContent = "";
          console.error(error);
        }
      } finally {
        if (!request.signal.aborted) host.removeAttribute("aria-busy");
      }
    }

    depthInput.addEventListener("input", () => {
      requestedDepth = Number(depthInput.value);
      showDistance();
    });
    canvas.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      ignoreClick = false;
      if (projection !== "3d" || !model) return;
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, active: false};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      if (drag?.id === event.pointerId) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.active && Math.hypot(dx, dy) < 5) return;
        if (!drag.active) {
          drag.active = true;
          canvas.dataset.dragging = "true";
          focus(0);
        }
        rotate(drag.yaw + dx * .012, drag.pitch - dy * .012);
      } else if (!drag && event.pointerType !== "touch") {
        focus(nearest(event, 11));
      }
    });
    function endDrag(event) {
      if (drag?.id !== event.pointerId) return;
      const touchTap = event.type === "pointerup" && event.pointerType === "touch" && !drag.active;
      ignoreClick = drag.active || touchTap;
      drag = null;
      delete canvas.dataset.dragging;
      if (touchTap) select(nearest(event, 18));
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("lostpointercapture", endDrag);
    canvas.addEventListener("pointerleave", () => { if (!drag) focus(0); });
    canvas.addEventListener("blur", () => focus(0));
    canvas.addEventListener("click", event => {
      if (!ignoreClick) select(nearest(event, event.pointerType === "touch" ? 18 : 12));
      ignoreClick = false;
    });
    canvas.addEventListener("keydown", event => {
      if (!model) return;
      const key = event.key;
      const last = model.nodes.length - 1;
      const rotation = event.shiftKey && projection === "3d" ? ARROW_ROTATION[key] : null;
      if (rotation) rotate(yaw + rotation[0], pitch + rotation[1]);
      else if (key === "ArrowRight") focus(Math.min(last, focusId + 1));
      else if (key === "ArrowLeft") focus(Math.max(0, focusId - 1));
      else if (key === "Home" || key === "Escape") focus(0);
      else if (key === "End") focus(last);
      else if (key === "Enter" || key === " ") select(focusId);
      else return;
      event.preventDefault();
    });
    new ResizeObserver(resize).observe(canvas);
    window.addEventListener("cayley-themechange", paintBase);

    return {
      update(nextGraph, state) {
        const key = stateKey(state);
        const nextMoves = nextGraph.puzzle ?? nextGraph.generator_permutations;
        if (graph === nextGraph && originKey === key && generators === nextMoves) return;
        if (nextGraph.puzzle && generators !== nextMoves) requestedDepth = Infinity;
        else if (graph?.puzzle && !nextGraph.puzzle) requestedDepth = 1;
        graph = nextGraph;
        generators = nextMoves;
        origin = state.slice();
        originKey = key;
        rebuild();
      },
      setProjection(next) {
        if ((next !== "2d" && next !== "3d") || next === projection) return;
        projection = next;
        host.dataset.projection = next;
        canvas.setAttribute("aria-label", next === "3d"
          ? "3D state graph. Shift plus arrow keys rotates the graph. Use left and right arrows to preview a position, then Enter to follow its path."
          : "State graph. Use left and right arrows to preview a position, then Enter to follow its path.");
        focus(focusId);
        resize();
      },
      clearPreview() { focus(0); }
    };
  }

  return {create};
})();
