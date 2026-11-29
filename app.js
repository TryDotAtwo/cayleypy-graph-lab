(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const models = {
    permutohedron: { name: "Permutohedron", group: "S₄", move: "Swap neighbors", rule: "Swap two neighboring entries in a permutation of four numbers." },
    cube: { name: "Cube", group: "C₂³", move: "Flip a bit", rule: "Flip one of the three bits." },
    torus: { name: "Torus", group: "C₆²", move: "Move one square", rule: "Move one square on a six-by-six grid that wraps around in both directions." }
  };
  const sheet = document.querySelector(".sheet");
  const switches = Array.from(document.querySelectorAll("[data-model]"));
  let previousState = null;
  const graph = window.CayleyGraph.mount(byId("graph"), {
    onChange({ key, vertices, edges, moves, state }) {
      const model = models[key];
      sheet.dataset.graph = key;
      byId("graph-name").textContent = model.name;
      byId("group").textContent = model.group;
      byId("stats").textContent = vertices + " vertices · " + edges + " edges";
      byId("walk-label").textContent = model.move;
      byId("state").textContent = moves && previousState ? previousState + " → " + state : "State " + state;
      previousState = state;
      byId("graph-help").textContent = model.rule + " Drag or use the arrow keys to rotate. Press Space or Enter to take a step. Home restores the starting view.";
      byId("announcement").textContent = moves ? "Move " + moves + ", state " + state + "." : model.name + ". Starting state " + state + ".";
      switches.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.model === key)));
    }
  });
  switches.forEach(button => button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "false") graph.setGraph(button.dataset.model);
  }));
  byId("walk").addEventListener("click", () => graph.step());
  byId("reset").addEventListener("click", () => graph.reset());

  const menu = byId("project-menu");
  const toggles = Array.from(document.querySelectorAll(".menu-toggle"));
  const visibleToggle = () => toggles.find(button => button.getClientRects().length);
  function setMenu(open) {
    menu.hidden = !open;
    toggles.forEach(button => button.setAttribute("aria-expanded", String(open)));
  }
  toggles.forEach(button => button.addEventListener("click", () => {
    const open = menu.hidden;
    setMenu(open);
    if (open) menu.querySelector("a").focus({ preventScroll: true });
  }));
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !event.target.closest("#project-menu,.menu-toggle")) setMenu(false);
  });
  document.addEventListener("focusin", event => {
    if (!menu.hidden && !event.target.closest("#project-menu,.menu-toggle")) setMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      setMenu(false);
      visibleToggle()?.focus();
    }
  });
  menu.addEventListener("click", event => {
    if (event.target.closest("a")) setMenu(false);
  });

  const dialog = byId("resources");
  const resources = window.CayleyResources;
  let opener;
  function showResources(key, trigger) {
    if (!Object.hasOwn(resources, key)) return;
    const group = resources[key];
    opener = trigger?.closest("#project-menu") ? visibleToggle() : trigger;
    byId("dialog-title").textContent = group.title;
    const links = group.links.map(([label, href]) => {
      const link = document.createElement("a");
      link.className = "resource-row";
      link.href = href;
      link.textContent = label;
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("class", "icon");
      icon.setAttribute("aria-hidden", "true");
      const use = document.createElementNS(icon.namespaceURI, "use");
      use.setAttribute("href", "#i-external");
      icon.append(use);
      link.append(icon);
      return link;
    });
    byId("dialog-body").replaceChildren(...links);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector(".close").focus({ preventScroll: true });
  }
  document.addEventListener("click", event => {
    const trigger = event.target.closest("a[data-dialog]");
    if (!trigger || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showResources(trigger.dataset.dialog, trigger);
  });
  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (Object.hasOwn(resources, location.hash.slice(1))) history.replaceState(null, "", location.pathname + location.search);
    opener?.focus({ preventScroll: true });
  });
  function followHash() {
    const key = location.hash.slice(1);
    if (Object.hasOwn(resources, key)) showResources(key);
  }
  window.addEventListener("hashchange", followHash);
  followHash();
})();
