(() => {
  "use strict";

  const sizePicker = document.getElementById("hanoi-size");
  const picker = document.getElementById("hanoi-state");
  const status = document.getElementById("hanoi-status");
  const step = document.getElementById("hanoi-step");
  const goal = document.getElementById("hanoi-goal");
  const canvas = document.getElementById("hanoi-graph");
  const caption = document.getElementById("hanoi-graph-caption");
  const legend = document.querySelector(".hanoi-edge-key");
  const boardRoot = document.getElementById("hanoi-board");
  const count = new Intl.NumberFormat(document.documentElement.lang || "en");
  let model, word, graph, board;
  let hovered = null;

  const walk = window.PuzzleWalk.mount(document.getElementById("hanoi-walk"), () => {
    solve.stop();
    if (hovered && hovered !== word) return;
    const moves = model.moves(word);
    const move = moves[Math.floor(Math.random() * moves.length)];
    show(move.word, word, move);
  });
  const solve = window.PuzzleSolve.mount(goal, {
    beforeStart: walk.stop,
    advance() {
      setPosition(model.step(word));
      return word !== model.goal;
    }
  });

  function setSize() {
    stopPlayback();
    graph?.destroy();
    board?.destroy();
    hovered = null;
    model = window.HanoiModel.create(Number(sizePicker.value));
    const description = count.format(model.words.length) + " positions · "
      + count.format(model.edgeCount) + " legal moves";
    caption.textContent = description;
    canvas.textContent = description;
    picker.replaceChildren(...model.words.map(state => new Option(state, state)));
    legend.replaceChildren(...model.disks.map(disk => {
      const item = document.createElement("span");
      item.textContent = disk.name;
      item.style.setProperty("--disk-color", "var(--hanoi-edge-" + disk.color + ")");
      return item;
    }));
    board = window.HanoiBoard.mount(boardRoot, model, {
      onMove(from, to) {
        const move = model.moves(word).find(candidate => candidate.from === from && candidate.to === to);
        if (move) pick(move.word);
      }
    });
    graph = window.HanoiGraph.mount(canvas, model, {
      onPick: pick,
      onPreview(position) {
        hovered = position;
        board.setPreview(position);
      }
    });
    show(model.initial);
  }

  function stopPlayback() {
    walk.stop();
    solve.stop();
  }

  function pick(next) {
    stopPlayback();
    setPosition(next);
  }

  function setPosition(next) {
    if (!next || next === word) return;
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
      ? model.disks[move.disk].name + " " + move.from + " → " + move.to + (distance ? "" : " · Tower complete")
      : goalStatus);
    step.disabled = distance === 0;
    goal.disabled = step.disabled;
    const destinations = model.moves(word).map(candidate => candidate.word).join(", ");
    canvas.setAttribute("aria-label", "Tower of Hanoi state graph. Selected " + word +
      ". Available moves lead to " + destinations + ".");
    graph.setState(word, {fromWord});
    board.setState(word, {fromWord});
  }

  boardRoot.addEventListener("click", stopPlayback, {capture: true});
  sizePicker.addEventListener("change", setSize);
  picker.addEventListener("change", () => pick(picker.value));
  step.addEventListener("click", () => pick(model.step(word)));
  document.getElementById("hanoi-reset").addEventListener("click", () => {
    stopPlayback();
    show(model.initial);
  });
  setSize();
})();
