(() => {
  'use strict';

  // Clockwise from the back-right corner in a top view:
  // UBR + UR, UFR + UF, UFL + UL, UBL + UB.
  const corners = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  const edges = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const pigments = [[219,44,50],[12,157,83],[251,134,29],[40,101,198],[246,244,234]];
  const yaw = 36 * Math.PI / 180, elevation = 29 * Math.PI / 180;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const se = Math.sin(elevation), ce = Math.cos(elevation);
  const lens = 17;

  function projected([x,y,z]) {
    const forward = sy*x + cy*z;
    const k = lens / (lens - (ce*forward + se*y));
    return [(cy*x - sy*z)*k, (se*forward - ce*y)*k];
  }
  const bounds = [];
  for (const x of [-1.5,1.5]) for (const y of [-1.5,1.5]) for (const z of [-1.5,1.5]) {
    bounds.push(projected([x,y,z]));
  }
  const xs = bounds.map(p=>p[0]), ys = bounds.map(p=>p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const shade = (rgb,t) => 'rgb('+rgb.map(v=>Math.round(t<0 ? v*(1+t) : v+(255-v)*t)).join(',')+')';

  // Each macro exchanges its two blocks with every upper sticker still facing U.
  // The latter two algorithms are the first one performed on other sides.
  const base = "R U R' F' R U R' U' R' F R2 U' R' U'";
  const algorithms = Object.freeze([base, ...[{R: 'F', F: 'L'}, {R: 'L', F: 'B'}]
    .map(table => base.replace(/[RF]/g, face => table[face]))]);

  // Along each side, clockwise: its own corner, its own edge, next block's corner.
  // That last corner displays the sticker from the side preceding its home side.
  function sideSticker(word, side, column, row) {
    if (row !== 0) return side;
    if (column < 2) return Number(word[side]) - 1;
    const nextHome = Number(word[(side + 1) % 4]) - 1;
    return (nextHome + 3) % 4;
  }

  function mount(canvas, {onSwap} = {}) {
    const ctx = canvas.getContext('2d');
    let word = '1234', width, height, scale, originX, originY, disposed = false;
    let selectedSlot = -1, hoverSlot = -1, changedSlots = [];
    const originalCursor = canvas.style.cursor;

    function project(p) {
      const [x,y]=projected(p);
      return [originX + scale*x, originY + scale*y];
    }

    function draw() {
      if (!width || !height || disposed) return;
      const span = v => scale * v;
      ctx.clearRect(0, 0, width, height);

      function surface(vertices, fill, radius=0) {
        const points = vertices.map(project);
        ctx.beginPath();
        if (radius) {
          for (let i=0; i<4; i++) {
            const v=points[i], prev=points[(i+3)%4], next=points[(i+1)%4];
            const offset = other => {
              const d=Math.hypot(other[0]-v[0], other[1]-v[1]);
              const ratio=Math.min(.24, radius / d);
              return v.map((coord,j) => coord + (other[j]-coord)*ratio);
            };
            const enter=offset(prev), leave=offset(next);
            if (i) ctx.lineTo(...enter); else ctx.moveTo(...enter);
            ctx.quadraticCurveTo(...v, ...leave);
          }
        } else {
          points.forEach((p,i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
        }
        ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      }

      function point(face,column,row) {
        if (face===0) return [1.5,1.5-row,column-1.5];    // Right
        if (face===1) return [1.5-column,1.5-row,1.5];    // Front
        return [column-1.5,1.5,row-1.5];                 // Up
      }
      function tile(face,c0,r0,c1,r1) {
        return [point(face,c0,r0),point(face,c1,r0),point(face,c1,r1),point(face,c0,r1)];
      }
      // A short soft contact shadow keeps the silhouette readable over the page.
      const groundY=originY+scale*maxY;
      ctx.save();
      ctx.translate(width*.51,groundY+span(.015));
      ctx.scale(span(1.72),span(.17));
      const shadow=ctx.createRadialGradient(0,0,0,0,0,1);
      shadow.addColorStop(0,'rgba(38,32,52,.21)');
      shadow.addColorStop(1,'rgba(38,32,52,0)');
      ctx.fillStyle=shadow; ctx.fillRect(-1,-1,2,2);
      ctx.restore();

      for (let face=0;face<3;face++) {
        const shape=tile(face,0,0,3,3), pts=shape.map(project);
        const left=Math.min(...pts.map(p=>p[0])), right=Math.max(...pts.map(p=>p[0]));
        const upper=Math.min(...pts.map(p=>p[1])), lower=Math.max(...pts.map(p=>p[1]));
        const gradient=() => ctx.createLinearGradient(left,upper,right,lower);
        const frame=gradient();
        frame.addColorStop(0,face===0?'#3d3e47':'#4f5058');
        frame.addColorStop(1,face===2?'#30303a':'#191a21');
        surface(shape,frame,span(.09));
        const finishes=pigments.map(rgb=>{
          const tone=gradient();
          const lighting = face===0 ? [.045,-.15] : face===1 ? [.12,-.07] : [.14,-.07];
          tone.addColorStop(0,shade(rgb,lighting[0]));
          tone.addColorStop(1,shade(rgb,lighting[1]));
          return tone;
        });
        for (let row=0;row<3;row++) for (let col=0;col<3;col++) {
          // Rounded black shells and slightly raised stickers reveal separate cubies.
          const a=project(point(face,col,row)), b=project(point(face,col+1,row+1));
          const shell=ctx.createLinearGradient(...a,...b);
          shell.addColorStop(0,face===2?'#61626b':'#43434c');
          shell.addColorStop(.3,face===2?'#373741':'#282830');
          shell.addColorStop(1,'#19191f');
          surface(tile(face,col+.015,row+.015,col+.985,row+.985),shell,span(.115));
          const idx=face===2 ? 4 : sideSticker(word,face,col,row);
          surface(tile(face,col+.071,row+.071,col+.929,row+.929),finishes[idx],span(.098));
          const bevel=ctx.createLinearGradient(...a,...b);
          bevel.addColorStop(0,'rgba(255,255,255,.53)');
          bevel.addColorStop(.62,'rgba(255,255,255,.03)');
          bevel.addColorStop(1,'rgba(0,0,0,.22)');
          ctx.strokeStyle=bevel; ctx.lineWidth=Math.max(.45,span(.019)); ctx.stroke();
        }
      }
      for (let slot=0;slot<4;slot++) {
        const selected=slot===selectedSlot, hovered=slot===hoverSlot;
        if (!selected && !hovered && !changedSlots.includes(slot)) continue;
        for (const [x,z] of [corners[slot],edges[slot]]) {
          surface(tile(2,x+1.12,z+1.12,x+1.88,z+1.88),
            selected ? 'rgba(255,184,90,.38)' : null,span(.065));
          ctx.strokeStyle=selected ? '#964725' : hovered ? '#786345' : '#c17c45';
          ctx.lineWidth=Math.max(selected ? 1.8 : 1,span(selected ? .066 : .04));
          ctx.stroke();
        }
      }
    }

    function resize() {
      const bounds=canvas.getBoundingClientRect();
      width=bounds.width; height=bounds.height;
      const dpr=Math.min(window.devicePixelRatio || 1,2.5);
      canvas.width=Math.round(width*dpr); canvas.height=Math.round(height*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      scale=Math.min((width-8)/(maxX-minX+.18),(height-8)/(maxY-minY+.24));
      originX=(width-scale*(minX+maxX))/2;
      originY=(height-scale*(minY+maxY+.13))/2;
      if (scale>0) draw();
    }

    function setState(value, {from} = {}) {
      const next=Array.isArray(value) ? value.join('') : String(value);
      if (next.length!==4 || [...next].sort().join('')!=='1234') {
        throw new RangeError('Expected a permutation of 1234');
      }
      if (word !== next) selectedSlot = -1;
      const before=Array.isArray(from) ? from.join('') : from;
      changedSlots=[];
      if (typeof before==='string' && before.length===4) {
        const delta=[0,1,2,3].filter(i=>before[i]!==next[i]);
        if (delta.length===2 && delta[1]===delta[0]+1 &&
          before[delta[0]]===next[delta[1]] && before[delta[1]]===next[delta[0]]) changedSlots=delta;
      }
      word=next;
      canvas.setAttribute('aria-label', 'Cube. Clockwise from the back-right corner, the upper corner and edge pairs are '+[...word].join(', ')+'.');
      draw();
    }

    function hitSlot(event) {
      if (!scale || scale <= 0) return -1;
      const box=canvas.getBoundingClientRect();
      // Intersect the camera ray with the upper face (physical y = 1.5).
      const u=((event.clientX-box.left)*width/box.width-originX)/scale;
      const v=((event.clientY-box.top)*height/box.height-originY)/scale;
      const den=se+v*ce/lens;
      if (Math.abs(den)<1e-7) return -1;
      const depth=(1.5+v*ce)/den, k=1-depth/lens;
      const forward=v*se*k+depth*ce;
      const x=cy*u*k+sy*forward, z=-sy*u*k+cy*forward;
      if (Math.abs(x)>=1.5 || Math.abs(z)>=1.5) return -1;
      const col=Math.round(x), row=Math.round(z);
      return corners.findIndex(([cx,cy],i) =>
        (cx===col && cy===row) || (edges[i][0]===col && edges[i][1]===row));
    }
    function pick(event) {
      const slot=hitSlot(event);
      if (slot===-1) return;
      changedSlots=[];
      const previous=selectedSlot;
      const swap=previous!==-1 && Math.abs(slot-previous)===1;
      selectedSlot=swap || slot===previous ? -1 : slot;
      draw();
      if (swap) onSwap(Math.min(slot,previous));
    }
    function hover(event) {
      const slot=event.pointerType==='touch' ? -1 : hitSlot(event);
      canvas.style.cursor=slot===-1 ? originalCursor : 'pointer';
      if (hoverSlot!==slot) { hoverSlot=slot; draw(); }
    }
    function leave() {
      canvas.style.cursor=originalCursor;
      if (hoverSlot!==-1) { hoverSlot=-1; draw(); }
    }
    if (typeof onSwap==='function') {
      canvas.addEventListener('click',pick);
      canvas.addEventListener('pointermove',hover);
      canvas.addEventListener('pointerleave',leave);
    }
    const observer=new ResizeObserver(resize);
    observer.observe(canvas);
    setState(word);
    resize();
    return {setState, destroy() {
      disposed=true;
      observer.disconnect();
      canvas.removeEventListener('click',pick);
      canvas.removeEventListener('pointermove',hover);
      canvas.removeEventListener('pointerleave',leave);
      leave();
    }};
  }

  window.UnifiedCube={mount,algorithms};
})();
