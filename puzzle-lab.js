(() => {
  'use strict';

  // Coordinates are right, up, front. Clockwise is seen from outside the turned face.
  const directions = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0],
    [0, -1, 0], [0, 0, 1], [0, 0, -1]
  ];
  const colors = ['#eb5a44', '#f39c49', '#fff4d3', '#f4cd52', '#4eaa83', '#647ec2'];
  const axes = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };
  const firstScramble = ["R", "U'", "F", "R'", "U", "F'"];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const unit = v => v.map(c => c / Math.hypot(...v));
  const eye = unit([0.97, 0.85, 1.13]);
  const right = unit([eye[2], 0, -eye[0]]);
  const up = cross(eye, right);

  function solved() {
    const pieces = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const pos = [x, y, z];
      if (!pos.some(Boolean)) continue;
      pieces.push({ pos, stickers: directions.flatMap((normal, color) =>
        dot(pos, normal) === 1 ? [{normal, color}] : []) });
    }
    return pieces;
  }

  function rotate(v, axis, angle) {
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    const sin = Math.sin(angle), cos = Math.cos(angle), result = v.slice();
    result[a] = cos * v[a] - sin * v[b];
    result[b] = sin * v[a] + cos * v[b];
    return result;
  }

  function turnInfo(move) {
    const [axis, side] = axes[move[0]];
    return {axis, side, angle: side * (move.endsWith("'") ? 1 : -1) * Math.PI / 2};
  }

  function applyMove(pieces, move) {
    const {axis, side, angle} = turnInfo(move);
    // Round completed turns back to the exact integer cube lattice.
    const turn = v => rotate(v, axis, angle).map(x => Math.round(x) || 0);
    return pieces.map(piece => piece.pos[axis] === side ? {
      pos: turn(piece.pos),
      stickers: piece.stickers.map(({normal, color}) => ({normal: turn(normal), color}))
    } : piece);
  }

  function newScramble(previous) {
    // Using the three visible faces gives every indicated turn an unobstructed view.
    const turns = [];
    for (let i = 0; i < 6; i++) {
      const available = ['F', 'R', 'U'].filter(face => face !== turns.at(-1)?.[0]);
      const face = available[Math.floor(Math.random() * available.length)];
      turns.push(face + (Math.random() < 0.5 ? "'" : ''));
    }
    if (turns.join(' ') === previous.join(' ')) turns[0] = inverse(turns[0]);
    return turns;
  }

  function inverse(move) {
    return move.length === 1 ? move + "'" : move[0];
  }

  function mount(canvas, {onChange = () => {}} = {}) {
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scramble = firstScramble.slice(), solution, pieces, used;
    let animation = null, raf = 0, destroyed = false;
    let width = 0, height = 0, scale = 0;

    function point(v) {
      return [width * 0.5 + dot(v, right) * scale, height * 0.51 - dot(v, up) * scale];
    }

    function polygon(points, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    }

    function sticker(points, color) {
      const center = points.reduce(([x, y], p) => [x+p[0]/4, y+p[1]/4], [0,0]);
      const corners = points.map(p => p.map((v, j) => center[j] + .922 * (v-center[j])));
      const towards = (p, q, t) => [p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t];
      ctx.fillStyle = color;
      ctx.beginPath();
      corners.forEach((p, i) => {
        const enter = towards(p, corners[(i+3)%4], .12);
        const leave = towards(p, corners[(i+1)%4], .12);
        if (i === 0) ctx.moveTo(...enter); else ctx.lineTo(...enter);
        ctx.quadraticCurveTo(...p, ...leave);
      });
      ctx.closePath();
      ctx.fill();
    }

    function drawPieces(snapshot, turn, fraction) {
      const faces = [];
      for (const piece of snapshot) {
        const moving = turn && piece.pos[turn.axis] === turn.side;
        const transform = moving ? v => rotate(v, turn.axis, fraction * turn.angle) : v => v;
        for (const n of directions) {
          const normal = transform(n);
          if (dot(normal, eye) < .0001) continue;
          const axis = n.findIndex(x => x !== 0);
          const a = (axis + 1) % 3, b = (axis + 2) % 3;
          const center = piece.pos.map((c, j) => c + .492 * n[j]);
          const geometry = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sa,sb]) => {
            const corner = center.slice();
            corner[a] += .492 * sa;
            corner[b] += .492 * sb;
            return point(transform(corner));
          });
          const facelet = piece.stickers.find(s => dot(n, s.normal) === 1);
          faces.push({depth: dot(transform(center), eye), geometry, color: facelet && colors[facelet.color]});
        }
      }
      faces.sort((a,b) => a.depth - b.depth);
      for (const face of faces) {
        polygon(face.geometry, '#272535');
        if (face.color) sticker(face.geometry, face.color);
      }
    }

    function guide(move) {
      // The arrow follows a circle in the actual turning plane and points in the move's direction.
      const face = move[0];
      const {axis, side} = turnInfo(move);
      const vectors = {
        F: [[1,0,0],[0,1,0], Math.PI],
        R: [[0,0,-1],[0,1,0], 0],
        U: [[1,0,0],[0,0,-1], Math.PI / 2]
      };
      const [u,v,mid] = vectors[face];
      const sign = move.endsWith("'") ? 1 : -1;
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const theta = mid + sign * (i / 28 - .5) * 1.06;
        const p = u.map((n,j) => 2.05*(n*Math.cos(theta)+v[j]*Math.sin(theta)));
        p[axis] = 1.54*side;
        pts.push(point(p));
      }
      ctx.strokeStyle = '#725244';
      ctx.lineWidth = Math.max(1.5, scale * .038);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.stroke();
      const tip = pts.at(-1), prev = pts.at(-4);
      const t = unit([tip[0]-prev[0], tip[1]-prev[1], 0]);
      const head = Math.max(6,scale*.17);
      polygon([tip, [tip[0]-head*t[0]-head*.46*t[1], tip[1]-head*t[1]+head*.46*t[0]],
        [tip[0]-head*t[0]+head*.46*t[1], tip[1]-head*t[1]-head*.46*t[0]]], '#725244');
    }

    function draw(now = performance.now()) {
      if (!width || !height || destroyed) return;
      ctx.clearRect(0,0,width,height);
      ctx.fillStyle = 'rgba(114,76,65,0.10)';
      ctx.beginPath();
      ctx.ellipse(width*.5, height*.51+scale*2.0, scale*1.8, scale*.21, 0, 0, Math.PI*2);
      ctx.fill();
      if (animation) {
        const t = Math.min(1, (now-animation.start)/330);
        if (t < 1 && !reduced.matches) {
          drawPieces(animation.before, animation.turn, t*t*(3-2*t));
          if (!raf) raf = requestAnimationFrame(stamp => { raf=0; draw(stamp); });
          return;
        }
        animation = null;
      }
      drawPieces(pieces, null, 0);
      if (used < solution.length) guide(solution[used]);
    }

    function resize() {
      const box = canvas.getBoundingClientRect();
      width = box.width; height = box.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      scale = Math.min(width/5.9,height/5.9);
      draw();
    }

    function notify() {
      const distance = solution.length - used;
      const state = distance ? `${used} / ${solution.length}` : 'Solved';
      const nextMove = solution[used] || '';
      onChange({distance, state, nextMove});
    }

    function reset() {
      animation = null;
      pieces = scramble.reduce(applyMove, solved());
      solution = scramble.slice().reverse().map(inverse);
      used = 0;
      draw();
      notify();
    }

    function step() {
      if (destroyed || used >= solution.length) return;
      const move = solution[used++];
      animation = reduced.matches ? null :
        {before: pieces, turn: turnInfo(move), start: performance.now()};
      pieces = applyMove(pieces, move);
      draw();
      notify();
    }

    function onKey(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) step();
      }
    }
    if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
    canvas.addEventListener('keydown', onKey);
    reset();
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return {
      step, reset,
      shuffle() { scramble = newScramble(scramble); reset(); },
      destroy() {
        destroyed = true;
        observer.disconnect();
        canvas.removeEventListener('keydown', onKey);
        cancelAnimationFrame(raf);
      }
    };
  }
  window.PuzzleLab = {mount};
})();
