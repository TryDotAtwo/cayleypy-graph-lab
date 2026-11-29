/* The layout assigns coordinates to existing state IDs. It never changes the state graph. */
window.GalleryOverview3d = (() => {
  "use strict";

  const CAMERA_DISTANCE = 3.8;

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
    const points = layout.positions.map(point);
    return {points, center: points[0], guides: layout.guides.map(guide => guide.map(point))};
  }

  return {project};
})();
