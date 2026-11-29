(() => {
  "use strict";

  const tau = Math.PI * 2;
  const ink = "#332f4a";
  const orange = "#bc4226";
  const violet = "#6453ba";

  function mount(canvas, {onPick = () => {}} = {}) {
    const {goal, words, neighbors, distance} = window.CayleyLabModel;
    const ctx = canvas.getContext("2d");
    const layout = new Map();
    const edges = [];

    // Azimuth is a projection of the permutohedron around its identity axis.
    // Slightly staggering successive rings separates vertices on the same ray.
    for (const word of words) {
      const depth = distance(word);
      const [a, b, c, d] = Array.from(goal, value => word.indexOf(value));
      const u = (a - b - c + d) / 2;
      const v = (a + b - c - d - 2 * (a - b + c - d)) / Math.sqrt(20);
      const angle = (depth === 6 ? -Math.PI * 0.45 : Math.atan2(v, u)) - 0.18 - (depth % 2) * 0.21;
      const radius = depth === 0 ? 0 : 0.23 + (depth - 1) * 0.154;
      layout.set(word, {depth, radius, angle});
      for (const next of neighbors(word)) {
        if (distance(next) > depth) edges.push([word, next]);
      }
    }

    let word = goal, path = [goal], layer = null, hover = null;
    let width = 0, height = 0, rx = 1, ry = 1, pen = 1;
    let points = new Map();
    let disposed = false;
    const screen = n => ({
      x: width / 2 + rx * n.radius * Math.cos(n.angle),
      y: height / 2 + ry * n.radius * Math.sin(n.angle)
    });

    function trace(from, to) {
      let a = layout.get(from), b = layout.get(to);
      if (a.depth > b.depth) [a, b] = [b, a];
      const angle = a.depth === 0 ? b.angle : a.angle;
      const delta = ((b.angle - angle + tau * 1.5) % tau) - Math.PI;
      const steps = 1 + Math.ceil(Math.abs(delta) * 10);
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = screen({
          radius: a.radius + (b.radius - a.radius) * t,
          angle: angle + delta * t * t * (3 - 2 * t)
        });
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    function dot(p, r, fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, tau);
      ctx.fill();
    }

    function ring(depth, color, weight) {
      const r = depth ? 0.23 + (depth - 1) * 0.154 : 0;
      if (!r) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.ellipse(width / 2, height / 2, rx * r, ry * r, 0, 0, tau);
      ctx.stroke();
    }

    function paint() {
      if (disposed || width <= 2 || height <= 2) return;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = ctx.lineJoin = "round";

      if (layer > 0) ring(layer, "#b5a9dd", 2.6 * pen);
      const target = points.get(goal);
      if (layer === 0) dot(target, 8 * pen, "#c6bce6");

      ctx.strokeStyle = "#b3aabd";
      ctx.lineWidth = 1.15 * pen;
      for (const [a, b] of edges) trace(a, b);
      ctx.strokeStyle = orange;
      ctx.lineWidth = 2.6 * pen;
      for (let i = 1; i < path.length; i++) trace(path[i - 1], path[i]);

      const adjacent = neighbors(word);
      const route = new Set(path);
      for (const [key, p] of points) {
        if (key === goal || key === word) continue;
        const available = adjacent.includes(key);
        const color = route.has(key) ? orange : layer === layout.get(key).depth ? violet : available ? ink : "#787086";
        const radius = hover === key ? 5.2 : available ? 3.7 : 2.7;
        dot(p, radius * pen, hover === key ? ink : color);
      }

      // Use shape as well as color to distinguish the goal from the moving dot.
      const r = (hover === goal ? 6 : 4.7) * pen;
      ctx.fillStyle = word === goal ? orange : ink;
      ctx.beginPath();
      ctx.moveTo(target.x, target.y - r);
      ctx.lineTo(target.x + r, target.y);
      ctx.lineTo(target.x, target.y + r);
      ctx.lineTo(target.x - r, target.y);
      ctx.closePath();
      ctx.fill();
      if (word !== goal) dot(points.get(word), 4.9 * pen, orange);

      if (width >= 235 && ry >= 80) {
        ctx.font = "550 10px ui-monospace, Consolas, monospace";
        ctx.fillStyle = ink;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(goal, target.x + 8 * pen, target.y);
      }
    }

    function resize() {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(height * dpr));
      if (w !== canvas.width || h !== canvas.height) {
        canvas.width = w;
        canvas.height = h;
      }
      rx = Math.max(1, Math.min(width / 2 - 9, (height / 2 - 9) * 1.6));
      ry = Math.max(1, Math.min(height / 2 - 9, (width / 2 - 9) * 1.12));
      pen = Math.max(0.73, Math.min(1.28, Math.min(rx, ry) / 100));
      points = new Map(words.map(key => [key, screen(layout.get(key))]));
      paint();
    }

    function pick(event) {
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
      const next = event.pointerType === "touch" ? null : pick(event);
      if (next === hover) return;
      hover = next;
      canvas.style.cursor = next ? "pointer" : "default";
      paint();
    }
    function leave() {
      if (hover === null) return;
      hover = null;
      canvas.style.cursor = "default";
      paint();
    }
    function click(event) {
      const next = pick(event);
      if (next) onPick(next);
    }
    function setView(next) {
      if (!layout.has(next.word)) return;
      word = next.word;
      path = next.path || [word];
      layer = Number.isInteger(next.layer) && next.layer >= 0 && next.layer <= 6 ? next.layer : null;
      hover = null;
      canvas.style.cursor = "default";
      canvas.setAttribute("aria-label", "24-state adjacent-swap graph. Current state " + word + ", goal " + goal +
        ", distance " + distance(word) + "." + (layer === null ? "" : " Distance layer " + layer + " is highlighted."));
      paint();
    }
    canvas.setAttribute("role", "img");
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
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
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerleave", leave);
        canvas.removeEventListener("click", click);
      }
    };
  }
  window.UnifiedGraph = {mount};
})();
