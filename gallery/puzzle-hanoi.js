/* Tower of Hanoi positions store one peg index per disk, largest first. */
window.GalleryHanoi = (() => {
  'use strict';

  const pegLabels = 'ABCDEFGHIJKLMNOPQRST';
  const solveLimit = 4096;
  const root3 = Math.sqrt(3);
  const triangle = [[-1, root3 / 2], [0, -root3 / 2], [1, root3 / 2]];
  const finishes = [
    ['#ffce77', '#cc863c', '#96661c', '#eeb255'],
    ['#a5b7f3', '#667fc2', '#4d63a4', '#899edf'],
    ['#93e4d9', '#36978f', '#286f69', '#56c8c0'],
    ['#dbc1f6', '#9975c6', '#77539d', '#c1a3eb'],
    ['#c4e595', '#72a658', '#47783b', '#9fcb75'],
    ['#f3b1d0', '#c26b9a', '#93275e', '#ed90c2'],
    ['#c49881', '#8b705a', '#775235', '#d2ac8e'],
    ['#afe0f7', '#6aa4c4', '#39708d', '#93cbe9'],
    ['#dfdd79', '#aaa64c', '#716d19', '#d6d35f'],
    ['#b8abe7', '#7a69ad', '#594482', '#b6a0ed'],
    ['#f9ba92', '#c17c57', '#8d4e31', '#efa478'],
    ['#a7dbb1', '#6ca37b', '#406f4c', '#97cda2'],
    ['#e5b8d9', '#b579a6', '#814176', '#d4a0c8'],
    ['#f2e1a0', '#b3a25b', '#776421', '#e2ce79'],
    ['#8acacd', '#4c8f99', '#2e6473', '#80bbc7'],
    ['#f9aeb0', '#cd7274', '#934547', '#e88f91'],
    ['#bfcb8e', '#899c56', '#596d2d', '#aaba73'],
    ['#929ada', '#5865aa', '#414881', '#a6afea'],
    ['#e2c1a9', '#aa8a70', '#70523a', '#d6ad91'],
    ['#ffab86', '#d56649', '#b94c39', '#ed8869']
  ];

  function finish(disk, n) {
    return finishes[disk === n - 1 && n > 1 ? finishes.length - 1 : disk];
  }

  function edgeColor(source, target, dark = false) {
    const disk = source.findIndex((peg, i) => peg !== target[i]);
    return disk < 0 ? undefined : finish(disk, source.length)[dark ? 3 : 2];
  }

  function polygon(k) {
    return Array.from({length: k}, (_, peg) => {
      const angle = -Math.PI / 2 + (peg - 1) * 2 * Math.PI / k;
      return [Math.cos(angle), Math.sin(angle)];
    });
  }

  function solid(k) {
    if (k === 4) {
      return [[-1, 1, 1], [-1, -1, -1], [1, -1, 1], [1, 1, -1]]
        .map(corner => corner.map(axis => axis / root3));
    }
    if (k === 5) return [...polygon(3).map(corner => [...corner, 0]), [0, 0, -1], [0, 0, 1]];
    if (k === 6) return [[-1, 0, 0], [0, -1, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
    const turn = Math.PI * (3 - Math.sqrt(5));
    return Array.from({length: k}, (_, peg) => {
      const y = 2 * (peg + .5) / k - 1;
      const radius = Math.sqrt(1 - y * y);
      return [radius * Math.cos(peg * turn), y, radius * Math.sin(peg * turn)];
    });
  }

  function geometry(n, k) {
    if (k === 3) {
      const span = 2 ** n - 1;
      const axes = polygon(3);
      return {
        layout(state) {
          const orientation = [0, 1, 2];
          let x = 0, y = 0;
          state.forEach((peg, disk) => {
            const weight = 2 ** (n - disk - 1) / span;
            const [cx, cy] = triangle[orientation[peg]];
            x += weight * cx;
            y += weight * cy;
            // Reflect the child triangle across its parent corner's radial axis.
            const a = (peg + 1) % 3, b = (peg + 2) % 3;
            [orientation[a], orientation[b]] = [orientation[b], orientation[a]];
          });
          return [x, y];
        },
        layout3D(state) {
          let x = 0, y = 0, z = 0;
          for (let disk = n - 1; disk >= 0; disk--) {
            // Fold the child triangle by 120 degrees around the same radial axis.
            const [a, b] = axes[state[disk]];
            const along = a * x + b * y;
            [x, y, z] = [
              (a - .5 * x + root3 / 2 * b * z + 1.5 * along * a) / 2,
              (b - .5 * y - root3 / 2 * a * z + 1.5 * along * b) / 2,
              (-.5 * z + root3 / 2 * (a * y - b * x)) / 2
            ];
          }
          return [x, y, z].map(value => value / (1 - .5 ** n));
        }
      };
    }

    // Fit disjoint smaller copies in the corners of the polygon.
    const halfGap = Math.sin(Math.PI / k);
    const ratio = Math.min(.30, .94 * halfGap / (1 + halfGap));
    const weights = Array.from({length: n}, (_, disk) => (1 - ratio) * ratio ** disk / (1 - ratio ** n));
    function nested(corners) {
      return state => {
        const point = corners[0].map(() => 0);
        state.forEach((peg, disk) => {
          corners[peg].forEach((axis, i) => { point[i] += weights[disk] * axis; });
        });
        return point;
      };
    }
    return {layout: nested(polygon(k)), layout3D: nested(solid(k))};
  }

  function towerSplits(n, k) {
    const splits = Array.from({length: k + 1}, () => []);
    const lengths = Array.from({length: k + 1}, () => [0, 1]);
    for (let count = 2; count <= n; count++) lengths[2][count] = Infinity;
    for (let pegs = 3; pegs <= k; pegs++) {
      for (let count = 2; count <= n; count++) {
        let best = Infinity;
        for (let parked = 1; parked < count; parked++) {
          const length = 2 * lengths[pegs][parked] + lengths[pegs - 1][count - parked];
          if (length >= best) continue;
          best = length;
          splits[pegs][count] = parked;
        }
        lengths[pegs][count] = best;
      }
    }
    return splits;
  }

  function build(n, k) {
    if (!Number.isInteger(n) || n < 1 || n > 20 || !Number.isInteger(k) || k < 3 || k > 20) {
      throw new RangeError('Hanoi supports 1–20 disks and 3–20 pegs.');
    }
    const pegs = Array.from({length: k}, (_, peg) => peg);
    const actions = pegs.flatMap(from => pegs.filter(to => to !== from).map(to => ({from, to})));
    const moves = actions.map(({from, to}) => pegLabels[from] + '→' + pegLabels[to]);
    const indices = new Int16Array(k * k).fill(-1);
    actions.forEach(({from, to}, index) => { indices[from * k + to] = index; });
    const reverse = actions.map(({from, to}) => indices[to * k + from]);
    const splits = towerSplits(n, k);
    const goalPeg = k - 1;
    const goal = Array(n).fill(goalPeg);

    function apply(state, moveIndex) {
      const action = actions[moveIndex];
      if (!action) return null;
      const {from, to} = action;
      for (let disk = n - 1; disk >= 0; disk--) {
        if (state[disk] === to) return null;
        if (state[disk] === from) {
          const next = state.slice();
          next[disk] = to;
          return next;
        }
      }
      return null;
    }

    function legal(state) {
      const top = new Int8Array(k).fill(-1);
      state.forEach((peg, disk) => { top[peg] = disk; });
      const moves = [];
      for (const from of pegs) {
        if (top[from] < 0) continue;
        for (const to of pegs) {
          if (top[to] < top[from]) moves.push(indices[from * k + to]);
        }
      }
      return moves;
    }

    function solveTo(state, destination, limit) {
      const position = state.slice();
      const path = [];
      function move(disk, to) {
        if (path.length >= limit) return;
        path.push(indices[position[disk] * k + to]);
        position[disk] = to;
      }
      function transfer(first, end, from, to, available) {
        if (first === end || from === to || path.length >= limit) return;
        if (end === first + 1) {
          move(first, to);
          return;
        }
        // Park a group of small disks and transfer the lower group with one
        // fewer peg. The precomputed split minimizes this recursive schedule.
        const split = end - splits[available.length][end - first];
        const spare = available.find(peg => peg !== from && peg !== to);
        transfer(split, end, from, spare, available);
        transfer(first, split, from, to, available.filter(peg => peg !== spare));
        transfer(split, end, spare, to, available);
      }
      function gather(first, to) {
        if (first === n || path.length >= limit) return;
        const from = position[first];
        const upper = position.slice(first + 1);
        if (upper.every(peg => peg === from)) {
          transfer(first, n, from, to, pegs);
          return;
        }
        if (from === to) {
          gather(first + 1, to);
          return;
        }
        const counts = Array(k).fill(0);
        for (const peg of upper) counts[peg]++;
        // Prefer parking on the spare peg already holding the most small disks.
        const spare = pegs.filter(peg => peg !== from && peg !== to)
          .reduce((a, b) => counts[b] > counts[a] ? b : a);
        gather(first + 1, spare);
        move(first, to);
        transfer(first + 1, n, spare, to, pegs);
      }
      gather(0, destination);
      return path;
    }

    const out = solveTo(goal, 0, 8);
    const start = out.reduce(apply, goal);
    const startMoves = out.map(index => reverse[index]).reverse();
    return {
      n, k, start, goal, startMoves, moves, apply, legal, edgeColor, ...geometry(n, k),
      layoutVisible(states, spatial, referenceStates = states) {
        // A local view only needs the disks that can vary inside it. Omitting
        // a shared prefix removes a huge translation and scale before rounding.
        let prefix = 0;
        const first = referenceStates[0];
        while (prefix < n - 1 && referenceStates.every(state => state[prefix] === first[prefix])) prefix++;
        const visible = geometry(n - prefix, k);
        const place = spatial ? visible.layout3D : visible.layout;
        return states.map(state => place(state.slice(prefix)));
      },
      inverse: index => reverse[index],
      describe(index) {
        const {from, to} = actions[index];
        return `Move the top disk from peg ${pegLabels[from]} to peg ${pegLabels[to]}.`;
      },
      solve(state) {
        if (state.every((peg, i) => peg === start[i])) return startMoves.slice();
        const path = solveTo(state, goalPeg, solveLimit + 1);
        return path.length <= solveLimit ? path : null;
      }
    };
  }

  function draw(ctx, state, w, h, {k = 3} = {}, options = {}) {
    if (!state?.length || w <= 2 || h <= 2) return;
    const {selectedPeg = null, legalTargets = [], labels = Math.min(w, h) >= 85, previous, t = 1} = options;
    // Keep tall boards legible on narrow screens by wrapping the larger sets
    // of pegs into shelves while retaining the alphabetic order.
    const columns = k <= 6 ? k : Math.min(k, Math.max(4, Math.round(Math.sqrt(2.6 * k * w / h))));
    const rows = Math.ceil(k / columns);
    const pitch = Math.min(w * .93 / columns, h * .62 / rows);
    const rowHeight = Math.min(h * .89 / rows, pitch * 2.85);
    const top = (h - rows * rowHeight) / 2;
    const baseline = rowHeight * (labels ? .81 : .94);
    const rodTop = rowHeight * .20;
    const thickness = Math.min(pitch * .17, (baseline - rodTop) * .84 / state.length);
    const platform = Math.min(pitch * .14, rowHeight * .08);
    const rodWidth = Math.max(.55, pitch * .055);
    const fontSize = Math.min(18, pitch * .27, rowHeight * .15);
    const shelves = Array.from({length: rows}, (_, row) => {
      const width = pitch * Math.min(columns, k - row * columns);
      return {x: (w - width) / 2, y: top + row * rowHeight, width};
    });
    const pegs = Array.from({length: k}, (_, peg) => {
      const shelf = shelves[Math.floor(peg / columns)];
      return {x: shelf.x + (peg % columns + .5) * pitch, y: shelf.y};
    });
    const dark = document.documentElement.dataset.theme === 'dark';

    ctx.save();
    function rounded(x, y, width, height, radius, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, Math.min(radius, height / 2, width / 2));
      ctx.fill();
    }
    function piece(disk, x, y) {
      const radius = pitch * (.42 - .22 * disk / Math.max(1, state.length - 1));
      const oval = Math.min(thickness * .38, radius * .18);
      const [face, wall] = finish(disk, state.length);
      rounded(x - radius, y, radius * 2, thickness, oval, wall);
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.ellipse(x, y, radius, oval, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (const {x, y, width} of shelves) {
      rounded(x, y + baseline, width, platform, platform * .28, dark ? '#ac7c50' : '#a17450');
      rounded(x, y + baseline, width, platform * .44, platform * .22, dark ? '#d5ad7d' : '#e9c69b');
    }
    for (let peg = 0; peg < k; peg++) {
      const {x, y} = pegs[peg];
      const highlighted = peg === selectedPeg || legalTargets.includes(peg);
      rounded(x - rodWidth / 2, y + rodTop, rodWidth, baseline - rodTop, rodWidth / 2,
        highlighted ? (dark ? '#c3a4ff' : '#6552b7') : (dark ? '#cfaa7d' : '#b58d64'));
      if (!labels) continue;
      ctx.fillStyle = highlighted ? (dark ? '#dfcaff' : '#4e3899') : (dark ? '#e4d9e9' : '#50485a');
      ctx.font = `650 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pegLabels[peg], x, y + rowHeight * .96);
    }

    let moving = -1;
    if (t < 1 && previous?.length === state.length) {
      const changed = state.flatMap((peg, disk) => peg !== previous[disk] ? [disk] : []);
      if (changed.length === 1) moving = changed[0];
    }
    const stacks = Array(k).fill(0);
    state.forEach((peg, disk) => {
      if (disk === moving) return;
      const {x, y} = pegs[peg];
      piece(disk, x, y + baseline - (++stacks[peg]) * thickness);
    });
    if (moving >= 0) {
      const from = previous[moving], to = state[moving];
      const fly = Math.max(0, Math.min(1, (t - .23) / .54));
      const x = pegs[from].x + (pegs[to].x - pegs[from].x) * fly;
      const parked = peg => pegs[peg].y + baseline - (stacks[peg] + 1) * thickness;
      const high = peg => pegs[peg].y + rowHeight * .055;
      const y = t < .23 ? parked(from) + (high(from) - parked(from)) * t / .23 :
        t > .77 ? high(to) + (parked(to) - high(to)) * (t - .77) / .23 :
          high(from) + (high(to) - high(from)) * fly;
      piece(moving, x, y);
    }
    ctx.restore();
  }

  return {build, draw, edgeColor};
})();
