(() => {
  "use strict";
  const root = document.getElementById("project-directions");
  if (!root) return;

  const tabs = Array.from(root.querySelectorAll("[role='tab'][data-direction]"));
  const panels = root.querySelectorAll("[role='tabpanel']");

  function select(key) {
    const selected = tabs.find(tab => tab.dataset.direction === key);
    if (!selected) return false;
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.id !== selected.getAttribute("aria-controls");
    return true;
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab.dataset.direction));
    tab.addEventListener("keydown", event => {
      let next;
      switch (event.key) {
        case "ArrowRight": next = index + 1; break;
        case "ArrowLeft": next = index - 1; break;
        case "ArrowDown": next = index + 3; break;
        case "ArrowUp": next = index - 3; break;
        case "Home": next = 0; break;
        case "End": next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      select(target.dataset.direction);
      target.focus();
    });
  });
  window.CayleyDirectory = { select };
})();
