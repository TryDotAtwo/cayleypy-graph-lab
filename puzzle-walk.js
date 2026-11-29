(() => {
  "use strict";

  const stepInterval = 850;

  function mount(button, advance) {
    const panel = button.closest("[role=tabpanel]");
    let timer = null;

    function stop() {
      if (timer === null) return;
      window.clearInterval(timer);
      timer = null;
      button.classList.remove("is-walking");
      button.textContent = "Random walk";
    }

    button.addEventListener("click", () => {
      if (timer !== null) {
        stop();
        return;
      }
      button.classList.add("is-walking");
      button.textContent = "Stop walk";
      timer = window.setInterval(advance, stepInterval);
      advance();
    });
    panel.addEventListener("puzzlehide", stop);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
    });
    return {stop};
  }

  window.PuzzleWalk = {mount};
})();
