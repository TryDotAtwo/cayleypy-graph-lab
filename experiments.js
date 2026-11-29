(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const model = window.CayleyLabModel;
  let word = "4312";
  let layer = model.distance(word);
  let start = word;
  const graph = window.UnifiedGraph.mount(byId("shared-graph"), {onPick: walk});
  const cube = window.UnifiedCube.mount(byId("shared-cube"), {onSwap: swapSlots});
  const stepButton = byId("solve-step");
  const picker = byId("layer-picker");
  model.layers.forEach((states, distance) => {
    const text = "Ring " + distance + " · " + states.length + (states.length === 1 ? " state" : " states");
    picker.add(new Option(text, String(distance)));
  });
  picker.addEventListener("change", () => {
    layer = Number(picker.value);
    renderLayer();
  });

  function renderLayer() {
    graph.setView({word, path: model.path(word), layer});
    picker.value = String(layer);
  }
  function renderWord(next) {
    word = next;
    layer = model.distance(word);
    cube.setState(word);
    byId("cube-word").textContent = word;
    byId("cube-lab-title").textContent = layer ? layer + (layer === 1 ? " swap from solved" : " swaps from solved") : "Cube solved";
    stepButton.textContent = layer ? "Step closer" : "Replay";
    renderLayer();
  }
  function walk(next) {
    if (model.neighbors(word).includes(next)) renderWord(next);
  }
  function swapSlots(index) {
    walk(model.neighbors(word)[index]);
  }
  document.querySelectorAll("[data-swap]").forEach(button => {
    button.addEventListener("click", () => swapSlots(Number(button.dataset.swap)));
  });
  stepButton.addEventListener("click", () => {
    if (word === model.goal) renderWord(start);
    else walk(model.path(word)[1]);
  });
  byId("scramble").addEventListener("click", () => {
    const choices = model.words.filter(candidate => candidate !== word && model.distance(candidate) >= 2);
    start = choices[Math.floor(Math.random() * choices.length)];
    renderWord(start);
  });
  const help = byId("lab-help");
  const toggle = byId("help-toggle");
  toggle.addEventListener("click", () => {
    help.hidden = !help.hidden;
    toggle.setAttribute("aria-expanded", String(!help.hidden));
  });
  document.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[data-direction]");
    if (link) window.CayleyDirectory.select(link.dataset.direction);
  });
  renderWord(word);
})();
