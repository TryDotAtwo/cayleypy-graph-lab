(() => {
  "use strict";
  const goal = "1234";
  function neighbors(word) {
    return [0, 1, 2].map(index => {
      const slots = Array.from(word);
      [slots[index], slots[index + 1]] = [slots[index + 1], slots[index]];
      return slots.join("");
    });
  }

  // Exploring outward once gives both the growth series and a shortest route
  // home from every state in precisely the same block-swap metric.
  const words = [goal];
  const layers = [[goal]];
  const depths = new Map([[goal, 0]]);
  const towardGoal = new Map();
  for (const word of words) {
    const nextDepth = depths.get(word) + 1;
    for (const neighbor of neighbors(word)) {
      if (depths.has(neighbor)) continue;
      depths.set(neighbor, nextDepth);
      towardGoal.set(neighbor, word);
      (layers[nextDepth] ??= []).push(neighbor);
      words.push(neighbor);
    }
  }
  function path(word) {
    const route = [word];
    while (towardGoal.has(word)) {
      word = towardGoal.get(word);
      route.push(word);
    }
    return route;
  }
  window.CayleyLabModel = {goal, words, neighbors, distance: word => depths.get(word), layers, path};
})();
