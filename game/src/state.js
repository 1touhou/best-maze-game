// state.js — the run itself: where the keeper stands, what the lantern
// still holds, which tiles the map has learned, how wisps patrol, what a
// wrong turn costs, and how a finished run is scored and remembered.

import { DIR, cellKey, doorBetween, findPath, generateMaze, openNeighbours } from './maze-gen.js';
import { makeRng } from './rng.js';

export const PLAYER_TILES_PER_SECOND = 6.4;
const STORAGE_KEY = 'wick-and-stone:v1';

export function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { unlockedLevel: saved.unlockedLevel || 1, best: saved.best || {}, muted: !!saved.muted };
  } catch {
    return { unlockedLevel: 1, best: {}, muted: false };
  }
}

export function saveProgress(progress) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch { /* private mode */ }
}

export function createRun({ level = 1, seed = 'ember', autopilot = false } = {}) {
  const run = {
    screen: 'title', // title | playing | paused | won | lantern-out
    level,
    seed,
    autopilot,
    progress: loadProgress(),
    totalScore: 0,
    message: '',
    messageUntil: 0,
    flash: null,
  };
  startLevel(run, level, seed);
  return run;
}

export function startLevel(run, level, seed = run.seed) {
  run.level = level;
  run.seed = seed;
  run.maze = generateMaze(level, seed);
  run.player = {
    cell: { ...run.maze.start },
    pos: { x: run.maze.start.x, y: run.maze.start.y },
    facing: 'E',
    path: [],
    moving: null,
    bumpUntil: 0,
    invulnerableUntil: 0,
  };
  run.sentries = run.maze.sentrySpawns.map((spawn, index) => ({
    cell: { ...spawn }, pos: { ...spawn }, spawn: { ...spawn },
    path: [], moving: null, phase: index * 1.7,
  }));
  run.explored = new Set();
  run.seenExit = false;
  run.seenKeys = new Set();
  run.keysHeld = 0;
  run.keysCollected = 0;
  run.gateOpen = false;
  run.oil = 100;
  run.compassCharges = 2;
  run.chalk = 6;
  run.chalkMarks = new Set();
  run.gems = 0;
  run.steps = 0;
  run.elapsed = 0;
  run.penaltySeconds = 0;
  run.compassPingUntil = 0;
  run.finishedAt = null;
  run.scoreBreakdown = null;
  revealAround(run);
  return run;
}

export function lanternRadius(run) {
  return 2.1 + (run.oil / 100) * 2.5;
}

function revealAround(run) {
  const radius = Math.ceil(lanternRadius(run));
  const { x: px, y: py } = run.player.cell;
  for (let y = py - radius; y <= py + radius; y++) {
    for (let x = px - radius; x <= px + radius; x++) {
      if (x < 0 || y < 0 || x >= run.maze.width || y >= run.maze.height) continue;
      if (Math.hypot(x - px, y - py) <= lanternRadius(run) + 0.4) run.explored.add(cellKey(x, y));
    }
  }
  if (run.explored.has(cellKey(run.maze.exit.x, run.maze.exit.y))) run.seenExit = true;
  for (const key of run.maze.keys) {
    if (run.explored.has(cellKey(key.x, key.y))) run.seenKeys.add(cellKey(key.x, key.y));
  }
}

function say(run, text, seconds = 2.6) {
  run.message = text;
  run.messageUntil = performance.now() / 1000 + seconds;
}

function doorPassable(run) {
  return (x, y, dirName) => {
    const door = doorBetween(run.maze, x, y, dirName);
    return !!door && (door.open || run.keysHeld > 0);
  };
}

// One step in a direction. Walls bump, closed shortcut doors spend a spare
// key, and the exit gate refuses until its keys are gathered.
export function tryStep(run, dirName, sound) {
  const player = run.player;
  if (run.screen !== 'playing' || player.moving) return false;
  player.facing = dirName;
  const { x, y } = player.cell;
  const door = doorBetween(run.maze, x, y, dirName);
  const walled = (run.maze.walls[y * run.maze.width + x] & DIR[dirName].bit) !== 0;
  if (walled && !door) {
    player.bumpUntil = performance.now() / 1000 + 0.18;
    sound?.bump();
    return false;
  }
  if (door && !door.open) {
    if (run.keysHeld <= 0) {
      player.bumpUntil = performance.now() / 1000 + 0.18;
      say(run, 'A brass shortcut door. It wants a spare key.');
      sound?.lockedRattle();
      return false;
    }
    run.keysHeld--;
    door.open = true;
    say(run, 'The spare key turns. A shortcut sighs open.');
    sound?.doorGroan();
  }
  const target = { x: x + DIR[dirName].dx, y: y + DIR[dirName].dy };
  if (target.x === run.maze.exit.x && target.y === run.maze.exit.y && !run.gateOpen) {
    if (run.keysCollected < run.maze.config.keysNeeded) {
      player.bumpUntil = performance.now() / 1000 + 0.18;
      const missing = run.maze.config.keysNeeded - run.keysCollected;
      say(run, `The exit gate is chained. ${missing} more brass key${missing > 1 ? 's' : ''} to find.`);
      sound?.lockedRattle();
      return false;
    }
    run.gateOpen = true;
    say(run, 'Every key turns at once. The gate is open!');
    sound?.gateOpen();
  }
  player.moving = { from: { ...player.cell }, to: target, progress: 0 };
  player.cell = target;
  return true;
}

export function setPathTo(run, target, sound) {
  if (run.screen !== 'playing') return false;
  const path = findPath(run.maze, run.player.cell, target, {
    extraPassable: doorPassable(run),
    costOf: (x, y) => (run.maze.traps.has(cellKey(x, y)) ? 6 : 0),
  });
  if (!path || !path.length) { sound?.bump(); return false; }
  run.player.path = path;
  return true;
}

function directionBetween(from, to) {
  if (to.x > from.x) return 'E';
  if (to.x < from.x) return 'W';
  return to.y > from.y ? 'S' : 'N';
}

function arriveAtCell(run, sound) {
  const { x, y } = run.player.cell;
  run.steps++;
  sound?.footstep();
  revealAround(run);

  for (const key of run.maze.keys) {
    if (!key.taken && key.x === x && key.y === y) {
      key.taken = true;
      run.keysHeld++;
      run.keysCollected++;
      const needed = run.maze.config.keysNeeded;
      say(run, run.keysCollected >= needed
        ? 'Brass key! The exit gate can open now.'
        : `Brass key ${run.keysCollected} of ${needed}.`);
      sound?.keyChime();
    }
  }
  for (const pickup of run.maze.pickups) {
    if (pickup.taken || pickup.x !== x || pickup.y !== y) continue;
    pickup.taken = true;
    if (pickup.kind === 'oil') { run.oil = Math.min(100, run.oil + 38); say(run, 'Lamp oil. The flame stands taller.'); }
    if (pickup.kind === 'compass') { run.compassCharges++; say(run, 'A compass charge. Press Space to ping the way.'); }
    if (pickup.kind === 'chalk') { run.chalk += 4; say(run, 'Chalk sticks. Press C to mark a junction.'); }
    if (pickup.kind === 'gem') { run.gems++; say(run, 'An ember gem, warm as a coal. +150'); }
    sound?.pickup();
  }
  const trapKey = cellKey(x, y);
  if (run.maze.traps.has(trapKey)) {
    run.maze.traps.delete(trapKey);
    run.penaltySeconds += 5;
    run.flash = { color: 'rgba(255,92,64,', until: performance.now() / 1000 + 0.35 };
    say(run, 'Cracked stone gives way! +5 seconds.');
    sound?.trapSnap();
  }
  if (x === run.maze.exit.x && y === run.maze.exit.y && run.gateOpen) finishLevel(run, sound);
}

export function finishLevel(run, sound) {
  run.screen = 'won';
  run.finishedAt = run.elapsed + run.penaltySeconds;
  const par = run.maze.solutionLength * 0.95;
  const timeBonus = Math.max(0, Math.round((par - run.finishedAt) * 4));
  const stepBonus = Math.max(0, Math.round((run.maze.solutionLength * 2.2 - run.steps) * 2));
  const oilBonus = Math.round(run.oil * 2);
  const gemBonus = run.gems * 150;
  const total = 500 + run.level * 100 + timeBonus + stepBonus + oilBonus + gemBonus;
  const stars = run.finishedAt <= par ? 3 : run.finishedAt <= par * 1.6 ? 2 : 1;
  run.scoreBreakdown = { base: 500 + run.level * 100, timeBonus, stepBonus, oilBonus, gemBonus, total, stars, par };
  run.totalScore += total;
  const previous = run.progress.best[run.level];
  if (!previous || run.finishedAt < previous.time) {
    run.progress.best[run.level] = { time: run.finishedAt, steps: run.steps, score: total, stars };
  }
  run.progress.unlockedLevel = Math.max(run.progress.unlockedLevel, run.level + 1);
  saveProgress(run.progress);
  sound?.winArpeggio();
}

function updateSentries(run, dt, sound, now) {
  const rng = makeRng(`wisp:${run.seed}:${run.level}:${Math.floor(now * 2)}`);
  for (const sentry of run.sentries) {
    if (sentry.moving) {
      sentry.moving.progress += dt * 2.1;
      const t = Math.min(1, sentry.moving.progress);
      sentry.pos.x = sentry.moving.from.x + (sentry.moving.to.x - sentry.moving.from.x) * t;
      sentry.pos.y = sentry.moving.from.y + (sentry.moving.to.y - sentry.moving.from.y) * t;
      if (t >= 1) sentry.moving = null;
      continue;
    }
    if (!sentry.path.length) {
      // Patrol between far corners of its territory; if the keeper is close
      // and lit, drift toward the light instead — wrong turns get hunted.
      const playerDist = Math.hypot(run.player.cell.x - sentry.cell.x, run.player.cell.y - sentry.cell.y);
      let target;
      if (playerDist <= 5) target = { ...run.player.cell };
      else {
        target = {
          x: Math.max(0, Math.min(run.maze.width - 1, sentry.spawn.x + rng.int(-7, 7))),
          y: Math.max(0, Math.min(run.maze.height - 1, sentry.spawn.y + rng.int(-7, 7))),
        };
      }
      sentry.path = findPath(run.maze, sentry.cell, target) || [];
      if (!sentry.path.length) continue;
    }
    const next = sentry.path.shift();
    sentry.moving = { from: { ...sentry.cell }, to: next, progress: 0 };
    sentry.cell = next;
  }

  const nowSeconds = performance.now() / 1000;
  if (nowSeconds < run.player.invulnerableUntil) return;
  for (const sentry of run.sentries) {
    if (Math.hypot(sentry.pos.x - run.player.pos.x, sentry.pos.y - run.player.pos.y) < 0.55) {
      run.penaltySeconds += 8;
      run.oil = Math.max(1, run.oil - 14);
      run.player.invulnerableUntil = nowSeconds + 2.5;
      run.flash = { color: 'rgba(255,64,88,', until: nowSeconds + 0.4 };
      say(run, 'A wisp brushes the flame! +8 seconds, oil spilled.');
      sound?.wispSting();
      sentry.cell = { ...sentry.spawn };
      sentry.pos = { ...sentry.spawn };
      sentry.path = [];
      sentry.moving = null;
      break;
    }
  }
}

// The attract-mode keeper: pathfinds to the nearest unclaimed key, then to
// the gate, detouring for oil when the flame runs low. It plays the real
// game through the same tryStep rules a human uses.
function autopilotIntent(run) {
  const player = run.player;
  if (player.moving || player.path.length) return;
  const needed = run.maze.config.keysNeeded;
  let target = null;
  if (run.oil < 30) {
    const oils = run.maze.pickups.filter((p) => p.kind === 'oil' && !p.taken);
    if (oils.length) target = oils[0];
  }
  if (!target && run.keysCollected < needed) {
    const keys = run.maze.keys.filter((k) => !k.taken)
      .sort((a, b) =>
        (Math.abs(a.x - player.cell.x) + Math.abs(a.y - player.cell.y)) -
        (Math.abs(b.x - player.cell.x) + Math.abs(b.y - player.cell.y)));
    target = keys[0] || run.maze.exit;
  }
  if (!target) target = run.maze.exit;
  const path = findPath(run.maze, player.cell, target, {
    extraPassable: (x, y, dirName) => {
      const door = doorBetween(run.maze, x, y, dirName);
      return !!door && door.open;
    },
    costOf: (x, y) => (run.maze.traps.has(cellKey(x, y)) ? 8 : 0),
  });
  if (path && path.length) player.path = path;
}

export function updateRun(run, dt, heldDirection, sound) {
  if (run.screen !== 'playing') return;
  const now = performance.now() / 1000;
  run.elapsed += dt;
  run.oil -= run.maze.config.oilDrainPerSecond * dt;
  if (run.oil <= 0) {
    run.oil = 0;
    run.screen = 'lantern-out';
    sound?.lanternOut();
    return;
  }
  if (run.autopilot) autopilotIntent(run);

  const player = run.player;
  if (!player.moving) {
    if (heldDirection && !run.autopilot) {
      player.path = [];
      tryStep(run, heldDirection, sound);
    } else if (player.path.length) {
      const next = player.path[0];
      if (tryStep(run, directionBetween(player.cell, next), sound)) player.path.shift();
      else player.path = [];
    }
  }
  if (player.moving) {
    player.moving.progress += dt * PLAYER_TILES_PER_SECOND;
    const t = Math.min(1, player.moving.progress);
    const ease = t * t * (3 - 2 * t);
    player.pos.x = player.moving.from.x + (player.moving.to.x - player.moving.from.x) * ease;
    player.pos.y = player.moving.from.y + (player.moving.to.y - player.moving.from.y) * ease;
    if (t >= 1) {
      player.pos = { ...player.moving.to };
      player.moving = null;
      arriveAtCell(run, sound);
    }
  }
  updateSentries(run, dt, sound, now);
  revealAround(run);
}

export function useCompass(run, sound) {
  if (run.screen !== 'playing') return;
  if (run.compassCharges <= 0) { say(run, 'No compass charges left. Find a brass dial.'); sound?.lockedRattle(); return; }
  run.compassCharges--;
  run.compassPingUntil = performance.now() / 1000 + 3.2;
  run.seenExit = true;
  say(run, run.keysCollected < run.maze.config.keysNeeded
    ? 'The needle trembles toward the nearest key.'
    : 'The needle holds steady on the exit gate.');
  sound?.compassPing();
}

export function compassTarget(run) {
  if (run.keysCollected < run.maze.config.keysNeeded) {
    const keys = run.maze.keys.filter((k) => !k.taken);
    if (keys.length) {
      return keys.sort((a, b) =>
        Math.hypot(a.x - run.player.cell.x, a.y - run.player.cell.y) -
        Math.hypot(b.x - run.player.cell.x, b.y - run.player.cell.y))[0];
    }
  }
  return run.maze.exit;
}

export function placeChalk(run, sound) {
  if (run.screen !== 'playing') return;
  const key = cellKey(run.player.cell.x, run.player.cell.y);
  if (run.chalkMarks.has(key)) { run.chalkMarks.delete(key); say(run, 'Chalk mark rubbed away.'); return; }
  if (run.chalk <= 0) { say(run, 'Out of chalk.'); sound?.lockedRattle(); return; }
  run.chalk--;
  run.chalkMarks.add(key);
  say(run, 'A chalk arrow marks this junction.');
  sound?.chalkMark();
}

export function exploredFraction(run) {
  return run.explored.size / (run.maze.width * run.maze.height);
}

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const tenths = Math.floor((seconds - whole) * 10);
  return `${minutes}:${String(rest).padStart(2, '0')}.${tenths}`;
}

export { openNeighbours };
