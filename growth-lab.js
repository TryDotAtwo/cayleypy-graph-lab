(() => {
  'use strict';

  function bfsCounts() {
    let frontier = ['1234'];
    const seen = new Set(frontier);
    const counts = [];
    while (frontier.length) {
      counts.push(frontier.length);
      const next = [];
      for (const state of frontier) {
        for (let index = 0; index < state.length - 1; index++) {
          const p = state.split('');
          [p[index], p[index + 1]] = [p[index + 1], p[index]];
          const neighbor = p.join('');
          if (seen.has(neighbor)) continue;
          seen.add(neighbor);
          next.push(neighbor);
        }
      }
      frontier = next;
    }
    return counts;
  }

  const counts = bfsCounts();
  const ceiling = Math.max(...counts);

  function mount(canvas, {onChange = () => {}} = {}) {
    const ctx = canvas.getContext('2d');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0, height = 0, layer = 0, total = counts[0];
    let start = null, frame = 0, destroyed = false;

    function notify() {
      onChange({layer, count: counts[layer], total, complete: layer === counts.length - 1});
    }

    function draw(time = performance.now()) {
      if (destroyed || !width || !height) return;
      const compact = width < 345 || height < 230;
      const left = compact ? 26 : Math.min(58, width * .12);
      const right = width - (compact ? 12 : Math.min(38, width * .065));
      const top = compact ? 37 : Math.max(42, height * .15);
      const bottom = height - (compact ? 44 : 61);
      const stepX = (right - left) / counts.length;
      const barWidth = Math.min(compact ? 30 : 48, stepX * .64);
      const unit = Math.max(1, (bottom - top) / ceiling);
      const font = getComputedStyle(canvas).fontFamily || 'sans-serif';

      ctx.fillStyle = '#e8efd9';
      ctx.fillRect(0, 0, width, height);
      ctx.font = `500 ${compact ? 11 : 13}px ${font}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#45533d';
      ctx.fillText('New states', left, compact ? 15 : 23);
      ctx.textAlign = 'right';
      for (const value of [0, ceiling / 2, ceiling]) {
        const y = bottom - value * unit;
        ctx.lineWidth = value ? 1 : 1.4;
        ctx.strokeStyle = value ? '#a6b49a' : '#3e503f';
        ctx.setLineDash(value ? [2, 4] : []);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(String(value), left - 6, y + 4);
      }
      ctx.setLineDash([]);
      const progress = start === null || motion.matches ? 1 : Math.min(1, Math.max(0, (time - start) / 240));
      const eased = 1 - (1 - progress) ** 3;
      ctx.textAlign = 'center';
      counts.forEach((count, index) => {
        const x = left + stepX * (index + .5);
        ctx.strokeStyle = '#536148';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, bottom);
        ctx.lineTo(x, bottom + 4);
        ctx.stroke();
        ctx.fillStyle = index === layer ? '#923c2d' : '#41503b';
        ctx.font = `${index === layer ? 700 : 500} ${compact ? 11 : 13}px ${font}`;
        ctx.fillText(String(index), x, bottom + (compact ? 17 : 21));
        if (index > layer) return;

        const barHeight = count * unit * (index === layer ? eased : 1);
        ctx.fillStyle = index === layer ? '#e36c50' : '#78a180';
        ctx.fillRect(x - barWidth / 2, bottom - barHeight, barWidth, barHeight);
        ctx.strokeStyle = index === layer ? '#9e4433' : '#466e52';
        ctx.lineWidth = 1.2;
        if (barHeight > 1) ctx.strokeRect(x - barWidth / 2, bottom - barHeight, barWidth, barHeight);
        ctx.fillStyle = index === layer ? '#873727' : '#31563d';
        ctx.font = `${index === layer ? 700 : 600} ${compact ? 13 : 16}px ${font}`;
        ctx.fillText(String(count), x, bottom - barHeight - 6);
      });
      ctx.font = `500 ${compact ? 11 : 13}px ${font}`;
      ctx.fillStyle = '#45533d';
      ctx.fillText('Distance in swaps', (left + right) / 2, height - (compact ? 8 : 15));
      if (progress < 1 && !frame) frame = requestAnimationFrame(stamp => {
        frame = 0;
        draw(stamp);
      });
      if (progress === 1) start = null;
    }

    function resize() {
      const box = canvas.getBoundingClientRect();
      width = box.width;
      height = box.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }

    function step() {
      if (destroyed || layer === counts.length - 1) return;
      total += counts[++layer];
      start = motion.matches ? null : performance.now();
      draw();
      notify();
    }

    function reset() {
      if (destroyed) return;
      layer = 0;
      total = counts[0];
      start = null;
      draw();
      notify();
    }

    function keydown(event) {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) step();
      }
    }
    if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
    canvas.addEventListener('keydown', keydown);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    notify();
    return {
      step, reset,
      destroy() {
        destroyed = true;
        observer.disconnect();
        cancelAnimationFrame(frame);
        canvas.removeEventListener('keydown', keydown);
      }
    };
  }
  window.GrowthLab = {mount};
})();
