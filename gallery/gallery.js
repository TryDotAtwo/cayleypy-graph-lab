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

  function savePersistedWalk(g) {
    if (!g || !g.id || !g.start_state) return;
    if (!g.client_engine && !(g.kind === "vector" && g.generator_permutations)) return;
    try {
      var st = g.start_state;
      var path = knownSolution(g, st);
      sessionStorage.setItem(
        RW_STORAGE_KEY + g.id,
        JSON.stringify({start: st, returnMoves: path?.slice(1).map(step => step.edge)})
      );
    } catch (e) {}
  }

  graphs.forEach(function (g) {
    loadPersistedWalk(g);
  });

  graphs.forEach(function (g) {
    if (g.client_engine && window.CayleyClient) {
      CayleyClient.materialize(g);
    } else if (
      g.kind === "vector" &&
      g.generator_permutations &&
      g.generator_permutations.length &&
      g._saved_start_state &&
      window.CayleyClient
    ) {
      if (g._saved_start_state.length === g.central_state.length) {
        const restored = CayleyClient.storedReturnPath(g._saved_start_state, g.central_state,
          g.generator_permutations, g.generator_names, g._saved_return_moves);
        setStart(g, g._saved_start_state, restored);
      }
      g._saved_start_state = undefined;
      g._saved_return_moves = undefined;
    }
  });

  var generatorDemoSteps = null;

  var graphPicker = document.getElementById("graphPicker");
  var requestedId = new URLSearchParams(location.search).get("graph");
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

  var PAL = [
    "#ff9877", "#b09bdc", "#efc477", "#8baee2", "#99c5a6", "#ed9cba",
    "#82c4bf", "#d6aa87", "#b8abd9", "#f6ad7b", "#b9cd82", "#94a5d3"
  ];
  var diagramInk;
  function readDiagramColors() {
    diagramInk = document.documentElement.dataset.theme === "dark" ? "#d5cce3" : "#514a60";
  }
  readDiagramColors();
  window.addEventListener("cayley-themechange", readDiagramColors);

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
    const back = CayleyClient.reverseTrace(trace, graph.generator_permutations, graph.generator_names);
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

  /** Индекс элемента со значением val (0..n-1). Раньше при промахе возвращали 0 — фишки накладывались на слот 0. */
  function indexOfVal(arr, val) {
    if (!arr || !arr.length) return -1;
    var t = Number(val);
    var i;
    for (i = 0; i < arr.length; i++) {
      if (Number(arr[i]) === t) return i;
    }
    for (i = 0; i < arr.length; i++) {
      if (String(arr[i]) === String(val)) return i;
    }
    return -1;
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

  function syncGraphList() {
    var items = graphList.querySelectorAll(".graph-item");
    items.forEach(function (btn, i) {
      var on = i === gi;
      btn.classList.toggle("is-active", on);
      if (on) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });
    var activeBtn = graphList.querySelector(".graph-item.is-active");
    if (activeBtn && graphList.clientHeight) {
      var itemBox = activeBtn.getBoundingClientRect();
      var listBox = graphList.getBoundingClientRect();
      if (itemBox.bottom > listBox.bottom) graphList.scrollTop += itemBox.bottom - listBox.bottom;
      if (itemBox.top < listBox.top) graphList.scrollTop += itemBox.top - listBox.top;
    }
    graphPicker.value = activeGraph().id;
  }

  graphs.forEach(function (g, i) {
    var li = document.createElement("li");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "graph-item";
    btn.setAttribute("data-index", String(i));
    btn.textContent = g.title;
    btn.addEventListener("click", function () { selectGraph(i); });
    li.appendChild(btn);
    graphList.appendChild(li);
  });

  graphPicker.replaceChildren(...graphs.map(function (g) { return new Option(g.title, g.id); }));
  graphPicker.addEventListener("change", function () {
    selectGraph(graphs.findIndex(function (g) { return g.id === graphPicker.value; }));
  });
  function selectGraph(index) {
    if (index < 0 || index >= graphs.length) return;
    gi = index;
    var url = new URL(location.href);
    url.searchParams.set("graph", graphs[gi].id);
    try { history.replaceState(history.state, "", url); } catch (_) {}
    showGraph();
  }

  function beginPlaybackLoop() {
    if (playTimer) clearInterval(playTimer);
    playTimer = setInterval(function () {
      var steps = currentSteps();
      if (stepIdx >= steps.length - 1) {
        stopPlayback();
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
    cancelSearch();
    var g = activeGraph();
    if (!g || !g.generator_permutations || !window.CayleyClient) return;
    var perm = g.generator_permutations[genIdx];
    if (!perm) return;
    var base = currentState();
    if (!base.length) return;
    stopSweep();
    generatorDemoSteps = null;
    var next = CayleyClient.applyPerm(base, perm);
    var nm = (g.generator_names || [])[genIdx] || "g" + genIdx;
    generatorDemoSteps = [{ state: base, edge: null }, { state: next, edge: nm }];
    rememberReturn(g, generatorDemoSteps);
    stepIdx = 1;
    animT = 0;
    animStartMs = Date.now();
    stopPlayback();
    syncStepUi();
  }

  function renderRail() {
    var g = activeGraph();
    rail.innerHTML = "";
    if (!g) return;

    var p1 = document.createElement("div");
    p1.className = "panel";
    var available = g.generator_permutations && g.generator_permutations.length;
    p1.innerHTML = available ? "<h3>Try a generator</h3>" : "<h3>Generators in this example</h3>";
    var ol = document.createElement("ol");
    ol.className = "gens-ol gens-ol--compact";
    (g.generator_names || []).forEach(function (name, idx) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gen-hit-btn";
      btn.textContent = name;
      if (available) btn.addEventListener("click", function () { applySingleGenerator(idx); });
      btn.disabled = !(available && g.generator_permutations[idx]);
      li.appendChild(btn);
      ol.appendChild(li);
    });
    p1.appendChild(ol);
    rail.appendChild(p1);

    var p4 = document.createElement("details");
    p4.className = "panel";
    p4.innerHTML = "<summary>Open in Python</summary>";
    var pr = document.createElement("div");
    pr.className = "prepare";
    pr.textContent = g.prepare_line || "";
    p4.appendChild(pr);
    var pl = document.createElement("div");
    pl.className = "prepare-links";
    var a1 = document.createElement("a");
    a1.href = "https://github.com/cayleypy/cayleypy";
    a1.target = "_blank";
    a1.rel = "noopener";
    a1.textContent = "GitHub";
    var a2 = document.createElement("a");
    a2.href = "https://cayleypy.github.io/cayleypy-docs/";
    a2.target = "_blank";
    a2.rel = "noopener";
    a2.textContent = "Documentation";
    pl.appendChild(a1);
    pl.appendChild(a2);
    p4.appendChild(pl);
    rail.appendChild(p4);
  }

  // These models have a physical embedding for every catalog sticker and generator.
  function graphNeedsPuzzle3d(g) {
    if (!g) return false;
    var id = g.id || "";
    return id === "rubik_222" || id === "rubik_333" || id === "pyraminx";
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
      btnD.disabled = !(g && g.generator_permutations && g.generator_permutations.length);
    }

    var rwLab = $("rwRowLabel");
    var rwBtn = $("btnRandomWalk");
    var rwOk =
      g &&
      g.generator_permutations &&
      g.generator_permutations.length &&
      (g.client_engine === "browser" || g.kind === "vector");

    if (rwLab) rwLab.hidden = !rwOk;
    if (rwBtn) rwBtn.disabled = !rwOk;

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
    var steps = currentSteps();
    var max = Math.max(0, steps.length - 1);
    stepSlider.max = String(max);
    stepSlider.value = String(Math.min(stepIdx, max));
    stepCap.textContent = "Step " + stepIdx + " / " + max;
    var row = steps[stepIdx];
    var e = row && row.edge;
    edgePill.textContent = stepIdx === 0 ? "Start" : "Move " + (e || "—");
    var current = activeGraph();
    if (row && current) $("p5host").setAttribute("aria-label", current.title + ". Step " + stepIdx + ". Position " + flattenStateVec(row.state).join(", "));
    window.Puzzle3d?.refresh();
  }

  function showGraph() {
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

    $("currentGraphTitle").textContent = g.title;
    analogyBox.textContent = g.visual && g.visual.hook || g.blurb || "";
    renderRail();
    syncStepUi();
    syncToolbar();
    restartVisualization();

    if (g && (g.client_engine || (g.kind === "vector" && g.generator_permutations))) {
      savePersistedWalk(g);
    }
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
    return flattenStateVec(currentSteps()[stepIdx]?.state ?? g.start_state);
  }

  function getRubikTweenState() {
    if (animStartMs > 0) {
      animT = Math.min(1, (Date.now() - animStartMs) / ANIM_MS);
      if (animT >= 1) {
        animT = 1;
        animStartMs = 0;
      }
    }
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
    setSolverStatus("Searching for a path to the goal…", "search");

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

        var moves = Math.max(0, sol.length - 1);
        setSolverStatus(
          moves === 0
            ? "Already at the goal."
            : "Playing a path of " + moves + " moves.",
          "ok"
        );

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


  $("btnPrev").addEventListener("click", function () {
    selectGraph((gi - 1 + graphs.length) % graphs.length);
  });
  $("btnNext").addEventListener("click", function () {
    selectGraph((gi + 1) % graphs.length);
  });

  stepSlider.addEventListener("input", function () {
    cancelSearch();
    stopSweep();
    stopPlayback();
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
    cancelSearch();
    var g = activeGraph();
    if (!g || !g.generator_permutations || !window.CayleyClient) return;
    stopPlayback();
    stopSweep();
    var st = currentState();
    if (!st || !st.length) return;
    st = st.slice();
    var steps = [{ state: st.slice(), edge: null }];
    var perms = g.generator_permutations;
    var names = g.generator_names || [];
    for (var i = 0; i < perms.length; i++) {
      st = CayleyClient.applyPerm(st, perms[i]);
      steps.push({ state: st.slice(), edge: names[i] || "g" + i });
    }
    rememberReturn(g, steps);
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
    graph._play_solution_cache = null;
  }

  function finishFinalizeRandomWalkUi(g) {
    syncStepUi();
    renderRail();
    syncToolbar();
    requestAnimationFrame(resizeViz);
    savePersistedWalk(g);
  }

  function finalizeRandomWalk(g) {
    var trace = generatorDemoSteps;
    if (!trace || !trace.length || !g || !window.CayleyClient) return;
    var last = trace[trace.length - 1];
    var finalState = flattenStateVec(last.state);
    generatorDemoSteps = null;
    stepIdx = 0;
    resetAnim();
    stopPlayback();
    setStart(g, finalState, knownSolution(g, finalState));
    finishFinalizeRandomWalkUi(g);
  }

  function runRandomWalk() {
    cancelSearch();
    var g = activeGraph();
    if (!g || !window.CayleyClient || !g.generator_permutations || !g.generator_permutations.length) return;
    var rw = $("rwLen");
    var rwLen = rw ? Number(rw.value) : 14;
    var seed = ((g.shuffle_seed || 0) * 1009 + Date.now() + stepIdx * 31) >>> 0;
    var fromState = currentState();
    if (!fromState.length) return;
    var trace = CayleyClient.randomWalkTrace(
      fromState,
      g.generator_permutations,
      g.generator_names || [],
      seed,
      rwLen
    );
    rememberReturn(g, trace);
    stopPlayback();
    stopSweep();
    generatorDemoSteps = trace;
    stepIdx = 0;
    animT = 0;
    animStartMs = Date.now();
    syncStepUi();
    var tick = Math.max(ANIM_MS + 120, 280);
    sweepTimer = setInterval(function () {
      if (!generatorDemoSteps || stepIdx >= generatorDemoSteps.length - 1) {
        stopSweep();
        finalizeRandomWalk(g);
        return;
      }
      stepIdx++;
      animT = 0;
      animStartMs = Date.now();
      syncStepUi();
    }, tick);
  }

  function rebuildGraph(graph) {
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

  var rwLenEl = $("rwLen");
  if (rwLenEl && $("rwLenLabel")) {
    rwLenEl.addEventListener("input", function () {
      $("rwLenLabel").textContent = String(rwLenEl.value);
    });
  }

  var btnGenDemo = $("btnGensDemo");
  if (btnGenDemo) btnGenDemo.addEventListener("click", runGeneratorSweep);
  var btnRw = $("btnRandomWalk");
  if (btnRw) btnRw.addEventListener("click", runRandomWalk);

  function resetGraphState() {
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
    if (g.generator_permutations?.length) {
      setStart(g, center, generatorDemoSteps);
      g._known_return = null;
    }

    stepIdx = 0;
    animT = 1;
    animStartMs = 0;

    syncStepUi();
    renderRail();
    syncToolbar();
    savePersistedWalk(g);
  }

  var btnResetState = $("btnResetState");
  if (btnResetState) btnResetState.addEventListener("click", resetGraphState);

  /* --- p5 drawing --- */
  /** Интерполяция угла по кратчайшей дуге (без скачка через 2π). */
  function lerpAngleShortest(a0, a1, t) {
    var d = a1 - a0;
    d -= Math.PI * 2 * Math.floor((d + Math.PI) / (Math.PI * 2));
    return a0 + d * t;
  }

  function drawHungarianRingsTheme(p, s0, s1, t, edgeLabel, g) {
    var hr = g.hr_layout;
    var layout = CayleyClient.layoutHungarianRings(
      hr.left_size, hr.left_index, hr.right_size, hr.right_index, hr.full_size, p.width, p.height
    );
    var active = /^[LR]$|^-[LR]$/.test(edgeLabel) ? edgeLabel.slice(-1) : null;
    var activeRing = layout.rings[active];
    var accent = document.documentElement.dataset.theme === "dark" ? "#ff936e" : "#bc4226";
    var beadRadius = Math.min(18, Math.max(10, Math.min(p.width, p.height) * 0.052));

    for (var name of ["L", "R"]) {
      var ring = layout.rings[name];
      p.noFill();
      p.stroke(name === active ? accent : diagramInk);
      p.strokeWeight(name === active ? 3 : 2);
      p.circle(ring.x, ring.y, ring.radius * 2);
      p.noStroke();
      p.fill(name === active ? accent : diagramInk);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(13);
      var side = name === "L" ? -1 : 1;
      var other = name === "L" ? layout.rings.R : layout.rings.L;
      var labelX = (ring.x + side * ring.radius + other.x + side * other.radius) / 2;
      p.text(name, labelX, ring.y);
    }

    s0 = flattenStateVec(s0);
    s1 = flattenStateVec(s1);
    for (var slot = 0; slot < s1.length; slot++) {
      var bead = s1[slot];
      var point = layout.positions[slot];
      var x = point.x, y = point.y;
      var prior = s0.indexOf(bead);
      if (activeRing && t < 1 && prior >= 0 && prior !== slot) {
        var start = layout.positions[prior];
        var angle = Math.atan2(start.y - activeRing.y, start.x - activeRing.x);
        // applyPerm gathers the next slot, so a forward generator moves the bead back one slot.
        var direction = edgeLabel[0] === "-" ? 1 : -1;
        angle += direction * t * 2 * Math.PI / activeRing.slots.length;
        x = activeRing.x + activeRing.radius * Math.cos(angle);
        y = activeRing.y + activeRing.radius * Math.sin(angle);
      }
      p.fill(p.color(PAL[bead % PAL.length]));
      p.stroke(45, 40, 52);
      p.strokeWeight(1.6);
      p.circle(x, y, beadRadius * 2);
      p.noStroke();
      p.fill(25);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(15, beadRadius));
      p.text(String(bead + 1), x, y);
    }
  }

  function moveArc(from, to, progress, height) {
    return Math.sign(from - to) * Math.sin(Math.PI * progress) * height;
  }

  function drawLrxBand(p, s0, s1, t, edgeLabel) {
    var n = s0.length;
    if (n < 2) return;
    var pad = 24;
    var cw = (p.width - 2 * pad) / (n - 1);
    var diameter = Math.min(34, cw * 0.82);
    var y0 = p.height * 0.5;
    var rotation = ((edgeLabel === "L" || edgeLabel === "R") && n > 2) ||
      (edgeLabel === "g1" && n > 3);
    p.stroke(diagramInk);
    p.strokeWeight(2);
    p.line(pad - 8, y0, p.width - pad + 8, y0);
    p.noStroke();
    for (var slot = 0; slot < n; slot++) {
      var sx = pad + slot * cw;
      p.fill(diagramInk);
      p.textSize(9);
      p.textAlign(p.CENTER, p.TOP);
      p.text(String(slot), sx, y0 + diameter / 2 + 7);
    }
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Positions 0–" + (n - 1), p.width / 2, 8);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      if (i0 < 0 || i1 < 0) continue;
      var x = pad + p.lerp(i0, i1, t) * cw;
      var y = y0;
      if (!rotation || Math.abs(i1 - i0) > 1) {
        y += moveArc(i0, i1, t, diameter + 5);
      }
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(14, 18, 28);
      p.strokeWeight(1.5);
      p.circle(x, y, diameter);
      p.noStroke();
      p.fill(25);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(14, diameter * 0.56));
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawBlocksTheme(p, s0, s1, t, edgeLabel) {
    var n = s0.length;
    var pad = 20;
    var gap = 6;
    var bw = (p.width - 2 * pad - gap * (n - 1)) / Math.max(n, 1);
    var bh = Math.min(44, p.height * 0.26);
    var baseY = (p.height - bh) / 2;
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Exchange two blocks", p.width / 2, 8);
    p.rectMode(p.CORNER);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var x0 = pad + i0 * (bw + gap);
      var x1 = pad + i1 * (bw + gap);
      var x = x0 + (x1 - x0) * t;
      var y = baseY + moveArc(i0, i1, t, bh + 5);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(45);
      p.strokeWeight(2);
      p.rect(x, y, bw, bh, 10);
      p.noStroke();
      p.fill(16);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(16, bw * 0.65));
      p.text(String(v + 1), x + bw / 2, y + bh / 2);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawDnaTheme(p, s0, s1, t, edgeLabel) {
    var n = s0.length;
    var pad = 24;
    var cw = (p.width - 2 * pad) / Math.max(n - 1, 1);
    var diameter = Math.min(30, cw * 0.86);
    var yA = p.height * 0.36;
    var yB = p.height * 0.64;
    var helix = 14;
    p.stroke(diagramInk);
    p.strokeWeight(1);
    for (var ii = 0; ii < n - 1; ii++) {
      var xa = pad + ii * cw;
      p.line(xa, yA + Math.sin(ii * 0.9) * helix, xa + cw, yA + Math.sin((ii + 1) * 0.9) * helix);
      p.line(xa, yB - Math.sin(ii * 0.9) * helix, xa + cw, yB - Math.sin((ii + 1) * 0.9) * helix);
    }
    p.noStroke();
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Contiguous blocks change places", p.width / 2, 8);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var xf = i0 + (i1 - i0) * t;
      var x = pad + xf * cw;
      var row = v % 2;
      var yBase = row === 0 ? yA : yB;
      var ph = Math.sin(xf * 0.9) * helix * (row === 0 ? 1 : -1);
      var y = yBase + ph + moveArc(i0, i1, t, diameter * 0.7);
      p.fill(p.color(PAL[v % PAL.length]));
      p.circle(x, y, diameter);
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(13, diameter * 0.55));
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawPermTheme(p, theme, s0, s1, t, edgeLabel) {
    s0 = flattenStateVec(s0);
    s1 = flattenStateVec(s1);
    var ag = activeGraph();
    if (ag && ag.id === "hungarian_rings" && ag.hr_layout) {
      drawHungarianRingsTheme(p, s0, s1, t, edgeLabel, ag);
      return;
    }
    if (theme === "pancake") {
      drawPancakeStack(p, s0, s1, t, false, edgeLabel, ag);
      return;
    }
    if (theme === "tiles_adjacent") {
      drawCoxeterAdjacentLane(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "lrx_band") {
      drawLrxBand(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "blocks") {
      drawBlocksTheme(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "dna") {
      drawDnaTheme(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "ring" || theme === "orbit" || theme === "two_rings") {
      drawRing(p, s0, s1, t, theme, ag, edgeLabel);
      return;
    }
    if (theme === "deck") {
      drawDeckFan(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "dice") {
      drawTokensLerp(p, s0, s1, t, edgeLabel, "Fixed generators for this seed");
      return;
    }
    drawTokensLerp(p, s0, s1, t, edgeLabel, null);
  }

  /** Веер «карт» для классов сопряжения — дуга внизу. */
  function drawDeckFan(p, s0, s1, t, edgeLabel) {
    var n = s0.length;
    var cx = p.width * 0.5;
    var cy = p.height * 0.72;
    var R = Math.min(p.width, p.height) * 0.39;
    var aMin = -Math.PI * 0.82;
    var aMax = -Math.PI * 0.18;
    var span = Math.max(n - 1, 1);
    var w = Math.min(26, R * (aMax - aMin) / span * 0.8);
    var h = Math.min(36, w * 1.45);
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Permutations with matching cycle structure", p.width / 2, 8);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var ang0 = aMin + ((aMax - aMin) * i0) / span;
      var ang1 = aMin + ((aMax - aMin) * i1) / span;
      var ang = lerpAngleShortest(ang0, ang1, t);
      var r = R + moveArc(i0, i1, t, h * 0.68);
      var x = cx + r * Math.cos(ang);
      var y = cy + r * Math.sin(ang);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(35);
      p.strokeWeight(1);
      p.rectMode(p.CENTER);
      p.push();
      p.translate(x, y);
      p.rotate(ang + Math.PI / 2);
      p.rect(0, 0, w, h, 4);
      p.pop();
      p.noStroke();
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(12, w * 0.58));
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawTokensLerp(p, s0, s1, t, edgeLabel, caption) {
    var n = s0.length;
    var pad = 24;
    var cw = (p.width - 2 * pad) / Math.max(n - 1, 1);
    var diameter = Math.min(34, cw * 0.82);
    if (caption) {
      p.fill(diagramInk);
      p.textSize(10);
      p.textAlign(p.CENTER, p.TOP);
      p.text(caption, p.width / 2, 8);
    }
    p.noStroke();
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var x = p.lerp(pad + i0 * cw, pad + i1 * cw, t);
      var y = p.height / 2 + moveArc(i0, i1, t, diameter + 4);
      p.fill(p.color(PAL[v % PAL.length]));
      p.circle(x, y, diameter);
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(14, diameter * 0.56));
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  /** Coxeter: только соседние транспозиции — плитки в ряд, обмен с «дугой». */
  function drawCoxeterAdjacentLane(p, s0, s1, t, edgeLabel) {
    var n = s0.length;
    var pad = 28;
    var cw = (p.width - 2 * pad) / Math.max(n - 1, 1);
    var y0 = p.height * 0.5;
    var w = Math.min(cw * 0.72, 40);
    p.stroke(diagramInk);
    p.strokeWeight(2);
    p.line(pad - 6, y0 + 22, p.width - pad + 6, y0 + 22);
    p.noStroke();
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Swap adjacent positions", p.width / 2, 8);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var x0 = pad + i0 * cw;
      var x1 = pad + i1 * cw;
      var x = x0 + (x1 - x0) * t;
      var y = y0 + moveArc(i0, i1, t, w + 4);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(45);
      p.strokeWeight(1.5);
      p.rectMode(p.CENTER);
      p.rect(x, y, w, w * 1.05, 8);
      p.noStroke();
      p.fill(18);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(14, w * 0.58));
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawPancakeStack(p, s0, s1, t, squareTiles, edgeLabel, graphRec) {
    s0 = flattenStateVec(s0);
    s1 = flattenStateVec(s1);
    graphRec = graphRec || activeGraph() || {};
    var graphId = graphRec.id || "";
    var n = s0.length;
    var ph = Math.min(42, (p.height - 65) / Math.max(n, 1));
    var maxW = Math.min(p.width * 0.68, 380);
    var cx = p.width / 2;
    var baseY = (p.height + ph * n) / 2;
    p.stroke(diagramInk);
    p.strokeWeight(2);
    p.line(cx - maxW * 0.48, baseY + 6, cx + maxW * 0.48, baseY + 6);
    p.noStroke();
    var layers = [];
    var v;
    for (v = 0; v < n; v++) {
      var pos0 = indexOfVal(s0, v);
      var pos1 = indexOfVal(s1, v);
      if (pos0 < 0 || pos1 < 0) continue;
      var pos = p.lerp(pos0, pos1, t);
      var y = baseY - (pos + 0.5) * ph;
      var w = p.map(v + 1, 1, n, maxW * 0.26, maxW);
      layers.push({ v: v, y: y, w: w });
    }
    layers.sort(function (a, b) {
      return b.y - a.y;
    });
    for (v = 0; v < layers.length; v++) {
      var L = layers[v];
      p.push();
      p.translate(cx, L.y);
      p.fill(p.color(PAL[L.v % PAL.length]));
      p.stroke(48);
      p.strokeWeight(2);
      p.rectMode(p.CENTER);
      if (squareTiles) p.rect(0, 0, L.w, ph - 3, 8);
      else p.rect(0, 0, L.w, ph - 5, 12);
      p.noStroke();
      p.fill(18);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(n > 12 ? 12 : 15);
      p.text(String(L.v + 1), 0, 0);
      p.pop();
    }
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text(edgeLabel ? String(edgeLabel) : "", p.width / 2, baseY + 14);
  }

  function drawRing(p, s0, s1, t, theme, graphRec, edgeLabel) {
    var n = s0.length;
    var cx = p.width / 2;
    var cy = p.height / 2 + 6;
    var R = Math.min(p.width, p.height) * 0.32;
    var oval = graphRec && graphRec.id === "top_spin";
    var rx = oval ? R * 1.08 : R;
    var ry = oval ? R * 0.72 : R;
    var diameter = Math.min(30, 1.55 * Math.min(rx, ry) * Math.sin(Math.PI / n));
    var lift = Math.max(0, Math.min(diameter * 0.65, p.height - cy - ry - diameter / 2 - 5,
      p.width / 2 - rx - diameter / 2 - 5));
    var rotation = edgeLabel === "L" || edgeLabel === "R";
    p.stroke(diagramInk);
    p.noFill();
    p.strokeWeight(2);
    if (oval) {
      p.ellipse(cx, cy, rx * 2, ry * 2);
      var spinEnd = -p.HALF_PI + (Math.min(4, n) - 1) / n * p.TWO_PI;
      p.strokeWeight(4);
      p.arc(cx, cy, 2 * (rx + 5), 2 * (ry + 5), -p.HALF_PI, spinEnd);
    } else {
      p.circle(cx, cy, R * 2);
      if (theme === "orbit") {
        p.stroke(94, 234, 212, 35);
        p.strokeWeight(1);
        p.noFill();
        p.circle(cx, cy, R * 2 + 14);
      }
    }
    if (theme === "two_rings") p.circle(cx - R * 0.55, cy, R * 1.45);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      if (i0 < 0 || i1 < 0) continue;
      var a0 = -p.HALF_PI + (i0 / n) * p.TWO_PI;
      var a1 = -p.HALF_PI + (i1 / n) * p.TWO_PI;
      var a = lerpAngleShortest(a0, a1, t);
      var ox = theme === "two_rings" && v >= n / 2 ? R * 0.35 : 0;
      var arc = rotation && n > 2 ? 0 : moveArc(i0, i1, t, lift);
      var x = cx + ox + (rx + arc) * Math.cos(a);
      var y = cy + (ry + arc) * Math.sin(a);
      p.fill(p.color(PAL[v % PAL.length]));
      p.noStroke();
      p.circle(x, y, diameter);
      p.fill(15);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(Math.min(13, diameter * 0.55));
      p.text(String(v + 1), x, y);
    }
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

  function drawMatrixTheme(p, mat0, mat1, edge) {
    var f0 = coerceMatrixRows(mat0);
    var f1 = coerceMatrixRows(mat1);
    var rows = f0.length;
    var cols = f0[0].length;
    var gap = 46;
    var cell = Math.min((p.width - gap - 24) / (2 * cols), (p.height - 60) / rows, 44);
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
      p.text("Before", left + panelWidth / 2, y - 15);
      p.text("After", right + panelWidth / 2, y - 15);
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

  function resizeP5Canvas() {
    var host = $("p5host");
    if (!p5Ref || !host) return;
    var d = canvasDims(host);
    p5Ref.resizeCanvas(d.w, d.h);
  }

  function resizeViz() {
    var host = $("p5host");
    if (!host) return;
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
        Puzzle3d.mount(host, {graphId: g.id, getState: getRubikTweenState});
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
        var steps = currentSteps();
        if (!g2 || !steps.length) {
          p.clear();
          p.fill(diagramInk);
          p.noStroke();
          p.textAlign(p.CENTER, p.CENTER);
          p.text("No steps to display", p.width / 2, p.height / 2);
          return;
        }
        if (animStartMs > 0) {
          animT = Math.min(1, (Date.now() - animStartMs) / ANIM_MS);
          if (animT >= 1) {
            animT = 1;
            animStartMs = 0;
          }
        }
        var theme = (g2.visual && g2.visual.theme) || "bars";
        var k = g2.kind || "permutation";
        p.clear();
        var tweenT = ease(animT);
        if (k === "permutation") {
          var s0 = flattenStateVec(stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state);
          var s1 = flattenStateVec(steps[stepIdx].state);
          drawPermTheme(p, theme, s0, s1, tweenT, stepIdx > 0 ? steps[stepIdx].edge : null);
        } else if (k === "matrix") {
          var sm0 = stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state;
          var sm1 = steps[stepIdx].state;
          drawMatrixTheme(p, sm0, sm1, steps[stepIdx].edge);
        } else {
          var sv0 = flattenStateVec(stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state);
          var sv1 = flattenStateVec(steps[stepIdx].state);
          drawStickerPositions(p, sv0, sv1);
        }
      };
    }, host);
    requestAnimationFrame(resizeViz);
  }

  showGraph();
})();
