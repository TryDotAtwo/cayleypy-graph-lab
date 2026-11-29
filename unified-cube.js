(() => {
  'use strict';

  // Clockwise from the back-right corner in a top view:
  // UBR + UR, UFR + UF, UFL + UL, UBL + UB.
  const corners = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  const edges = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const sideColors = ['#e96651', '#71ac91', '#f1a456', '#7894ce'];
  const top = '#fff1ca', ink = '#302f38';
  const horizontal = Math.sqrt(3) / 2;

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
    let word = '1234', width, height, scale, disposed = false;
    let selectedSlot = -1;
    const originalCursor = canvas.style.cursor;

    function project([x,y,z]) {
      return [width/2 + scale*horizontal*(x-z), height/2 + scale*((x+z)/2-y)];
    }

    function draw() {
      if (!width || !height || disposed) return;
      const span = v => scale * v;
      ctx.clearRect(0, 0, width, height);

      function surface(vertices, fill, radius=0) {
        const points = vertices.map(project);
        ctx.fillStyle = fill;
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
        ctx.fill();
      }

      function point(face,column,row) {
        if (face===0) return [1.5,1.5-row,column-1.5];    // Right
        if (face===1) return [1.5-column,1.5-row,1.5];    // Front
        return [column-1.5,1.5,row-1.5];                 // Up
      }
      function tile(face,c0,r0,c1,r1) {
        return [point(face,c0,r0),point(face,c1,r0),point(face,c1,r1),point(face,c0,r1)];
      }
      for (let face=0;face<3;face++) {
        surface(tile(face,0,0,3,3),ink);
        for (let row=0;row<3;row++) for (let col=0;col<3;col++) {
          const color=face===2 ? top : sideColors[sideSticker(word,face,col,row)];
          surface(tile(face,col+.035,row+.035,col+.965,row+.965),color,span(.065));
        }
      }
      if (selectedSlot>=0) {
        for (const [x,z] of [corners[selectedSlot],edges[selectedSlot]]) {
          surface(tile(2,x+1.12,z+1.12,x+1.88,z+1.88),'#ffcf79',span(.055));
          ctx.strokeStyle='#854025';
          ctx.lineWidth=Math.max(1.5,span(.055));
          ctx.stroke();
        }
      }
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.font=`650 ${Math.max(8,Math.min(15,span(.33)))}px system-ui,sans-serif`;
      ctx.fillStyle='#51483e';
      corners.forEach(([x,z],slot)=>ctx.fillText(word[slot],...project([x,1.5,z])));
    }

    function resize() {
      const bounds=canvas.getBoundingClientRect();
      width=bounds.width; height=bounds.height;
      const dpr=Math.min(window.devicePixelRatio || 1,2.5);
      canvas.width=Math.round(width*dpr); canvas.height=Math.round(height*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      scale=Math.min((width-8)/(6*horizontal),(height-8)/6);
      if (scale>0) draw();
    }

    function setState(value) {
      const next=Array.isArray(value) ? value.join('') : String(value);
      if (next.length!==4 || [...next].sort().join('')!=='1234') {
        throw new RangeError('Expected a permutation of 1234');
      }
      if (word !== next) selectedSlot = -1;
      word=next;
      canvas.setAttribute('aria-label', 'Cube. Clockwise from the back-right corner, the upper corner and edge pairs are '+[...word].join(', ')+'.');
      draw();
    }

    function hitSlot(event) {
      if (!scale || scale <= 0) return -1;
      const box=canvas.getBoundingClientRect();
      // Invert the orthographic projection on the upper face (physical y=1.5).
      const difference=((event.clientX-box.left)*width/box.width-width/2)/(scale*horizontal);
      const sum=2*(((event.clientY-box.top)*height/box.height-height/2)/scale+1.5);
      const x=(sum+difference)/2, z=(sum-difference)/2;
      if (Math.abs(x)>=1.5 || Math.abs(z)>=1.5) return -1;
      const col=Math.round(x), row=Math.round(z);
      return corners.findIndex(([cx,cy],i) =>
        (cx===col && cy===row) || (edges[i][0]===col && edges[i][1]===row));
    }
    function pick(event) {
      const slot=hitSlot(event);
      if (slot===-1) return;
      const previous=selectedSlot;
      const swap=previous!==-1 && Math.abs(slot-previous)===1;
      selectedSlot=swap || slot===previous ? -1 : slot;
      draw();
      if (swap) onSwap(Math.min(slot,previous));
    }
    function hover(event) {
      canvas.style.cursor=hitSlot(event)===-1 ? originalCursor : 'pointer';
    }
    function leave() { canvas.style.cursor=originalCursor; }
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
