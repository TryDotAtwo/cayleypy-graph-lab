(() => {
  "use strict";

  // The six axial and eight diagonal supporting planes of the S4
  // permutohedron give its square and hexagonal faces.
  function mount(canvas, geometry, neighbors, repaint) {
    const words = [...geometry.keys()];
    const normals = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) normals.push([x,y,z]);
    const faces = normals.map(([nx,ny,nz]) => {
      const limit = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) === 3 ? 3 : 2;
      const members = words.filter(key => {
        const {x, y, z} = geometry.get(key);
        return nx*x + ny*y + nz*z === limit;
      });
      const loop = [members[0]];
      while (loop.length < members.length) {
        loop.push(neighbors(loop.at(-1)).find(key => members.includes(key) && !loop.includes(key)));
      }
      return {loop, normal: {x:nx, y:ny, z:nz}};
    });

    const frontEdges = new Set(), frontNodes = new Set(), positions = new Map();
    const edgeId = (a, b) => a < b ? a + b : b + a;
    const homeYaw = 0.74, homePitch = -0.44;
    let yaw = homeYaw, pitch = homePitch, drag = null, ignoredClick = false;
    const listeners = [];
    function listen(event, fn) {
      canvas.addEventListener(event, fn);
      listeners.push(() => canvas.removeEventListener(event, fn));
    }
    listen("pointerdown", e => {
      if (drag || !e.isPrimary || e.button !== 0) return;
      ignoredClick = false;
      drag = {id:e.pointerId, x:e.clientX, y:e.clientY, moved:false};
      canvas.setPointerCapture(e.pointerId);
    });
    listen("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx,dy) < 4) return;
      drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
      yaw += dx*0.009; pitch += dy*0.009;
      canvas.style.cursor = "grabbing";
      repaint();
    });
    function release(e) {
      if (drag?.id !== e.pointerId) return;
      ignoredClick = drag.moved;
      drag = null; canvas.style.cursor = "grab";
    }
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) listen(event, release);
    listen("keydown", e => {
      switch (e.key) {
        case "ArrowLeft": yaw -= Math.PI/12; break;
        case "ArrowRight": yaw += Math.PI/12; break;
        case "ArrowUp": pitch -= Math.PI/12; break;
        case "ArrowDown": pitch += Math.PI/12; break;
        case "Home": yaw = homeYaw; pitch = homePitch; break;
        default: return;
      }
      e.preventDefault();
      repaint();
    });

    return {
      project(ctx, cx, cy, radius, colors) {
        const sy = Math.sin(yaw), cyaw = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
        const scale = radius / Math.sqrt(5);
        function rotate({x,y,z}) {
          const u = cyaw*x + sy*z, w = -sy*x + cyaw*z;
          return {x:u, y:cp*y - sp*w, z:sp*y + cp*w};
        }
        for (const [key, g] of geometry) {
          const p = rotate(g);
          positions.set(key, {x:cx + scale*p.x, y:cy - scale*p.y, z:p.z});
        }
        frontEdges.clear(); frontNodes.clear();
        for (const {normal, loop} of faces) {
          const n = rotate(normal);
          if (n.z <= 0) continue;
          const light = (n.y*0.72 - n.x*0.42 + n.z*0.3)/Math.hypot(n.x,n.y,n.z);
          ctx.fillStyle = light > 0.55 ? colors.bright : light < 0 ? colors.shade : colors.mid;
          ctx.beginPath();
          loop.forEach((key, i) => {
            const p = positions.get(key);
            if (i) ctx.lineTo(p.x,p.y); else ctx.moveTo(p.x,p.y);
            frontNodes.add(key);
            frontEdges.add(edgeId(key,loop[(i+1) % loop.length]));
          });
          ctx.closePath();
          ctx.fill();
        }
        return positions;
      },
      frontEdge(a,b) { return frontEdges.has(edgeId(a,b)); },
      frontNode(key) { return frontNodes.has(key); },
      isDragging() { return Boolean(drag); },
      consumeDragClick() {
        const result = ignoredClick;
        ignoredClick = false;
        return result;
      },
      destroy() { listeners.forEach(remove => remove()); }
    };
  }

  window.CayleyPermutohedron = {mount};
})();
