/**
 * CayleyPy Lab — статический HTML из сборки Python; расчёты в браузере (JavaScript).
 * Для записей с client_engine см. CayleyClient в cayley_runtime.js.
 */
(function () {
  "use strict";

  var DATA = window.__CAYLEY__ || { graphs: [] };
  var graphs = DATA.graphs || [];
  var RW_STORAGE_KEY = "cayley_rw_v1_";
  /** Векторные графы с sessionStorage: rematerialize асинхронно после определения UI. */
  var deferredVectorRematGraphs = [];

  function loadPersistedWalk(g) {
    if (!g || !g.id) return;
    try {
      var raw = sessionStorage.getItem(RW_STORAGE_KEY + g.id);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && Array.isArray(o.start) && o.start.length) {
        g._saved_start_state = o.start;
        if (o.rwLen != null && !isNaN(Number(o.rwLen))) g._rw_steps = Number(o.rwLen);
      }
    } catch (e) {}
  }

  function savePersistedWalk(g) {
    if (!g || !g.id || !g.start_state) return;
    if (!g.client_engine && !(g.kind === "vector" && g.generator_permutations)) return;
    try {
      var rwEl = $("rwLen");
      var rwLen = rwEl && !rwEl.hidden ? Number(rwEl.value) : 14;
      var st = g.start_state;
      sessionStorage.setItem(
        RW_STORAGE_KEY + g.id,
        JSON.stringify({ start: st, rwLen: rwLen })
      );
    } catch (e) {}
  }

  graphs.forEach(function (g) {
    loadPersistedWalk(g);
  });

  graphs.forEach(function (g) {
    if (g.client_engine && window.CayleyClient) {
      CayleyClient.materialize(g);
      g._rw_steps = undefined;
    } else if (
      g.kind === "vector" &&
      g.generator_permutations &&
      g.generator_permutations.length &&
      g._saved_start_state &&
      window.CayleyClient
    ) {
      setVectorStart(g, g._saved_start_state.slice());
      deferredVectorRematGraphs.push(g);
      g._saved_start_state = undefined;
      g._rw_steps = undefined;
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

  // Run the search asynchronously and ignore a result after newer user input.
  async function solutionStepsAsync(start, request) {
    if (request !== revision) return null;
    const graph = activeGraph();
    const goal = flattenStateVec(graph.central_state);
    if (!start.length || !goal.length) return null;

    const startKey = stateKeyLocal(start);
    const goalKey = stateKeyLocal(goal);
    if (startKey === goalKey) return [{state: start, edge: null}];

    const cached = graph._play_solution_cache;
    if (cached?.key === startKey) return cached.steps;

    let steps = null;
    let failure = "The search did not find a path to the goal.";
    const recorded = currentVariant()?.steps;
    if (recorded?.length && stateKeyLocal(recorded.at(-1).state) === goalKey) {
      const index = recorded.findIndex(step => stateKeyLocal(step.state) === startKey);
      if (index !== -1) steps = recorded.slice(index);
    }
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
    graph._play_solution_cache = {key: startKey, steps: normalized};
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

  /** WebGL / Three — только для кубов и pyraminx; плоские графы (pancake, …) — только p5 и SVG. */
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
        restartVisualization();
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
    var next = Number(stepSlider.value);
    stopPlayback();
    if (next !== stepIdx) {
      stepIdx = next;
      animT = 0;
      animStartMs = Date.now();
    }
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

  function setVectorStart(graph, state) {
    graph.start_state = state;
    graph.variants = [{steps: [{state, edge: null}]}];
    graph._play_solution_cache = null;
  }

  async function rebuildVectorPath(graph) {
    const start = graph.start_state;
    const result = {...graph};
    await CayleyClient.rematerializeVectorPuzzleAsync(result);
    if (graph.start_state !== start) return;
    graph.variants = result.variants;
    graph.steps = result.steps;
    graph.path_gen_ids = result.path_gen_ids;
    graph.path_string = result.path_string;
    if (activeGraph() === graph && !generatorDemoSteps) syncStepUi();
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
    if (g.client_engine) {
      g._saved_start_state = finalState.slice();
      CayleyClient.materialize(g);
      g._saved_start_state = undefined;
    } else {
      setVectorStart(g, finalState);
    }
    finishFinalizeRandomWalkUi(g);

    if (g.client_engine || g.kind !== "vector") return;
    const request = revision;
    setSolverStatus("Finding a path to the goal…", "search");
    rebuildVectorPath(g).then(() => {
      if (request === revision) setSolverStatus("", "idle");
    }).catch(error => {
      if (request !== revision) return;
      setSolverStatus("", "idle");
      showError("Could not recalculate the path: " + error.message);
    });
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
    graph._rw_steps = undefined;
    graph._play_solution_cache = null;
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

    if (g.client_engine) {
      g._saved_start_state = center.slice();
      CayleyClient.materialize(g);
      g._saved_start_state = undefined;
    } else if (g.kind === "vector" && g.generator_permutations && window.CayleyClient) {
      // Reset is already at the goal. The runtime takes its zero-move branch.
      g.start_state = center;
      CayleyClient.rematerializeVectorPuzzle(g);
    }

    generatorDemoSteps = [{ state: center.slice(), edge: null }];

    stepIdx = 0;
    animT = 1;
    animStartMs = 0;

    syncStepUi();
    renderRail();
    syncToolbar();
    restartVisualization();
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

  /** Венгерские кольца: L / R / -L / -R — какой круг вращается. */
  function parseHungarianRingEdge(edgeLabel) {
    var s = String(edgeLabel || "")
      .replace(/^генератор:\s*/i, "")
      .trim();
    if (s.indexOf("-L") >= 0) return "L";
    if (s.indexOf("-R") >= 0) return "R";
    if (s === "L") return "L";
    if (s === "R") return "R";
    return null;
  }

  function drawHungarianRingsTheme(p, s0, s1, t, edgeLabel, g) {
    s0 = flattenStateVec(s0);
    s1 = flattenStateVec(s1);
    var hr = g.hr_layout;
    if (!hr || !window.CayleyClient) {
      drawRing(p, s0, s1, t, "two_rings", g);
      return;
    }

    var lay = CayleyClient.layoutHungarianRings(
      hr.left_size,
      hr.left_index,
      hr.right_size,
      hr.right_index,
      hr.full_size,
      p.width,
      p.height
    );

    var pos = lay.positions;
    var cxL = p.width * 0.34;
    var cxR = p.width * 0.66;
    var cy = p.height * 0.52;
    var R = Math.min(p.width, p.height) * 0.3;
    var ringTurn = parseHungarianRingEdge(edgeLabel);

    p.stroke(diagramInk);
    p.noFill();
    p.strokeWeight(2);
    p.circle(cxL, cy, R * 2);
    p.circle(cxR, cy, R * 2);
    if (ringTurn === "L") {
      p.stroke(94, 234, 212, 120 + 80 * t);
      p.circle(cxL, cy, R * 2 + 6);
    } else if (ringTurn === "R") {
      p.stroke(94, 234, 212, 120 + 80 * t);
      p.circle(cxR, cy, R * 2 + 6);
    }

    var n = hr.full_size;
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      if (i0 < 0 || i1 < 0) continue;

      var p0 = pos[i0] || { x: p.width * 0.5, y: p.height * 0.5 };
      var p1 = pos[i1] || { x: p.width * 0.5, y: p.height * 0.5 };

      var x;
      var y;
      if (i0 === i1) {
        x = p0.x;
        y = p0.y;
      } else {
        var cxU = cxL;
        var cyU = cy;
        if (ringTurn === "R") {
          cxU = cxR;
        } else if (ringTurn === "L") {
          cxU = cxL;
        } else {
          var dLa = Math.hypot(p0.x - cxL, p0.y - cy) + Math.hypot(p1.x - cxL, p1.y - cy);
          var dRa = Math.hypot(p0.x - cxR, p0.y - cy) + Math.hypot(p1.x - cxR, p1.y - cy);
          cxU = dLa <= dRa ? cxL : cxR;
        }
        var r0 = Math.hypot(p0.x - cxU, p0.y - cyU);
        var r1 = Math.hypot(p1.x - cxU, p1.y - cyU);
        var rr = r0 + (r1 - r0) * t;
        var ang0 = Math.atan2(p0.y - cyU, p0.x - cxU);
        var ang1 = Math.atan2(p1.y - cyU, p1.x - cxU);
        var ang = lerpAngleShortest(ang0, ang1, t);
        x = cxU + rr * Math.cos(ang);
        y = cyU + rr * Math.sin(ang);
      }

      var rad = 15;
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(18, 22, 32);
      p.strokeWeight(2);
      p.circle(x, y, rad * 2);
      p.noStroke();
      p.fill(25);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(String(v + 1), x, y);
    }

    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 6);
  }

  function deltaSlotShortest(i0, i1, n) {
    var d = i1 - i0;
    d = ((d % n) + n) % n;
    if (d > n / 2) d -= n;
    return d;
  }

  function lrxTrackX(i0, i1, n, pad, cw, t) {
    if (i0 < 0 || i1 < 0) return pad;
    var x0 = pad + i0 * cw;
    var c1 = pad + i1 * cw;
    var c2 = pad + (i1 - n) * cw;
    var c3 = pad + (i1 + n) * cw;
    var best = c1;
    if (Math.abs(c2 - x0) < Math.abs(best - x0)) best = c2;
    if (Math.abs(c3 - x0) < Math.abs(best - x0)) best = c3;
    return x0 + (best - x0) * t;
  }

  /** LRX: горизонтальная дорожка; L — сдвиг по кольцу влево, R — вправо, X — края. */
  function drawLrxBand(p, s0, s1, t, edgeLabel) {
    s0 = flattenStateVec(s0);
    s1 = flattenStateVec(s1);
    var n = s0.length;
    if (n < 2) return;
    var pad = 32;
    var cw = (p.width - 2 * pad) / Math.max(n - 1, 1);
    var y0 = p.height * 0.42;
    var el = String(edgeLabel || "")
      .replace(/^генератор:\s*/i, "")
      .trim();
    p.stroke(diagramInk);
    p.strokeWeight(3);
    p.line(pad - 8, y0, p.width - pad + 8, y0);
    p.noStroke();
    for (var slot = 0; slot < n; slot++) {
      var sx = pad + slot * cw;
      p.fill(diagramInk);
      p.textSize(9);
      p.textAlign(p.CENTER, p.TOP);
      p.text(String(slot), sx, y0 + 22);
    }
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Positions 0–" + (n - 1), p.width / 2, 8);
    var isX = el === "X" || el.indexOf("X") === 0;
    var beads = [];
    var v;
    for (v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      if (i0 < 0 || i1 < 0) continue;
      var x = lrxTrackX(i0, i1, n, pad, cw, t);
      var y = y0 + (v - (n - 1) / 2) * 2.8;
      if (isX && i0 !== i1 && (i0 === 0 || i0 === n - 1 || i1 === 0 || i1 === n - 1)) {
        y += Math.sin(t * Math.PI) * 22;
      } else if (!isX && i0 !== i1) {
        var dir = deltaSlotShortest(i0, i1, n);
        y += Math.sin(t * Math.PI) * 4 * (dir < 0 ? -1 : dir > 0 ? 1 : 0);
      }
      beads.push({ v: v, x: x, y: y });
    }
    beads.sort(function (a, b) {
      return a.x - b.x || a.v - b.v;
    });
    for (v = 0; v < beads.length; v++) {
      var b = beads[v];
      p.fill(p.color(PAL[b.v % PAL.length]));
      p.stroke(14, 18, 28);
      p.strokeWeight(2);
      p.circle(b.x, b.y, 34);
      p.noStroke();
      p.fill(25);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(14);
      p.text(String(b.v + 1), b.x, b.y);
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
    var bh = Math.min(48, p.height * 0.35);
    var baseY = p.height * 0.58;
    p.fill(diagramInk);
    p.textSize(10);
    p.textAlign(p.CENTER, p.TOP);
    p.text("Exchange two blocks", p.width / 2, 8);
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var x0 = pad + i0 * (bw + gap);
      var x1 = pad + i1 * (bw + gap);
      var x = x0 + (x1 - x0) * t;
      var y = baseY + Math.sin((v + 1) * 0.4) * 4 * (1 - t);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(45);
      p.strokeWeight(2);
      p.rect(x, y, bw, bh, 10);
      p.noStroke();
      p.fill(16);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(16);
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
      var ph = Math.sin(xf * 0.75) * helix * (row === 0 ? 1 : -1);
      var y = yBase + ph;
      p.fill(p.color(PAL[v % PAL.length]));
      p.circle(x, y, 30);
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(13);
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
      drawRing(p, s0, s1, t, theme, ag);
      return;
    }
    if (theme === "deck") {
      drawDeckFan(p, s0, s1, t, edgeLabel);
      return;
    }
    if (theme === "dice") {
      drawTokensLerp(p, s0, s1, t, edgeLabel, { caption: "Fixed generators for this seed", gentle: true });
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
      var x = cx + R * Math.cos(ang);
      var y = cy + R * Math.sin(ang);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(35);
      p.strokeWeight(1);
      p.rectMode(p.CENTER);
      p.push();
      p.translate(x, y);
      p.rotate(ang + Math.PI / 2);
      p.rect(0, 0, 26, 36, 4);
      p.pop();
      p.noStroke();
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(String(v + 1), x, y);
    }
    p.fill(diagramInk);
    p.textSize(11);
    p.textAlign(p.LEFT, p.BOTTOM);
    p.text(edgeLabel || "", 8, p.height - 8);
  }

  function drawTokensLerp(p, s0, s1, t, edgeLabel, opts) {
    opts = opts || {};
    var n = s0.length;
    var pad = 24;
    var cw = (p.width - 2 * pad) / Math.max(n - 1, 1);
    if (opts.caption) {
      p.fill(diagramInk);
      p.textSize(10);
      p.textAlign(p.CENTER, p.TOP);
      p.text(opts.caption, p.width / 2, 8);
    }
    p.noStroke();
    var wig = opts.gentle ? 2.5 : 6;
    for (var v = 0; v < n; v++) {
      var i0 = indexOfVal(s0, v);
      var i1 = indexOfVal(s1, v);
      var x = p.lerp(pad + i0 * cw, pad + i1 * cw, t);
      var y = p.height / 2 + Math.sin((v + 1) * 0.7 + t * 2) * wig * (1 - t);
      p.fill(p.color(PAL[v % PAL.length]));
      p.circle(x, y, 34);
      p.fill(20);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(14);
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
      var y = y0;
      if (i0 !== i1) {
        y += Math.sin(t * Math.PI) * -28;
      }
      var w = Math.min(cw * 0.72, 40);
      p.fill(p.color(PAL[v % PAL.length]));
      p.stroke(45);
      p.strokeWeight(1.5);
      p.rectMode(p.CENTER);
      p.rect(x, y, w, w * 1.05, 8);
      p.noStroke();
      p.fill(18);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(14);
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

  function drawRing(p, s0, s1, t, theme, graphRec) {
    var n = s0.length;
    var cx = p.width / 2;
    var cy = p.height / 2 + 10;
    var R = Math.min(p.width, p.height) * 0.36;
    var oval = graphRec && graphRec.id === "top_spin";
    var rx = oval ? R * 1.08 : R;
    var ry = oval ? R * 0.72 : R;
    p.stroke(diagramInk);
    p.noFill();
    p.strokeWeight(2);
    if (oval) {
      p.ellipse(cx, cy, rx * 2, ry * 2);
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
      var x = cx + ox + rx * Math.cos(a);
      var y = cy + ry * Math.sin(a);
      p.fill(p.color(PAL[v % PAL.length]));
      p.noStroke();
      p.circle(x, y, 30);
      p.fill(15);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(13);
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

  function drawMatrixPanel(p, flat, ox, oy, cell) {
    var rows = flat.length;
    var cols = flat[0].length;
    p.textAlign(p.CENTER, p.CENTER);
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var v = flat[r][c];
        var g0 = 30 + ((v * 17) % 200);
        p.fill(g0, g0 + 20, 50);
        p.stroke(70);
        p.rect(ox + c * cell, oy + r * cell, cell - 2, cell - 2, 6);
        p.fill(255);
        p.textSize(cell * 0.28);
        p.text(String(v), ox + c * cell + cell / 2, oy + r * cell + cell / 2);
      }
    }
  }

  function drawMatrixPanelMorph(p, f0, f1, ox, oy, cell, t, ctx) {
    var rows = f0.length;
    var cols = f0[0].length;
    p.textAlign(p.CENTER, p.CENTER);
    var pulse = 0.5 + 0.5 * Math.sin((ctx && ctx.frameCount ? ctx.frameCount : 0) * 0.12);
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var v0 = f0[r][c];
        var v1 = f1[r][c];
        var changed = v0 !== v1;
        var v =
          typeof v0 === "number" && typeof v1 === "number"
            ? v0 + (v1 - v0) * t
            : t < 1
              ? v0
              : v1;
        if (changed) {
          p.stroke(251, 191, 36, 90 + pulse * 100);
          p.strokeWeight(2);
        } else {
          p.noStroke();
        }
        var g0 = 30 + ((Math.round(v) * 17) % 200);
        p.fill(g0, g0 + 20, 50);
        p.rect(ox + c * cell, oy + r * cell, cell - 2, cell - 2, 6);
        p.fill(255);
        p.noStroke();
        p.textSize(cell * 0.28);
        p.text(String(Math.round(v)), ox + c * cell + cell / 2, oy + r * cell + cell / 2);
      }
    }
  }

  function drawMatrixTheme(p, mat0, mat1, t, ctx) {
    var pulse = 0.5 + 0.5 * Math.sin(ctx.frameCount * 0.08);
    var f0 = coerceMatrixRows(mat0);
    var f1 = coerceMatrixRows(mat1);
    var rows = f0.length;
    var cols = f0[0].length;
    var gap = 12;
    var labelH = 18;
    var halfH = (p.height - labelH * 2 - gap) / 2;
    var cell = Math.min((p.width - 24) / cols, halfH / Math.max(rows, 1), 44);
    var ox = (p.width - cols * cell) / 2;
    p.fill(diagramInk);
    p.noStroke();
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(11);
    p.text("Before", 8, 2);
    p.textAlign(p.RIGHT, p.TOP);
    p.text("After", p.width - 8, 2);
    drawMatrixPanel(p, f0, ox, labelH + 4, cell);
    var oy2 = labelH + 8 + rows * cell + gap;
    drawMatrixPanelMorph(p, f0, f1, ox, oy2, cell, t, ctx);
    p.fill(220, 200, 120, 140 + pulse * 40);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(16);
    p.text("→", p.width / 2, labelH + 4 + rows * cell + gap * 0.35);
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

  function blendStickerVec(a, b, tEase) {
    var n = Math.max(a.length, b.length);
    var o = [];
    for (var i = 0; i < n; i++) {
      var va = a[i] != null ? Number(a[i]) : 0;
      var vb = b[i] != null ? Number(b[i]) : va;
      o.push(Math.round(va + (vb - va) * tEase));
    }
    return o;
  }

  function clipTriangle(p, x1, y1, x2, y2, x3, y3) {
    var ctx = p.drawingContext;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.clip();
  }

  /** Четыре грани тетраэдра (развёртка): центральный треугольник + три вокруг. По 9 стикеров на грань (3×3 в bbox, клип треугольником). */
  function drawPyraminxTheme(p, raw0, raw1, tEase, ctx) {
    var v0 = flattenStateVec(raw0);
    var v1 = flattenStateVec(raw1);
    var blended = blendStickerVec(v0, v1, tEase);
    p.clear();
    var pulse = 0.5 + 0.5 * Math.sin(ctx.frameCount * 0.1);
    var w = p.width;
    var h = p.height;
    var cx = w * 0.5;
    var cy = h * 0.52;
    var R = Math.min(w, h) * 0.2;
    var sqrt3 = Math.sqrt(3);
    p.fill(diagramInk);
    p.noStroke();
    p.textAlign(p.CENTER, p.TOP);
    p.textSize(11);
    p.text("Pyraminx · unfolded faces", w / 2, 6);
    var faces = [
      { ox: 0, oy: R * 0.55, label: "0" },
      { ox: -R * sqrt3 * 0.55, oy: -R * 0.28, label: "1" },
      { ox: R * sqrt3 * 0.55, oy: -R * 0.28, label: "2" },
      { ox: 0, oy: -R * 1.15, label: "3" },
    ];
    var f;
    for (f = 0; f < 4; f++) {
      var fx = cx + faces[f].ox;
      var fy = cy + faces[f].oy;
      var x1 = fx;
      var y1 = fy - R;
      var x2 = fx - (R * sqrt3) / 2;
      var y2 = fy + R * 0.5;
      var x3 = fx + (R * sqrt3) / 2;
      var y3 = y2;
      var slice = blended.slice(f * 9, (f + 1) * 9);
      if (slice.length < 9) {
        while (slice.length < 9) slice.push(0);
      }
      p.push();
      clipTriangle(p, x1, y1, x2, y2, x3, y3);
      var minX = Math.min(x1, x2, x3);
      var minY = Math.min(y1, y2, y3);
      var maxX = Math.max(x1, x2, x3);
      var maxY = Math.max(y1, y2, y3);
      drawFaceStickerGrid(p, slice, minX, minY, maxX - minX, maxY - minY, pulse);
      p.pop();
      p.stroke(80, 90, 110);
      p.strokeWeight(2);
      p.noFill();
      p.triangle(x1, y1, x2, y2, x3, y3);
    }
  }

  function drawFaceStickerGrid(p, slice, ox, oy, maxW, maxH, pulse) {
    var len = slice.length;
    if (!len) return;
    var cols = Math.ceil(Math.sqrt(len));
    var rows = Math.ceil(len / cols);
    var cell = Math.min(maxW / cols, maxH / rows, 28);
    p.textAlign(p.CENTER, p.CENTER);
    for (var i = 0; i < len; i++) {
      var r = Math.floor(i / cols);
      var c = i % cols;
      var v = slice[i];
      p.fill(36 + (v * 11) % 100, 48 + pulse * 20, 62 + (v * 7) % 40);
      p.stroke(52);
      p.strokeWeight(1);
      p.rect(ox + c * cell, oy + r * cell, cell - 1.5, cell - 1.5, 5);
      p.fill(235);
      p.noStroke();
      p.textSize(Math.max(8, cell * 0.36));
      p.text(String(v), ox + c * cell + cell / 2, oy + r * cell + cell / 2);
    }
  }

  function drawVectorGridBlock(p, vec, ox, oy, maxW, maxH, cols) {
    var rows = Math.ceil(vec.length / cols);
    var cell = Math.min(maxW / cols, maxH / Math.max(rows, 1), 22);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(Math.max(9, cell * 0.42));
    for (var i = 0; i < vec.length; i++) {
      var r = Math.floor(i / cols);
      var c = i % cols;
      p.fill(40 + (vec[i] * 9) % 120, 50, 80);
      p.stroke(60);
      p.rect(ox + c * cell, oy + r * cell, cell - 1, cell - 1, 3);
      p.fill(230);
      p.text(String(vec[i]), ox + c * cell + cell / 2, oy + r * cell + cell / 2);
    }
    return cell;
  }

  function drawVectorGridBlockTween(p, vec0, vec1, ox, oy, maxW, maxH, cols, t, ctx) {
    var n = Math.max(vec0.length, vec1.length);
    var rows = Math.ceil(n / cols);
    var cell = Math.min(maxW / cols, maxH / Math.max(rows, 1), 22);
    var pulse = 0.5 + 0.5 * Math.sin((ctx && ctx.frameCount ? ctx.frameCount : 0) * 0.1);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(Math.max(9, cell * 0.42));
    for (var i = 0; i < n; i++) {
      var va = vec0[i];
      var vb = vec1[i];
      var ch = va !== vb;
      var v =
        typeof va === "number" && typeof vb === "number"
          ? va + (vb - va) * t
          : t < 0.5
            ? va
            : vb;
      var r = Math.floor(i / cols);
      var c = i % cols;
      if (ch) {
        p.stroke(94, 234, 212, 70 + pulse * 100);
        p.strokeWeight(2);
      } else {
        p.noStroke();
      }
      p.fill(40 + (Math.round(v) * 9) % 120, 50, 80);
      p.rect(ox + c * cell, oy + r * cell, cell - 1, cell - 1, 3);
      p.fill(230);
      p.text(String(Math.round(v)), ox + c * cell + cell / 2, oy + r * cell + cell / 2);
    }
  }

  function drawVectorTheme(p, vec0, vec1, t, ctx) {
    var pulse = 0.5 + 0.5 * Math.sin(ctx.frameCount * 0.07);
    var cols = 8;
    var mid = 14;
    var half = (p.width - mid) / 2;
    var top = 22;
    p.fill(diagramInk);
    p.noStroke();
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(11);
    p.text("Before", 8, 4);
    p.textAlign(p.RIGHT, p.TOP);
    p.text("After", p.width - 8, 4);
    drawVectorGridBlock(p, vec0, 6, top, half - 10, p.height - top - 8, cols);
    drawVectorGridBlockTween(p, vec0, vec1, half + mid + 4, top, half - 10, p.height - top - 8, cols, t, ctx);
    p.fill(220, 200, 120, 160 + pulse * 50);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(20);
    p.text("→", p.width / 2, top + (p.height - top) * 0.48);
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
    if (g && graphNeedsPuzzle3d(g) && window.Puzzle3d && typeof THREE !== "undefined") {
      try {
        Puzzle3d.mount(host, {graphId: g.id, getState: getRubikTweenState});
        requestAnimationFrame(resizeViz);
        return;
      } catch (error) {
        // The same sticker state stays available in 2D if WebGL is unavailable.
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
          drawMatrixTheme(p, sm0, sm1, tweenT, p);
        } else if (k === "vector" && g2.id === "pyraminx") {
          var sp0 = stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state;
          var sp1 = steps[stepIdx].state;
          drawPyraminxTheme(p, sp0, sp1, tweenT, p);
        } else {
          var sv0 = stepIdx > 0 ? steps[stepIdx - 1].state : steps[0].state;
          var sv1 = steps[stepIdx].state;
          drawVectorTheme(p, sv0, sv1, tweenT, p);
        }
      };
    }, host);
    requestAnimationFrame(resizeViz);
  }

  function kickDeferredVectorRemat() {
    if (!deferredVectorRematGraphs.length || !window.CayleyClient || !CayleyClient.rematerializeVectorPuzzleAsync)
      return;
    var pending = deferredVectorRematGraphs.slice();
    deferredVectorRematGraphs.length = 0;
    const request = revision;
    if (pending.includes(activeGraph())) setSolverStatus("Restoring the saved position…", "search");
    for (const graph of pending) {
      const isCurrentRequest = () => request === revision && activeGraph() === graph;
      rebuildVectorPath(graph).then(() => {
        if (isCurrentRequest()) setSolverStatus("", "idle");
      }).catch(error => {
        if (!isCurrentRequest()) return;
        setSolverStatus("", "idle");
        showError("Could not restore the path: " + error.message);
      });
    }
  }

  showGraph();
  kickDeferredVectorRemat();
})();
