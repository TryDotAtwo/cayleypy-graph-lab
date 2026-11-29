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
    let graphMoves, graphDegree;
    let hovered = -1, focused = -1, notified = -1;
    let replacing = false, lastPointer = null, blockedPointer = null, pointerFocus = null;
    const toolbar = document.createElement('div');
    toolbar.className = 'neighbor-toolbar';
    const caption = document.createElement('output');
    const prev = document.createElement('button');
    const next = document.createElement('button');
    for (const [button, sign, text, direction] of [[prev, -1, '‹', 'Previous'], [next, 1, '›', 'Next']]) {
      button.type = 'button';
      button.textContent = text;
      button.setAttribute('aria-label', direction + ' neighbors');
      button.addEventListener('click', () => { clearPreview(); page += sign; draw(); });
    }
    toolbar.append(caption, prev, next);
    const plot = document.createElement('div');
    plot.className = 'neighbor-plot';
    host.append(toolbar, plot);

    function notify() {
      const generator = hovered >= 0 ? hovered : focused;
      if (generator === notified) return;
      notified = generator;
      if (generator < 0) {
        onPreview(-1, null);
        return;
      }
      const node = model.destinations.find(node => node.moves.includes(generator));
      onPreview(generator, {
        generator, graphId: graph.id, edge: graph.generator_names[generator],
        source: state, target: node.state
      });
    }

    function clearPreview() {
      hovered = focused = -1;
      notify();
    }

    function nodeAt(element) {
      const button = element?.closest?.('.neighbor-node');
      return button && plot.contains(button) ? button : null;
    }

    function previewPointer(event) {
      if (event.pointerType === 'touch' || replacing) return;
      const button = nodeAt(event.target);
      const id = button ? Number(button.dataset.generator) : -1;
      lastPointer = {x: event.clientX, y: event.clientY};
      if (blockedPointer) {
        // Replacing nodes under a stationary cursor can generate pointerover.
        // A click must leave the newly committed position visible.
        if (lastPointer.x === blockedPointer.x && lastPointer.y === blockedPointer.y) return;
        if (blockedPointer.id === id && id >= 0) return;
        blockedPointer = null;
      }
      hovered = id;
      notify();
    }
    plot.addEventListener('pointerover', previewPointer);
    plot.addEventListener('pointermove', previewPointer);
    plot.addEventListener('pointerdown', event => { pointerFocus = nodeAt(event.target); });
    plot.addEventListener('pointercancel', () => { pointerFocus = null; });
    plot.addEventListener('pointerleave', event => {
      if (event.pointerType === 'touch') return;
      hovered = -1;
      blockedPointer = lastPointer = null;
      notify();
    });
    plot.addEventListener('focusin', event => {
      if (replacing) return;
      const button = nodeAt(event.target);
      if (!button || button === pointerFocus) return;
      hovered = -1;
      focused = Number(button.dataset.generator);
      notify();
    });
    plot.addEventListener('focusout', () => {
      if (replacing) return;
      focused = -1;
      notify();
    });
    plot.addEventListener('click', event => {
      const button = nodeAt(event.target);
      if (!button) return;
      pointerFocus = null;
      const id = Number(button.dataset.generator);
      blockedPointer = lastPointer ? {...lastPointer, id} : null;
      clearPreview();
      onMove(id);
    });

    function draw() {
      const {clientWidth: width, clientHeight: height} = host;
      if (!model || width < 1 || height < 1) return;
      const pageSize = width < 225 ? 2 : width < 320 ? 4 : width < 425 ? 6 : 8;
      const maxTokens = width < 320 ? 4 : width < 425 ? 6 : 9;
      const {destinations, loops, atGoal} = model;
      const previousControl = nodeAt(document.activeElement)?.dataset.generator;
      const focusIndex = previousControl === undefined ? -1 :
        destinations.findIndex(node => node.moves.includes(Number(previousControl)));
      const pageCount = Math.max(1, Math.ceil(destinations.length / pageSize));
      if (focusIndex >= 0) page = Math.floor(focusIndex / pageSize);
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

      const x = width / 2;
      const y = height / 2 + 5;
      const radiusX = Math.min(x - 36, width * .34);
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
          'marker-end': 'url(#neighbor-arrowhead)', 'data-generator': id});
        const labelShift = Math.abs(d - b) > Math.abs(c - a) ? 10 : 0;
        const edgeLabel = element('text', {class: 'neighbor-label', x: (a + c) / 2 + labelShift,
          y: (b + d) / 2 + (labelShift ? 3 : -5), 'text-anchor': labelShift ? 'start' : 'middle',
          'data-generator': id});
        const highlighted = node.moves.includes(selectedMove);
        line.classList.toggle('is-highlighted', highlighted);
        edgeLabel.classList.toggle('is-highlighted', highlighted);
        edgeLabel.textContent = width < 425 && short.length > 7 ? `g${id + 1}` : short;
        edges.append(line, edgeLabel);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'neighbor-node';
        button.dataset.generator = String(id);
        button.dataset.destination = key(node.state);
        button.dataset.goal = String(node.atGoal);
        button.classList.toggle('is-highlighted', highlighted);
        button.style.left = `${endX}px`;
        button.style.top = `${endY}px`;
        button.textContent = nodeLabel;
        const extra = node.moves.length > 1 ? ` Also reached by ${node.moves.length - 1} other moves.` : '';
        button.title = `${nodeLabel}, via ${label}. ${ExhibitMoves.describe(graph, id, state, node.state)}${extra}`;
        button.setAttribute('aria-label', button.title);
        buttons.push(button);
      });
      replacing = true;
      plot.replaceChildren(edges, center, ...buttons);
      if (previousControl !== undefined) {
        const control = buttons[focusIndex - start] || buttons[0];
        control?.focus({preventScroll: true});
        if (focused >= 0) focused = control ? Number(control.dataset.generator) : -1;
      }
      replacing = false;
      if (lastPointer) {
        const underPointer = nodeAt(document.elementFromPoint(lastPointer.x, lastPointer.y));
        const id = underPointer ? Number(underPointer.dataset.generator) : -1;
        if (blockedPointer) blockedPointer.id = id;
        if (hovered >= 0 && hovered !== id) hovered = -1;
      }
      notify();
    }

    const observer = new ResizeObserver(draw);
    observer.observe(host);
    return {
      update(nextGraph, nextState) {
        const degree = ExhibitMoves.available(nextGraph);
        if (nextGraph === graph && graphMoves === nextGraph.generator_permutations && graphDegree === degree &&
            state.length === nextState.length && state.every((v, i) => v === nextState[i])) return;
        clearPreview();
        if (nextGraph !== graph || !state || state.length !== nextState.length) page = 0;
        graph = nextGraph;
        state = nextState.slice();
        graphMoves = graph.generator_permutations;
        graphDegree = degree;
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
        for (const edge of plot.querySelectorAll('.neighbor-edge, .neighbor-label')) {
          edge.classList.toggle('is-highlighted', chosen?.moves[0] === Number(edge.dataset.generator));
        }
      }
    };
  }

  return {create};
})();
