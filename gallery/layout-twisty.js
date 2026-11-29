/* Place each shortest-route branch at the physical site of its first turn. */
window.GalleryTwistyLayouts = (() => {
  "use strict";

  const supported = new Set(["rubik_222", "rubik_333", "pyraminx", "mini_pyramorphix"]);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const cos30 = Math.sqrt(3) / 2;
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const scale = (a, factor) => a.map(x => x * factor);
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
  const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
  const unit = a => scale(a, 1 / Math.hypot(...a));
  const distance = (a, b) => Math.hypot(...sub(a, b));
  const solidPoint = ([x, y, z]) => [x, -y, z];
  const key = p => p.map(x => Math.round(x * 1e6)).join(",");

  function faceFrame(model, face, normal, anchor) {
    const net = model.netPoint(face, anchor);
    const u = unit(cross(normal, Math.abs(normal[1]) < .8 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(normal, u);
    const [a, b] = sub(model.netPoint(face, add(anchor, u)), net);
    const [c, d] = sub(model.netPoint(face, add(anchor, v)), net);
    const determinant = a * d - b * c;
    return {
      net,
      fold([x, y]) {
        const [s, t] = [x - net[0], y - net[1]];
        return solidPoint(add(anchor, add(
          scale(u, (d * s - c * t) / determinant),
          scale(v, (a * t - b * s) / determinant)
        )));
      }
    };
  }

  function frame(model) {
    const normals = [];
    const stickers = [];
    for (const panel of model.panels) {
      if (panel.index < 0) continue;
      normals[panel.face] = panel.normal;
      stickers[panel.index] = panel;
      for (const marker of panel.markers ?? []) stickers[marker.index] = {center: marker.point};
    }
    const center = scale(model.netSize, .5);
    const faceRadius = model.radius / (model.tetra ? 3 : Math.sqrt(3));
    const faces = normals.map((normal, face) => {
      const anchor = scale(normal, faceRadius);
      return {normal, face, anchor, ...faceFrame(model, face, normal, anchor)};
    });
    const sites = faces.map(({anchor, normal, net, fold}) => ({anchor, direction: normal, net, fold}));
    const tips = model.tetra ? normals.map(normal => scale(normal, -model.radius)) : [];
    const netOutlines = faces.map(({face, net}) => model.tetra
      ? tips.filter((_, tip) => tip !== face).map(tip => model.netPoint(face, tip))
      : [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(offset => add(net, offset)));

    function includeSite(anchor, omittedFaces) {
      // A cut edge or tip can appear twice in a net. Use the copy nearest its
      // center, keeping a single plot site for that physical axis.
      let copy = null;
      for (const {face, normal} of faces) {
        if (omittedFaces.includes(face)) continue;
        const candidate = faceFrame(model, face, normal, anchor);
        if (!copy || distance(candidate.net, center) < distance(copy.net, center) - 1e-8) copy = candidate;
      }
      sites.push({anchor, direction: unit(anchor), ...copy});
    }
    for (const [tip, anchor] of tips.entries()) {
      includeSite(anchor, [tip]);
      for (let other = tip + 1; other < tips.length; other++) {
        includeSite(scale(add(anchor, tips[other]), .5), [tip, other]);
      }
    }

    function guides(outlines) {
      const edges = new Map();
      for (const outline of outlines) {
        outline.forEach((from, i) => {
          const to = outline[(i + 1) % outline.length];
          edges.set([key(from), key(to)].sort().join("|"), [from, to]);
        });
      }
      return Array.from(edges.values());
    }

    return {
      center, stickers, sites,
      netGuides: guides(netOutlines),
      solidGuides: guides(netOutlines.map((outline, face) => outline.map(faces[face].fold)))
    };
  }

  function turnsBySite(graph, geometry, {sites, stickers}) {
    const sections = new Map();
    graph.generator_names.forEach((name, index) => {
      const turn = geometry.turns.get(name);
      const affected = stickers.filter(sticker => turn.affects(sticker));
      const moment = affected.reduce((sum, sticker) => sum + dot(sticker.center, turn.axis), 0);
      const side = moment < -1e-8 ? -1 : 1;
      const direction = scale(turn.axis, side);
      const site = sites.reduce((best, candidate) =>
        dot(candidate.direction, direction) > dot(best.direction, direction) ? candidate : best);
      if (!sections.has(site)) sections.set(site, []);
      sections.get(site).push({index, angle: side * turn.angle, affected: affected.length, nodes: []});
    });
    return sections;
  }

  function netOrigin(center, sites) {
    // The root is inside the solid. Its planar indicator sits on the net near
    // the middle, in a gap between the physical turn sites.
    const choices = [center];
    for (const radius of [.18, .32]) {
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        choices.push(add(center, [radius * Math.cos(angle), radius * Math.sin(angle)]));
      }
    }
    const room = point => Math.min(...sites.map(site => distance(point, site.net))) - .24 * distance(point, center);
    return choices.reduce((best, choice) => room(choice) > room(best) ? choice : best);
  }

  function place(graph, model) {
    if (!supported.has(graph.id) || !window.Puzzle3d?.geometryFor) return null;
    const geometry = window.Puzzle3d.geometryFor(graph);
    const shape = frame(geometry);
    const sections = turnsBySite(graph, geometry, shape);
    const branches = new Map(Array.from(sections.values()).flat().map(branch => [branch.index, branch]));
    const firstTurn = [];
    for (const {id, parent, generator} of model.nodes) {
      if (!id) continue;
      const branch = parent === 0 ? branches.get(generator) : firstTurn[parent];
      firstTurn[id] = branch;
      branch.nodes.push(id);
    }

    const sites = Array.from(sections).filter(([, group]) => group.some(branch => branch.nodes.length))
      .map(([site]) => site);
    const root = netOrigin(shape.center, sites);
    const net = [root], solid = [[0, 0, 0]];
    for (const site of sites) {
      const group = sections.get(site).filter(branch => branch.nodes.length)
        .sort((a, b) => a.angle - b.angle || a.affected - b.affected || a.index - b.index);
      const otherSites = sites.filter(other => other !== site).map(other => distance(site.net, other.net));
      const radius = Math.min(.42, distance(root, site.net) * .75, ...otherSites.map(gap => gap * .43));
      const [dx, dy] = unit(sub(site.net, root));
      // Slant the signed-turn rows to keep inverse pairs readable after folding.
      const slant = [-cos30 * dy - .5 * dx, cos30 * dx - .5 * dy];
      const spread = radius * (group.length === 1 ? .86 : .88 / group.length);
      for (const [index, branch] of group.entries()) {
        const along = group.length === 1 ? 0 : radius * 1.08 * (index / (group.length - 1) - .5);
        const origin = add(site.net, scale(slant, along));
        for (const [i, id] of branch.nodes.entries()) {
          const r = spread * Math.sqrt(i / Math.max(1, branch.nodes.length - 1));
          const angle = i * goldenAngle + branch.angle;
          const point = add(origin, [r * Math.cos(angle), r * Math.sin(angle)]);
          net[id] = point;
          solid[id] = site.fold(point);
        }
      }
    }

    const caption = geometry.tetra ? "Shortest routes grouped by their first turn around the tetrahedron." :
      "Shortest routes grouped by their first face turn.";
    return {net, solid, caption, netGuides: shape.netGuides, solidGuides: shape.solidGuides};
  }

  return {place};
})();
