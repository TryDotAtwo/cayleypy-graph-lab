(() => {
  "use strict";

  function affected(n, k, i) {
    const x = i % k;
    const y = Math.floor(i / k);
    const cells = [i];
    if (x > 0) cells.push(i - 1);
    if (x < k - 1) cells.push(i + 1);
    if (y > 0) cells.push(i - k);
    if (y < n - 1) cells.push(i + k);
    return cells;
  }

  function build(n, k) {
    const count = n * k;
    const goal = Array(count).fill(0);
    const switches = goal.map((_, index) => affected(n, k, index));
    const moves = switches.map((_, index) => String.fromCharCode(65 + index % k) + (Math.floor(index / k) + 1));
    function apply(state, move) {
      if (!switches[move]) return null;
      const next = state.slice();
      for (const cell of switches[move]) next[cell] ^= 1;
      return next;
    }

    // Each pivot stores both its change in the lights and the presses producing it.
    const bit = index => 1n << BigInt(index);
    const basis = [];
    for (const [index, cells] of switches.entries()) {
      let lights = cells.reduce((mask, cell) => mask | bit(cell), 0n);
      let presses = bit(index);
      for (let cell = count - 1; cell >= 0; cell--) {
        if (!(lights & bit(cell))) continue;
        const pivot = basis[cell];
        if (!pivot) {
          basis[cell] = {lights, presses};
          break;
        }
        lights ^= pivot.lights;
        presses ^= pivot.presses;
      }
    }
    function solve(state) {
      let lights = state.reduce((mask, on, index) => on ? mask | bit(index) : mask, 0n);
      let presses = 0n;
      for (let index = count - 1; index >= 0; index--) {
        if (!(lights & bit(index))) continue;
        const pivot = basis[index];
        if (!pivot) return null;
        lights ^= pivot.lights;
        presses ^= pivot.presses;
      }
      return switches.flatMap((_, index) => presses & bit(index) ? [index] : []);
    }
    const start = apply(apply(apply(goal, 0), Math.floor(count / 2)), count - 1);
    return {goal, start, moves, apply, inverse: index => index, solve,
      describe: index => "Toggle " + moves[index] + " and its side neighbors."};
  }

  function draw(ctx, state, width, height, {n, k}, {dark = false} = {}) {
    const cell = Math.min(width / (k + .45), height / (n + .45), 78);
    const left = (width - k * cell) / 2;
    const top = (height - n * cell) / 2;
    const gap = cell * .1;
    ctx.save();
    ctx.fillStyle = dark ? "#353040" : "#45404b";
    ctx.beginPath();
    ctx.roundRect(left - gap, top - gap, k * cell + 2 * gap, n * cell + 2 * gap, cell * .22);
    ctx.fill();
    state.forEach((on, index) => {
      const x = left + index % k * cell;
      const y = top + Math.floor(index / k) * cell;
      ctx.fillStyle = on ? "#a77940" : "#514b55";
      ctx.beginPath();
      ctx.roundRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap, cell * .13);
      ctx.fill();
      ctx.fillStyle = on ? "#ffe2a2" : "#302c36";
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, cell * .24, 0, 2 * Math.PI);
      ctx.fill();
    });
    ctx.restore();
  }

  window.LightsOutModel = {affected, build, draw};
})();
