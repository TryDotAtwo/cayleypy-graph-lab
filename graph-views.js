(() => {
  "use strict";

  const turn = 2 * Math.PI;
  const accent = "#c44b2f";
  const violet = "#6552b7";
  const paper = "#faf8f5";
  const homeYaw = 0.74;
  const homePitch = -0.44;

  function mount({rings, solid, onPick}) {
    const {goal, words, neighbors, distance} = window.CayleyLabModel;
    const geometry = new Map();
    const edges = [];
    for (const word of words) {
      // Inverse one-line coordinates turn a swap of neighboring slots into
      // a unit swap of consecutive values on the regular permutohedron.
      const [a, b, c, d] = Array.from(goal, digit => word.indexOf(digit));
      const x = (a + b - c - d) / 2, y = (a - b + c - d) / 2, z = (a - b - c + d) / 2;
      const depth = distance(word);
      const angle = depth === 6 ? -Math.PI / 2 : Math.atan2((x - 2 * y) / Math.sqrt(5), z) - 0.27;
      geometry.set(word, {x, y, z, depth, angle});
      for (const next of neighbors(word)) if (distance(next) > depth) edges.push([word, next]);
    }

    // These six axial and eight diagonal supporting planes cut out the
    // squares and hexagons. Their boundary order comes from the real edges.
    const normals = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) normals.push([x,y,z]);
    const faces = normals.map(([nx,ny,nz]) => {
      const limit = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) === 3 ? 3 : 2;
      const members = words.filter(word => {
        const {x,y,z} = geometry.get(word);
        return nx*x + ny*y + nz*z === limit;
      });
      const loop = [members[0]];
      while (loop.length < members.length) {
        loop.push(neighbors(loop.at(-1)).find(word => members.includes(word) && !loop.includes(word)));
      }
      return {loop, normal: {x:nx, y:ny, z:nz}};
    });

    const surfaces = [rings, solid].map(canvas => ({
      canvas, ctx: canvas.getContext("2d"), points: new Map(), width: 0, height: 0, radius: 0
    }));
    let word = goal, arrivalFrom = null, hover = null, yaw = homeYaw, pitch = homePitch;
    let drag = null, ignoredClick = false;
    const listeners = [];

    function rotatePoint({x,y,z}) {
      const u = Math.cos(yaw)*x + Math.sin(yaw)*z;
      const w = -Math.sin(yaw)*x + Math.cos(yaw)*z;
      return {x: u, y: Math.cos(pitch)*y - Math.sin(pitch)*w, z: Math.sin(pitch)*y + Math.cos(pitch)*w};
    }
    function edgeId(a, b) { return a < b ? a+b : b+a; }
    function disk(ctx, point, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, turn);
      ctx.fill();
    }

    function paint(s) {
      const {canvas, ctx, width, height, radius, points} = s;
      if (!width || !height) return;
      const flat = canvas === rings, cx = width / 2, cy = height / 2;
      const pen = Math.max(0.74, Math.min(1.3, radius / 105));
      const ringPoint = (depth, angle) => ({
        x: cx + radius * depth / 6 * Math.cos(angle),
        y: cy + radius * depth / 6 * Math.sin(angle), z: 0
      });
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = ctx.lineJoin = "round";
      for (const [key, g] of geometry) {
        const p = rotatePoint(g);
        points.set(key, flat ? ringPoint(g.depth, g.angle) :
          {x:cx + radius * p.x / Math.sqrt(5), y:cy - radius * p.y / Math.sqrt(5), z:p.z});
      }
      const frontEdges = new Set(), frontNodes = new Set();
      if (flat) {
        ctx.strokeStyle = "#d2cce0";
        ctx.lineWidth = 0.8 * pen;
        for (let d = 1; d <= 6; d++) {
          ctx.beginPath(); ctx.arc(cx, cy, radius * d / 6, 0, turn); ctx.stroke();
        }
      } else {
        for (const {normal, loop} of faces) {
          const n = rotatePoint(normal);
          if (n.z <= 0) continue;
          const light = (n.y * 0.72 - n.x * 0.42 + n.z * 0.3) / Math.hypot(n.x, n.y, n.z);
          ctx.fillStyle = light > 0.55 ? "#ffffff55" : light < 0 ? "#b9acd75c" : "#cfc3e74d";
          ctx.beginPath();
          loop.forEach((key, i) => {
            const p = points.get(key);
            if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
            frontNodes.add(key);
            frontEdges.add(edgeId(key, loop[(i+1) % loop.length]));
          });
          ctx.closePath(); ctx.fill();
        }
      }

      function line(from, to, color, thickness, showDirection = false) {
        let a = geometry.get(from), b = geometry.get(to);
        const p = points.get(from), q = points.get(to);
        let pointAt, segments = 1;
        if (flat) {
          const inward = a.depth > b.depth;
          if (inward) [a, b] = [b, a];
          const angle = a.depth ? a.angle : b.angle;
          const delta = ((b.angle - angle + turn * 1.5) % turn) - Math.PI;
          segments += Math.ceil(10 * Math.abs(delta));
          pointAt = fraction => {
            const t = inward ? 1 - fraction : fraction;
            return ringPoint(a.depth + t, angle + delta*t*t*(3-2*t));
          };
        } else {
          pointAt = t => ({x: p.x + (q.x-p.x)*t, y: p.y + (q.y-p.y)*t});
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = thickness * pen;
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
          const v = pointAt(i / segments);
          if (i) ctx.lineTo(v.x,v.y); else ctx.moveTo(v.x,v.y);
        }
        ctx.stroke();
        if (showDirection) {
          const tip = pointAt(0.61), back = pointAt(0.58);
          const angle = Math.atan2(tip.y-back.y,tip.x-back.x);
          const dx = Math.cos(angle), dy = Math.sin(angle);
          const length = Math.min(6*pen, Math.hypot(q.x-p.x,q.y-p.y)*0.36);
          const wing = length * 0.58;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(tip.x,tip.y);
          ctx.lineTo(tip.x-length*dx-wing*dy,tip.y-length*dy+wing*dx);
          ctx.lineTo(tip.x-length*dx+wing*dy,tip.y-length*dy-wing*dx);
          ctx.closePath(); ctx.fill();
        }
      }
      for (const [a,b] of edges) {
        const visible = frontEdges.has(edgeId(a,b));
        line(a, b, flat ? "#aaa3b5" : visible ? "#716983" : "#b8b0c3", visible ? 1.65 : 1.2);
      }
      const adjacent = neighbors(word);
      for (const key of adjacent) line(word, key, "#8572bf", key === arrivalFrom ? 4.8 : 2.7);
      if (arrivalFrom) line(arrivalFrom, word, accent, 2.4, true);
      for (const [key, p] of points) {
        if (key === word || adjacent.includes(key)) continue;
        disk(ctx,p,2.9*pen, flat || frontNodes.has(key) ? "#625b73" : "#938a9e");
      }
      for (const key of adjacent) {
        const p = points.get(key);
        disk(ctx,p,4.85*pen,paper); disk(ctx,p,3.75*pen,violet);
      }
      const selected = points.get(word);
      disk(ctx,selected,7.15*pen,paper); disk(ctx,selected,5.8*pen,accent); disk(ctx,selected,2.0*pen,paper);
      if (hover && hover !== word) {
        const p = points.get(hover);
        ctx.strokeStyle = "#3d3355";
        ctx.lineWidth = 1.6*pen;
        ctx.beginPath(); ctx.arc(p.x,p.y,6.3*pen,0,turn); ctx.stroke();
      }
    }

    function draw() {
      for (const surface of surfaces) paint(surface);
    }
    function resize() {
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      for (const s of surfaces) {
        const rect = s.canvas.getBoundingClientRect();
        s.width = rect.width; s.height = rect.height;
        s.radius = Math.max(1, Math.min(s.width,s.height)*0.435);
        const w = Math.max(1,Math.round(s.width*dpr)), h = Math.max(1,Math.round(s.height*dpr));
        if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h; }
      }
      draw();
    }
    function nearest(s,event) {
      const bounds = s.canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      let result = null, best = event.pointerType === "touch" ? 21 : 14, z = -Infinity;
      for (const [key,p] of s.points) {
        const d = Math.hypot(x-p.x,y-p.y);
        if (d < best || (d === best && p.z > z)) { result=key; best=d; z=p.z; }
      }
      return result;
    }
    function setHover(key) {
      if (hover === key) return;
      hover = key;
      draw();
    }
    function listen(canvas,event,fn) {
      canvas.addEventListener(event,fn);
      listeners.push(() => canvas.removeEventListener(event,fn));
    }
    for (const s of surfaces) {
      const canvas = s.canvas, canRotate = canvas === solid;
      listen(canvas,"pointerdown",e => {
        if (!canRotate || drag || !e.isPrimary || e.button !== 0) return;
        ignoredClick = false;
        drag = {id:e.pointerId, x:e.clientX, y:e.clientY, moved:false};
        canvas.setPointerCapture(e.pointerId);
      });
      listen(canvas,"pointermove",e => {
        if (canRotate && drag?.id === e.pointerId) {
          const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
          if (!drag.moved && Math.hypot(dx,dy) < 4) return;
          drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
          yaw += dx*0.009; pitch += dy*0.009;
          canvas.style.cursor = "grabbing"; setHover(null); paint(s);
        } else if (e.pointerType !== "touch") {
          const key = nearest(s,e);
          canvas.style.cursor = key ? "pointer" : canRotate ? "grab" : "default";
          setHover(key);
        }
      });
      function release(e) {
        if (!canRotate || drag?.id !== e.pointerId) return;
        ignoredClick = drag.moved; drag = null; canvas.style.cursor = "grab";
      }
      listen(canvas,"pointerup",release);
      listen(canvas,"pointercancel",release);
      listen(canvas,"lostpointercapture",release);
      listen(canvas,"pointerleave",() => { if (!drag) setHover(null); });
      listen(canvas,"click",e => {
        if (canRotate && ignoredClick) { ignoredClick=false; return; }
        const key = nearest(s,e);
        if (key) onPick(key);
      });
    }
    const observer = new ResizeObserver(resize);
    for (const s of surfaces) observer.observe(s.canvas);
    resize();
    return {
      setView(selected, {from = null} = {}) {
        if (!geometry.has(selected)) return;
        const source = neighbors(selected).includes(from) ? from : null;
        if (word === selected && arrivalFrom === source && hover === null) return;
        word = selected; arrivalFrom = source; hover = null; draw();
      },
      rotate() { yaw += Math.PI/6; setHover(null); paint(surfaces[1]); },
      reset() { yaw = homeYaw; pitch = homePitch; setHover(null); paint(surfaces[1]); },
      destroy() { observer.disconnect(); listeners.forEach(remove => remove()); }
    };
  }
  window.CayleyGraphViews = {mount};
})();
