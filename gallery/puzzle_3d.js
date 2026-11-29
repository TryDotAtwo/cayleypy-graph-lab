/**
 * Куб 2×2 / 3×3 и Pyraminx в Three.js.
 * Вектор стикеров cayleypy для куба: грани по порядку U, F, R, B, L, D (не U,R,F,D,L,B).
 * Визуал: грани U, R, F, D, L, B — см. remapCayleyCubeToVisualOrder.
 * Генераторы QTM: f0, r2', d0', … — см. parseCayleyQtmMove.
 */
window.Puzzle3d = (function () {
  "use strict";

  var COLORS = [
    "#ffffff",
    "#ffd500",
    "#009b48",
    "#0045ad",
    "#ff5900",
    "#b90000",
  ];

  function stickerColor(v) {
    var i = Number(v) % COLORS.length;
    if (i < 0) i += COLORS.length;
    return COLORS[i];
  }

  /** cayleypy: грани U,F,R,B,L,D → визуал U,R,F,D,L,B. */
  function remapCayleyCubeToVisualOrder(flat, grid) {
    var L = grid * grid;
    var visFromCayley = [0, 2, 1, 5, 4, 3];
    var out = new Array(6 * L);
    var vi;
    for (vi = 0; vi < 6; vi++) {
      var ci = visFromCayley[vi];
      var k;
      for (k = 0; k < L; k++) out[vi * L + k] = flat[ci * L + k];
    }
    return out;
  }

  function makeFaceTexture(slice, grid) {
    var n = grid * grid;
    var c = document.createElement("canvas");
    var px = 192;
    c.width = px;
    c.height = px;
    var ctx = c.getContext("2d");
    var cell = px / grid;
    for (var i = 0; i < n; i++) {
      var v = slice[i] !== undefined ? slice[i] : 0;
      ctx.fillStyle = stickerColor(v);
      var r = Math.floor(i / grid);
      var cc = i % grid;
      ctx.fillRect(cc * cell + 1, r * cell + 1, cell - 2, cell - 2);
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = 1;
      ctx.strokeRect(cc * cell + 0.5, r * cell + 0.5, cell - 1, cell - 1);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  /** Треугольная сетка 1+3+5 (9 стикеров) на canvas для грани pyraminx. */
  function makePyraminxFaceTexture(slice9) {
    var c = document.createElement("canvas");
    var px = 220;
    c.width = px;
    c.height = px;
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#1a1d28";
    ctx.fillRect(0, 0, px, px);
    var rows = [1, 3, 5];
    var pad = 14;
    var h = px - pad * 2;
    var triW = h;
    var x0 = pad;
    var y0 = pad;
    var row;
    var idx = 0;
    for (row = 0; row < 3; row++) {
      var cnt = rows[row];
      var rowW = (triW * cnt) / 5;
      var sx = x0 + (triW - rowW) / 2;
      var sy = y0 + (row / 3) * h * 0.92;
      var cell = rowW / Math.max(cnt, 1);
      var k;
      for (k = 0; k < cnt; k++) {
        var v = slice9[idx] !== undefined ? slice9[idx] : 0;
        idx++;
        ctx.fillStyle = stickerColor(v);
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = 1;
        ctx.fillRect(sx + k * cell + 1, sy + 1, cell - 2, cell * 0.85);
        ctx.strokeRect(sx + k * cell + 0.5, sy + 0.5, cell - 1, cell * 0.85);
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  var inst = null;

  function dispose() {
    if (!inst) return;
    if (inst.raf != null) {
      cancelAnimationFrame(inst.raf);
      inst.raf = null;
    }
    if (inst.renderer) {
      try {
        inst.renderer.dispose();
        if (inst.host && inst.renderer.domElement.parentNode) {
          inst.host.removeChild(inst.renderer.domElement);
        }
      } catch (e) {}
    }
    inst = null;
  }

  function lerpSticker(a, b, t) {
    return a + (b - a) * t;
  }

  function blendSlices(s0, s1, t, len) {
    var o = new Array(len);
    for (var i = 0; i < len; i++) {
      var va = s0[i] !== undefined ? Number(s0[i]) : 0;
      var vb = s1[i] !== undefined ? Number(s1[i]) : va;
      o[i] = Math.round(lerpSticker(va, vb, t));
    }
    return o;
  }

  /** Классические U,R,F,D,L,B и четверть-обороты. */
  function parseSingmasterMove(name) {
    if (!name || typeof name !== "string") return null;
    var s = name.trim();
    if (!s.length) return null;
    var faceMap = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
    var fi = faceMap[s[0].toUpperCase()];
    if (fi === undefined) return null;
    if (s.length >= 2 && (s[1] === "w" || s[1] === "W")) return null;
    var quarter = 1;
    if (s.indexOf("2") >= 0 || s.indexOf("²") >= 0) quarter = 2;
    var prime = s[1] === "'" || s[1] === "i" || s[1] === "3";
    return { type: "face", face: fi, quarter: quarter, prime: prime };
  }

  /**
   * cayleypy QTM: f0, f2', r0, d2, при n×n — f/r/d + слой; внешние слои = грани F/B, L/R, D/U.
   */
  function parseCayleyQtmMove(name, grid) {
    if (!name || typeof name !== "string") return null;
    var s = name.trim();
    if (!s.length) return null;
    var prime = /'|_inv$/i.test(s) || s.indexOf("_inv") >= 0;
    var base = s.replace(/'/g, "").replace(/_inv$/i, "");
    var quarter = 1;
    if (base.indexOf("^2") >= 0) {
      quarter = 2;
    }
    base = base.replace(/\^2/g, "");
    var m = /^([frd])(\d+)$/i.exec(base);
    if (!m) return parseSingmasterMove(s);
    var axis = m[1].toLowerCase();
    var si = parseInt(m[2], 10);
    var n = grid;
    var letter = null;
    if (axis === "f") {
      if (si === 0) letter = "F";
      else if (si === n - 1) letter = "B";
    } else if (axis === "r") {
      if (si === 0) letter = "L";
      else if (si === n - 1) letter = "R";
    } else if (axis === "d") {
      if (si === 0) letter = "D";
      else if (si === n - 1) letter = "U";
    }
    if (!letter) {
      if (n > 2 && si > 0 && si < n - 1) {
        return { type: "slice", axis: axis, si: si, quarter: quarter, prime: prime };
      }
      return null;
    }
    var faceMap = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
    return { type: "face", face: faceMap[letter], quarter: quarter, prime: prime };
  }

  function parseCubeMove(edge, grid) {
    if (!edge) return null;
    var a = parseCayleyQtmMove(edge, grid);
    if (a) return a;
    return parseSingmasterMove(edge);
  }

  /** Pyraminx: F, D, BL, BR и типы r,l,b,u. */
  function parsePyraminxMove(name) {
    if (!name || typeof name !== "string") return null;
    var s = name.trim();
    if (!s.length) return null;

    var prime = /'|_inv$/i.test(s) || s.indexOf("_inv") >= 0;
    var base = s.replace(/'/g, "").replace(/_inv$/i, "");

    var faceMap = { F: 0, D: 1, BL: 2, BR: 3 };
    if (faceMap[base] !== undefined) {
      return { kind: "face", face: faceMap[base], prime: prime };
    }

    var tipMap = { u: 0, b: 1, l: 2, r: 3 };
    if (tipMap[base.toLowerCase()] !== undefined) {
      return { kind: "tip", face: tipMap[base.toLowerCase()], prime: prime };
    }

    return null;
  }

  function mountCube(host, opts) {
    var graphId = opts.graphId || "";
    var grid = graphId === "rubik_222" ? 2 : 3;
    var faceLen = grid * grid;
    var total = faceLen * 6;

    var scene = new THREE.Scene();
    var aspect = Math.max(host.clientWidth || 400, 200) / Math.max(host.clientHeight || 320, 200);
    var camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    camera.position.set(2.6, 2.0, 3.4);
    camera.lookAt(0, 0, 0);

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 400, host.clientHeight || 320);
    renderer.setClearColor(0x000000, 0);
    renderer.sortObjects = true;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    var dl = new THREE.DirectionalLight(0xffffff, 0.95);
    dl.position.set(5, 8, 6);
    scene.add(dl);
    var fill = new THREE.DirectionalLight(0xaaccff, 0.25);
    fill.position.set(-4, 2, -3);
    scene.add(fill);

    var faceSize = 1.0 * grid;
    var h = 0.5 * faceSize;

    var g = new THREE.Group();
    var faceMeshes = [];
    var facePivots = [];

    var FACE_TURN_META = [
      { ax: new THREE.Vector3(0, 1, 0), sign: -1 },
      { ax: new THREE.Vector3(1, 0, 0), sign: 1 },
      { ax: new THREE.Vector3(0, 0, 1), sign: -1 },
      { ax: new THREE.Vector3(0, 1, 0), sign: 1 },
      { ax: new THREE.Vector3(1, 0, 0), sign: -1 },
      { ax: new THREE.Vector3(0, 0, 1), sign: 1 },
    ];

    var faceSpec = [
      { pos: [0, h, 0], rot: [-Math.PI / 2, 0, 0] },
      { pos: [h, 0, 0], rot: [0, Math.PI / 2, 0] },
      { pos: [0, 0, h], rot: [0, 0, 0] },
      { pos: [0, -h, 0], rot: [Math.PI / 2, 0, 0] },
      { pos: [-h, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { pos: [0, 0, -h], rot: [0, Math.PI, 0] },
    ];

    var f;
    for (f = 0; f < 6; f++) {
      var geo = new THREE.PlaneGeometry(faceSize * 1.002, faceSize * 1.002);
      var mat = new THREE.MeshStandardMaterial({
        map: null,
        roughness: 0.42,
        metalness: 0.08,
        depthWrite: true,
        depthTest: true,
        side: THREE.FrontSide,
      });
      var mesh = new THREE.Mesh(geo, mat);
      var o = faceSpec[f];
      var pivot = new THREE.Group();
      pivot.position.set(o.pos[0], o.pos[1], o.pos[2]);
      mesh.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
      pivot.add(mesh);
      g.add(pivot);
      facePivots.push(pivot);
      faceMeshes.push(mesh);
    }
    scene.add(g);

    function sliceForFace(flat, fi) {
      var start = fi * faceLen;
      return flat.slice(start, start + faceLen);
    }

    function updateTexturesFromFlatVis(blendedVis) {
      for (f = 0; f < 6; f++) {
        var sl = sliceForFace(blendedVis, f);
        var old = inst.faceMeshes[f].material.map;
        inst.faceMeshes[f].material.map = makeFaceTexture(sl, grid);
        inst.faceMeshes[f].material.needsUpdate = true;
        if (old && old.dispose) old.dispose();
      }
    }

    function updateTextures(s0, s1, t) {
      var flat0 = s0 && s0.length ? s0 : [];
      var flat1 = s1 && s1.length ? s1 : flat0;
      var blended = blendSlices(flat0, flat1, t, total);
      var vis = remapCayleyCubeToVisualOrder(blended, grid);
      updateTexturesFromFlatVis(vis);
    }

    function resetFacePivots() {
      for (f = 0; f < inst.facePivots.length; f++) {
        inst.facePivots[f].quaternion.identity();
      }
    }

    inst = {
      mode: "cube",
      faceTurnMeta: FACE_TURN_META,
      host: host,
      scene: scene,
      camera: camera,
      renderer: renderer,
      faceMeshes: faceMeshes,
      facePivots: facePivots,
      grid: grid,
      faceLen: faceLen,
      total: total,
      getState: opts.getState || function () {
        return { s0: [], s1: [], t: 1, edge: null };
      },
      group: g,
      raf: null,
    };

    function loop() {
      if (!inst || inst.mode !== "cube") return;
      var st = inst.getState();
      var edge = st.edge;
      var move = parseCubeMove(edge || "", grid);
      var te = st.t !== undefined ? st.t : 1;
      var s0c = st.s0 && st.s0.length ? st.s0 : [];
      var s1c = st.s1 && st.s1.length ? st.s1 : s0c;
      var easeTe = te;
      if (te > 0 && te < 1 && typeof st.ease === "function") easeTe = st.ease(te);
      else if (te > 0 && te < 1) {
        var x = 1 - te;
        easeTe = 1 - x * x * x * x * x;
      }
      inst.group.position.set(0, 0, 0);
      if (move && move.type === "slice" && te < 1) {
        resetFacePivots();
        var bob = 0.07 * Math.sin(te * Math.PI);
        var pm = move.prime ? -1 : 1;
        if (move.axis === "f") inst.group.position.z = bob * pm;
        else if (move.axis === "r") inst.group.position.x = bob * pm;
        else inst.group.position.y = bob * pm;
        updateTextures(s0c, s1c, easeTe);
      } else if (move && move.type === "face" && te < 1) {
        resetFacePivots();
        var meta = inst.faceTurnMeta[move.face];
        var base = (Math.PI / 2) * move.quarter;
        var dir = move.prime ? -1 : 1;
        var ang = base * te * dir * meta.sign;
        inst.facePivots[move.face].rotateOnWorldAxis(meta.ax, ang);
        updateTexturesFromFlatVis(remapCayleyCubeToVisualOrder(s0c, grid));
      } else {
        resetFacePivots();
        if (move && move.type === "face" && te >= 1) {
          updateTexturesFromFlatVis(remapCayleyCubeToVisualOrder(s1c, grid));
        } else if (move && move.type === "slice" && te >= 1) {
          updateTexturesFromFlatVis(remapCayleyCubeToVisualOrder(s1c, grid));
        } else {
          updateTextures(s0c, s1c, easeTe >= 1 ? 1 : easeTe);
        }
      }
      inst.group.rotation.y += 0.00085;
      inst.renderer.render(inst.scene, inst.camera);
      inst.raf = requestAnimationFrame(loop);
    }
    inst.raf = requestAnimationFrame(loop);
  }

  function mountPyraminx(host, opts) {
    var faceLen = 9;
    var total = 36;

    var scene = new THREE.Scene();
    var aspect = Math.max(host.clientWidth || 400, 200) / Math.max(host.clientHeight || 320, 200);
    var camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 100);
    camera.position.set(0, 1.2, 3.6);
    camera.lookAt(0, 0.2, 0);

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth || 400, host.clientHeight || 320);
    renderer.setClearColor(0x000000, 0);
    renderer.sortObjects = true;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.52));
    var dl = new THREE.DirectionalLight(0xffffff, 0.92);
    dl.position.set(4, 6, 5);
    scene.add(dl);
    var fill = new THREE.DirectionalLight(0xaaccff, 0.22);
    fill.position.set(-4, 2, -3);
    scene.add(fill);

    var s = 1.35;
    var V = [
      new THREE.Vector3(1, 1, 1).multiplyScalar(s),
      new THREE.Vector3(1, -1, -1).multiplyScalar(s),
      new THREE.Vector3(-1, 1, -1).multiplyScalar(s),
      new THREE.Vector3(-1, -1, 1).multiplyScalar(s),
    ];
    var faceIdx = [
      [0, 1, 2],
      [0, 1, 3],
      [0, 2, 3],
      [1, 2, 3],
    ];

    var fi;
    var g = new THREE.Group();
    var faceMeshes = [];
    var facePivots = [];
    var faceTurnMeta = [];

    for (fi = 0; fi < 4; fi++) {
      var tri = faceIdx[fi];
      var a = V[tri[0]];
      var b = V[tri[1]];
      var c = V[tri[2]];

      var centroid = new THREE.Vector3().addVectors(a, b).add(c).multiplyScalar(1 / 3);
      var fn = new THREE.Vector3()
        .subVectors(b, a)
        .cross(new THREE.Vector3().subVectors(c, a))
        .normalize();

      var ra = a.clone().sub(centroid);
      var rb = b.clone().sub(centroid);
      var rc = c.clone().sub(centroid);

      var geo = new THREE.BufferGeometry();
      var verts = new Float32Array([
        ra.x, ra.y, ra.z,
        rb.x, rb.y, rb.z,
        rc.x, rc.y, rc.z
      ]);
      geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
      geo.computeVertexNormals();

      var mat = new THREE.MeshStandardMaterial({
        map: null,
        roughness: 0.42,
        metalness: 0.06,
        side: THREE.DoubleSide,
      });

      var mesh = new THREE.Mesh(geo, mat);
      var pivot = new THREE.Group();
      pivot.position.copy(centroid);
      pivot.add(mesh);
      g.add(pivot);

      facePivots.push(pivot);
      faceMeshes.push(mesh);
      faceTurnMeta.push({
        axis: fn.clone().normalize(),
        centroid: centroid.clone(),
      });
    }

    g.rotation.x = -0.18;
    scene.add(g);

    function sliceForFace(flat, f) {
      var start = f * faceLen;
      return flat.slice(start, start + faceLen);
    }

    function updateTexturesFromFlat(flat) {
      var safe = flat && flat.length ? flat.slice() : [];
      while (safe.length < total) safe.push(0);

      for (fi = 0; fi < 4; fi++) {
        var sl = sliceForFace(safe, fi);
        while (sl.length < faceLen) sl.push(0);

        var old = faceMeshes[fi].material.map;
        faceMeshes[fi].material.map = makePyraminxFaceTexture(sl);
        faceMeshes[fi].material.needsUpdate = true;
        if (old && old.dispose) old.dispose();
      }
    }

    function updateTextures(s0, s1, t) {
      var flat0 = s0 && s0.length ? s0 : [];
      var flat1 = s1 && s1.length ? s1 : flat0;
      var blended = blendSlices(flat0, flat1, t, total);
      updateTexturesFromFlat(blended);
    }

    function resetPivots() {
      for (fi = 0; fi < facePivots.length; fi++) {
        facePivots[fi].rotation.set(0, 0, 0);
        facePivots[fi].quaternion.identity();
      }
    }

    inst = {
      mode: "pyraminx",
      host: host,
      scene: scene,
      camera: camera,
      renderer: renderer,
      faceMeshes: faceMeshes,
      facePivots: facePivots,
      faceTurnMeta: faceTurnMeta,
      getState: opts.getState || function () {
        return { s0: [], s1: [], t: 1, edge: null };
      },
      group: g,
      raf: null,
    };

    function loop() {
      if (!inst || inst.mode !== "pyraminx") return;

      var st = inst.getState();
      var edge = st.edge;
      var pm = parsePyraminxMove(edge || "");
      var te = st.t !== undefined ? st.t : 1;
      var s0 = st.s0 && st.s0.length ? st.s0 : [];
      var s1 = st.s1 && st.s1.length ? st.s1 : s0;

      var easeTe = te;
      if (te > 0 && te < 1 && typeof st.ease === "function") easeTe = st.ease(te);
      else if (te > 0 && te < 1) {
        var x = 1 - te;
        easeTe = 1 - x * x * x * x * x;
      }

      resetPivots();

      if (pm && te < 1) {
        var meta = inst.faceTurnMeta[pm.face];
        var pivot = inst.facePivots[pm.face];
        var fullTurn = pm.kind === "tip" ? Math.PI / 3 : (2 * Math.PI) / 3;
        var ang = fullTurn * easeTe * (pm.prime ? -1 : 1);

        pivot.position.copy(meta.centroid);
        pivot.rotateOnWorldAxis(meta.axis, ang);

        updateTexturesFromFlat(s0);
      } else if (pm && te >= 1) {
        updateTexturesFromFlat(s1);
      } else {
        updateTextures(s0, s1, easeTe >= 1 ? 1 : easeTe);
      }

      inst.group.rotation.y += 0.0006;
      inst.renderer.render(inst.scene, inst.camera);
      inst.raf = requestAnimationFrame(loop);
    }

    inst.raf = requestAnimationFrame(loop);
  }

  function mount(host, opts) {
    dispose();
    if (typeof THREE === "undefined" || !host) return;
    var gid = (opts && opts.graphId) || "";
    if (gid === "pyraminx") {
      mountPyraminx(host, opts);
    } else {
      mountCube(host, opts);
    }
  }

  function resize(host) {
    if (!inst || !inst.renderer || !host) return;
    var w = host.clientWidth || 400;
    var h = host.clientHeight || 320;
    inst.camera.aspect = w / h;
    inst.camera.updateProjectionMatrix();
    inst.renderer.setSize(w, h);
  }

  return {
    mount: mount,
    dispose: dispose,
    resize: resize,
    isActive: function () {
      return !!inst;
    },
  };
})();
