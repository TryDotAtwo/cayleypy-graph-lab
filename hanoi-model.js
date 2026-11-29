(() => {
  "use strict";

  const pegs = ["A", "B", "C"];
  // Read largest to smallest. The order of disks sharing a peg is forced.
  const words = pegs.flatMap(big => pegs.flatMap(mid => pegs.map(small => big + mid + small)));
  const transitions = new Map();
  for (const word of words) {
    const top = new Map(pegs.map(peg => [peg, word.lastIndexOf(peg)]));
    const moves = [];
    for (const from of pegs) {
      const disk = top.get(from);
      if (disk < 0) continue;
      for (const to of pegs) {
        if (to === from || top.get(to) >= disk) continue;
        moves.push({from, to, disk, word: word.slice(0, disk) + to + word.slice(disk + 1)});
      }
    }
    transitions.set(word, moves);
  }

  const goal = "CCC";
  const queue = [goal];
  const distance = new Map([[goal, 0]]);
  const towardGoal = new Map();
  for (const word of queue) {
    for (const move of transitions.get(word)) {
      if (distance.has(move.word)) continue;
      distance.set(move.word, distance.get(word) + 1);
      towardGoal.set(move.word, word);
      queue.push(move.word);
    }
  }

  window.HanoiModel = {
    pegs, words, goal,
    moves: word => transitions.get(word),
    distance: word => distance.get(word),
    step: word => towardGoal.get(word)
  };
})();
