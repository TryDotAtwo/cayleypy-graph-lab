(() => {
  "use strict";

  const rings = document.getElementById("views-rings");
  const solid = document.getElementById("views-solid");
  const picker = document.getElementById("views-state");
  const cubeLink = document.getElementById("views-cube");
  const status = document.getElementById("views-status");
  const model = window.CayleyLabModel;
  const initial = picker.value;

  picker.replaceChildren(...[...model.words].sort().map(position => new Option(position, position)));
  const views = window.CayleyGraphViews.mount({rings, solid, onPick: select});

  function select(word) {
    picker.value = word;
    cubeLink.dataset.labPosition = word;
    const distance = model.distance(word);
    const description = distance
      ? distance + (distance === 1 ? " swap" : " swaps") + " from 1234"
      : "solved position";
    status.textContent = word + " · " + description;
    for (const [canvas, name] of [[rings, "Distance rings"], [solid, "3D permutohedron"]]) {
      canvas.setAttribute("aria-label", name + ". Selected " + word + ", " + description +
        ". Neighbors: " + model.neighbors(word).join(", ") + ".");
    }
    views.setView(word);
  }

  picker.addEventListener("change", () => select(picker.value));
  document.getElementById("views-rotate").addEventListener("click", () => views.rotate());
  document.getElementById("views-reset").addEventListener("click", () => {
    views.reset();
    select(initial);
  });
  select(initial);
})();
