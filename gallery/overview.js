/* Show the reachable states and the routes connecting them to the current puzzle. */
window.GalleryOverview = (() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const stateKey = state => state.join(",");
  const formatCount = new Intl.NumberFormat("en");

  function layout(model, width, height) {
    const depth = model.depthReached;
    const rings = Array.from({length: depth + 1}, () => []);
    for (const node of model.nodes) rings[node.depth].push(node);
    const center = {x: width / 2, y: height / 2, angle: -Math.PI / 2};
    const ratio = Math.max(1, Math.min(1.32, width / height));
    const radius = Math.min(width / ratio, height) / 2 - 12;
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
      const rowCount = Math.max(1, Math.round(Math.sqrt(ring.length * thickness / (TAU * middle))));
      const rows = Array.from({length: rowCount}, (_, i) => inside + thickness * (i + .65) / (rowCount + .3));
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
        points[node.id] = {angle: (theta + TAU) % TAU, x: center.x + r * ratio * Math.cos(theta), y: center.y + r * Math.sin(theta)};
      });
    }
    return {points, center, ratio, boundaries};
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

  function create(host, onSelect, onPreview) {
    host.classList.add("state-overview");
    const toolbar = document.createElement("div");
    toolbar.className = "overview-toolbar";
    const stats = document.createElement("div");
    stats.setAttribute("role", "status");
    const count = document.createElement("strong"), scope = document.createElement("span");
    count.className = "overview-count";
    scope.className = "overview-scope";
    stats.append(count, scope);
    const depths = document.createElement("div");
    depths.className = "overview-depth";
    depths.setAttribute("role", "group");
    depths.setAttribute("aria-label", "Graph depth");
    const depthLabel = document.createElement("output");
    depthLabel.setAttribute("aria-live", "off");
    const less = document.createElement("button"), more = document.createElement("button");
    for (const [button, symbol, name, change] of [
      [less, "−", "Show one fewer layer", -1], [more, "+", "Show one more layer", 1]
    ]) {
      button.type = "button";
      button.textContent = symbol;
      button.setAttribute("aria-label", name);
      button.title = name;
      button.addEventListener("click", () => {
        if (!model) return;
        requestedDepth = Math.max(1, model.depthReached + change);
        rebuild();
      });
    }
    depths.append(less, depthLabel, more);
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
    let graph, origin, originKey, generators, model, build, geometry, colors;
    let baseWidth = 0, baseHeight = 0, focusId = 0, goalId = -1, frame = 0;
    let requestedDepth = Infinity;

    function palette() {
      const style = getComputedStyle(host);
      const get = name => style.getPropertyValue("--" + name).trim();
      return {
        ring: get("overview-ring"), band: get("overview-band"), edge: get("overview-edge"),
        tree: get("overview-tree"), dot: get("overview-dot"), goal: get("overview-goal"),
        ink: get("ink"), surface: get("gallery-surface"), accent: get("accent")
      };
    }

    function paintBase() {
      if (!model || !geometry) return;
      colors = palette();
      const {points, center, boundaries, ratio} = geometry;
      background.clearRect(0, 0, baseWidth, baseHeight);
      background.fillStyle = colors.band;
      background.strokeStyle = colors.ring;
      for (let i = 1; i < boundaries.length; i++) {
        const ring = new Path2D();
        const radius = boundaries[i];
        ring.ellipse(center.x, center.y, radius * ratio, radius, 0, 0, TAU);
        if (i % 2 !== 0) {
          const inner = boundaries[i - 1];
          if (inner) ring.ellipse(center.x, center.y, inner * ratio, inner, 0, 0, TAU);
          background.fill(ring, "evenodd");
        }
        background.lineWidth = 0.8;
        background.stroke(ring);
      }
      const links = new Path2D(), tree = new Path2D(), directions = new Path2D();
      for (const {source, target, bidirectional} of model.edges) {
        const primary = model.nodes[target].parent === source || model.nodes[source].parent === target;
        segment(primary ? tree : links, points[source], points[target]);
        if (points.length <= 90 && !bidirectional) arrow(directions, points[source], points[target], 4);
      }
      background.globalAlpha = points.length > 700 ? .24 : points.length > 230 ? .45 : 1;
      background.lineWidth = points.length > 230 ? .65 : 1;
      background.strokeStyle = colors.edge;
      background.stroke(links);
      background.fillStyle = colors.edge;
      background.fill(directions);
      background.globalAlpha = points.length > 700 ? .55 : points.length > 230 ? .68 : 1;
      background.strokeStyle = colors.tree;
      background.stroke(tree);
      background.globalAlpha = 1;
      const dots = new Path2D();
      const radius = points.length > 750 ? 1.45 : points.length > 230 ? 2 : points.length > 70 ? 2.6 : 3.7;
      for (let i = 1; i < points.length; i++) if (i !== goalId) dot(dots, points[i], radius);
      background.fillStyle = colors.dot;
      background.fill(dots);
      if (goalId > 0) paintMark(background, points[goalId], colors.goal, 4);
      paintMark(background, center, goalId === 0 ? colors.goal : colors.ink, 5);
      requestPaint();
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

    function paint() {
      frame = 0;
      if (!model || !geometry) return;
      ctx.clearRect(0, 0, baseWidth, baseHeight);
      ctx.drawImage(layer, 0, 0, baseWidth, baseHeight);
      if (!focusId) return;
      const {points} = geometry;
      const highlighted = pathIds(focusId);
      const route = new Path2D(), tips = new Path2D();
      const start = points[0];
      route.moveTo(start.x, start.y);
      for (let i = 1; i < highlighted.length; i++) {
        const point = points[highlighted[i]];
        route.lineTo(point.x, point.y);
        arrow(tips, points[highlighted[i - 1]], point, 5);
      }
      ctx.strokeStyle = colors.surface;
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.stroke(route);
      ctx.strokeStyle = ctx.fillStyle = colors.accent;
      ctx.lineWidth = 2.2;
      ctx.stroke(route);
      ctx.fill(tips);
      paintMark(ctx, points[focusId], colors.accent, 5);
    }

    function requestPaint() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function resize() {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!model || Math.min(width, height) < 30) return;
      baseWidth = width;
      baseHeight = height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = layer.width = Math.round(width * dpr);
      canvas.height = layer.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      background.setTransform(dpr, 0, 0, dpr, 0, 0);
      geometry = layout(model, width, height);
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
      if (next) {
        const {state, depth} = model.nodes[next];
        const label = next === goalId ? "Goal" : graph.kind === "permutation" && state.length <= 8 ?
          state.map(value => value + 1).join("") : `State ${next + 1}`;
        note.textContent = `${label} · ${depth} ${depth === 1 ? "move" : "moves"} from here`;
      } else {
        note.textContent = touch.matches ? "Tap a state to follow its path." : "Hover to preview · click to follow";
      }
      requestPaint();
    }

    function nearest(event, tolerance) {
      if (!model || !geometry) return 0;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      let best = 0, distance = tolerance * tolerance;
      geometry.points.forEach((point, id) => {
        const candidate = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (candidate <= distance) { best = id; distance = candidate; }
      });
      return best;
    }

    function select(id) {
      if (!model || !id) return;
      const destination = payload(id);
      focus(0);
      onSelect(destination);
    }

    async function rebuild() {
      build?.abort();
      const request = build = new AbortController();
      focus(0);
      model = geometry = null;
      less.disabled = more.disabled = true;
      host.setAttribute("aria-busy", "true");
      count.textContent = "Mapping states…";
      scope.textContent = "";
      depthLabel.textContent = "Depth";
      try {
        const result = await GalleryOverviewModel.build(graph, origin, {
          depth: requestedDepth, maxVertices: 1500, maxMoves: 60000, maxEdges: 9000, signal: request.signal
        });
        if (!result || request.signal.aborted) return;
        model = result;
        const goalKey = stateKey(graph.central_state.flat());
        goalId = model.nodes.findIndex(node => stateKey(node.state) === goalKey);
        count.textContent = `${formatCount.format(model.nodes.length)} ${model.nodes.length === 1 ? "state" : "states"}`;
        scope.textContent = model.complete ? "All reachable states" : model.limit === "depth" ? "From current position" : "Bounded view";
        if (model.edgesTruncated || model.limit === "moves") scope.textContent += " · some edges omitted";
        depthLabel.textContent = `Depth ${model.depthReached}`;
        less.disabled = model.depthReached <= 1;
        more.disabled = model.complete || model.limit !== "depth";
        resize();
      } catch (error) {
        if (!request.signal.aborted) {
          ctx.clearRect(0, 0, baseWidth, baseHeight);
          count.textContent = "Graph unavailable";
          note.textContent = "";
          console.error(error);
        }
      } finally {
        if (!request.signal.aborted) host.removeAttribute("aria-busy");
      }
    }

    canvas.addEventListener("pointermove", event => { if (event.pointerType !== "touch") focus(nearest(event, 11)); });
    canvas.addEventListener("pointerleave", () => focus(0));
    canvas.addEventListener("blur", () => focus(0));
    canvas.addEventListener("click", event => select(nearest(event, event.pointerType === "touch" ? 18 : 12)));
    canvas.addEventListener("keydown", event => {
      if (!model) return;
      const key = event.key;
      const last = model.nodes.length - 1;
      if (key === "ArrowRight") focus(Math.min(last, focusId + 1));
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
        if (graph === nextGraph && originKey === key && generators === nextGraph.generator_permutations) return;
        if (graph !== nextGraph || generators !== nextGraph.generator_permutations) requestedDepth = Infinity;
        graph = nextGraph;
        generators = graph.generator_permutations;
        origin = state.slice();
        originKey = key;
        rebuild();
      },
      clearPreview() { focus(0); }
    };
  }

  return {create};
})();
