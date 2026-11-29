(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const model = window.CayleyLabModel;
  const tabs = Array.from(document.querySelectorAll("#experiments [role=tab]"));
  const panel = byId("lab-panel");
  const primary = byId("action-primary");
  const secondary = byId("action-secondary");
  const flatCanvas = byId("shared-graph"), solidCanvas = byId("shared-solid");
  const flatButton = byId("lab-view-2d"), solidButton = byId("lab-view-3d");
  const infiniteButton = byId("lab-view-infinite"), infinitePanel = byId("lab-infinite");
  const finiteStage = flatCanvas.parentElement;
  const finiteControls = primary.parentElement;
  const modes = {
    paths: {
      title: "Find the way to 1234",
      links: [
        ["Pathfinding paper", "https://arxiv.org/abs/2502.18663"],
        ["Code & tutorials", "#project-directions", "code"]
      ]
    },
    growth: {
      title: "Count states by distance",
      links: [
        ["Graph growth paper", "https://arxiv.org/abs/2509.19162"],
        ["BFS atlas", "https://huggingface.co/datasets/TryDotAtwo/graph-bfs-atlas"]
      ]
    },
    walks: {
      title: "Walk one edge at a time",
      links: [
        ["Random walks in training", "https://arxiv.org/abs/2502.18663"],
        ["Research room", "#project-directions", "room"]
      ]
    }
  };

  let mode = "paths", spatial = false, infinite = false;
  let word = "4312";
  let startWord = word;
  let layer = model.distance(word);
  const walkHistory = [];
  const flat = window.UnifiedGraph.mount(flatCanvas, {onPick: move});
  const solid = window.UnifiedGraph.mount(solidCanvas, {onPick: move, spatial: true});

  function pick(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function setPosition(next) {
    word = next;
    layer = model.distance(word);
    render();
  }

  function move(next) {
    if (!model.neighbors(word).includes(next)) return;
    if (mode === "walks") walkHistory.push(word);
    else walkHistory.length = 0;
    setPosition(next);
  }

  function restart(next) {
    walkHistory.length = 0;
    if (next !== model.goal) startWord = next;
    setPosition(next);
  }

  function setLinks(links) {
    const nodes = links.map(([text, href, direction]) => {
      const a = document.createElement("a");
      a.href = href;
      a.textContent = text;
      if (direction) a.dataset.direction = direction;
      if (href.startsWith("https:")) {
        const arrow = document.createElement("span");
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = " ↗";
        a.append(arrow);
      }
      return a;
    });
    byId("lab-resources").replaceChildren(...nodes);
  }

  function selectMode(next) {
    if (!Object.hasOwn(modes, next)) return;
    mode = next;
    for (const tab of tabs) {
      const selected = tab.dataset.mode === mode;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected) panel.setAttribute("aria-labelledby", tab.id);
    }
    panel.dataset.view = mode;
    setProjection(spatial ? "3d" : "2d");
  }

  function render() {
    const distance = model.distance(word);
    const path = model.path(word);
    const status = word + " · " + (distance ? distance + (distance === 1 ? " swap away" : " swaps away") : "solved");
    let caption, action, other;
    secondary.disabled = false;
    switch (mode) {
      case "paths":
        caption = spatial ? "The orange path reaches 1234 in the fewest swaps. Drag to rotate." :
          "Each ring is one swap farther from the sorted order.";
        action = distance ? "Step toward 1234" : "Replay path";
        other = "New start";
        break;
      case "growth": {
        const count = model.layers[layer].length;
        caption = "Layer " + layer + " contains " + count + (count === 1 ? " state" : " states") +
          (layer === 0 ? " — the solved order." : ", each " + layer + (layer === 1 ? " swap" : " swaps") + " from 1234.");
        action = layer === model.layers.length - 1 ? "Back to center" : "Next layer";
        other = "Previous layer";
        secondary.disabled = layer === 0;
        break;
      }
      case "walks":
        caption = walkHistory.length
          ? walkHistory.at(-1) + " → " + word + ". Pick a purple neighbor for your next step."
          : "The three purple neighbors are one swap away. Tap one to move there.";
        action = "Take a random step";
        other = "Undo step";
        secondary.disabled = walkHistory.length === 0;
        break;
    }
    byId("lab-status").textContent = status;
    byId("lab-caption").textContent = caption;
    primary.textContent = action;
    secondary.textContent = other;
    const trail = mode === "walks" ? [...walkHistory.slice(-3), word] : [];
    const state = {word, path, layer, mode, trail};
    flat.setView(state);
    solid.setView(state);
  }

  function setProjection(next) {
    infinite = next === "infinite";
    if (!infinite) spatial = next === "3d";
    flatCanvas.hidden = spatial;
    solidCanvas.hidden = !spatial;
    finiteStage.hidden = finiteControls.hidden = byId("lab-caption").hidden = infinite;
    infinitePanel.hidden = !infinite;
    flatButton.setAttribute("aria-pressed", String(!infinite && !spatial));
    solidButton.setAttribute("aria-pressed", String(!infinite && spatial));
    infiniteButton.setAttribute("aria-pressed", String(infinite));
    byId("lab-title").textContent = infinite ? "An infinite graph" : modes[mode].title;
    if (infinite) {
      byId("lab-status").textContent = "Hyperbolic tiling · {7,3}";
      setLinks([["Puzzles as graphs", "#graph-views"], ["Graph gallery", "#gallery"]]);
    } else {
      setLinks(modes[mode].links);
      render();
    }
  }
  flatButton.addEventListener("click", () => setProjection("2d"));
  solidButton.addEventListener("click", () => setProjection("3d"));
  infiniteButton.addEventListener("click", () => setProjection("infinite"));

  primary.addEventListener("click", () => {
    if (mode === "growth") {
      layer = (layer + 1) % model.layers.length;
      render();
    } else if (mode === "walks") {
      move(pick(model.neighbors(word)));
    } else if (word === model.goal) {
      restart(startWord);
    } else {
      move(model.path(word)[1]);
    }
  });

  secondary.addEventListener("click", () => {
    if (mode === "growth") {
      layer = Math.max(0, layer - 1);
      render();
    } else if (mode === "walks") {
      if (walkHistory.length) setPosition(walkHistory.pop());
    } else {
      restart(pick(model.words.filter(next => next !== word && model.distance(next) >= 2)));
    }
  });

  function activateTab(tab) {
    selectMode(tab.dataset.mode);
    window.history.replaceState(window.history.state, "", "#" + tab.id);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", event => {
      const next = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      activateTab(tabs[next]);
      tabs[next].focus();
    });
  });

  document.addEventListener("click", event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a");
    if (link?.dataset.direction) window.CayleyDirectory.select(link.dataset.direction);
    if (link?.dataset.labMode) selectMode(link.dataset.labMode);
  });

  function tabInAddress() {
    return tabs.find(tab => "#" + tab.id === window.location.hash);
  }
  window.addEventListener("hashchange", () => {
    const tab = tabInAddress();
    if (tab) selectMode(tab.dataset.mode);
  });
  selectMode(tabInAddress()?.dataset.mode || mode);
})();
