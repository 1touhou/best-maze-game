// maze-gen.js — carves each level's maze and stocks it: a recursive-
// backtracker labyrinth, lightly braided so loops exist, with the exit at
// the farthest reachable cell, brass keys hidden in dead ends, shortcut
// doors that only a spare key opens, oil flasks, compass charges, chalk,
// gems, cracked trap tiles, and wisp sentries on patrol.

import { makeRng } from './rng.js';

export const DIR = {
  N: { dx: 0, dy: -1, bit: 1, opposite: 'S' },
  E: { dx: 1, dy: 0, bit: 2, opposite: 'W' },
  S: { dx: 0, dy: 1, bit: 4, opposite: 'N' },
  W: { dx: -1, dy: 0, bit: 8, opposite: 'E' },
};
export const DIR_NAMES = Object.keys(DIR);
export const cellKey = (x, y) => `${x},${y}`;

export function levelConfig(level) {
  const size = Math.min(11 + (level - 1) * 4, 39);
  return {
    level,
    width: size,
    height: size,
    keysNeeded: Math.min(1 + Math.floor((level - 1) / 3), 3),
    braid: Math.max(0.02, 0.16 - level * 0.015),
    sentries: level < 3 ? 0 : Math.min(1 + Math.floor((level - 3) / 2), 5),
    traps: level < 2 ? 0 : Math.min(4 + level * 2, 26),
    shortcutDoors: level < 3 ? 0 : Math.min(1 + Math.floor(level / 3), 4),
    oilDrainPerSecond: 0.55 + level * 0.07,
    name: LEVEL_NAMES[(level - 1) % LEVEL_NAMES.length] +
      (level > LEVEL_NAMES.length ? ` ${Math.floor((level - 1) / LEVEL_NAMES.length) + 1}` : ''),
  };
}

const LEVEL_NAMES = [
  'The Shallow Steps', 'Mosslight Halls', 'The Drowned Arcade', 'Ember Vaults',
  'The Listening Dark', 'Salt & Cinder', 'The Ninth Lantern', 'Deepwick',
];

function carveMaze(width, height, rng, braid) {
  const walls = new Uint8Array(width * height).fill(15);
  const visited = new Uint8Array(width * height);
  const stack = [{ x: 0, y: height - 1 }];
  visited[(height - 1) * width] = 1;
  while (stack.length) {
    const cell = stack[stack.length - 1];
    const options = DIR_NAMES.filter((name) => {
      const nx = cell.x + DIR[name].dx, ny = cell.y + DIR[name].dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && !visited[ny * width + nx];
    });
    if (!options.length) { stack.pop(); continue; }
    const name = rng.pick(options);
    const nx = cell.x + DIR[name].dx, ny = cell.y + DIR[name].dy;
    walls[cell.y * width + cell.x] &= ~DIR[name].bit;
    walls[ny * width + nx] &= ~DIR[DIR[name].opposite].bit;
    visited[ny * width + nx] = 1;
    stack.push({ x: nx, y: ny });
  }
  // Braiding knocks out a few extra walls so the maze has loops to gamble on
  // instead of one forced route; deeper levels braid less and bite harder.
  const knockouts = Math.floor(width * height * braid);
  for (let i = 0; i < knockouts; i++) {
    const x = rng.int(0, width - 1), y = rng.int(0, height - 1);
    const name = rng.pick(DIR_NAMES);
    const nx = x + DIR[name].dx, ny = y + DIR[name].dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    walls[y * width + x] &= ~DIR[name].bit;
    walls[ny * width + nx] &= ~DIR[DIR[name].opposite].bit;
  }
  return walls;
}

export function openNeighbours(maze, x, y) {
  const out = [];
  const cell = maze.walls[y * maze.width + x];
  for (const name of DIR_NAMES) {
    if (cell & DIR[name].bit) continue;
    const nx = x + DIR[name].dx, ny = y + DIR[name].dy;
    if (nx >= 0 && ny >= 0 && nx < maze.width && ny < maze.height) out.push({ x: nx, y: ny, dir: name });
  }
  return out;
}

// Breadth-first distances over open corridors. `extraPassable(x,y,dir,nx,ny)`
// may additionally allow edges (shortcut doors) so callers can plan with keys.
export function bfsDistances(maze, from, extraPassable = null) {
  const dist = new Int32Array(maze.width * maze.height).fill(-1);
  const queue = [from];
  dist[from.y * maze.width + from.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const d = dist[cell.y * maze.width + cell.x];
    const moves = openNeighbours(maze, cell.x, cell.y);
    if (extraPassable) {
      for (const name of DIR_NAMES) {
        const nx = cell.x + DIR[name].dx, ny = cell.y + DIR[name].dy;
        if (nx < 0 || ny < 0 || nx >= maze.width || ny >= maze.height) continue;
        if (extraPassable(cell.x, cell.y, name, nx, ny)) moves.push({ x: nx, y: ny, dir: name });
      }
    }
    for (const move of moves) {
      if (dist[move.y * maze.width + move.x] === -1) {
        dist[move.y * maze.width + move.x] = d + 1;
        queue.push(move);
      }
    }
  }
  return dist;
}

export function findPath(maze, from, to, options = {}) {
  const { extraPassable = null, costOf = null } = options;
  const width = maze.width;
  const cameFrom = new Map([[cellKey(from.x, from.y), null]]);
  const cost = new Map([[cellKey(from.x, from.y), 0]]);
  const frontier = [{ ...from, cost: 0 }];
  while (frontier.length) {
    let bestIndex = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[bestIndex].cost) bestIndex = i;
    const cell = frontier.splice(bestIndex, 1)[0];
    if (cell.x === to.x && cell.y === to.y) break;
    const moves = openNeighbours(maze, cell.x, cell.y);
    if (extraPassable) {
      for (const name of DIR_NAMES) {
        const nx = cell.x + DIR[name].dx, ny = cell.y + DIR[name].dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= maze.height) continue;
        if (extraPassable(cell.x, cell.y, name, nx, ny)) moves.push({ x: nx, y: ny, dir: name });
      }
    }
    for (const move of moves) {
      const stepCost = 1 + (costOf ? costOf(move.x, move.y) : 0);
      const total = cell.cost + stepCost;
      const key = cellKey(move.x, move.y);
      if (total < (cost.get(key) ?? Infinity)) {
        cost.set(key, total);
        cameFrom.set(key, { x: cell.x, y: cell.y });
        frontier.push({ x: move.x, y: move.y, cost: total });
      }
    }
  }
  if (!cameFrom.has(cellKey(to.x, to.y))) return null;
  const path = [];
  let cursor = { x: to.x, y: to.y };
  while (cursor && !(cursor.x === from.x && cursor.y === from.y)) {
    path.push(cursor);
    cursor = cameFrom.get(cellKey(cursor.x, cursor.y));
  }
  return path.reverse();
}

function deadEnds(maze, dist) {
  const ends = [];
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (openNeighbours(maze, x, y).length === 1) {
        ends.push({ x, y, dist: dist[y * maze.width + x] });
      }
    }
  }
  return ends.sort((a, b) => b.dist - a.dist);
}

function spreadPicks(candidates, count, minGap) {
  const chosen = [];
  for (const candidate of candidates) {
    if (chosen.length >= count) break;
    if (chosen.every((c) => Math.abs(c.x - candidate.x) + Math.abs(c.y - candidate.y) >= minGap)) {
      chosen.push(candidate);
    }
  }
  for (const candidate of candidates) {
    if (chosen.length >= count) break;
    if (!chosen.includes(candidate)) chosen.push(candidate);
  }
  return chosen;
}

export function generateMaze(level, seed) {
  const config = levelConfig(level);
  const rng = makeRng(`wick-and-stone:${seed}:level:${level}`);
  const { width, height } = config;
  const walls = carveMaze(width, height, rng, config.braid);
  const maze = { width, height, walls, config, seed, level };
  const start = { x: 0, y: height - 1 };
  const dist = bfsDistances(maze, start);

  let exit = start, farthest = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (dist[y * width + x] > farthest) { farthest = dist[y * width + x]; exit = { x, y }; }
    }
  }
  maze.start = start;
  maze.exit = exit;
  maze.solutionLength = farthest;

  const taken = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y)]);
  const ends = deadEnds(maze, dist).filter((c) => !taken.has(cellKey(c.x, c.y)));

  // Keys reward exploring dead ends that are far from the start; a couple of
  // spare keys beyond the gate's price let a bold keeper buy shortcut doors.
  const keyCount = config.keysNeeded + (config.shortcutDoors ? 1 : 0);
  maze.keys = spreadPicks(rng.shuffle(ends.slice(0, Math.max(ends.length, 1)))
    .sort((a, b) => b.dist - a.dist), keyCount, 6)
    .map(({ x, y }) => ({ x, y, taken: false }));
  for (const key of maze.keys) taken.add(cellKey(key.x, key.y));

  const freeCells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!taken.has(cellKey(x, y)) && dist[y * width + x] > 4) freeCells.push({ x, y, dist: dist[y * width + x] });
    }
  }
  const shuffledFree = rng.shuffle(freeCells);
  const claim = (list) => { for (const c of list) taken.add(cellKey(c.x, c.y)); return list; };
  const drawFree = (count, gap) => claim(spreadPicks(
    shuffledFree.filter((c) => !taken.has(cellKey(c.x, c.y))), count, gap));

  maze.pickups = [
    ...drawFree(3 + Math.floor(level / 2), 5).map((c) => ({ ...c, kind: 'oil', taken: false })),
    ...drawFree(2, 7).map((c) => ({ ...c, kind: 'compass', taken: false })),
    ...drawFree(2, 7).map((c) => ({ ...c, kind: 'chalk', taken: false })),
    ...spreadPicks(ends.filter((c) => !taken.has(cellKey(c.x, c.y))), 3, 6)
      .map((c) => ({ x: c.x, y: c.y, kind: 'gem', taken: false })),
  ];
  for (const pickup of maze.pickups) taken.add(cellKey(pickup.x, pickup.y));

  maze.traps = new Set(drawFree(config.traps, 3).map((c) => cellKey(c.x, c.y)));

  // Shortcut doors sit in walls between cells whose walking distance differs
  // a lot: opening one with a spare key genuinely changes the route home.
  maze.doors = [];
  const doorCandidates = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (const name of ['E', 'S']) {
        const nx = x + DIR[name].dx, ny = y + DIR[name].dy;
        if (nx >= width || ny >= height) continue;
        if (!(walls[y * width + x] & DIR[name].bit)) continue;
        const gap = Math.abs(dist[y * width + x] - dist[ny * width + nx]);
        if (gap >= 10) doorCandidates.push({ x, y, dir: name, nx, ny, gap });
      }
    }
  }
  for (const door of spreadPicks(rng.shuffle(doorCandidates), config.shortcutDoors, 6)) {
    maze.doors.push({ ...door, open: false });
  }

  maze.sentrySpawns = drawFree(config.sentries, 8)
    .filter((c) => c.dist > Math.floor(farthest * 0.45))
    .map(({ x, y }) => ({ x, y }));
  return maze;
}

export function doorBetween(maze, x, y, dirName) {
  return maze.doors.find((door) =>
    (door.x === x && door.y === y && door.dir === dirName) ||
    (door.nx === x && door.ny === y && DIR[door.dir].opposite === dirName)) || null;
}
