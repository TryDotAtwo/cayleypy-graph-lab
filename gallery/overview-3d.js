/* The layout assigns coordinates to existing state IDs. It never changes the state graph. */
window.GalleryOverview3d = (() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const CAMERA_DISTANCE = 3.8;

  function order(point, bands) {
    if (!point.radius) return 0;
    const row = Math.min(bands - 1, Math.floor((point.z / point.radius + 1) * bands / 2));
    const longitude = (Math.atan2(point.y, point.x) / TAU + 1) % 1;
    return row + (row % 2 ? 1 - longitude : longitude);
  }

  function place(model) {
    const groups = Array.from({length: model.depthReached + 1}, () => []);
    for (const node of model.nodes) groups[node.depth].push(node);
    const positions = [{x: 0, y: 0, z: 0, radius: 0}];
    const shells = [];
    let seen = 0;
    for (let depth = 1; depth < groups.length; depth++) {
      const group = groups[depth];
      seen += group.length;
      const radius = .62 * depth / model.depthReached + .38 * Math.cbrt(seen / (model.nodes.length - 1));
      shells.push(radius);
      const slots = group.map((_, i) => {
        const z = 1 - 2 * (i + .5) / group.length;
        const radial = radius * Math.sqrt(1 - z * z);
        const angle = (i + depth * .4) * GOLDEN_ANGLE;
        return {x: radial * Math.cos(angle), y: radial * Math.sin(angle), z: z * radius, radius};
      });
      // Match children to nearby sectors of the next shell and distribute them across the sphere.
      const bands = Math.max(2, Math.round(Math.sqrt(group.length / 2)));
      slots.sort((a, b) => order(a, bands) - order(b, bands));
      group.sort((a, b) => order(positions[a.parent], bands) - order(positions[b.parent], bands));
      group.forEach((node, i) => { positions[node.id] = slots[i]; });
    }
    return {positions, shells};
  }

  function project(layout, width, height, yaw, pitch) {
    const center = {x: width / 2, y: height / 2};
    // Perspective enlarges the silhouette of the unit sphere beyond its equatorial section.
    const scale = (Math.min(width, height) / 2 - 12) * Math.sqrt(1 - 1 / CAMERA_DISTANCE ** 2);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    function point({x, y, z}) {
      const across = x * cy + z * sy;
      const forward = z * cy - x * sy;
      const vertical = y * cp - forward * sp;
      const depth = y * sp + forward * cp;
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE - depth);
      return {x: center.x + across * scale * perspective, y: center.y + vertical * scale * perspective, z: depth, perspective};
    }
    const boundaries = layout.shells.map(radius => scale * radius / Math.sqrt(1 - (radius / CAMERA_DISTANCE) ** 2));
    const guides = [];
    if (boundaries.length) {
      const circle = Array.from({length: 49}, (_, i) => [Math.cos(i * TAU / 48), Math.sin(i * TAU / 48)]);
      guides.push(circle.map(([x, y]) => point({x, y, z: 0})), circle.map(([x, z]) => point({x, y: 0, z})));
    }
    const points = layout.positions.map(point);
    return {points, center: points[0], boundaries, guides};
  }

  return {place, project};
})();
