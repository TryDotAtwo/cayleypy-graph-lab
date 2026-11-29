(() => {
  "use strict";

  const tau = Math.PI * 2;
  const palettes = {
    light: {
      ink: "#332f4a", route: "#bc4226", neighbor: "#6453ba", label: "#faf9f5",
      guide: "#cfc9dd", selectedGuide: "#9888c9", edge: "#a6a0b1",
      frontEdge: "#716983", backEdge: "#b8b0c3", possible: "#8475b3",
      recent: "#cc7759", oldest: "#d99d84", node: "#625d73", backNode: "#938a9e",
      neighborRim: "#f8f5fb", targetCore: "#f6f3fa", currentCore: "#f7f3fc",
      faces: {bright: "#ffffff55", mid: "#cfc3e74d", shade: "#b9acd75c"}
    },
    dark: {
      ink: "#f0eaf8", route: "#ff936e", neighbor: "#b9a4ff", label: "#302b3c",
      guide: "#51495e", selectedGuide: "#9a87c3", edge: "#8b809a",
      frontEdge: "#b9adc9", backEdge: "#756a85", possible: "#a694cf",
      recent: "#cc8a72", oldest: "#9a7467", node: "#c0b4d0", backNode: "#9689a7",
      neighborRim: "#282330", targetCore: "#282330", currentCore: "#282330",
      faces: {bright: "#b9a7d540", mid: "#9c84bb25", shade: "#73608725"}
    }
  };

  function mount(canvas, {onPick = () => {}, spatial = false} = {}) {
    const {goal, words, neighbors, distance} = window.CayleyLabModel;
    const ctx = canvas.getContext("2d");
    const layout = new Map();
    const edges = [];

    // Azimuth is a projection of the permutohedron around its identity axis.
    // Radius is exact word distance from the identity, one ring per BFS layer.
    for (const word of words) {
      const depth = distance(word);
      const [a, b, c, d] = Array.from(goal, value => word.indexOf(value));
      const x = (a + b - c - d) / 2, y = (a - b + c - d) / 2, z = (a - b - c + d) / 2;
      const angle = depth === 6 ? -Math.PI / 2 : Math.atan2((x - 2*y) / Math.sqrt(5), z) - 0.27;
      const radius = depth / 6;
      layout.set(word, {depth, radius, angle, x, y, z});
      for (const next of neighbors(word)) {
        if (distance(next) > depth) edges.push([word, next]);
      }
    }

    let word = goal, path = [goal], trail = [], layer = null, mode = "paths", hover = null;
    let width = 0, height = 0, centerX = 0, radius = 1, pen = 1;
    let points = new Map();
    let disposed = false;
    const idleCursor = spatial ? "grab" : "default";
    const solid = spatial ? window.CayleyPermutohedron.mount(canvas, layout, neighbors, () => {
      hover = null;
      paint();
    }) : null;
    const screen = n => ({
      x: centerX + radius * n.radius * Math.cos(n.angle),
      y: height / 2 + radius * n.radius * Math.sin(n.angle)
    });

    function trace(from, to, arrow = false) {
      if (solid) {
        const p = points.get(from), q = points.get(to);
        ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); ctx.stroke();
        if (arrow) {
          const dx = q.x - p.x, dy = q.y - p.y;
          drawArrow({x:p.x+dx*0.61, y:p.y+dy*0.61}, Math.atan2(dy,dx), Math.min(6*pen,Math.hypot(dx,dy)*0.36));
        }
        return;
      }
      let a = layout.get(from), b = layout.get(to);
      const inward = a.depth > b.depth;
      if (inward) [a, b] = [b, a];
      const angle = a.depth === 0 ? b.angle : a.angle;
      const delta = ((b.angle - angle + tau * 1.5) % tau) - Math.PI;
      const steps = 1 + Math.ceil(Math.abs(delta) * 10);
      const pointAt = t => screen({
        radius: a.radius + (b.radius - a.radius) * t,
        angle: angle + delta * t * t * (3 - 2 * t)
      });
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const p = pointAt(i / steps);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      if (!arrow) return;
      const t = inward ? 0.4 : 0.6;
      const tip = pointAt(t), behind = pointAt(t + (inward ? 0.025 : -0.025));
      drawArrow(tip, Math.atan2(tip.y - behind.y, tip.x - behind.x), 6 * pen);
    }

    function drawArrow(tip, heading, length) {
      const dx = Math.cos(heading), dy = Math.sin(heading);
      const wing = length * (3.4 / 6);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(tip.x + dx * pen, tip.y + dy * pen);
      ctx.lineTo(tip.x - length * dx - wing * dy, tip.y - length * dy + wing * dx);
      ctx.lineTo(tip.x - length * dx + wing * dy, tip.y - length * dy - wing * dx);
      ctx.closePath();
      ctx.fill();
    }

    function dot(p, r, fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, tau);
      ctx.fill();
    }

    function ring(depth, color, weight) {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.arc(centerX, height / 2, radius * depth / 6, 0, tau);
      ctx.stroke();
    }

    function label(key, side, color, background) {
      const p = points.get(key);
      const gap = Math.max(9, Math.min(22, radius * 0.15));
      ctx.font = "600 " + (width < 330 ? 10 : 12) + "px ui-monospace, Consolas, monospace";
      const w = Math.ceil(ctx.measureText(key).width) + 10, h = width < 330 ? 17 : 20;
      const anchor = centerX + side * (radius + gap);
      const x = Math.max(2, Math.min(width - w - 2, side < 0 ? anchor - w : anchor));
      const desiredY = key === goal ? height * (width < 400 ? 0.68 : 0.52) : p.y + 6 * pen;
      const y = Math.max(h / 2 + 2, Math.min(height - h / 2 - 2, desiredY));
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 3]);
      ctx.globalAlpha = 0.56;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(side < 0 ? x + w : x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = background;
      ctx.beginPath();
      ctx.roundRect(x, y - h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(key, x + w / 2, y);
    }

    function paint() {
      if (disposed || width <= 2 || height <= 2) return;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = ctx.lineJoin = "round";
      const colors = palettes[document.documentElement.dataset.theme] || palettes.light;
      if (solid) points = solid.project(ctx, centerX, height / 2, radius, colors.faces);
      const growth = mode === "growth", walks = mode === "walks", paths = mode === "paths";
      const current = points.get(word), target = points.get(goal);
      const adjacent = neighbors(word);
      const route = new Set(paths ? path : []);
      const shell = key => growth && layout.get(key).depth === layer;

      if (!solid) {
        for (let d = 1; d <= 6; d++) ring(d, colors.guide, 0.8 * pen);
        if (growth && layer > 0) ring(layer, colors.selectedGuide, 1.7 * pen);
      }

      ctx.strokeStyle = colors.edge;
      ctx.lineWidth = 1.22 * pen;
      for (const [a, b] of edges) {
        if (solid) {
          const front = solid.frontEdge(a,b);
          ctx.strokeStyle = front ? colors.frontEdge : colors.backEdge;
          ctx.lineWidth = (front ? 1.7 : 1.15) * pen;
        }
        trace(a, b);
      }
      if (paths) {
        ctx.strokeStyle = colors.route;
        ctx.lineWidth = 2.9 * pen;
        for (let i = 1; i < path.length; i++) trace(path[i - 1], path[i]);
      }
      if (walks) {
        ctx.strokeStyle = colors.possible;
        ctx.lineWidth = 2.0 * pen;
        for (const next of adjacent) trace(word, next);
        for (let i = 1; i < trail.length; i++) {
          const age = trail.length - 1 - i;
          ctx.strokeStyle = [colors.route, colors.recent, colors.oldest][age];
          ctx.lineWidth = (2.9 - age * 0.43) * pen;
          trace(trail[i - 1], trail[i], age === 0);
        }
      }

      for (const [key, p] of points) {
        if (key === word || key === goal) continue;
        const highlighted = shell(key) || (walks && adjacent.includes(key));
        const color = route.has(key) ? colors.route : highlighted ? colors.neighbor : solid && !solid.frontNode(key) ? colors.backNode : colors.node;
        const size = key === hover ? 4.7 : highlighted ? 3.8 : 2.8;
        if (walks && highlighted) dot(p, (size + 1.05) * pen, colors.neighborRim);
        dot(p, size * pen, key === hover ? colors.ink : color);
      }

      if (word !== goal) label(word, -1, colors.route, colors.label);
      label(goal, 1, word === goal ? colors.route : colors.ink, colors.label);
      const targetColor = word === goal ? colors.route : colors.ink;
      if (shell(goal) || (walks && adjacent.includes(goal))) dot(target, 8.1 * pen, colors.neighbor);
      dot(target, 6.5 * pen, targetColor);
      dot(target, 4.35 * pen, colors.targetCore);
      dot(target, 2.35 * pen, targetColor);
      if (word !== goal) {
        if (shell(word)) dot(current, 7.15 * pen, colors.neighbor);
        dot(current, 5.45 * pen, colors.route);
        dot(current, 2.1 * pen, colors.currentCore);
      }
    }

    function resize() {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      centerX = width * (!solid && width < 400 ? 0.455 : 0.5);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(height * dpr));
      if (w !== canvas.width || h !== canvas.height) {
        canvas.width = w;
        canvas.height = h;
      }
      radius = Math.max(1, Math.min(width * (solid ? 0.3 : 0.27), height * 0.45));
      pen = Math.max(0.68, Math.min(1.28, radius / 96));
      if (!solid) points = new Map(words.map(key => [key, screen(layout.get(key))]));
      paint();
    }

    function pick(event) {
      if (mode === "growth") return null;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      let nearest = null, best = event.pointerType === "touch" ? 22 : 16;
      for (const [key, p] of points) {
        const d = Math.hypot(x - p.x, y - p.y);
        if (d <= best) { best = d; nearest = key; }
      }
      return neighbors(word).includes(nearest) ? nearest : null;
    }
    function move(event) {
      if (solid?.isDragging()) return;
      const next = event.pointerType === "touch" ? null : pick(event);
      if (next === hover) return;
      hover = next;
      canvas.style.cursor = next ? "pointer" : idleCursor;
      paint();
    }
    function leave() {
      if (hover === null) return;
      hover = null;
      canvas.style.cursor = idleCursor;
      paint();
    }
    function click(event) {
      if (solid?.consumeDragClick()) return;
      const next = pick(event);
      if (next) onPick(next);
    }
    function setView(next) {
      if (!layout.has(next.word)) return;
      word = next.word;
      mode = next.mode || "paths";
      path = next.path || [word];
      trail = [word];
      // Keep only actual contiguous moves leading to the displayed position.
      if (mode === "walks" && Array.isArray(next.trail) && next.trail.at(-1) === word) {
        for (let i = next.trail.length - 2; i >= 0 && trail.length < 4; i--) {
          if (!neighbors(trail[0]).includes(next.trail[i])) break;
          trail.unshift(next.trail[i]);
        }
      }
      layer = Number.isInteger(next.layer) && next.layer >= 0 && next.layer <= 6 ? next.layer : null;
      hover = null;
      canvas.style.cursor = idleCursor;
      canvas.setAttribute("aria-label", (solid ? "3D permutohedron. Drag or use arrow keys to rotate. " : "") + "24-state adjacent-swap graph. Current state " + word + ", goal " + goal +
        ", distance " + distance(word) + "." + (mode === "growth" && layer !== null ? " Distance layer " + layer + " is highlighted." : mode === "walks" ? " Possible moves lead to " + neighbors(word).join(", ") + "." : "") +
        (trail.length > 1 ? " Recent walk: " + trail.join(" to ") + "." : ""));
      if ((!width || !height) && !canvas.hidden) resize(); else paint();
    }
    canvas.setAttribute("role", "img");
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("cayley-themechange", paint);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("click", click);
    resize();
    setView({word: goal, path: [goal], layer: null});
    return {
      setView,
      destroy() {
        disposed = true;
        observer.disconnect();
        window.removeEventListener("cayley-themechange", paint);
        solid?.destroy();
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerleave", leave);
        canvas.removeEventListener("click", click);
      }
    };
  }
  window.UnifiedGraph = {mount};
})();
