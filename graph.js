(() => {
  "use strict";

  const palette = ["#de533b", "#425cc9", "#373552"];
  const ink = "#29263f";
  const accent = "#e3482c";
  const tau = 2 * Math.PI;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const unit = a => a.map(v => v / Math.hypot(...a));
  const edgeKey = (a, b) => a < b ? a + ":" + b : b + ":" + a;

  function supportFaces(points, normals) {
    return normals.map(normal => {
      const n = unit(normal);
      const distances = points.map(p => dot(n, p));
      const maximum = Math.max(...distances);
      const ids = points.map((_, index) => index).filter(i => maximum - distances[i] < 1e-6);
      const axis = unit(cross(Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], n));
      const second = cross(n, axis);
      const angle = p => Math.atan2(dot(p, second), dot(p, axis));
      ids.sort((a, b) => angle(points[a]) - angle(points[b]));
      return { ids, normal: n };
    });
  }

  const axisNormals = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  function permutohedron() {
    const states = [];
    function visit(prefix, rest) {
      if (!rest.length) states.push(prefix);
      rest.forEach((item, i) => visit([...prefix, item], rest.filter((_, j) => i !== j)));
    }
    visit([], [1, 2, 3, 4]);
    const order = new Map(states.map((p, i) => [p.join(""), i]));
    // Inverse permutations turn the geometric value swap into an adjacent
    // position swap in the one-line permutation displayed to the visitor.
    const labels = states.map(p => [1, 2, 3, 4].map(value => p.indexOf(value) + 1).join(""));
    const points = states.map(([a, b, c, d]) => [
      (a + b - c - d) / 2,
      (a - b + c - d) / 2,
      (a - b - c + d) / 2
    ]);
    const edges = [];
    states.forEach((p, a) => {
      for (let k = 1; k < 4; k++) {
        const next = p.map(v => v === k ? k + 1 : v === k + 1 ? k : v);
        const b = order.get(next.join(""));
        if (a < b) edges.push({ a, b, color: k - 1 });
      }
    });
    const normals = [...axisNormals];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) normals.push([x, y, z]);
    return { points, labels, edges, faces: supportFaces(points, normals), angles: [0.63, -0.39, -0.07] };
  }

  function cube() {
    const points = [], labels = [], edges = [];
    for (let a = 0; a < 8; a++) {
      labels.push(a.toString(2).padStart(3, "0"));
      points.push([(a & 4) ? 1 : -1, (a & 2) ? 1 : -1, (a & 1) ? -1 : 1]);
      for (let k = 0; k < 3; k++) {
        const b = a ^ (4 >> k);
        if (a < b) edges.push({ a, b, color: k });
      }
    }
    return { points, labels, edges, faces: supportFaces(points, axisNormals), angles: [0.64, -0.41, -0.04] };
  }

  function torus() {
    const points = [], labels = [], edges = [], faces = [];
    const n = 6;
    const index = (i, j) => ((i + n) % n) * n + (j + n) % n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const u = tau * i / n + Math.PI / 2, v = tau * j / n;
        const radius = 1.62 + 0.64 * Math.cos(v);
        const a = index(i, j);
        points.push([radius * Math.cos(u), 0.64 * Math.sin(v), radius * Math.sin(u)]);
        labels.push("(" + i + ", " + j + ")");
        edges.push({ a, b: index(i + 1, j), color: 0 }, { a, b: index(i, j + 1), color: 1 });
        const midU = u + Math.PI / n, midV = v + Math.PI / n;
        faces.push({
          ids: [a, index(i, j + 1), index(i + 1, j + 1), index(i + 1, j)],
          normal: [Math.cos(midU) * Math.cos(midV), Math.sin(midV), Math.sin(midU) * Math.cos(midV)]
        });
      }
    }
    return { points, labels, edges, faces, angles: [0.23, -0.67, -0.16] };
  }

  function prepare(model) {
    const radius = Math.max(...model.points.map(p => Math.hypot(...p)));
    model.points = model.points.map(p => p.map(v => v / radius));
    model.neighbors = model.points.map(() => []);
    const incidentFaces = new Map();
    model.faces.forEach((face, faceId) => {
      face.ids.forEach((a, i) => {
        const key = edgeKey(a, face.ids[(i + 1) % face.ids.length]);
        if (!incidentFaces.has(key)) incidentFaces.set(key, []);
        incidentFaces.get(key).push(faceId);
      });
    });
    model.edges.forEach(({ a, b }, i) => {
      model.neighbors[a].push(b);
      model.neighbors[b].push(a);
      model.edges[i].faces = incidentFaces.get(edgeKey(a, b));
    });
    return model;
  }

  const models = {
    permutohedron: prepare(permutohedron()),
    cube: prepare(cube()),
    torus: prepare(torus())
  };

  function mount(canvas, { onChange } = {}) {
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let key = "permutohedron", model = models[key];
    let [yaw, pitch, roll] = model.angles;
    let current = 0, previous = -1, moves = 0, visits = [], trail = [];
    let pointer = null, hover = null, transition = null, frame = 0;
    let width = 0, height = 0, dpr = 0, view = [];
    const cleanup = [];
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
    if (!canvas.hasAttribute("aria-label")) canvas.setAttribute("aria-label", "3D Cayley graph. Drag or use the arrow keys to rotate. Home restores the starting view.");
    canvas.style.touchAction = "pan-y";
    canvas.style.cursor = "grab";

    function rotate([x, y, z]) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const u = cy * x + sy * z, w = -sy * x + cy * z;
      const v = cp * y - sp * w;
      return [cr * u - sr * v, sr * u + cr * v, sp * y + cp * w];
    }

    function stroke(a, b, color, weight, opacity = 1) {
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    function disk(p, radius, color, opacity = 1) {
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, tau);
      ctx.fill();
    }

    function draw(now) {
      frame = 0;
      if (!width || !height) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const scale = Math.min(width * 0.455, height * 0.458);
      const pen = Math.min(1.12, Math.max(0.82, scale / 160));
      view = model.points.map(p => {
        const [x, y, z] = rotate(p);
        return { x: width / 2 + scale * x, y: height / 2 - scale * y, z };
      });
      const facing = model.faces.map(f => rotate(f.normal)[2]);
      const front = model.edges.map(e => e.faces.some(id => facing[id] > 0.018));
      const visible = new Set();
      model.edges.forEach(({ a, b, color }, i) => {
        if (front[i]) { visible.add(a); visible.add(b); }
        else stroke(view[a], view[b], palette[color], 1.55 * pen, 0.4);
      });
      const ordered = model.faces.map((f, i) => ({
        f, i, z: f.ids.reduce((sum, id) => sum + view[id].z, 0) / f.ids.length
      })).sort((a, b) => a.z - b.z);
      for (const { f, i } of ordered) {
        if (facing[i] <= 0.018) continue;
        ctx.beginPath();
        f.ids.forEach((id, n) => {
          const p = view[id];
          if (n) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        });
        ctx.closePath();
        const [nx, ny, nz] = rotate(f.normal);
        const light = -0.5 * nx + 0.72 * ny + 0.38 * nz;
        const colors = key === "cube" ? ["#ffdfbd", "#ffbda2", "#e89e96"] :
          key === "torus" ? ["#d2f3da", "#adcfc0", "#8db6b0"] :
          ["#eee5fa", "#d0c4f2", "#aea7e0"];
        ctx.fillStyle = colors[light > 0.54 ? 0 : light > 0 ? 1 : 2];
        ctx.globalAlpha = 0.68;
        ctx.fill();
      }
      model.edges.forEach(({ a, b, color }, i) => {
        if (front[i]) stroke(view[a], view[b], palette[color], 2.55 * pen);
      });
      for (let i = 1; i < trail.length; i++) {
        if (transition && i === trail.length - 1) break;
        stroke(view[trail[i - 1]], view[trail[i]], accent, 3.5 * pen, 0.32 + (i / (trail.length - 1)) * 0.6);
      }
      view.forEach((p, i) => {
        if (visible.has(i)) disk(p, 3.9 * pen, ink);
        else disk(p, 2.6 * pen, "#847f9a", 0.76);
      });
      let marker = view[current];
      if (transition) {
        const t = Math.max(0, Math.min(1, (now - transition.time) / 240));
        const progress = t * t * (3 - 2 * t);
        const from = view[transition.from];
        marker = { x: from.x + (marker.x - from.x) * progress, y: from.y + (marker.y - from.y) * progress };
        stroke(from, marker, accent, 3.5 * pen);
        if (t < 1) schedule();
        else transition = null;
      }
      if (!pointer && hover === null) {
        const label = model.labels[current];
        ctx.font = "600 12px ui-monospace, Consolas, monospace";
        const tagWidth = ctx.measureText(label).width + 15;
        const onLeft = marker.x < width / 2;
        const tagX = onLeft
          ? Math.max(3, width / 2 - scale * 1.08 - tagWidth - 8)
          : Math.min(width - tagWidth - 3, width / 2 + scale * 1.08 + 8);
        const tagY = Math.max(4, Math.min(height - 26, marker.y - 26));
        const anchor = { x: onLeft ? tagX + tagWidth : tagX, y: tagY + 11 };
        const elbow = { x: anchor.x + (onLeft ? 8 : -8), y: anchor.y };
        stroke(anchor, elbow, ink, 1, 0.58);
        ctx.setLineDash([2, 3]);
        stroke(elbow, marker, ink, 1, 0.52);
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#faf9f5";
        ctx.strokeStyle = "#767183";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, tagWidth, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.textBaseline = "middle";
        ctx.fillText(label, tagX + 7.5, tagY + 11.5);
      }
      disk(marker, 9.2 * pen, accent, 0.21);
      disk(marker, 6.25 * pen, "#faf7fa");
      disk(marker, 4.85 * pen, accent);
      if (hover !== null && !pointer && !transition) {
        const p = view[hover], label = model.labels[hover];
        ctx.font = "600 12px ui-monospace, Consolas, monospace";
        const box = ctx.measureText(label).width + 15;
        const x = Math.max(4, Math.min(width - box - 4, p.x + 11));
        const y = Math.max(4, Math.min(height - 24, p.y - 27));
        ctx.globalAlpha = 1;
        ctx.fillStyle = ink;
        ctx.fillRect(x, y, box, 23);
        ctx.fillStyle = "#fffdfa";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x + 7.5, y + 12);
      }
      ctx.globalAlpha = 1;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      schedule();
    }
    function notify() {
      onChange?.({
        key, vertices: model.points.length, edges: model.edges.length, generators: key === "torus" ? 2 : 3,
        moves, state: model.labels[current]
      });
    }
    function reset() {
      [yaw, pitch, roll] = model.angles;
      current = 0; previous = -1; moves = 0; hover = null; transition = null;
      visits = model.points.map(() => 0);
      visits[current] = 1;
      trail = [current];
      view = [];
      schedule();
      notify();
    }
    function setGraph(next) {
      if (!Object.hasOwn(models, next)) return;
      key = next;
      model = models[key];
      reset();
    }
    function step() {
      const neighbors = model.neighbors[current].filter(i => i !== previous);
      const depth = i => rotate(model.points[i])[2];
      neighbors.sort((a, b) => visits[a] - visits[b] || depth(b) - depth(a));
      previous = current;
      current = neighbors[0];
      visits[current]++;
      moves++;
      trail.push(current);
      if (trail.length > 4) trail.shift();
      hover = null;
      transition = reduced.matches ? null : { from: previous, time: performance.now() };
      schedule();
      notify();
    }
    function listen(target, event, handler) {
      target.addEventListener(event, handler);
      cleanup.push(() => target.removeEventListener(event, handler));
    }
    listen(canvas, "pointerdown", e => {
      if (pointer || e.button !== 0 || !e.isPrimary) return;
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      hover = null;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
      schedule();
    });
    listen(canvas, "pointermove", e => {
      if (pointer) {
        if (pointer.id !== e.pointerId) return;
        yaw += (e.clientX - pointer.x) * 0.009;
        pitch += (e.clientY - pointer.y) * 0.009;
        pointer.x = e.clientX; pointer.y = e.clientY;
      } else {
        if (e.pointerType === "touch") return;
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        let best = 12, id = null;
        view.forEach((p, i) => {
          const distance = Math.hypot(p.x - x, p.y - y);
          if (distance < best) { best = distance; id = i; }
        });
        if (id === hover) return;
        hover = id;
      }
      schedule();
    });
    function release(e) {
      if (pointer?.id !== e.pointerId) return;
      pointer = null;
      canvas.style.cursor = "grab";
      schedule();
    }
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) listen(canvas, event, release);
    listen(canvas, "pointerleave", () => { hover = null; schedule(); });
    listen(canvas, "keydown", e => {
      const turn = 0.16;
      switch (e.key) {
        case " ":
        case "Enter":
          e.preventDefault();
          if (!e.repeat) step();
          return;
        case "ArrowLeft": yaw -= turn; break;
        case "ArrowRight": yaw += turn; break;
        case "ArrowUp": pitch -= turn; break;
        case "ArrowDown": pitch += turn; break;
        case "Home": [yaw, pitch, roll] = model.angles; break;
        default: return;
      }
      e.preventDefault();
      hover = null;
      schedule();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    listen(window, "resize", resize);
    resize();
    reset();
    return {
      setGraph, reset, step,
      destroy() {
        cancelAnimationFrame(frame);
        observer.disconnect();
        cleanup.forEach(remove => remove());
      }
    };
  }

  window.CayleyGraph = { mount };
})();
