(() => {
  "use strict";

  const pegs = "ABC";
  const altitude = Math.sqrt(3) / 2;
  const palettes = {
    light: {
      route: "#c44b2f", neighbor: "#6552b7", rim: "#faf8f5", face: "#bdb1cf40",
      node: "#665e75", hover: "#433a55", label: "#50485a"
    },
    dark: {
      route: "#ff936e", neighbor: "#b9a4ff", rim: "#282330", face: "#a99ac429",
      node: "#c0b4d0", hover: "#f1e9fc", label: "#e0d7eb"
    }
  };

  function gridPoint(word) {
    // Integral triangular-lattice coordinates: the three corner pegs are
    // (0,0), (1,1), (2,0). Each largest-disk branch flips its inner triangle.
    const orientation = [0, 1, 2];
    let x = 0, y = 0;
    for (let i = 0; i < word.length; i++) {
      const peg = pegs.indexOf(word[i]);
      const corner = orientation[peg];
      const weight = 2 ** (word.length - i - 1);
      x += weight * corner;
      if (corner === 1) y += weight;
      const first = (peg + 1) % 3, second = (peg + 2) % 3;
      [orientation[first], orientation[second]] = [orientation[second], orientation[first]];
    }
    return {x, y};
  }

  function mount(canvas, model, {onPick = () => {}, onPreview = () => {}} = {}) {
    const {words, moves, size, disks} = model;
    const gridSpan = 2 ** size - 1;
    const ctx = canvas.getContext("2d");
    const grid = new Map(words.map(word => [word, gridPoint(word)]));
    const adjacent = new Map(words.map(word => [word, new Map(moves(word).map(move => [move.word, move.disk]))]));
    const smallTriangles = words.filter(word => word.endsWith("A"))
      .map(word => Array.from(pegs, peg => word.slice(0, -1) + peg));
    const edges = [];
    for (const [word, others] of adjacent) {
      for (const [other, disk] of others) if (word < other) edges.push([word, other, disk]);
    }
    const points = new Map();
    let word = model.initial, arrival = null, hover = null;
    let width = 0, height = 0, side = 0, spacing = 0, pen = 1, labelSize = 11;

    function disk(p, radius, color) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * pen, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    function segment(a, b, color, thickness) {
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness * pen;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    function paint() {
      if (!width || !height) return;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = ctx.lineJoin = "round";
      const colors = palettes[document.documentElement.dataset.theme] || palettes.light;
      const style = getComputedStyle(canvas);
      const edgeColors = disks.map(disk => style.getPropertyValue("--hanoi-edge-" + disk.color).trim());
      // Each small filled triangle contains exactly the three positions
      // available to the smallest disk with every larger disk held fixed.
      ctx.fillStyle = colors.face;
      for (const [a, b, c] of smallTriangles) {
        ctx.beginPath();
        ctx.moveTo(points.get(a).x, points.get(a).y);
        ctx.lineTo(points.get(b).x, points.get(b).y);
        ctx.lineTo(points.get(c).x, points.get(c).y);
        ctx.closePath(); ctx.fill();
      }
      for (const [a, b, disk] of edges) segment(points.get(a), points.get(b), edgeColors[disk], 1.65);
      const p = points.get(word), neighbors = adjacent.get(word);
      for (const [next, disk] of neighbors) segment(p, points.get(next), edgeColors[disk], next === arrival ? 3.7 : 2.65);
      if (arrival) {
        const old = points.get(arrival);
        const dx = p.x-old.x, dy = p.y-old.y, length = Math.hypot(dx,dy);
        const ux = dx/length, uy = dy/length, size = Math.min(6.2*pen, length*0.29);
        const x = old.x + dx*0.6, y = old.y + dy*0.6;
        ctx.fillStyle = edgeColors[neighbors.get(arrival)];
        ctx.beginPath(); ctx.moveTo(x,y);
        ctx.lineTo(x - size*ux - 0.58*size*uy, y - size*uy + 0.58*size*ux);
        ctx.lineTo(x - size*ux + 0.58*size*uy, y - size*uy - 0.58*size*ux);
        ctx.closePath(); ctx.fill();
      }
      for (const [key, point] of points) {
        if (key !== word && !neighbors.has(key)) disk(point, 2.95, colors.node);
      }
      for (const key of neighbors.keys()) {
        disk(points.get(key), 4.95, colors.rim);
        disk(points.get(key), 3.85, colors.neighbor);
      }
      disk(p, 6.9, colors.rim); disk(p, 5.65, colors.route); disk(p, 1.9, colors.rim);
      if (hover && hover !== word) {
        const at = points.get(hover);
        ctx.strokeStyle = colors.hover; ctx.lineWidth = 1.35*pen;
        ctx.beginPath(); ctx.arc(at.x, at.y, 6.1*pen, 0, Math.PI*2); ctx.stroke();
      }
      ctx.fillStyle = colors.label;
      ctx.font = "600 " + labelSize + "px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const peg of pegs) {
        const corner = points.get(peg.repeat(size));
        ctx.fillText(peg, corner.x, corner.y + (peg === "B" ? -1 : 1) * (labelSize * 0.52 + 6.9*pen));
      }
    }
    function resize() {
      const box = canvas.getBoundingClientRect();
      width = box.width; height = box.height;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      const w = Math.max(1, Math.round(width*dpr)), h = Math.max(1, Math.round(height*dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      labelSize = Math.max(10, Math.min(13, width * 0.04));
      side = Math.max(1, Math.min(width - 2*labelSize, (height - 2*(labelSize + 11)) / altitude));
      spacing = side / gridSpan;
      pen = Math.min(Math.max(0.72, Math.min(1.35, side / 205)), spacing / 13);
      for (const [key, {x,y}] of grid) {
        points.set(key, {x: (width-side)/2 + spacing*x/2, y: (height+side*altitude)/2 - spacing*altitude*y});
      }
      paint();
    }
    function nearest(event) {
      const box = canvas.getBoundingClientRect();
      const x = event.clientX-box.left, y = event.clientY-box.top;
      const touch = event.pointerType === "touch";
      let result = null;
      let best = Math.min(touch ? 22 : 14, side * (touch ? 0.12 : 0.09), spacing * 0.75);
      for (const [key, p] of points) {
        const d = Math.hypot(x-p.x,y-p.y);
        if (d < best) { best = d; result = key; }
      }
      return result;
    }
    function preview(next) {
      if (next === hover) return;
      hover = next; canvas.style.cursor = hover ? "pointer" : "default"; paint();
      onPreview(hover);
    }
    function move(event) {
      preview(event.pointerType === "touch" ? null : nearest(event));
    }
    function leave() {
      preview(null);
    }
    function pick(event) {
      const next = nearest(event);
      if (next) onPick(next);
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("click", pick);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("cayley-themechange", paint);
    resize();
    return {
      setState(next, {fromWord = null} = {}) {
        if (!grid.has(next)) return;
        word = next;
        arrival = adjacent.get(next).has(fromWord) ? fromWord : null;
        if (hover) preview(null);
        else paint();
      },
      destroy() {
        observer.disconnect();
        window.removeEventListener("cayley-themechange", paint);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerleave", leave);
        canvas.removeEventListener("click", pick);
        canvas.style.removeProperty("cursor");
      }
    };
  }

  window.HanoiGraph = {mount};
})();
