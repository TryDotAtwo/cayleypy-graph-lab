(() => {
  "use strict";

  const tabs = Array.from(document.querySelectorAll("#puzzles-as-graphs .example-tabs [role=tab]"));

  function select(tab) {
    for (const button of tabs) {
      const active = button === tab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      if (!active && !panel.hidden) panel.dispatchEvent(new Event("puzzlehide"));
      panel.hidden = !active;
    }
    document.dispatchEvent(new CustomEvent("puzzle-example-change", {
      detail: {key: tab.id.slice("example-".length)}
    }));
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", event => {
      const target = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      select(tabs[target]);
      tabs[target].focus();
    });
  });

  document.querySelectorAll("[data-puzzle-tab]").forEach(link => {
    const tab = tabs.find(button => button.id === link.dataset.puzzleTab);
    if (tab) link.addEventListener("click", () => select(tab));
  });

  function selectLinkedTab() {
    const tab = tabs.find(button => "#" + button.id === location.hash);
    if (tab) select(tab);
  }

  window.addEventListener("hashchange", selectLinkedTab);
  selectLinkedTab();
})();
