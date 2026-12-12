// main.js — boots Wick & Stone: sizes the canvas, wires input to the run,
// advances the simulation on a fixed-feeling clock, and routes the title,
// pause, win, and lantern-out screens. URL parameters (?seed=, ?level=,
// ?auto=1) deal a reproducible maze or let the attract-mode keeper play.

import { SoundBank } from './audio.js';
import { attachInput } from './input.js';
import { computeLayout, drawGame, overlayButtons, screenToCell } from './render.js';
import {
  createRun, placeChalk, saveProgress, setPathTo, startLevel,
  tryStep, updateRun, useCompass,
} from './state.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const sound = new SoundBank();

const run = createRun({
  level: clampLevel(Number(params.get('level')) || 1),
  seed: params.get('seed') || 'ember',
  autopilot: params.get('auto') === '1',
});
if (run.progress.muted) sound.muted = true;
if (params.get('play') === '1' || run.autopilot) run.screen = 'playing';

function clampLevel(level) {
  return Math.max(1, Math.min(24, Math.floor(level) || 1));
}

let layout = computeLayout(window.innerWidth, window.innerHeight);
function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  layout = computeLayout(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  statusLine.textContent = text;
}

function beginLevel(level) {
  sound.ensureStarted();
  startLevel(run, clampLevel(level));
  run.screen = 'playing';
  run.message = run.level === 1
    ? 'Follow the lantern light. Brass keys hide in dead ends.'
    : `${run.maze.config.name}. The halls grow teeth.`;
  run.messageUntil = performance.now() / 1000 + 3.4;
  announce(`Level ${run.level}, ${run.maze.config.name}. Find ${run.maze.config.keysNeeded} brass keys and reach the exit gate.`);
  sound.uiClick();
}

function handleButton(id) {
  if (id === 'begin' || id === 'restart') beginLevel(run.level);
  else if (id === 'next') beginLevel(run.level + 1);
  else if (id === 'replay') beginLevel(run.level);
  else if (id === 'resume') { run.screen = 'playing'; sound.uiClick(); }
  else if (id === 'level-down') {
    startLevel(run, clampLevel(run.level - 1));
    sound.uiClick();
  } else if (id === 'level-up') {
    startLevel(run, clampLevel(Math.min(run.level + 1, run.progress.unlockedLevel)));
    sound.uiClick();
  }
}

const input = attachInput(canvas, {
  onDirection(dir) {
    sound.ensureStarted();
    if (run.screen === 'playing') {
      run.player.path = [];
      tryStep(run, dir, sound);
    }
  },
  onAction(action) {
    sound.ensureStarted();
    if (action === 'compass') useCompass(run, sound);
    else if (action === 'chalk') placeChalk(run, sound);
    else if (action === 'mute') {
      run.progress.muted = sound.toggleMute();
      saveProgress(run.progress);
      announce(run.progress.muted ? 'Sound off.' : 'Sound on.');
    } else if (action === 'pause') {
      if (run.screen === 'playing') run.screen = 'paused';
      else if (run.screen === 'paused') run.screen = 'playing';
    } else if (action === 'restart') {
      if (run.screen !== 'title') beginLevel(run.level);
    } else if (action === 'confirm') {
      if (run.screen === 'title') beginLevel(run.level);
      else if (run.screen === 'won') beginLevel(run.level + 1);
      else if (run.screen === 'lantern-out') beginLevel(run.level);
      else if (run.screen === 'paused') run.screen = 'playing';
    } else if (action === 'help') {
      run.message = 'WASD/arrows or click to move. Space: compass. C: chalk. Find keys, open the coral gate.';
      run.messageUntil = performance.now() / 1000 + 4;
    }
  },
  onPointerDown() { sound.ensureStarted(); },
  onClick(px, py) {
    sound.ensureStarted();
    for (const { id, rect } of overlayButtons(layout, run)) {
      if (px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h) {
        handleButton(id);
        return;
      }
    }
    if (run.screen !== 'playing' || px >= layout.viewport.w) return;
    const cell = screenToCell(layout, run, px, py);
    if (cell.x < 0 || cell.y < 0 || cell.x >= run.maze.width || cell.y >= run.maze.height) return;
    if (!run.explored.has(`${cell.x},${cell.y}`)) {
      run.message = 'The chart is blank there. Walk closer, or ping the compass.';
      run.messageUntil = performance.now() / 1000 + 2.4;
      return;
    }
    setPathTo(run, cell, sound);
  },
});

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  updateRun(run, dt, input.heldDirection(), sound);
  drawGame(ctx, layout, run, timestamp / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

announce('Wick and Stone. Press Enter to enter the maze.');
