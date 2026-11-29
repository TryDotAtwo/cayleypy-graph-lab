(() => {
  'use strict';

  const canvas = document.getElementById('slide-graph');
  const board = document.getElementById('slide-board');
  const sizePicker = document.getElementById('slide-size');
  const picker = document.getElementById('slide-state');
  const status = document.getElementById('slide-status');
  const step = document.getElementById('slide-step');
  const reset = document.getElementById('slide-reset');
  if (!canvas || !board || !sizePicker || !picker || !status || !step || !reset) return;

  const panel = canvas.closest('[role=tabpanel]');
  const caption = document.getElementById('slide-graph-caption');
  const graphNote = panel.querySelector('.views-flat .views-note');
  const tileSymbols = '123456789ABCDEF';
  const colors = [
    '#edbf74', '#97aadd', '#efa086', '#a7c68e', '#beaddc', '#81c5cc',
    '#e9a8bd', '#cad38a', '#dfac85', '#a5c4f0', '#d0a0d2', '#80c6ad',
    '#ecd48b', '#a2b1bd', '#d7aab2'
  ];
  const tileNumber = tile => tileSymbols.indexOf(tile) + 1;
  const graphPalettes = {
    light: {
      edge: '#a59aaa', possible: '#8271a8', route: '#b95437', selected: '#ab432d',
      hover: '#5a4a7b', frame: '#64575e', empty: '#e9e1df'
    },
    dark: {
      edge: '#8b809a', possible: '#ad99da', route: '#ff936e', selected: '#ff936e',
      hover: '#cebcff', frame: '#817589', empty: '#3a323d'
    }
  };
  const arrows = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  const blankSteps = {L: [1, 0], R: [-1, 0], U: [0, 1], D: [0, -1]};
  const scrambles = {3: 'LURULDLDRUUL', 4: 'LURULULDLDRD'};

  // One edge slides a neighboring tile horizontally or vertically into the empty square.
  function slides(state, size) {
    const blank = state.indexOf('_');
    const moves = [];
    for (let i = 0; i < state.length; i++) {
      const dx = blank % size - i % size;
      const dy = Math.floor(blank / size) - Math.floor(i / size);
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      const next = [...state];
      [next[i], next[blank]] = [next[blank], next[i]];
      moves.push({tile: state[i], dx, dy, word: next.join('')});
    }
    return moves.sort((a, b) => tileNumber(a.tile) - tileNumber(b.tile));
  }

  const smallGoal = '123_';
  const adjacent = new Map();
  const distance = new Map([[smallGoal, 0]]);
  const queue = [smallGoal];
  for (const state of queue) {
    const moves = slides(state, 2);
    adjacent.set(state, moves);
    for (const move of moves) {
      if (distance.has(move.word)) continue;
      distance.set(move.word, distance.get(state) + 1);
      queue.push(move.word);
    }
  }

  // Both moves are reversible. Following the unused edge visits the entire cycle.
  const cycle = [smallGoal];
  for (let last = null, here = smallGoal; ;) {
    const next = adjacent.get(here).find(move => move.word !== last).word;
    if (next === smallGoal) break;
    cycle.push(next);
    last = here;
    here = next;
  }
  const smallInitial = distance.has(picker.value) ? picker.value : '312_';

  const tray = document.createElement('div');
  const track = document.createElement('div');
  tray.className = 'sl-tray';
  track.className = 'sl-track';
  tray.append(track);
  board.replaceChildren(tray);
  board.tabIndex = 0;
  board.setAttribute('role', 'group');
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  const ctx = canvas.getContext('2d');

  let size, goal, initial, word, preview, arrival, buttons;
  let route = [], presets = new Map(), currentOption;
  let width = 0, height = 0, radius = 0, card = 0;
  let nodes = new Map();

  function movesFrom(state = word) {
    return size === 2 ? adjacent.get(state) : slides(state, size);
  }

  const walk = window.PuzzleWalk.mount(document.getElementById('slide-walk'), () => {
    solve.stop();
    if (preview) return;
    const moves = movesFrom();
    commit(moves[Math.floor(Math.random() * moves.length)].word);
  });
  const solve = window.PuzzleSolve.mount(document.getElementById('slide-goal'), {
    beforeStart: walk.stop,
    advance() {
      const next = nextTowardGoal();
      if (!next) return false;
      commit(next);
      return word !== goal;
    }
  });

  function scrambleRoute() {
    const states = [goal];
    for (const direction of scrambles[size]) {
      const [dx, dy] = blankSteps[direction];
      const move = movesFrom(states.at(-1)).find(candidate => candidate.dx === dx && candidate.dy === dy);
      states.push(move.word);
    }
    return states;
  }

  function notation(state) {
    const rows = [];
    for (let i = 0; i < state.length; i += size) {
      const row = [...state.slice(i, i + size)].map(tile => tile === '_' ? '□' : tileNumber(tile));
      rows.push(row.join(size === 2 ? '' : ' '));
    }
    return rows.join(' / ');
  }

  function changeSize(nextSize) {
    stopPlayback();
    size = nextSize;
    goal = tileSymbols.slice(0, size * size - 1) + '_';
    panel.dataset.boardSize = String(size);
    board.style.setProperty('--cell-step', 100 / size + '%');
    board.setAttribute('aria-label', size + ' by ' + size + ' sliding puzzle. Press an arrow key to slide a tile in that direction.');
    sizePicker.value = String(size);
    preview = null;
    arrival = null;

    buttons = [...goal.slice(0, -1)].map(tile => {
      const button = document.createElement('button');
      const number = tileNumber(tile);
      button.type = 'button';
      button.className = 'sl-tile';
      button.dataset.tile = tile;
      button.textContent = number;
      button.style.setProperty('--face', colors[number - 1]);
      return button;
    });
    track.replaceChildren(...buttons);

    const isCycle = size === 2;
    caption.textContent = isCycle ? '12 positions in a cycle' : 'Current position and legal moves';
    graphNote.textContent = isCycle ? 'Each position has just two neighbors.' : 'Preview or select a position one move away.';
    canvas.textContent = isCycle ? 'A cycle of twelve positions linked by slides into the empty square.' :
      'The selected position and every position one slide away.';
    presets = new Map();
    if (isCycle) {
      initial = smallInitial;
      picker.replaceChildren(...cycle.map(state => new Option(notation(state), state)));
      currentOption = null;
    } else {
      const fullRoute = scrambleRoute();
      initial = fullRoute[6];
      const longer = fullRoute.at(-1);
      presets.set(goal, [goal]);
      presets.set(initial, fullRoute.slice(0, 7));
      presets.set(longer, fullRoute);
      currentOption = new Option('Current position', '');
      currentOption.disabled = true;
      picker.replaceChildren(new Option('Solved', goal), new Option('Six-move scramble', initial),
        new Option('Twelve-move scramble', longer), currentOption);
    }
    word = initial;
    commit(initial, true);
    resize();
  }

  function drawBoard(animate = false) {
    const state = preview || word;
    const legalTiles = preview ? [] : movesFrom().map(move => move.tile);
    board.dataset.state = state;
    board.dataset.selectedState = word;
    board.dataset.motion = String(animate && !preview);
    if (preview) board.dataset.preview = preview;
    else delete board.dataset.preview;
    for (const button of buttons) {
      const tile = button.dataset.tile;
      const index = state.indexOf(tile);
      const row = Math.floor(index / size);
      const col = index % size;
      const legal = legalTiles.includes(tile);
      button.style.setProperty('--col', col);
      button.style.setProperty('--row', row);
      button.setAttribute('aria-disabled', String(!legal));
      button.tabIndex = legal ? 0 : -1;
      button.setAttribute('aria-label', 'Tile ' + tileNumber(tile) + ' in row ' + (row + 1) + ', column ' + (col + 1)
        + (legal ? '. Slide into the empty square.' : '.'));
    }
    let description = 'Solved';
    if (state !== goal) {
      if (size === 2) {
        const remaining = distance.get(state);
        description = remaining + (remaining === 1 ? ' move' : ' moves') + ' to solved';
      } else {
        const index = route.indexOf(state);
        const remaining = index === -1 ? route.length : index;
        description = remaining + (remaining === 1 ? ' move' : ' moves') + ' on recorded route';
      }
    }
    status.textContent = (preview ? 'Preview · ' : '') + description;
  }

  function line(a, b, color, thickness) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function outlineBox(x, y, length, color, thickness) {
    ctx.beginPath();
    ctx.roundRect(x - length / 2, y - length / 2, length, length, Math.max(2, length * .19));
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.stroke();
  }

  function drawArrival(here, from, palette, weight) {
    line(from, here, palette.route, weight * 1.75);
    const dx = here.x - from.x;
    const dy = here.y - from.y;
    const len = Math.hypot(dx, dy);
    const px = (from.x + here.x) / 2;
    const py = (from.y + here.y) / 2;
    const k = Math.min(4.2, len * .14);
    ctx.fillStyle = palette.route;
    ctx.beginPath();
    ctx.moveTo(px + k * dx / len, py + k * dy / len);
    ctx.lineTo(px - k * dx / len - k * .8 * dy / len, py - k * dy / len + k * .8 * dx / len);
    ctx.lineTo(px - k * dx / len + k * .8 * dy / len, py - k * dy / len - k * .8 * dx / len);
    ctx.closePath();
    ctx.fill();
  }

  function drawPosition(state, x, y, palette) {
    const gap = size === 2 ? Math.max(.65, card * .05) : Math.max(.75, card * .024);
    const cell = (card - (size + 1) * gap) / size;
    const half = card / 2;
    ctx.fillStyle = palette.frame;
    ctx.beginPath();
    ctx.roundRect(x - half, y - half, card, card, Math.max(1.6, card * .10));
    ctx.fill();
    for (const [index, tile] of [...state].entries()) {
      const number = tileNumber(tile);
      const sx = x - half + gap + (index % size) * (gap + cell);
      const sy = y - half + gap + Math.floor(index / size) * (gap + cell);
      ctx.fillStyle = colors[number - 1] || palette.empty;
      ctx.beginPath();
      ctx.roundRect(sx, sy, cell, cell, Math.max(.55, cell * .17));
      ctx.fill();
      if (size > 2 && number) {
        ctx.fillStyle = '#2b2930';
        ctx.font = '650 ' + cell * .72 + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(number, sx + cell / 2, sy + cell / 2, cell * .92);
      }
    }
    if (state === word || state === preview) {
      const selected = state === word;
      outlineBox(x, y, card + 3.2, selected ? palette.selected : palette.hover, selected ? 2 : 1.5);
    }
  }

  function drawGraph() {
    if (!width || !height || !nodes.size) return;
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = ctx.lineJoin = 'round';
    const palette = graphPalettes[document.documentElement.dataset.theme] || graphPalettes.light;
    const weight = Math.max(1.25, Math.min(2.3, radius * .024));
    if (size === 2) {
      for (let i = 0; i < cycle.length; i++) {
        line(nodes.get(cycle[i]), nodes.get(cycle[(i + 1) % cycle.length]), palette.edge, weight);
      }
    }
    const here = nodes.get(word);
    for (const move of movesFrom()) line(here, nodes.get(move.word), palette.possible, weight * 1.45);
    if (arrival) drawArrival(here, nodes.get(arrival), palette, weight);
    for (const [state, position] of nodes) drawPosition(state, position.x, position.y, palette);
  }

  function layoutNodes() {
    const span = Math.min(width, height);
    const center = {x: width / 2, y: height / 2};
    if (size === 2) {
      card = Math.max(9, Math.min(25, span * .087));
      radius = Math.max(1, (span - card) / 2 - Math.max(6, span * .055));
      nodes = new Map(cycle.map((state, index) => {
        const angle = -Math.PI / 2 + index * 2 * Math.PI / cycle.length;
        return [state, {x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius}];
      }));
    } else {
      card = Math.min(83, span * .26);
      radius = (span - card) / 2 - 5;
      nodes = new Map([[word, center]]);
      for (const move of movesFrom()) {
        // The neighbor lies in the direction the empty square moved.
        nodes.set(move.word, {x: center.x - move.dx * radius, y: center.y - move.dy * radius});
      }
    }
  }

  function resize() {
    const box = canvas.getBoundingClientRect();
    width = box.width;
    height = box.height;
    if (!width || !height) {
      if (preview) setPreview(null);
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(pw / width, 0, 0, ph / height, 0, 0);
    layoutNodes();
    drawGraph();
  }

  function hit(event) {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    let result = null;
    let bestDistance = Math.max(9, Math.min(24, radius * .245));
    for (const [state, position] of nodes) {
      if (size > 2) {
        const half = card / 2 + 4;
        if (Math.abs(position.x - x) <= half && Math.abs(position.y - y) <= half) return state;
      } else {
        const distance = Math.hypot(position.x - x, position.y - y);
        if (distance > bestDistance) continue;
        bestDistance = distance;
        result = state;
      }
    }
    return result;
  }

  function setPreview(next) {
    if (next === word) next = null;
    if (preview === next) return;
    preview = next;
    if (preview) canvas.dataset.preview = preview;
    else delete canvas.dataset.preview;
    drawBoard();
    drawGraph();
  }

  function commit(next, resetArrival = false) {
    const before = word;
    const displayed = preview || word;
    const move = movesFrom().find(candidate => candidate.word === next);
    if (size === 2) {
      if (!adjacent.has(next)) return;
    } else if (resetArrival) {
      const selectedRoute = presets.get(next);
      if (!selectedRoute) return;
      route = [...selectedRoute];
    } else {
      if (!move) return;
      // A revisited position closes a loop. Keep the earlier valid route to it.
      const index = route.indexOf(next);
      if (index === -1) route.push(next);
      else route.length = index + 1;
    }

    preview = null;
    delete canvas.dataset.preview;
    arrival = !resetArrival && move ? before : null;
    word = next;
    canvas.dataset.state = word;
    if (arrival) canvas.dataset.from = arrival;
    else delete canvas.dataset.from;
    const description = size === 2 ? 'Twelve positions in a cycle.' : 'Selected position and its one-move neighbors.';
    canvas.setAttribute('aria-label', 'Sliding puzzle graph. ' + description + ' Selected ' + notation(word) + '.');
    if (currentOption) currentOption.value = presets.has(word) ? '' : word;
    picker.value = word;
    step.disabled = word === goal;
    drawBoard(Boolean(arrival) && displayed === before);
    layoutNodes();
    drawGraph();
  }

  function keydown(event) {
    const delta = arrows[event.key];
    if (!delta) return;
    event.preventDefault();
    stopPlayback();
    setPreview(null);
    const move = movesFrom().find(candidate => candidate.dx === delta[0] && candidate.dy === delta[1]);
    if (move) commit(move.word);
  }

  function stopPlayback() {
    walk.stop();
    solve.stop();
  }

  function pick(next) {
    stopPlayback();
    commit(next);
  }

  function nextTowardGoal() {
    return size === 2 ? movesFrom().find(move => distance.get(move.word) < distance.get(word))?.word :
      route.at(-2);
  }

  board.addEventListener('focusin', () => setPreview(null));
  board.addEventListener('keydown', keydown);
  canvas.addEventListener('keydown', keydown);
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const next = hit(event);
    canvas.style.cursor = next ? 'pointer' : 'default';
    setPreview(next);
  });
  canvas.addEventListener('pointerleave', () => {
    canvas.style.cursor = '';
    setPreview(null);
  });
  canvas.addEventListener('click', event => {
    const next = hit(event);
    if (next && next !== word) pick(next);
  });
  track.addEventListener('click', event => {
    const button = event.target.closest('button[data-tile]');
    if (!button || preview) return;
    const move = movesFrom().find(candidate => candidate.tile === button.dataset.tile);
    if (move) pick(move.word);
  });
  sizePicker.addEventListener('change', () => changeSize(Number(sizePicker.value)));
  picker.addEventListener('change', () => {
    stopPlayback();
    commit(picker.value, size > 2);
  });
  step.addEventListener('click', () => {
    const next = nextTowardGoal();
    if (next) pick(next);
  });
  reset.addEventListener('click', () => {
    stopPlayback();
    commit(initial, true);
  });
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('cayley-themechange', drawGraph);
  changeSize(Number(sizePicker.value) || 2);
})();
