(() => {
  "use strict";

  const modulus = 7;
  const inverse = [0, 1, 4, 5, 2, 3, 6];
  const residue = value => (value % modulus + modulus) % modulus;
  const entries = state => Array.isArray(state[0]) ? state.flat() : state;

  function heisenberg(model) {
    const net = [], solid = [];
    for (const {id, state} of model.nodes) {
      const [, a, c, , , b] = entries(state);
      const pitch = modulus + 2;
      net[id] = [(c % 3) * pitch + a, Math.floor(c / 3) * pitch + b];
      solid[id] = [a, b, c];
    }
    return {
      net, solid,
      caption: "The upper-right entry selects a grid. The other two entries above the diagonal set the column and row. All three are axes in 3D."
    };
  }

  function eliminate(state) {
    const matrix = entries(state);
    const first = matrix.slice(0, 3);
    // An invertible matrix has a nonzero first row and a nonzero reduced second row.
    const pivot = first.findIndex(value => value !== 0);
    const row2 = residue(matrix[3 + pivot] * inverse[first[pivot]]);
    const row3 = residue(matrix[6 + pivot] * inverse[first[pivot]]);
    const eliminated = first.map((value, i) => residue(matrix[3 + i] - row2 * value));
    const nextPivot = eliminated.findIndex(value => value !== 0);
    const row3After = residue((matrix[6 + nextPivot] - row3 * first[nextPivot]) * inverse[eliminated[nextPivot]]);
    const code = matrix.reduce((packed, value) => packed * modulus + value, 0);
    return {chart: pivot * 3 + nextPivot, column: row2, row: row3After, height: row3, code};
  }

  function bands(counts, start, size) {
    const weights = counts.map(count => Math.sqrt(Math.max(1, count)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let cursor = start;
    return weights.map(weight => {
      const span = size * weight / total;
      const band = {start: cursor, span};
      cursor += span;
      return band;
    });
  }

  function placeChart(chart, box, net, solid) {
    const padding = Math.min(box.width, box.height) * .045;
    const columns = bands(chart.columns, box.x + padding, box.width - 2 * padding);
    const rows = bands(chart.rows, box.y + padding, box.height - 2 * padding);
    for (const [index, states] of chart.cells.entries()) {
      if (!states.length) continue;
      // States sharing the visible coefficients occupy separate slots in matrix order.
      states.sort((a, b) => a.code - b.code);
      const column = columns[index % modulus];
      const row = rows[Math.floor(index / modulus)];
      const across = Math.min(states.length, Math.ceil(Math.sqrt(states.length * column.span / row.span)));
      const down = Math.ceil(states.length / across);
      for (const [i, {id, height}] of states.entries()) {
        const x = column.start + column.span * (.075 + .85 * (i % across + .5) / across);
        const y = row.start + row.span * (.075 + .85 * (Math.floor(i / across) + .5) / down);
        net[id] = [x, y];
        solid[id] = [x, y, (height - 3) * .12];
      }
    }
  }

  function tile(charts, box, net, solid) {
    if (charts.length === 1) {
      placeChart(charts[0], box, net, solid);
      return;
    }
    const total = charts.reduce((sum, chart) => sum + chart.weight, 0);
    let split = 1;
    let weight = charts[0].weight;
    while (split + 1 < charts.length && weight + charts[split].weight / 2 < total / 2) {
      weight += charts[split].weight;
      split++;
    }
    const ratio = weight / total;
    if (box.width >= box.height) {
      const width = box.width * ratio;
      tile(charts.slice(0, split), {...box, width}, net, solid);
      tile(charts.slice(split), {...box, x: box.x + width, width: box.width - width}, net, solid);
    } else {
      const height = box.height * ratio;
      tile(charts.slice(0, split), {...box, height}, net, solid);
      tile(charts.slice(split), {...box, y: box.y + height, height: box.height - height}, net, solid);
    }
  }

  function specialLinear(model) {
    const net = [], solid = [];
    const charts = new Map();
    for (const {id, state} of model.nodes) {
      const {chart, column, row, height, code} = eliminate(state);
      if (!charts.has(chart)) {
        charts.set(chart, {
          count: 0, columns: Array(modulus).fill(0), rows: Array(modulus).fill(0),
          cells: Array.from({length: modulus * modulus}, () => [])
        });
      }
      const panel = charts.get(chart);
      panel.count++;
      panel.columns[column]++;
      panel.rows[row]++;
      panel.cells[row * modulus + column].push({id, height, code});
    }
    const ordered = [...charts.keys()].sort((a, b) => a - b).map(key => charts.get(key));
    const floor = Math.max(1, model.nodes.length * .018);
    for (const chart of ordered) chart.weight = Math.max(floor, chart.count);
    if (ordered.length) tile(ordered, {x: 0, y: 0, width: 1.25, height: 1}, net, solid);
    return {
      net, solid,
      caption: "Panels group matrices by their two pivot columns. Row elimination coefficients set the position within a panel and the height in 3D."
    };
  }

  function place(graph, model) {
    if (graph.id === "heisenberg") return heisenberg(model);
    if (graph.id === "sl_fundamental") return specialLinear(model);
    return null;
  }

  window.GalleryMatrixLayouts = {place};
})();
