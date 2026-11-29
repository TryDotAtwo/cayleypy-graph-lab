(() => {
  "use strict";

  const tokenColors = ["#ff9c78", "#b49ddc", "#eac377", "#94b3de", "#a1c6a5",
    "#eaa2ba", "#86c3c4", "#d6aa89", "#c3aedd", "#f0ad7c"];
  const palettes = {
    light: {even: "#ad462e", odd: "#6b51a0", rail: "#e4dcef", rule: "#b3a5c4", muted: "#685d76", slot: "#f5effc"},
    dark: {even: "#ffa180", odd: "#c7a9fc", rail: "#382f45", rule: "#786a88", muted: "#c4b9d1", slot: "#30283b"}
  };

  function line(ctx, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function label(ctx, content, x, y, size, color, mono = false) {
    ctx.font = `650 ${size}px ${mono ? "Consolas, monospace" : "Bricolage, system-ui, sans-serif"}`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(content, x, y);
  }

  function roundedBox(ctx, x, y, width, height, radius, fill, rim, weight) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    line(ctx, rim, weight);
  }

  function pairsOf(permutation) {
    return permutation.flatMap((other, slot) => other > slot ? [[slot, other]] : []);
  }

  function brackets(ctx, pairs, {x, y, direction, gap, color, emphasized}) {
    if (!pairs.length) return;
    ctx.beginPath();
    for (const [left, right] of pairs) {
      const a = x(left), b = x(right);
      ctx.moveTo(a, y);
      ctx.bezierCurveTo(a, y + direction * gap, b, y + direction * gap, b, y);
    }
    ctx.globalAlpha = emphasized ? 1 : .5;
    line(ctx, color, emphasized ? 2.5 : 1.45);
    ctx.globalAlpha = 1;
  }

  function draw(p, graph, before, current, progress, edge, preview) {
    const n = current.length;
    if (n < 2 || p.width < 30 || p.height < 30) return;
    const ctx = p.drawingContext;
    const colors = palettes[document.documentElement.dataset.theme] ?? palettes.light;
    const step = Math.min(82, (p.width - 22) / n, p.height / 3.9);
    const size = Math.min(49, step * .79);
    const x = slot => (p.width - (n - 1) * step) / 2 + slot * step;
    const y = p.height / 2;
    const moveName = preview?.edge ?? (progress < 1 ? edge : null);
    const moveId = moveName == null ? -1 : graph.generator_names.indexOf(moveName);
    const permutations = graph.generator_permutations;
    const active = permutations[moveId];
    const even = pairsOf(moveId === 0 ? active : permutations[1]);
    const odd = pairsOf(permutations[2]);
    const exactPreview = preview?.target?.length === n;
    const animating = !exactPreview && active && progress < 1 && before.length === n;
    const accent = moveId === 2 ? colors.odd : colors.even;
    const moving = new Set(active ? pairsOf(active).flat() : []);
    const textSize = Math.max(9, Math.min(14, step * .28));

    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    const railInset = size * .69;
    roundedBox(ctx, x(0) - railInset, y - size * .66,
      x(n - 1) - x(0) + 2 * railInset, size * 1.32, size * .26, colors.rail, colors.rule, 1.1);
    const guideY = size * .88;
    brackets(ctx, even, {x, y: y - guideY, direction: -1, gap: size * .43,
      color: colors.even, emphasized: moveId === 0 || moveId === 1});
    brackets(ctx, odd, {x, y: y + guideY, direction: 1, gap: size * .43,
      color: colors.odd, emphasized: moveId === 2});
    label(ctx, moveId === 0 ? "First pair" : "Even pairs",
      moveId === 0 ? (x(0) + x(1)) / 2 : p.width / 2,
      y - size * 1.55, textSize, colors.even);
    label(ctx, "Odd pairs", p.width / 2, y + size * 1.55, textSize, colors.odd);

    if (animating) {
      for (const slot of moving) {
        roundedBox(ctx, x(slot) - size / 2, y - size / 2, size, size,
          size * .24, colors.slot, colors.rule, .8);
      }
    }
    const tokens = exactPreview ? preview.target : animating ? before : current;
    tokens.forEach((token, slot) => {
      // The transpositions are involutions, so gather indices are destinations too.
      const destination = animating ? active[slot] : slot;
      const px = x(slot + (destination - slot) * (animating ? progress : 0));
      const lift = animating ? Math.sign(slot - destination) * size * .62 * Math.sin(Math.PI * progress) : 0;
      const highlighted = moving.has(slot);
      roundedBox(ctx, px - size / 2, y + lift - size / 2, size, size, size * .24,
        tokenColors[token % tokenColors.length], highlighted ? accent : "#504456", highlighted ? 2.2 : 1.2);
      label(ctx, String(token + 1), px, y + lift, Math.max(9, Math.min(20, size * .46)), "#2c2631");
    });
    for (let slot = 0; slot < n; slot++) {
      label(ctx, String(slot), x(slot), y + size * 2.08,
        Math.max(8, Math.min(11, step * .24)), colors.muted, true);
    }
    if (exactPreview) {
      label(ctx, "Preview", p.width / 2, y - size * 2.13, textSize, colors.muted);
    }
    ctx.restore();
  }

  window.CayleyRapaportDiagram = {draw};
})();
