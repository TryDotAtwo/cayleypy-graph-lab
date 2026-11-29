(() => {
  "use strict";

  const model = window.HanoiModel;
  const picker = document.getElementById("hanoi-state");
  const status = document.getElementById("hanoi-status");
  const step = document.getElementById("hanoi-step");
  const canvas = document.getElementById("hanoi-graph");
  const initial = picker.value;
  const diskNames = ["Large disk", "Medium disk", "Small disk"];
  let word = initial;

  picker.replaceChildren(...model.words.map(state => new Option(state, state)));
  const board = window.HanoiBoard.mount(document.getElementById("hanoi-board"), {
    onMove(from, to) {
      const move = model.moves(word).find(candidate => candidate.from === from && candidate.to === to);
      if (move) pick(move.word);
    }
  });
  const graph = window.HanoiGraph.mount(canvas, {
    onPick: pick,
    onPreview: position => board.setPreview(position)
  });

  function pick(next) {
    if (next === word) return;
    const move = model.moves(word).find(candidate => candidate.word === next);
    const fromWord = move ? word : undefined;
    show(next, fromWord, move);
  }

  function show(next, fromWord, move) {
    word = next;
    picker.value = word;
    const distance = model.distance(word);
    const goalStatus = distance ? distance + (distance === 1 ? " move" : " moves") + " to C" : "Tower complete";
    status.textContent = word + " · " + (move
      ? diskNames[move.disk] + " " + move.from + " → " + move.to + (distance ? "" : " · Tower complete")
      : goalStatus);
    step.disabled = distance === 0;
    const destinations = model.moves(word).map(candidate => candidate.word).join(", ");
    canvas.setAttribute("aria-label", "Tower of Hanoi state graph. Selected " + word +
      ". Available moves lead to " + destinations + ".");
    graph.setState(word, {fromWord});
    board.setState(word, {fromWord});
  }

  picker.addEventListener("change", () => pick(picker.value));
  step.addEventListener("click", () => pick(model.step(word)));
  document.getElementById("hanoi-reset").addEventListener("click", () => show(initial));
  show(initial);
})();
