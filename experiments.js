(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const chooser = Array.from(document.querySelectorAll("[data-experiment]"));
  const panels = Array.from(document.querySelectorAll("[data-experiment-panel]"));
  let paths, puzzle, growth;
  let pathComplete = false, cubeComplete = false, growthComplete = false;
  function select(mode) {
    if (!chooser.some(button => button.dataset.experiment === mode)) return;
    chooser.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.experiment === mode)));
    panels.forEach(panel => { panel.hidden = panel.dataset.experimentPanel !== mode; });
    if (mode === "paths" && !paths) {
      paths = window.CenterLab.mount(byId("path-graph"), {
        onChange({state, distance}) {
          pathComplete = distance === 0;
          byId("path-state").textContent = pathComplete ? "1234 · Target reached" :
            state + " · " + distance + (distance === 1 ? " swap away" : " swaps away");
          byId("path-step").textContent = pathComplete ? "Replay path" : "Step toward 1234";
        }
      });
    }
    if (mode === "growth" && !growth) {
      growth = window.GrowthLab.mount(byId("growth-chart"), {
        onChange({layer, count, total, complete}) {
          growthComplete = complete;
          byId("growth-state").textContent = complete ? "All 24 states · Diameter 6" :
            total + " of 24 states reached";
          byId("growth-caption").textContent = layer === 0 ? "Only the sorted state is at distance zero." :
            count + (count === 1 ? " permutation needs " : " permutations need ") + layer +
            (layer === 1 ? " adjacent swap" : " adjacent swaps") + " to reach 1234.";
          byId("growth-step").textContent = complete ? "Start over" : "Reveal next layer";
        }
      });
    }
    if (mode === "puzzle" && !puzzle) {
      puzzle = window.PuzzleLab.mount(byId("puzzle-cube"), {
        onChange({distance, nextMove}) {
          cubeComplete = distance === 0;
          byId("puzzle-state").textContent = cubeComplete ? "Cube solved" :
            distance + (distance === 1 ? " turn left" : " turns left");
          byId("puzzle-step").textContent = cubeComplete ? "Replay solution" : "Turn " + nextMove;
        }
      });
    }
  }
  chooser.forEach(button => button.addEventListener("click", () => select(button.dataset.experiment)));
  byId("path-step").addEventListener("click", () => pathComplete ? paths.reset() : paths.step());
  byId("path-shuffle").addEventListener("click", () => paths.shuffle());
  byId("puzzle-step").addEventListener("click", () => cubeComplete ? puzzle.reset() : puzzle.step());
  byId("puzzle-shuffle").addEventListener("click", () => puzzle.shuffle());
  byId("growth-step").addEventListener("click", () => growthComplete ? growth.reset() : growth.step());
  document.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[data-lab-mode], a[data-direction]");
    if (!link) return;
    if (link.dataset.direction) {
      window.CayleyDirectory.select(link.dataset.direction);
      return;
    }
    select(link.dataset.labMode);
    event.preventDefault();
    const active = chooser.find(button => button.dataset.experiment === link.dataset.labMode);
    active?.focus({ preventScroll: true });
    byId("experiments").scrollIntoView({block:"start"});
  });
  select("paths");
})();
