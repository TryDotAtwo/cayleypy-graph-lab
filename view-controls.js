(() => {
  "use strict";

  const rings = document.getElementById("views-rings");
  const solid = document.getElementById("views-solid");
  const picker = document.getElementById("views-state");
  const status = document.getElementById("views-status");
  const step = document.getElementById("views-move");
  const rotate = document.getElementById("views-rotate");
  const tabs = Array.from(document.querySelectorAll(".views-tabs [role=tab]"));
  const model = window.CayleyLabModel;
  const initial = picker.value;
  let word = initial;

  picker.replaceChildren(...[...model.words].sort().map(position => new Option(position, position)));
  const views = window.CayleyGraphViews.mount({rings, solid, onPick: pickPosition});
  const cube = window.UnifiedCube.mount(document.getElementById("views-cube"), {
    onSwap: index => pickPosition(model.neighbors(word)[index])
  });

  function pickPosition(next) {
    if (next === word) return;
    const from = model.neighbors(word).includes(next) ? word : undefined;
    showPosition(next, from);
  }

  function showPosition(next, from) {
    word = next;
    picker.value = word;
    const distance = model.distance(word);
    const description = distance
      ? distance + (distance === 1 ? " swap" : " swaps") + " from 1234"
      : "solved position";
    status.textContent = from ? from + " → " + word + " · one swap" : word + " · " + description;
    step.disabled = word === model.goal;
    for (const [canvas, name] of [[rings, "Distance rings"], [solid, "3D permutohedron"]]) {
      canvas.setAttribute("aria-label", name + ". Selected " + word + ", " + description +
        ". Neighbors: " + model.neighbors(word).join(", ") + ".");
    }
    views.setView(word, {from});
    cube.setState(word, {from});
  }

  function showTab(tab) {
    for (const button of tabs) {
      const selected = button === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
    }
    const solidSelected = tab.id === "view-tab-solid";
    rotate.hidden = !solidSelected;
    step.hidden = solidSelected;
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => showTab(tab));
    tab.addEventListener("keydown", event => {
      const target = {ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1}[event.key];
      if (target === undefined) return;
      event.preventDefault();
      showTab(tabs[target]);
      tabs[target].focus();
    });
  });
  picker.addEventListener("change", () => showPosition(picker.value));
  step.addEventListener("click", () => pickPosition(model.path(word)[1]));
  rotate.addEventListener("click", () => views.rotate());
  document.getElementById("views-reset").addEventListener("click", () => {
    views.reset();
    showPosition(initial);
  });
  showPosition(initial);
})();
