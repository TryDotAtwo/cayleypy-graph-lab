(() => {
  "use strict";

  const target = "1234";
  const initial = "4312";
  const turn = 2 * Math.PI;
  const palette = {
    rings: "#cec8d9", thread: "#9692a5", node: "#554d72",
    active: "#ca452c", paper: "#faf9f5", center: "#30334e"
  };

  function neighbors(state) {
    return [0, 1, 2].map(i => {
      const digits = [...state];
      [digits[i], digits[i + 1]] = [digits[i + 1], digits[i]];
      return digits.join("");
    });
  }

  // The flattened permutohedron sets the azimuth. The radius is the
  // exact distance from the identity, computed on the original graph.
  function azimuth(state) {
    if (state === "4321") return -Math.PI / 2;
    const [a, b, c, d] = [...target].map(digit => state.indexOf(digit));
    const horizontal = (a - b - c + d) / 2;
    const vertical = (a + b - c - d - 2 * (a - b + c - d)) / Math.sqrt(20);
    return Math.atan2(vertical, horizontal) - 0.27;
  }

  const states = [target];
  const nodes = new Map([[target, { depth: 0, angle: 0 }]]);
  for (const state of states) {
    const depth = nodes.get(state).depth;
    for (const next of neighbors(state)) {
      if (nodes.has(next)) continue;
      nodes.set(next, { depth: depth + 1, angle: azimuth(next) });
      states.push(next);
    }
  }
  const edges = [];
  for (const state of states) {
    for (const next of neighbors(state)) {
      if (nodes.get(next).depth > nodes.get(state).depth) edges.push([state, next]);
    }
  }
  function angleDelta(from, to) {
    return ((to - from + 1.5 * turn) % turn) - Math.PI;
  }
  function nextStep(state) {
    const {depth, angle} = nodes.get(state);
    const nearer = neighbors(state).filter(next => nodes.get(next).depth === depth - 1);
    nearer.sort((a, b) => Math.abs(angleDelta(angle, nodes.get(a).angle)) - Math.abs(angleDelta(angle, nodes.get(b).angle)));
    return nearer[0];
  }

  function mount(canvas, { onChange = () => {} } = {}) {
    let start = initial;
    let state = start;
    let disposed = false;
    const ctx = canvas.getContext("2d");
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;

    function paint() {
      if (disposed || !ctx) return;
      const {width, height} = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const density = Math.min(window.devicePixelRatio || 1, 3);
      const pixelWidth = Math.round(width * density), pixelHeight = Math.round(height * density);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2, cy = height / 2;
      const extent = Math.max(3, Math.min(width * 0.455, height * 0.445));
      const spacing = extent / 6;
      const point = (depth, angle) => [cx + spacing * depth * Math.cos(angle), cy + spacing * depth * Math.sin(angle)];
      const position = key => { const n = nodes.get(key); return point(n.depth, n.angle); };
      const dot = (x, y, radius, fill) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, turn);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      ctx.strokeStyle = palette.rings;
      ctx.lineWidth = 0.85;
      for (let depth = 1; depth <= 6; depth++) {
        ctx.beginPath();
        ctx.arc(cx, cy, depth * spacing, 0, turn);
        ctx.stroke();
      }

      const route = new Set([state]);
      for (let at = state; at !== target;) {
        at = nextStep(at);
        route.add(at);
      }
      function trace(inner, outer) {
        const a = nodes.get(inner), b = nodes.get(outer);
        const startAngle = a.depth ? a.angle : b.angle;
        const delta = angleDelta(startAngle, b.angle);
        const pieces = 1 + Math.ceil(Math.abs(delta) * 12);
        ctx.beginPath();
        ctx.moveTo(...position(inner));
        for (let i = 1; i <= pieces; i++) {
          const t = i / pieces;
          ctx.lineTo(...point(a.depth + t, startAngle + delta * (t * t * (3 - 2 * t))));
        }
        ctx.stroke();
      }
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.strokeStyle = palette.thread;
      ctx.lineWidth = 1.25;
      edges.forEach(([a, b]) => trace(a, b));
      ctx.strokeStyle = palette.active;
      ctx.lineWidth = Math.min(4.5, Math.max(2.8, extent / 48));
      edges.forEach(([a, b]) => {
        if (route.has(a) && route.has(b)) trace(a, b);
      });
      const small = Math.min(3.8, Math.max(2.3, extent * 0.018));
      for (const key of states) {
        if (key === target || key === state) continue;
        const [x, y] = position(key);
        dot(x, y, small + 1, palette.paper);
        dot(x, y, small, route.has(key) ? palette.active : palette.node);
      }
      const centerColor = state === target ? palette.active : palette.center;
      dot(cx, cy, small + 6.5, palette.paper);
      dot(cx, cy, small + 4.75, centerColor);
      dot(cx, cy, small + 2.3, palette.paper);
      dot(cx, cy, small, centerColor);
      if (state !== target) {
        const [x, y] = position(state);
        dot(x, y, small + 4.5, palette.paper);
        dot(x, y, small + 2.8, palette.active);
        dot(x, y, small * 0.68, palette.paper);
      }
      function label(text, xy, left, color) {
        const [x, y] = xy;
        ctx.font = "600 12px ui-monospace, Consolas, monospace";
        const w = ctx.measureText(text).width + 11;
        const tagX = left ? Math.max(1, cx - 6 * spacing - w - 8) :
          Math.min(width - w - 1, cx + 6 * spacing + 8);
        const tagY = Math.max(1, Math.min(height - 22, y - 19));
        ctx.beginPath();
        ctx.moveTo(x + (left ? -7 : 7), y);
        ctx.lineTo(left ? tagX + w : tagX, tagY + 10);
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#faf9f5";
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, w, 20, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.textBaseline = "middle";
        ctx.fillText(text, tagX + 5.5, tagY + 10.5);
      }
      label("1234", [cx, cy], false, palette.center);
      if (state !== target) label(state, position(state), true, palette.active);
    }
    function announce() {
      if (disposed) return;
      paint();
      const distance = nodes.get(state).depth;
      canvas.setAttribute("aria-label", `Adjacent-swap graph, current permutation ${state}, ${distance} moves from target 1234. Press Enter or Space to step.`);
      onChange({state, distance, target});
    }
    function step() {
      if (state !== target) {
        state = nextStep(state);
        announce();
      }
    }
    function shuffle() {
      const choices = states.filter(key => key !== start && key !== state && nodes.get(key).depth >= 2);
      start = choices[Math.floor(Math.random() * choices.length)];
      state = start;
      announce();
    }
    function reset() { state = start; announce(); }
    const keydown = e => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) step();
      }
    };
    canvas.addEventListener("keydown", keydown);
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    announce();
    return {
      step, shuffle, reset,
      destroy() {
        disposed = true;
        observer.disconnect();
        canvas.removeEventListener("keydown", keydown);
      }
    };
  }
  window.CenterLab = {mount};
})();
