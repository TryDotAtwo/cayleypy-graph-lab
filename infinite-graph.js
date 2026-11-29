(() => {
  "use strict";

  const SIDES = 7, MAX_DEPTH = 6, TAU = Math.PI * 2;
  const zero = {x: 0, y: 0};
  const norm = z => Math.hypot(z.x, z.y);
  const negate = z => ({x: -z.x, y: -z.y});
  const key = z => Math.round(z.x * 1e7) + "," + Math.round(z.y * 1e7);
  const rotate = (z, c, s) => ({x: c*z.x - s*z.y, y: s*z.x + c*z.y});

  // The disk isometry (z - a)/(1 - conjugate(a)*z) sends a to the origin.
  function recenter(z, a) {
    const x = z.x - a.x, y = z.y - a.y;
    const re = 1 - a.x*z.x - a.y*z.y, im = a.y*z.x - a.x*z.y;
    const den = re*re + im*im;
    return {x: (x*re + y*im) / den, y: (y*re - x*im) / den};
  }

  function mirror(a, b) {
    // Move a to the origin, where its geodesic through b is a straight diameter.
    const axis = recenter(b, a), len = norm(axis), x = axis.x / len, y = axis.y / len;
    const c = x*x - y*y, s = 2*x*y, undo = negate(a);
    return z => {
      const p = recenter(z, a);
      return recenter({x: c*p.x + s*p.y, y: s*p.x - c*p.y}, undo);
    };
  }

  // In the Poincaré disk a geodesic is a diameter or a circle orthogonal to |z|=1.
  function geodesic(path, a, b) {
    const det = 2*(a.x*b.y - a.y*b.x);
    if (Math.abs(det) < 1e-10) { path.lineTo(b.x, b.y); return; }
    const qa = 1 + a.x*a.x + a.y*a.y, qb = 1 + b.x*b.x + b.y*b.y;
    const cx = (qa*b.y - qb*a.y) / det, cy = (a.x*qb - b.x*qa) / det;
    const r = Math.hypot(a.x-cx, a.y-cy);
    // A near-diameter's deviation from this chord is below 1/1000 CSS pixel.
    if ((a.x-b.x)**2 + (a.y-b.y)**2 < .000025*r) { path.lineTo(b.x, b.y); return; }
    const start = Math.atan2(a.y-cy, a.x-cx), end = Math.atan2(b.y-cy, b.x-cx);
    const delta = Math.atan2(Math.sin(end-start), Math.cos(end-start));
    path.arc(cx, cy, r, start, start+delta, delta < 0);
  }
  function polygon(vertices) {
    const path = new Path2D();
    path.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 0; i < SIDES; i++) geodesic(path, vertices[i], vertices[(i+1)%SIDES]);
    path.closePath();
    return path;
  }

  let shared;
  function tiling() {
    if (shared) return shared;
    // The center–corner–side-midpoint triangle has angles π/7, π/3, π/2.
    // cosh(circumradius) = cot(π/7) cot(π/3), disk radius = tanh(circumradius/2).
    const coshR = 1 / (Math.tan(Math.PI/SIDES) * Math.tan(Math.PI/3));
    const r = Math.sqrt((coshR-1)/(coshR+1));
    const base = Array.from({length:SIDES}, (_, i) => {
      const angle = -Math.PI/2 + i*TAU/SIDES;
      return {x: r*Math.cos(angle), y: r*Math.sin(angle)};
    });
    const tiles = [], lookup = new Map();
    function add(center, vertices, depth, parent) {
      const id = tiles.length;
      tiles.push({id, center, vertices, path:polygon(vertices), depth, parent, neighbors:[]});
      lookup.set(key(center), id);
      return id;
    }
    add(zero, base, 0, -1);
    for (const tile of tiles) {
      for (let side = 0; side < SIDES; side++) {
        const reflect = mirror(tile.vertices[side], tile.vertices[(side+1)%SIDES]);
        const center = reflect(tile.center);
        let neighbor = lookup.get(key(center));
        if (neighbor === undefined && tile.depth < MAX_DEPTH) {
          neighbor = add(center, tile.vertices.map(reflect), tile.depth+1, tile.id);
        }
        tile.neighbors.push(neighbor);
      }
    }
    shared = {tiles, layers:Array.from({length:MAX_DEPTH+1}, (_,d) => tiles.filter(tile => tile.depth <= d))};
    return shared;
  }

  const palettes = {
    light: {shell:["#ec896a","#a7a3dc","#b6b7ea","#c2c6ee","#c9d0ef","#d1d8ee","#d7def0"],
      boundary:"#676787", rim:"#68698b", halo:"#dddff2", hover:"#9582c5", path:"#6a3e6d", home:"#41384c"},
    dark: {shell:["#f39774","#8276b8","#746aa5","#665e93","#574f7c","#4c466e","#433e63"],
      boundary:"#302a43", rim:"#948aa9", halo:"#393449", hover:"#b6a0df", path:"#f1dcff", home:"#f2dfce"}
  };
  const mounted = new WeakMap();
  function mount(host) {
    if (mounted.has(host)) return mounted.get(host);
    const {tiles, layers} = tiling();
    let depth = Math.max(1, Math.min(MAX_DEPTH, Math.round(Number(host.dataset.depth)) || 4));
    let angle = 0, home = zero, hovered = null, direction = -1, animation = null, frame = 0;
    let width = 0, height = 0, radius = 0, dpr = 1;
    const history = [], motion = matchMedia("(prefers-reduced-motion: reduce)");
    const canvas = document.createElement("canvas"), controls = document.createElement("div");
    const note = document.createElement("p"), live = document.createElement("span");
    canvas.className = "ig-canvas"; canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    controls.className = "ig-controls"; note.className = "ig-note"; live.className = "sr";
    note.textContent = "Each tile is a vertex. Select one to move across the graph.";
    live.setAttribute("role","status"); live.setAttribute("aria-live","polite");
    const button = (label, title, className) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = label; b.className = className;
      b.setAttribute("aria-label", title); b.title = title;
      return b;
    };
    const less = button("−", "Show one fewer distance layer", "ig-layer");
    const more = button("+", "Show one more distance layer", "ig-layer");
    const step = button("Take a step", "Move to a neighboring tile", "ig-step");
    const back = button("Back", "Return to the previous center", "ig-back");
    const amount = document.createElement("span"), group = document.createElement("div");
    group.className = "ig-depth"; group.setAttribute("role","group"); group.setAttribute("aria-label","Distance layers");
    amount.className = "ig-amount"; group.append(less, amount, more);
    controls.append(group, step, back); host.append(canvas, controls, note, live);
    const ctx = canvas.getContext("2d");

    function sync(announcement) {
      amount.textContent = "Layers " + depth;
      less.disabled = depth === 1; more.disabled = depth === MAX_DEPTH; back.disabled = history.length === 0;
      canvas.setAttribute("aria-label", layers[depth].length + " heptagonal tiles in " + depth + " layers. Seven neighbors per tile. Use left and right arrows to choose a neighbor, then Enter to move.");
      if (announcement) live.textContent = announcement;
    }
    function tileStyle(tile, colors, picked) {
      return tile.id === picked && picked !== 0 ? colors.hover : colors.shell[tile.depth];
    }
    function line(path, color, px) {
      ctx.strokeStyle = color; ctx.lineWidth = px/radius; ctx.stroke(path);
    }
    function dot(at, color, px) {
      ctx.beginPath(); ctx.arc(at.x, at.y, px/radius, 0, TAU); ctx.fillStyle=color; ctx.fill();
    }
    function drawTile(path, fill, edge, weight) {
      ctx.fillStyle = fill; ctx.fill(path); line(path, edge, weight);
    }
    function paint(time = performance.now()) {
      if (!radius) return;
      const colors = palettes[document.documentElement.dataset.theme] || palettes.light;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,width,height);
      ctx.save(); ctx.translate(width/2,height/2); ctx.scale(radius,radius);
      ctx.beginPath(); ctx.arc(0,0,1,0,TAU); ctx.fillStyle=colors.halo; ctx.fill();
      ctx.save(); ctx.clip();
      const edgeWidth = Math.min(1.15, Math.max(.64, radius*.0062));
      if (animation) {
        const raw = Math.min(1, Math.max(0, (time-animation.start)/330));
        const eased = raw*raw*(3-2*raw);
        const a = animation.to, mag = norm(a), translated = Math.tanh(eased*Math.atanh(mag))/mag;
        const camera = {x:a.x*translated, y:a.y*translated};
        for (const tile of animation.scene) {
          const vertices = tile.vertices.map(z => recenter(z,camera));
          drawTile(polygon(vertices), tile.color(colors), colors.boundary, edgeWidth);
        }
        if (raw < 1) frame = requestAnimationFrame(paint);
        else { animation = null; frame = 0; }
      }
      if (!animation) {
        ctx.save(); ctx.rotate(angle);
        for (const tile of layers[depth]) drawTile(tile.path, tileStyle(tile, colors, hovered), colors.boundary, edgeWidth);
        if (hovered) {
          let tile = tiles[hovered];
          const path = new Path2D();
          path.moveTo(tile.center.x,tile.center.y);
          while (tile.parent >= 0) {
            const parent = tiles[tile.parent]; geodesic(path,tile.center,parent.center); tile=parent;
          }
          line(path,colors.path,1.6); dot(tiles[hovered].center,colors.path,2.5);
        }
        ctx.restore();
        if (history.length && norm(home) < .97) {
          ctx.beginPath(); ctx.arc(home.x,home.y,3.6/radius,0,TAU);
          ctx.strokeStyle=colors.home; ctx.lineWidth=1.5/radius; ctx.stroke();
        }
      }
      ctx.restore();
      ctx.beginPath(); ctx.arc(0,0,1,0,TAU); ctx.strokeStyle=colors.rim; ctx.lineWidth=1.15/radius; ctx.stroke();
      ctx.restore();
    }

    function resize() {
      width=canvas.clientWidth; height=canvas.clientHeight;
      if (width < 2 || height < 2) { radius=0; finishMotion(); return; }
      radius=Math.min(width,height)/2 - 8;
      dpr=Math.min(devicePixelRatio || 1,2.5);
      const pw=Math.round(width*dpr), ph=Math.round(height*dpr);
      if (canvas.width!==pw || canvas.height!==ph) { canvas.width=pw; canvas.height=ph; }
      if (!animation) paint();
    }
    // In the conformal disk each regular tile is the hyperbolic Voronoi cell
    // of its center. Distance order only needs |z-c|² / (1-|c|²).
    function tileAt(e) {
      if (animation || !radius) return null;
      const box=canvas.getBoundingClientRect();
      const raw={x:(e.clientX-box.left-canvas.clientLeft-width/2)/radius, y:(e.clientY-box.top-canvas.clientTop-height/2)/radius};
      if (norm(raw) >= 1) return null;
      const p=rotate(raw,Math.cos(angle),-Math.sin(angle));
      let best=null, min=Infinity;
      for (const tile of layers[depth]) {
        const c=tile.center, score=((p.x-c.x)**2+(p.y-c.y)**2)/(1-c.x*c.x-c.y*c.y);
        if (score<min) { min=score; best=tile; }
      }
      // The finite prefix leaves gaps near the ideal boundary. Those are inert.
      ctx.save(); ctx.setTransform(1,0,0,1,0,0);
      const inside=ctx.isPointInPath(best.path,p.x,p.y); ctx.restore();
      return inside ? best.id : null;
    }
    function setHover(id) {
      if (id===hovered) return;
      hovered=id;
      canvas.style.cursor=id ? "pointer" : "";
      if (!animation) paint();
    }
    function directionFocus(index) {
      direction=(index+SIDES)%SIDES; setHover(tiles[0].neighbors[direction]);
      live.textContent="Neighbor " + (direction+1) + " of seven. Press Enter to move.";
    }
    function finishMotion() {
      cancelAnimationFrame(frame); animation=null; frame=0;
    }
    function travel(to, nextAngle, nextHome) {
      finishMotion();
      const fromAngle=angle;
      angle=nextAngle; home=nextHome; hovered=null; direction=-1; canvas.style.cursor="";
      if (radius && !motion.matches) {
        // Union of the patches around both centers: boundary tiles can enter
        // as the camera moves. The settled, full-resolution patch is unchanged.
        const scene=[], seen=new Set(), animateDepth=Math.min(depth,4);
        function extend(rotation, offset, isNew) {
          const c=Math.cos(rotation), s=Math.sin(rotation);
          const transform = z => recenter(rotate(z,c,s),offset);
          for (const tile of layers[animateDepth]) {
            const center=transform(tile.center), id=key(center);
            if (seen.has(id)) continue;
            seen.add(id);
            scene.push({vertices:tile.vertices.map(transform), color:colors =>
              isNew && tile.id===0 ? colors.shell[0] : colors.shell[Math.max(1,tile.depth)]});
          }
        }
        extend(nextAngle,negate(to),true); extend(fromAngle,zero,false);
        animation={to,scene,start:performance.now()};
      }
      paint();
    }
    function move(id) {
      if (!id) return;
      const tile=tiles[id], c=Math.cos(angle), s=Math.sin(angle);
      const to=rotate(tile.center,c,s), first=recenter(rotate(tile.vertices[0],c,s),to);
      history.push({angle,home,back:negate(to)});
      travel(to, Math.atan2(first.y,first.x)+Math.PI/2, recenter(home,to));
      sync("Moved " + tile.depth + (tile.depth===1 ? " edge." : " edges."));
    }
    function retreat() {
      if (!history.length) return;
      const previous=history.pop();
      travel(previous.back,previous.angle,previous.home); sync("Returned to the previous center.");
    }
    function changeDepth(delta) {
      depth=Math.max(1,Math.min(MAX_DEPTH,depth+delta));
      finishMotion(); hovered=null; direction=-1; canvas.style.cursor="";
      sync(layers[depth].length + " tiles in " + depth + " layers."); paint();
    }
    less.addEventListener("click",()=>changeDepth(-1)); more.addEventListener("click",()=>changeDepth(1));
    back.addEventListener("click",retreat);
    step.addEventListener("click",()=> {
      // Continue toward the right of the viewport on successive button presses.
      const c=Math.cos(angle), s=Math.sin(angle);
      const right=tiles[0].neighbors.reduce((a,b)=>rotate(tiles[a].center,c,s).x >= rotate(tiles[b].center,c,s).x ? a : b);
      move(right);
    });
    canvas.addEventListener("pointermove",e=>{ if (e.pointerType!=="touch") setHover(tileAt(e)); });
    canvas.addEventListener("pointerleave",()=>setHover(null));
    canvas.addEventListener("click",e=>move(tileAt(e)));
    canvas.addEventListener("blur",()=>setHover(null));
    canvas.addEventListener("keydown",e=>{
      if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
        e.preventDefault(); directionFocus(direction < 0 ? 0 : direction+(e.key==="ArrowLeft" ? -1 : 1));
      } else if (e.key==="Enter" || e.key===" ") {
        e.preventDefault(); move(hovered || tiles[0].neighbors[0]);
      } else if (e.key==="Backspace") { e.preventDefault(); retreat(); }
    });
    window.addEventListener("cayley-themechange",()=>{ if (!animation) paint(); });
    const observer=new ResizeObserver(resize); observer.observe(canvas);
    sync(); resize();
    const api={redraw:resize};
    mounted.set(host,api); return api;
  }

  function boot() {
    const hosts=document.querySelectorAll("[data-infinite-graph]");
    if (!("IntersectionObserver" in window)) { hosts.forEach(mount); return; }
    const watch=new IntersectionObserver(entries=>{
      for (const entry of entries) if (entry.isIntersecting) {
        watch.unobserve(entry.target); mount(entry.target);
      }
    }, {rootMargin:"180px"});
    hosts.forEach(host=>watch.observe(host));
  }
  window.CayleyInfiniteGraph={mount};
  if (document.readyState==="loading") document.addEventListener("DOMContentLoaded",boot,{once:true});
  else boot();
})();
