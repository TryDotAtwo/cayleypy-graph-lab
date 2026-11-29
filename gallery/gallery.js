/**
 * CayleyPy Lab — статический HTML из сборки Python; расчёты в браузере (JavaScript).
 * Для записей с client_engine см. CayleyClient в cayley_runtime.js.
 */
(function () {
  "use strict";

  var DATA = window.__CAYLEY__ || { graphs: [] };
  var graphs = DATA.graphs || [];
  var RW_STORAGE_KEY = "cayley_rw_v1_";
  function loadPersistedWalk(g) {
    if (!g || !g.id) return;
    try {
      var raw = sessionStorage.getItem(RW_STORAGE_KEY + g.id);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && Array.isArray(o.start) && o.start.length) {
        g._saved_start_state = o.start;
        g._saved_return_moves = o.returnMoves;
      }
    } catch (e) {}
  }

  function savePersistedWalk(g, state = g?.start_state) {
    if (!g?.id || !state) return;
    if (!ExhibitMoves.available(g)) return;
    try {
      var path = knownSolution(g, state);
      sessionStorage.setItem(
        RW_STORAGE_KEY + g.id,
        JSON.stringify({start: state, returnMoves: path?.slice(1).map(step => step.edge)})
      );
    } catch (e) {}
  }

  graphs.forEach(function (g) {
    loadPersistedWalk(g);
  });

  graphs.forEach(function (g) {
    if (g.client_engine && window.CayleyClient) {
      CayleyClient.materialize(g);
    } else if (ExhibitMoves.available(g) && g._saved_start_state?.length === g.central_state.flat().length) {
      const stored = ExhibitMoves.replay(g, g._saved_start_state, g._saved_return_moves);
      const restored = stored && stateKeyLocal(stored.at(-1).state) === stateKeyLocal(g.central_state) ? stored : null;
      setStart(g, g._saved_start_state, restored);
      g._saved_start_state = undefined;
      g._saved_return_moves = undefined;
    }
  });

  var generatorDemoSteps = null;

  var graphPicker = document.getElementById("graphPicker");
  const initialParams = new URLSearchParams(location.search);
  var requestedId = initialParams.get("graph");
  var gi = Math.max(0, graphs.findIndex(function (graph) { return graph.id === requestedId; }));
  var revision = 0;
  var sizeObserver = null;
  var stepIdx = 0;
  var playing = false;
  var playTimer = null;
  var animT = 1;
  var animStartMs = 0;
  var ANIM_MS = 420;
  var sweepTimer = null;
  let randomFrame = null;
  let randomWalkTimer = null;
  let randomWalkTrace = null;

  function cancelSearch() {
    if (btnPlay) {
      btnPlay.dataset.busy = "0";
      btnPlay.disabled = false;
    }
    setSolverStatus("", "idle");
    var error = $("mainError");
    error.hidden = true;
    error.textContent = "";
    return ++revision;
  }

  function stopSweep() {
    if (sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
  }

  var diagramInk;
  function readDiagramColors() {
    diagramInk = document.documentElement.dataset.theme === "dark" ? "#d5cce3" : "#514a60";
  }
  readDiagramColors();
  window.addEventListener("cayley-themechange", () => {
    readDiagramColors();
    repaintDiagram();
  });

  function $(id) {
    return document.getElementById(id);
  }

  function activeGraph() {
    return graphs[gi] || null;
  }

  function hasCycleSize(graph) {
    return graph?.client_engine === "browser" &&
      (graph.id === "increasing_k_cycles" || graph.id === "consecutive_k_cycles");
  }

  function cycleSizeMax(graph) {
    return Math.min(graph.ui.n, graph.ui.k_max ?? 8);
  }

  function currentVariant() {
    var g = activeGraph();
    if (!g || !g.variants || !g.variants.length) return null;
    return g.variants[0];
  }

  function currentSteps() {
    if (generatorDemoSteps && generatorDemoSteps.length) return generatorDemoSteps;
    var v = currentVariant();
    return v && v.steps ? v.steps : [];
  }

  function knownSolution(graph, start) {
    const startKey = stateKeyLocal(start);
    const goalKey = stateKeyLocal(graph.central_state);
    if (startKey === goalKey) return [{state: start, edge: null}];
    const paths = [graph.variants?.[0]?.steps, graph._known_return, graph._play_solution_cache];
    for (const steps of paths) {
      if (!steps?.length || stateKeyLocal(steps.at(-1).state) !== goalKey) continue;
      const index = steps.findLastIndex(step => stateKeyLocal(step.state) === startKey);
      if (index >= 0) return steps.slice(index);
    }
    return null;
  }

  function rememberReturn(graph, trace) {
    const onward = knownSolution(graph, trace[0].state);
    if (!onward) return;
    const back = ExhibitMoves.reverse(graph, trace);
    if (back) graph._known_return = back.concat(onward.slice(1));
  }

  // Run the search asynchronously and ignore a result after newer user input.
  async function solutionStepsAsync(start, request) {
    if (request !== revision) return null;
    const graph = activeGraph();
    const goal = flattenStateVec(graph.central_state);
    if (!start.length || !goal.length) return null;

    const startKey = stateKeyLocal(start);
    const goalKey = stateKeyLocal(goal);
    if (startKey === goalKey) return [{state: start, edge: null}];

    let steps = knownSolution(graph, start);
    let failure = "The search did not find a path to the goal.";
    if (!steps && graph.generator_permutations?.length) {
      try {
        const [result] = await CayleyClient.buildFourVariantsAsync(
          start, goal, graph.generator_permutations, graph.generator_names || [], {graphId: graph.id}
        );
        const trace = result?.steps;
        if (!result?.error && trace?.length &&
            stateKeyLocal(trace[0].state) === startKey && stateKeyLocal(trace.at(-1).state) === goalKey) {
          steps = trace;
        } else if (result?.error) {
          failure = result.error;
        }
      } catch (error) {
        failure = "Search failed: " + error.message;
      }
    }
    if (request !== revision) return null;
    if (!steps) {
      showError(failure);
      return null;
    }
    const normalized = steps.map((step, index) => ({
      state: flattenStateVec(step.state),
      edge: index === 0 ? null : step.edge
    }));
    graph._play_solution_cache = normalized;
    return normalized;
  }

  function ease(t) {
    var x = 1 - t;
    return 1 - x * x * x * x * x;
  }

  function stopPlayback() {
    playing = false;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    if ($("btnPlay")) $("btnPlay").textContent = "Solve";
  }

  function resetAnim() {
    animT = 1;
    animStartMs = 0;
  }

  function showError(msg) {
    var text = msg || "The operation could not be completed.";
    var mainErr = $("mainError");
    if (mainErr) {
      mainErr.textContent = text;
      mainErr.hidden = false;
    }
  }

  function setSolverStatus(message, kind) {
    var el = $("solverStatus");
    if (!el) return;
    kind = kind || "idle";
    el.classList.remove("solver-status--search", "solver-status--ok", "solver-status--fail");
    if (!message) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = message;
    el.hidden = false;
    if (kind === "search") el.classList.add("solver-status--search");
    else if (kind === "ok") el.classList.add("solver-status--ok");
    else if (kind === "fail") el.classList.add("solver-status--fail");
  }

  var analogyBox = $("analogyBox");
  var rail = $("rail");
  var graphList = $("graphList");
  var stepSlider = $("stepSlider");
  var stepCap = $("stepCap");
  var edgePill = $("edgePill");
  var btnPlay = $("btnPlay");
  const btnRandomWalk = $("btnRandomWalk");
  const walkMode = $("walkMode");
  const walkLength = $("rwLen");
  var graphFilter = $("graphFilter");
  const categories = [
    ["Puzzles", ["pancake", "top_spin", "hungarian_rings", "rubik_222", "rubik_333", "pyraminx", "mini_pyramorphix"]],
    ["Rearrangements", ["coxeter", "all_transpositions", "full_reversals", "transposons", "block_interchange", "conjugacy_class", "rand_generators"]],
    ["Cycles & rotations", ["lrx", "lx", "larx", "prefix_cycles", "down_cycles", "consecutive_k_cycles", "increasing_k_cycles", "01i", "all_cycles"]],
    ["Matrix groups", ["heisenberg", "sl_fundamental"]]
  ];
  const byId = new Map(graphs.map((graph, index) => [graph.id, index]));
  const groupNodes = [];
  const catalogOrder = [];
  let moveButtons = [];
  let moveDetail;
  let previewMove = -1;
  let viewMode = "together";
  let projection = initialParams.get("projection") === "3d" ? "3d" : "2d";
  const projectionButtons = Array.from($("galleryProjections").querySelectorAll("button"));
  let positionPreview = null;
  const neighborhood = GalleryNeighborhood.create($("neighborhood"), applySingleGenerator, previewNeighbor);
  const overview = GalleryOverview.create($("galleryOverview"), selectOverviewPosition, previewOverviewPosition);

  function syncGraphList() {
    graphList.querySelectorAll(".graph-item").forEach(function (btn) {
      var on = Number(btn.dataset.index) === gi;
      btn.classList.toggle("is-active", on);
      if (on) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });
    var activeBtn = graphList.querySelector(".graph-item.is-active");
    if (activeBtn && !activeBtn.parentElement.hidden && graphList.clientHeight) {
      var itemBox = activeBtn.getBoundingClientRect();
      var listBox = graphList.getBoundingClientRect();
      if (itemBox.bottom > listBox.bottom) graphList.scrollTop += itemBox.bottom - listBox.bottom;
      if (itemBox.top < listBox.top) graphList.scrollTop += itemBox.top - listBox.top;
    }
    graphPicker.value = activeGraph().id;
  }

  const assigned = new Set(categories.flatMap(([, ids]) => ids));
  const other = graphs.filter(graph => !assigned.has(graph.id));
  if (other.length) categories.push(["Other graphs", other.map(graph => graph.id)]);
  graphPicker.replaceChildren();
  for (const [category, ids] of categories) {
    const group = document.createElement("li");
    group.className = "graph-group";
    const title = document.createElement("span");
    title.className = "graph-group-title";
    title.textContent = category;
    const list = document.createElement("ul");
    const options = document.createElement("optgroup");
    options.label = category;
    const entries = [];
    for (const id of ids) {
      const index = byId.get(id);
      if (index === undefined) continue;
      const graph = graphs[index];
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "graph-item";
      button.dataset.index = String(index);
      button.dataset.graphId = id;
      button.textContent = graph.title;
      button.addEventListener("click", () => selectGraph(index));
      item.append(button);
      list.append(item);
      options.append(new Option(graph.title, id));
      catalogOrder.push(index);
      entries.push({item, search: [graph.title, graph.id, category, graph.blurb].join(" ").toLowerCase()});
    }
    group.append(title, list);
    graphList.append(group);
    graphPicker.append(options);
    groupNodes.push({group, entries});
  }

  graphFilter.addEventListener("input", () => {
    const tokens = graphFilter.value.toLowerCase().trim().split(/\s+/);
    let total = 0;
    for (const {group, entries} of groupNodes) {
      let matches = 0;
      for (const {item, search} of entries) {
        item.hidden = !tokens.every(token => search.includes(token));
        if (!item.hidden) matches++;
      }
      group.hidden = matches === 0;
      total += matches;
    }
    $("catalogCount").textContent = total + (total === 1 ? " graph" : " graphs");
    $("graphEmpty").hidden = total !== 0;
  });
  graphPicker.addEventListener("change", function () {
    selectGraph(byId.get(graphPicker.value));
  });
  function selectGraph(index) {
    if (!graphs[index]) return;
    if (index === gi) return;
    stopRandomWalk();
    if (randomFrame) {
      const previousGraph = activeGraph();
      setStart(previousGraph, randomFrame.s1, knownSolution(previousGraph, randomFrame.s1));
    }
    gi = index;
    var url = new URL(location.href);
    url.hash = "gallery";
    url.searchParams.set("graph", graphs[gi].id);
    try { history.replaceState(history.state, "", url); } catch (_) {}
    showGraph();
  }

  function selectAdjacent(offset) {
    const catalog = graphFilter.value.trim() && graphFilter.offsetWidth
      ? catalogOrder.filter(index => !graphList.querySelector(`[data-index="${index}"]`).parentElement.hidden)
      : catalogOrder;
    if (!catalog.length) return;
    const current = catalog.indexOf(gi);
    const next = current < 0 ? (offset > 0 ? 0 : catalog.length - 1) : (current + offset + catalog.length) % catalog.length;
    selectGraph(catalog[next]);
  }

  function setView(next, writeUrl = true) {
    const together = next === "together";
    viewMode = next;
    $("viewPosition").setAttribute("aria-pressed", String(together));
    $("viewGraph").setAttribute("aria-pressed", String(!together));
    $("galleryStage").dataset.view = $("galleryDeck").dataset.view = next;
    $("neighborhood").hidden = !together;
    $("galleryOverview").hidden = together;
    $("galleryProjections").hidden = together;
    for (const button of projectionButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.overviewProjection === projection));
    }
    overview.clearPreview();
    if (!together) overview.setProjection(projection);
    setPositionPreview(null);
    syncStepUi();
    requestAnimationFrame(resizeViz);
    if (writeUrl) {
      const url = new URL(location.href);
      url.hash = "gallery";
      if (together) url.searchParams.delete("view");
      else url.searchParams.set("view", "graph");
      if (together || projection === "2d") url.searchParams.delete("projection");
      else url.searchParams.set("projection", projection);
      try { history.replaceState(history.state, "", url); } catch (_) {}
    }
  }
  $("viewPosition").addEventListener("click", () => setView("together"));
  $("viewGraph").addEventListener("click", () => setView("overview"));
  for (const button of projectionButtons) {
    button.addEventListener("click", () => {
      if (projection === button.dataset.overviewProjection) return;
      projection = button.dataset.overviewProjection;
      setView("overview");
    });
  }

  function updateGraphHeading() {
    const graph = activeGraph();
    $("currentGraphTitle").textContent = graph.title;
    analogyBox.textContent = graph.visual?.hook || graph.blurb || "";
    const fact = $("graphFact");
    fact.textContent = graph.blurb || "";
    fact.hidden = !graph.blurb || fact.textContent === analogyBox.textContent;
  }

  function beginPlaybackLoop() {
    if (playTimer) clearInterval(playTimer);
    playTimer = setInterval(function () {
      var steps = currentSteps();
      if (stepIdx >= steps.length - 1) {
        stopPlayback();
        setSolverStatus("At goal", "ok");
        return;
      }
      stepIdx++;
      stepSlider.value = String(stepIdx);
      animT = 0;
      animStartMs = Date.now();
      syncStepUi();
    }, Math.max(ANIM_MS + 80, 200));
  }


  function applySingleGenerator(genIdx) {
    const graph = activeGraph();
    if (!graph || genIdx < 0 || genIdx >= ExhibitMoves.available(graph)) return;
    const base = currentState();
    if (!base.length) return;
    const next = ExhibitMoves.apply(graph, base, genIdx);
    const edge = graph.generator_names[genIdx];
    commitTrace(graph, [{state: base, edge: null}, {state: next, edge}]);
  }

  function commitTrace(graph, trace) {
    stopRandomWalk();
    randomFrame = null;
    cancelSearch();
    setPositionPreview(null);
    stopSweep();
    stopPlayback();
    generatorDemoSteps = trace;
    rememberReturn(graph, trace);
    stepIdx = trace.length - 1;
    resetAnim();
    if (stepIdx === 1) {
      animT = 0;
      animStartMs = Date.now();
    }
    syncStepUi();
  }

  function isCurrentRoute(route, graph) {
    return route && route.graphId === graph.id &&
      stateKeyLocal(route.source) === stateKeyLocal(currentState());
  }

  function selectOverviewPosition(route) {
    const graph = activeGraph();
    if (viewMode !== "overview" || !isCurrentRoute(route, graph) || !route.moves.length) return;
    const trace = ExhibitMoves.replay(graph, currentState(), route.moves.map(id => graph.generator_names[id]));
    if (trace && stateKeyLocal(trace.at(-1).state) === stateKeyLocal(route.target)) {
      commitTrace(graph, trace);
    }
  }

  function previewNeighbor(id, data) {
    if (viewMode === "together") setPositionPreview(data, id);
  }

  function previewOverviewPosition(route) {
    if (viewMode !== "overview") return;
    const graph = activeGraph();
    if (!isCurrentRoute(route, graph) || !route.moves.length) {
      setPositionPreview(null);
      return;
    }
    const id = route.moves.length === 1 ? route.moves[0] : -1;
    const edge = id >= 0 ? graph.generator_names[id] : route.moves.length + " moves away";
    setPositionPreview({...route, edge}, id);
  }

  function setPositionPreview(data, id = -1) {
    positionPreview = data;
    previewGenerator(id);
    syncPositionStatus();
    window.Puzzle3d?.refresh();
  }

  function syncPositionStatus() {
    const status = $("positionStatus");
    const graph = activeGraph();
    const position = currentState();
    const goal = flattenStateVec(graph.central_state);
    const atGoal = stateKeyLocal(position) === stateKeyLocal(goal);
    status.classList.toggle("is-preview", Boolean(positionPreview));
    status.classList.toggle("is-goal", atGoal && !positionPreview);
    status.hidden = !positionPreview && !atGoal && graph.kind !== "permutation";
    status.textContent = positionPreview ? "Preview · " + positionPreview.edge :
      atGoal ? "At goal" : "Order " + position.map(token => token + 1).join(" ");
  }

  function previewGenerator(id) {
    previewMove = id;
    neighborhood.highlight(id);
    repaintDiagram();
    moveButtons.forEach((button, index) => button.classList.toggle("is-current", index === id));
    const graph = activeGraph();
    const state = currentState();
    if (!moveDetail || !graph) return;
    if (id < 0 || !state.length) {
      moveDetail.textContent = graph.visual?.search || "";
      return;
    }
    const next = ExhibitMoves.apply(graph, state, id);
    moveDetail.textContent = ExhibitMoves.describe(graph, id, state, next);
  }

  function renderRail() {
    var g = activeGraph();
    rail.replaceChildren();
    if (!g) return;
    const count = ExhibitMoves.available(g);
    moveButtons = [];
    const heading = document.createElement("h4");
    const movesCount = document.createElement("small");
    movesCount.textContent = " · " + count;
    heading.append("Legal moves", movesCount);
    rail.append(heading);
    var ol = document.createElement("ol");
    ol.className = "gens-ol";
    ol.setAttribute("aria-label", "Legal moves");
    g.generator_names.slice(0, count).forEach(function (name, idx) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gen-hit-btn";
      btn.textContent = name;
      btn.dataset.generator = String(idx);
      btn.addEventListener("click", () => applySingleGenerator(idx));
      btn.addEventListener("pointerenter", () => previewGenerator(idx));
      btn.addEventListener("focus", () => previewGenerator(idx));
      btn.addEventListener("blur", () => previewGenerator(-1));
      btn.addEventListener("pointerleave", () => previewGenerator(-1));
      li.append(btn);
      ol.append(li);
      moveButtons.push(btn);
    });
    if (count > 20) {
      const filter = document.createElement("input");
      filter.className = "move-filter";
      filter.type = "search";
      filter.placeholder = "Filter moves";
      filter.setAttribute("aria-label", "Filter moves");
      const empty = document.createElement("p");
      empty.className = "move-detail";
      empty.textContent = "No matching moves.";
      empty.hidden = true;
      filter.addEventListener("input", () => {
        let matches = 0;
        const query = filter.value.trim().toLowerCase();
        for (const button of moveButtons) {
          button.parentElement.hidden = !button.textContent.toLowerCase().includes(query);
          if (!button.parentElement.hidden) matches++;
        }
        empty.hidden = matches !== 0;
      });
      rail.append(filter, empty);
    }
    moveDetail = document.createElement("p");
    moveDetail.className = "move-detail";
    rail.append(ol, moveDetail);
    $("prepareCode").textContent = g.prepare_line || "";
    previewGenerator(-1);
  }

  // These models have a physical embedding for every catalog sticker and generator.
  function graphNeedsPuzzle3d(g) {
    if (!g) return false;
    var id = g.id || "";
    return id === "rubik_222" || id === "rubik_333" || id === "pyraminx" || id === "mini_pyramorphix";
  }

  function syncToolbar() {
    var g = activeGraph();
    var ui = g && g.ui ? g.ui : {};

    var baked = $("bakedParams");
    var nNoop =
      g &&
      (g.id === "rubik_222" || g.id === "rubik_333" || g.id === "pyraminx");

    var nLab = $("nRowLabel");
    var nSlider = $("nSlider");
    var nLabel = $("nLabel");

    if (nLab && nSlider && nLabel) {
      if (ui.show_n === true && g && !nNoop) {
        nLab.hidden = false;
        nSlider.min = String(ui.n_min);
        nSlider.max = String(ui.n_max);
        nSlider.value = String(ui.n);
        nSlider.disabled = !g || !g.client_engine;
        nLabel.textContent = "n=" + ui.n;
      } else {
        nLab.hidden = true;
      }
    }

    if (baked) {
      if (ui.show_n === true && g && !g.client_engine && !nNoop) {
        baked.hidden = false;
        baked.textContent =
          "n = " +
          ui.n +
          " (fixed in this example).";
      } else {
        baked.hidden = true;
        baked.textContent = "";
      }
    }

    var btnD = $("btnGensDemo");
    if (btnD) {
      btnD.disabled = !ExhibitMoves.available(g);
    }

    syncWalkControls();

    var btnRs = $("btnResetState");
    if (btnRs) {
      btnRs.disabled = !(g && g.central_state && flattenStateVec(g.central_state).length);
    }

    var btnPlayEl = $("btnPlay");
    if (btnPlayEl) {
      btnPlayEl.title = "Find and play a path to the goal";
      btnPlayEl.disabled = false;
    }

    var kLab = $("kRowLabel");
    var kSlider = $("kSlider");
    var kLabel = $("kLabel");
    if (kLab && kSlider && kLabel) {
      if (hasCycleSize(g)) {
        kLab.hidden = false;
        kSlider.min = String(ui.k_min ?? 2);
        kSlider.max = String(cycleSizeMax(g));
        kSlider.value = String(ui.k ?? 2);
        kLabel.textContent = "k=" + kSlider.value;
      } else {
        kLab.hidden = true;
      }
    }
  }

  function syncStepUi() {
    if (!randomFrame) {
      const steps = currentSteps();
      const max = Math.max(0, steps.length - 1);
      stepSlider.max = String(max);
      stepSlider.value = String(Math.min(stepIdx, max));
      stepCap.textContent = "Step " + stepIdx + " / " + max;
      edgePill.textContent = stepIdx === 0 ? "Start" : "Move " + (steps[stepIdx]?.edge || "—");
    }
    var current = activeGraph();
    const position = currentState();
    if (current && position.length) {
      $("p5host").setAttribute("aria-label", current.title + ". Step " + stepIdx + ". Position " + position.join(", "));
      if (positionPreview && (positionPreview.graphId !== current.id ||
          stateKeyLocal(positionPreview.source) !== stateKeyLocal(position))) {
        positionPreview = null;
        previewMove = -1;
      }
      if (viewMode === "together") neighborhood.update(current, position);
      else overview.update(current, position);
      syncPositionStatus();
      previewGenerator(previewMove);
    }
    window.Puzzle3d?.refresh();
  }

  function showGraph() {
    randomFrame = null;
    cancelSearch();
    stopSweep();
    generatorDemoSteps = null;

    var g = activeGraph();
    if (g) {
      g._play_solution_cache = null;
    }

    syncGraphList();
    stepIdx = 0;
    resetAnim();
    stopPlayback();

    positionPreview = null;
    updateGraphHeading();
    renderRail();
    syncStepUi();
    syncToolbar();
    restartVisualization();

    savePersistedWalk(g);
  }

  function flattenStateVec(v) {
    if (!v) return [];
    if (typeof v[0] !== "object" || v[0] === null) {
      return Array.isArray(v) ? v.slice() : [];
    }
    return v.flat ? v.flat() : [].concat.apply([], v);
  }
  function stateKeyLocal(v) {
    var flat = flattenStateVec(v);
    return flat.join(",");
  }


  // Moves start from the committed position, even while its animation is playing.
  function currentState() {
    var g = activeGraph();
    if (!g) return [];
    if (randomFrame) return randomFrame.s1;
    return flattenStateVec(currentSteps()[stepIdx]?.state ?? g.start_state);
  }

  function getPositionFrame() {
    if (animStartMs > 0) {
      animT = Math.min(1, (Date.now() - animStartMs) / ANIM_MS);
      if (animT >= 1) {
        animT = 1;
        animStartMs = 0;
      }
    }
    if (randomFrame) return {...randomFrame, t: ease(animT)};
    var steps = currentSteps();
    if (!steps.length) return { s0: [], s1: [], t: 1, edge: null };
    var s0 = stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state;
    var s1 = steps[stepIdx].state;
    var edge = stepIdx > 0 ? steps[stepIdx].edge : null;
    return {
      s0: flattenStateVec(s0),
      s1: flattenStateVec(s1),
      t: ease(animT),
      edge: edge,
    };
  }

  function getDisplayedFrame() {
    if (positionPreview) {
      const {target} = positionPreview;
      return {s0: target, s1: target, t: 1, edge: null, preview: true};
    }
    return getPositionFrame();
  }

  function restartVisualization() {
    if (sizeObserver) { sizeObserver.disconnect(); sizeObserver = null; }
    if (window.Puzzle3d && Puzzle3d.dispose) Puzzle3d.dispose();
    if (p5Ref) {
      try {
        p5Ref.remove();
      } catch (e1) {}
      p5Ref = null;
    }
    var host = $("p5host");
    if (host) host.innerHTML = "";
    startSketch();
  }

  btnPlay.addEventListener("click", function () {
    stopRandomWalk();
    if (btnPlay.dataset.busy === "1") return;

    if (playing) {
      playing = false;
      btnPlay.textContent = "Solve";
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      return;
    }

    var displayed = currentState();
    var request = cancelSearch();
    stopSweep();

    btnPlay.dataset.busy = "1";
    btnPlay.disabled = true;
    const routeKnown = Boolean(knownSolution(activeGraph(), displayed));
    if (!routeKnown) setSolverStatus("Searching for a path to the goal…", "search");
    setPositionPreview(null);

    setTimeout(function () {
      solutionStepsAsync(displayed, request)
        .then(function (sol) {
        if (request !== revision) return;
        if (sol === null) {
          setSolverStatus("The search did not find a solution.", "fail");
          playing = false;
          btnPlay.textContent = "Solve";
          return;
        }
        if (!sol.length) {
          setSolverStatus("No moves are available to play.", "fail");
          showError("The search did not find a solution.");
          playing = false;
          btnPlay.textContent = "Solve";
          return;
        }

        const moves = sol.length - 1;
        if (!moves) {
          setSolverStatus("Already at the goal.", "ok");
          return;
        }
        const route = routeKnown ? "Playing a known route" : "Playing a found route";
        setSolverStatus(route + " · " + moves + (moves === 1 ? " move" : " moves"), "ok");

        randomFrame = null;
        generatorDemoSteps = sol;
        stepIdx = 0;
        animT = 0;
        animStartMs = Date.now();
        syncStepUi();
        playing = true;
        btnPlay.textContent = "Pause";
        beginPlaybackLoop();
        })
        .catch(function (err) {
        if (request !== revision) return;
        var em = err && err.message ? err.message : String(err);
        setSolverStatus("Error: " + em, "fail");
        showError("Could not start playback: " + em);
        playing = false;
        btnPlay.textContent = "Solve";
        })
        .finally(function () {
        if (request !== revision) return;
        btnPlay.dataset.busy = "0";
        btnPlay.disabled = false;
        });
    }, 0);
  });


  $("btnPrev").addEventListener("click", () => selectAdjacent(-1));
  $("btnNext").addEventListener("click", () => selectAdjacent(1));

  stepSlider.addEventListener("input", function () {
    stopRandomWalk();
    randomFrame = null;
    cancelSearch();
    stopSweep();
    stopPlayback();
    setPositionPreview(null);
    stepIdx = Number(stepSlider.value);
    resetAnim();
    syncStepUi();
  });

  var speedSlider = $("speedSlider");
  function syncSpeedLabel() {
    if (!speedSlider) return;
    ANIM_MS = 200 + Number(speedSlider.value) * 7;
    $("speedLabel").textContent = ANIM_MS + " ms";
  }
  if (speedSlider) {
    speedSlider.addEventListener("input", syncSpeedLabel);
    syncSpeedLabel();
  }

  function runGeneratorSweep() {
    stopRandomWalk();
    cancelSearch();
    var g = activeGraph();
    if (!g || !ExhibitMoves.available(g)) return;
    stopPlayback();
    stopSweep();
    var st = currentState();
    if (!st || !st.length) return;
    st = st.slice();
    var steps = [{ state: st.slice(), edge: null }];
    var names = g.generator_names || [];
    for (var i = 0; i < ExhibitMoves.available(g); i++) {
      st = ExhibitMoves.apply(g, st, i);
      steps.push({ state: st.slice(), edge: names[i] || "g" + i });
    }
    rememberReturn(g, steps);
    randomFrame = null;
    generatorDemoSteps = steps;
    stepIdx = 0;
    animT = 0;
    animStartMs = Date.now();
    syncStepUi();
    var tick = Math.max(ANIM_MS + 120, 280);
    sweepTimer = setInterval(function () {
      if (!generatorDemoSteps || stepIdx >= generatorDemoSteps.length - 1) {
        stopSweep();
        return;
      }
      stepIdx++;
      animT = 0;
      animStartMs = Date.now();
      syncStepUi();
    }, tick);
  }

  function setStart(graph, state, path) {
    graph.start_state = state;
    graph.steps = path || [{state, edge: null}];
    graph.variants = [{steps: graph.steps}];
    graph.path_gen_ids = path ? path.slice(1).map(step => graph.generator_names.indexOf(step.edge)) : null;
    graph.path_string = path ? path.slice(1).map(step => step.edge).join(".") : null;
    graph._play_solution_cache = null;
  }

  function syncWalkControls() {
    const walking = randomWalkTrace !== null;
    const available = ExhibitMoves.available(activeGraph()) > 0;
    btnRandomWalk.disabled = !available;
    btnRandomWalk.textContent = walking ? "Stop walk" : "Random walk";
    walkMode.disabled = !available || walking;
    $("rwRowLabel").hidden = !available || walkMode.value !== "fixed";
  }

  function stopRandomWalk() {
    if (!randomWalkTrace) return;
    clearTimeout(randomWalkTimer);
    randomWalkTimer = null;
    const graph = activeGraph();
    rememberReturn(graph, randomWalkTrace);
    randomWalkTrace = null;
    savePersistedWalk(graph, randomFrame.s1);
    syncWalkControls();
    setSolverStatus("", "idle");
  }

  function showWalkPosition(from, to, edge, animate) {
    setPositionPreview(null);
    randomFrame = {s0: from, s1: to, edge};
    animT = animate ? 0 : 1;
    animStartMs = animate ? Date.now() : 0;
    syncStepUi();
  }

  function runRandomWalk() {
    if (randomWalkTrace) {
      stopRandomWalk();
      return;
    }
    const graph = activeGraph();
    const moves = ExhibitMoves.available(graph);
    const start = currentState();
    if (!moves || !start.length) return;
    const fixed = walkMode.value === "fixed";
    if (fixed && !walkLength.reportValidity()) return;

    cancelSearch();
    stopPlayback();
    stopSweep();
    if (fixed) {
      const length = walkLength.valueAsNumber;
      const seed = globalThis.crypto?.getRandomValues(new Uint32Array(1))[0] ??
        Math.floor(Math.random() * 0x100000000);
      const trace = CayleyClient.randomWalkTrace(start, graph.generator_names, seed, length,
        (state, index) => ExhibitMoves.apply(graph, state, index));
      const end = trace.at(-1).state;
      rememberReturn(graph, trace);
      showWalkPosition(end, end, null, false);
      savePersistedWalk(graph, end);
      setSolverStatus("Random walk complete · " + length + (length === 1 ? " move" : " moves"), "ok");
      return;
    }

    // Keep the walk separate from the playback timeline. Build its return path once on stopping.
    randomWalkTrace = [{state: start, edge: null}];
    syncWalkControls();
    setSolverStatus("Random walk running…", "search");
    function advance() {
      const from = currentState();
      const move = Math.floor(Math.random() * moves);
      const state = ExhibitMoves.apply(graph, from, move);
      const edge = graph.generator_names[move];
      randomWalkTrace.push({state, edge});
      showWalkPosition(from, state, edge, true);
      randomWalkTimer = setTimeout(advance, ANIM_MS + 120);
    }
    advance();
  }

  function rebuildGraph(graph) {
    stopRandomWalk();
    randomFrame = null;
    cancelSearch();
    stopPlayback();
    stopSweep();
    graph._play_solution_cache = null;
    graph._known_return = null;
    CayleyClient.materialize(graph);
    generatorDemoSteps = null;
    stepIdx = 0;
    resetAnim();
    renderRail();
    syncStepUi();
    syncToolbar();
    requestAnimationFrame(resizeViz);
    savePersistedWalk(graph);
  }

  $("nSlider").addEventListener("input", event => {
    const graph = activeGraph();
    if (graph?.client_engine !== "browser" || !graph.ui?.show_n) return;
    graph.ui.n = Number(event.target.value);
    if (hasCycleSize(graph)) graph.ui.k = Math.min(graph.ui.k ?? 2, cycleSizeMax(graph));
    rebuildGraph(graph);
  });

  $("kSlider").addEventListener("input", event => {
    const graph = activeGraph();
    if (!hasCycleSize(graph)) return;
    graph.ui.k = Math.min(Number(event.target.value), cycleSizeMax(graph));
    rebuildGraph(graph);
  });

  walkMode.addEventListener("change", syncWalkControls);
  walkLength.addEventListener("keydown", event => {
    if (event.key === "Enter") runRandomWalk();
  });

  var btnGenDemo = $("btnGensDemo");
  if (btnGenDemo) btnGenDemo.addEventListener("click", runGeneratorSweep);
  btnRandomWalk.addEventListener("click", runRandomWalk);

  function resetGraphState() {
    stopRandomWalk();
    randomFrame = null;
    cancelSearch();
    var g = activeGraph();
    if (!g) return;

    stopPlayback();
    stopSweep();

    generatorDemoSteps = null;
    g._play_solution_cache = null;

    var center = flattenStateVec(g.central_state);
    if (!center.length) return;

    generatorDemoSteps = [{ state: center.slice(), edge: null }];
    if (ExhibitMoves.available(g)) {
      setStart(g, center, generatorDemoSteps);
      g._known_return = null;
    }

    stepIdx = 0;
    animT = 1;
    animStartMs = 0;

    syncStepUi();
    savePersistedWalk(g);
  }

  var btnResetState = $("btnResetState");
  if (btnResetState) btnResetState.addEventListener("click", resetGraphState);

  function drawPermTheme(p, theme, before, current, progress, edge, preview) {
    window.CayleyPermutationDiagrams.draw(p, activeGraph(), before, current, progress, edge, preview);
  }

  function coerceMatrixRows(mat) {
    if (Array.isArray(mat[0])) {
      return mat;
    }
    var flat = mat;
    var n = flat.length;
    var s = Math.round(Math.sqrt(n));
    if (s * s !== n) {
      return [flat];
    }
    var out = [];
    for (var i = 0; i < s; i++) {
      out.push(flat.slice(i * s, i * s + s));
    }
    return out;
  }

  function drawMatrixPanel(p, rows, ox, oy, cell, before) {
    p.rectMode(p.CORNER);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(Math.min(20, cell * 0.42));
    for (var r = 0; r < rows.length; r++) {
      for (var c = 0; c < rows[r].length; c++) {
        var v = rows[r][c];
        var changed = before && before[r][c] !== v;
        p.strokeWeight(changed ? 2 : 1);
        p.stroke(changed ? "#f5bf61" : "#6c6584");
        p.fill(changed ? "#463757" : "#303046");
        p.rect(ox + c * cell, oy + r * cell, cell - 2, cell - 2, 6);
        p.fill(255);
        p.noStroke();
        p.text(String(v), ox + c * cell + cell / 2 - 1, oy + r * cell + cell / 2 - 1);
      }
    }
  }

  function drawMatrixTheme(p, mat0, mat1, edge, preview) {
    var f0 = coerceMatrixRows(mat0);
    var f1 = coerceMatrixRows(mat1);
    var rows = f0.length;
    var cols = f0[0].length;
    var gap = 46;
    var cell = Math.min((p.width - (edge ? gap + 24 : 28)) / ((edge ? 2 : 1) * cols),
      (p.height - 69) / rows, edge ? 51 : 61);
    var panelWidth = cols * cell;
    var y = (p.height - rows * cell) / 2 + 8;
    var left = (p.width - panelWidth) / 2;
    var right = left;
    if (edge) {
      left = (p.width - gap) / 2 - panelWidth;
      right = (p.width + gap) / 2;
      drawMatrixPanel(p, f0, left, y, cell);
    }
    drawMatrixPanel(p, f1, right, y, cell, edge ? f0 : null);
    p.fill(diagramInk);
    p.noStroke();
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(12);
    if (edge) {
      p.text(preview ? "Current" : "Before", left + panelWidth / 2, y - 15);
      p.text(preview ? "Next" : "After", right + panelWidth / 2, y - 15);
      p.textSize(20);
      p.text("→", p.width / 2, y + rows * cell / 2);
    } else {
      p.text("Current matrix", right + panelWidth / 2, y - 15);
    }
  }

  function canvasDims(host) {
    var w = Math.max(host.clientWidth || 400, 200);
    var ch = host.clientHeight;
    if (!ch || ch < 48) {
      ch = Math.floor(window.innerHeight * 0.58);
    }
    var h = Math.max(160, ch - 4);
    if (h > 1400) h = 1400;
    return { w: w, h: h };
  }

  var p5Ref = null;

  function repaintDiagram() {
    if (p5Ref) p5Ref.loop();
  }

  function resizeP5Canvas() {
    var host = $("p5host");
    if (!p5Ref || !host || host.hidden) return;
    var d = canvasDims(host);
    if (p5Ref.width !== d.w || p5Ref.height !== d.h) p5Ref.resizeCanvas(d.w, d.h);
    repaintDiagram();
  }

  function resizeViz() {
    var host = $("p5host");
    if (!host || host.hidden) return;
    if (window.Puzzle3d && Puzzle3d.isActive && Puzzle3d.isActive()) {
      Puzzle3d.resize(host);
    } else {
      resizeP5Canvas();
    }
  }

  function drawStickerPositions(p, before, current) {
    var cols = current.length > 36 ? 9 : 8;
    var rows = Math.ceil(current.length / cols);
    var cell = Math.min(36, (p.width - 24) / cols, (p.height - 56) / rows);
    var left = (p.width - cols * cell) / 2;
    var top = (p.height - rows * cell) / 2 + 8;
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(12);
    p.noStroke();
    p.fill(diagramInk);
    p.text("Sticker positions", p.width / 2, top - 16);
    p.rectMode(p.CORNER);
    p.textSize(cell * 0.43);
    for (var i = 0; i < current.length; i++) {
      var x = left + (i % cols) * cell;
      var y = top + Math.floor(i / cols) * cell;
      var changed = current[i] !== before[i];
      p.stroke(changed ? "#f5bf61" : "#6c6584");
      p.strokeWeight(changed ? 2 : 1);
      p.fill(changed ? "#463757" : "#303046");
      p.rect(x, y, cell - 3, cell - 3, 4);
      p.noStroke();
      p.fill(255);
      p.text(String(current[i]), x + (cell - 3) / 2, y + (cell - 3) / 2);
    }
  }

  function startSketch() {
    var host = $("p5host");
    if (!host) return;
    host.innerHTML = "";
    var g = activeGraph();
    if (window.ResizeObserver) {
      sizeObserver = new ResizeObserver(resizeViz);
      sizeObserver.observe(host);
    }
    if (g && graphNeedsPuzzle3d(g) && window.Puzzle3d) {
      try {
        Puzzle3d.mount(host, {graphId: g.id, getState: getDisplayedFrame});
        requestAnimationFrame(resizeViz);
        return;
      } catch (error) {
        // Keep the labeled position visible when physical geometry is unavailable.
        Puzzle3d.dispose();
        host.replaceChildren();
      }
    }
    new p5(function (p) {
      p5Ref = p;
      p.setup = function () {
        var d = canvasDims(host);
        p.createCanvas(d.w, d.h);
        p.textFont("Bricolage, Segoe UI, sans-serif");
        p.frameRate(30);
      };
      p.windowResized = function () {
        resizeP5Canvas();
      };
      p.draw = function () {
        var g2 = activeGraph();
        if (host.hidden) {
          p.noLoop();
          return;
        }
        const {s0, s1, t, edge, preview: isNeighborPreview} = getDisplayedFrame();
        if (!g2 || !s1.length) {
          p.clear();
          p.fill(diagramInk);
          p.noStroke();
          p.textAlign(p.CENTER, p.CENTER);
          p.text("No steps to display", p.width / 2, p.height / 2);
          p.noLoop();
          return;
        }
        const preview = !isNeighborPreview && t >= 1 && previewMove >= 0 ? {
          edge: g2.generator_names[previewMove],
          target: ExhibitMoves.apply(g2, s1, previewMove)
        } : null;
        p.clear();
        if (g2.kind === "permutation") {
          drawPermTheme(p, g2.visual?.theme || "bars", s0, s1, t, edge, preview);
        } else if (g2.kind === "matrix") {
          if (preview) drawMatrixTheme(p, s1, preview.target, preview.edge, true);
          else drawMatrixTheme(p, s0, s1, edge, false);
        } else {
          drawStickerPositions(p, s0, s1);
        }
        if (isNeighborPreview || animT >= 1) p.noLoop();
      };
    }, host);
    requestAnimationFrame(resizeViz);
  }

  showGraph();
  const requestedView = initialParams.get("view");
  setView(["graph", "infinite", "overview"].includes(requestedView) ? "overview" : "together", false);
})();
