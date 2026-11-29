/* Draw the distinct one-move destinations of the position on the stage. */
window.GalleryNeighborhood = (() => {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  const key = state => state.join(',');
  const order = (graph, state, maxTokens) => graph.kind === 'permutation' && state.length <= maxTokens
    ? state.map(token => token + 1).join('') : '';

  function neighbors(graph, state) {
    const current = key(state);
    const destinations = new Map();
    const loops = [];
    for (let generator = 0; generator < ExhibitMoves.available(graph); generator++) {
      const next = ExhibitMoves.apply(graph, state, generator);
      const id = key(next);
      if (id === current) {
        loops.push(generator);
      } else if (destinations.has(id)) {
        destinations.get(id).moves.push(generator);
      } else {
        destinations.set(id, {state: next, moves: [generator]});
      }
    }
    const goal = key(graph.central_state.flat());
    return {
      loops,
      atGoal: current === goal,
      destinations: Array.from(destinations.values(), node => ({...node, atGoal: key(node.state) === goal}))
    };
  }

  function element(tag, attributes) {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function relativeRect(x, y, dx, dy, halfWidth, halfHeight) {
    const ratio = Math.min(halfWidth / Math.abs(dx), halfHeight / Math.abs(dy));
    return [x + ratio * dx, y + ratio * dy];
  }

  function create(host, onMove, onPreview) {
    let graph, state, model, page = 0, selectedMove = -1;
    const toolbar = document.createElement('div');
    toolbar.className = 'neighbor-toolbar';
    const caption = document.createElement('output');
    const prev = document.createElement('button');
    const next = document.createElement('button');
    for (const [button, sign, text, direction] of [[prev, -1, '‹', 'Previous'], [next, 1, '›', 'Next']]) {
      button.type = 'button';
      button.textContent = text;
      button.setAttribute('aria-label', direction + ' neighbors');
      button.addEventListener('click', () => { page += sign; draw(); });
    }
    toolbar.append(caption, prev, next);
    const plot = document.createElement('div');
    plot.className = 'neighbor-plot';
    host.append(toolbar, plot);

    function draw() {
      const {clientWidth: width, clientHeight: height} = host;
      if (!model || width < 1 || height < 1) return;
      const pageSize = width < 425 ? 6 : 8;
      const maxTokens = width < 425 ? 6 : 9;
      const {destinations, loops, atGoal} = model;
      const pageCount = Math.max(1, Math.ceil(destinations.length / pageSize));
      page = Math.min(Math.max(0, page), pageCount - 1);
      const start = page * pageSize;
      const items = destinations.slice(start, start + pageSize);
      const size = items.length;
      const counter = pageCount > 1 ? `${start + 1}–${start + size} of ${destinations.length}` : String(destinations.length);
      const summary = destinations.length === 1 ? 'one-move neighbor' : 'one-move neighbors';
      caption.textContent = `${counter} ${summary}`;
      if (loops.length) caption.textContent += ` · ${loops.length} ${loops.length === 1 ? 'loop' : 'loops'}`;
      prev.hidden = next.hidden = pageCount === 1;
      prev.disabled = page === 0;
      next.disabled = page + 1 >= pageCount;

      const focused = document.activeElement?.dataset.generator;
      const x = width / 2;
      const y = height / 2 + 5;
      const radiusX = Math.min(x - 56, width * .32);
      const radiusY = Math.min(height * .31, y - 57, height - y - 43);
      const edges = element('svg', {viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true'});
      const marker = element('marker', {id: 'neighbor-arrowhead', viewBox: '0 0 7 7', refX: 6, refY: 3.5,
        markerWidth: 6, markerHeight: 6, orient: 'auto'});
      marker.append(element('path', {class: 'neighbor-arrow', d: 'M0 0 L7 3.5 L0 7 Z'}));
      const defs = element('defs', {});
      defs.append(marker);
      edges.append(defs);
      const center = document.createElement('span');
      center.className = 'neighbor-center' + (atGoal ? ' is-goal' : '');
      center.style.left = `${x}px`;
      center.style.top = `${y}px`;
      center.textContent = atGoal ? 'Goal' : order(graph, state, maxTokens) || 'Here';
      center.title = atGoal ? 'Current position is the goal' : 'Current position';
      const buttons = [];

      items.forEach((node, index) => {
        const angle = -Math.PI / 2 + index * 2 * Math.PI / size;
        const endX = x + Math.cos(angle) * radiusX;
        const endY = y + Math.sin(angle) * radiusY;
        const id = node.moves[0];
        const label = graph.generator_names[id];
        const short = label.length > 12 ? `g${id + 1}` : label;
        const nodeLabel = node.atGoal ? 'Goal' : order(graph, node.state, maxTokens) || `P${start + index + 1}`;
        const centerHalf = Math.max(27, 10 + center.textContent.length * 3.7);
        const nodeHalf = Math.max(18, 9 + nodeLabel.length * 3.7);
        const [a, b] = relativeRect(x, y, endX - x, endY - y, centerHalf, 23);
        const [c, d] = relativeRect(endX, endY, x - endX, y - endY, nodeHalf, 21);
        const line = element('line', {class: 'neighbor-edge', x1: a, y1: b, x2: c, y2: d,
          'marker-end': 'url(#neighbor-arrowhead)'});
        const labelShift = Math.abs(d - b) > Math.abs(c - a) ? 10 : 0;
        const edgeLabel = element('text', {class: 'neighbor-label', x: (a + c) / 2 + labelShift,
          y: (b + d) / 2 + (labelShift ? 3 : -5), 'text-anchor': labelShift ? 'start' : 'middle'});
        edgeLabel.textContent = width < 425 && short.length > 7 ? `g${id + 1}` : short;
        edges.append(line, edgeLabel);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'neighbor-node';
        button.dataset.generator = String(id);
        button.dataset.destination = key(node.state);
        button.dataset.goal = String(node.atGoal);
        button.classList.toggle('is-highlighted', node.moves.includes(selectedMove));
        button.style.left = `${endX}px`;
        button.style.top = `${endY}px`;
        button.textContent = nodeLabel;
        const extra = node.moves.length > 1 ? ` Also reached by ${node.moves.length - 1} other moves.` : '';
        button.title = `${nodeLabel}, via ${label}. ${ExhibitMoves.describe(graph, id, state, node.state)}${extra}`;
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', () => onMove(id));
        button.addEventListener('focus', () => onPreview(id));
        button.addEventListener('pointerenter', () => onPreview(id));
        button.addEventListener('blur', () => onPreview(-1));
        button.addEventListener('pointerleave', () => onPreview(-1));
        buttons.push(button);
      });
      plot.replaceChildren(edges, center, ...buttons);
      if (focused !== undefined) {
        const control = buttons.find(button => button.dataset.generator === focused) || buttons[0];
        control?.focus({preventScroll: true});
      }
    }

    const observer = new ResizeObserver(draw);
    observer.observe(host);
    return {
      update(nextGraph, nextState) {
        if (nextGraph !== graph || !state || state.length !== nextState.length) page = 0;
        graph = nextGraph;
        state = nextState;
        model = neighbors(graph, state);
        draw();
      },
      highlight(id) {
        selectedMove = id;
        const chosen = model?.destinations.find(entry => entry.moves.includes(id));
        const target = chosen ? key(chosen.state) : '';
        for (const button of plot.querySelectorAll('.neighbor-node')) {
          button.classList.toggle('is-highlighted', button.dataset.destination === target);
        }
      }
    };
  }

  return {create};
})();
