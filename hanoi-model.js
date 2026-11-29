(() => {
  "use strict";

  const pegs = ["A", "B", "C"];
  const diskColors = ["gold", "blue", "teal", "violet", "green", "coral"];
  const smallTowerNames = [
    ["Disk"],
    ["Large disk", "Small disk"],
    ["Large disk", "Medium disk", "Small disk"]
  ];

  function create(size) {
    // Each word assigns the disks, largest to smallest, to their pegs.
    let words = [""];
    for (let i = 0; i < size; i++) words = words.flatMap(word => pegs.map(peg => word + peg));

    const disks = Array.from({length: size}, (_, disk) => ({
      name: smallTowerNames[size - 1]?.[disk] ?? "Disk " + (size - disk),
      color: diskColors[disk === size - 1 && size > 1 ? diskColors.length - 1 : disk]
    }));
    const transitions = new Map();
    let moveCount = 0;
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
      moveCount += moves.length;
    }

    const initial = "A".repeat(size);
    const goal = "C".repeat(size);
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

    return {
      size, pegs, disks, words, initial, goal, edgeCount: moveCount / 2,
      moves: word => transitions.get(word),
      distance: word => distance.get(word),
      step: word => towardGoal.get(word)
    };
  }

  window.HanoiModel = {create};
})();
