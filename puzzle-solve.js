(() => {
  "use strict";

  const stepInterval = 560;

  function mount(button, {beforeStart, advance}) {
    const panel = button.closest("[role=tabpanel]");
    const label = button.textContent;
    let timer = null;

    function stop() {
      if (timer === null) return;
      window.clearInterval(timer);
      timer = null;
      button.textContent = label;
    }

    function tick() {
      if (!advance()) stop();
    }

    button.addEventListener("click", () => {
      if (timer !== null) {
        stop();
        return;
      }
      beforeStart();
      button.textContent = "Stop solving";
      timer = window.setInterval(tick, stepInterval);
      tick();
    });
    panel.addEventListener("puzzlehide", stop);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
    });
    return {stop};
  }

  window.PuzzleSolve = {mount};
})();
