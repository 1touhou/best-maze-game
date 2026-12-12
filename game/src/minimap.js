// minimap.js — the keeper's chart in the sidebar. It fills in only where
// the lantern has actually been: explored corridors in pale ink, chalk
// marks, remembered keys, the exit once seen (or pinged), and the keeper
// as a warm dot. Unexplored stone stays blank parchment-dark.

import { DIR, DIR_NAMES, cellKey } from './maze-gen.js';

export function drawMinimap(ctx, rect, run, time) {
  const { maze } = run;
  ctx.save();
  ctx.fillStyle = '#0d1d22';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214,178,106,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const pad = 12;
  const cell = Math.min((rect.w - pad * 2) / maze.width, (rect.h - pad * 2 - 22) / maze.height);
  const mapW = cell * maze.width;
  const mapH = cell * maze.height;
  const ox = rect.x + (rect.w - mapW) / 2;
  const oy = rect.y + 26 + (rect.h - 26 - mapH) / 2;

  ctx.fillStyle = '#e8d9b0';
  ctx.font = '600 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE KEEPER’S CHART', rect.x + pad, rect.y + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9db8ad';
  const pct = Math.round((run.explored.size / (maze.width * maze.height)) * 100);
  ctx.fillText(`${pct}% charted`, rect.x + rect.w - pad, rect.y + 14);

  // Explored floor first, then the walls that bound it.
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (!run.explored.has(cellKey(x, y))) continue;
      ctx.fillStyle = '#274b4a';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.strokeStyle = '#d6b26a';
  ctx.lineWidth = Math.max(1, cell * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (!run.explored.has(cellKey(x, y))) continue;
      const walls = maze.walls[y * maze.width + x];
      const px = ox + x * cell, py = oy + y * cell;
      if (walls & DIR.N.bit) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls & DIR.W.bit) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (walls & DIR.E.bit && x === maze.width - 1) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (walls & DIR.S.bit && y === maze.height - 1) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  // Shortcut doors the keeper has found.
  for (const door of maze.doors) {
    if (!run.explored.has(cellKey(door.x, door.y)) && !run.explored.has(cellKey(door.nx, door.ny))) continue;
    const mx = ox + ((door.x + door.nx) / 2 + 0.5) * cell;
    const my = oy + ((door.y + door.ny) / 2 + 0.5) * cell;
    ctx.fillStyle = door.open ? '#7fd08c' : '#e0a458';
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2, cell * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // Chalk marks.
  ctx.fillStyle = '#f4f1e4';
  ctx.font = `700 ${Math.max(8, cell * 0.8)}px Georgia, serif`;
  ctx.textAlign = 'center';
  for (const mark of run.chalkMarks) {
    const [x, y] = mark.split(',').map(Number);
    ctx.fillText('✕', ox + (x + 0.5) * cell, oy + (y + 0.54) * cell);
  }

  // Remembered keys still waiting.
  for (const key of maze.keys) {
    if (key.taken || !run.seenKeys.has(cellKey(key.x, key.y))) continue;
    drawDiamond(ctx, ox + (key.x + 0.5) * cell, oy + (key.y + 0.5) * cell,
      Math.max(2.5, cell * 0.3), '#ffd76a');
  }

  // The exit, once seen or pinged: a pulsing coral gate mark.
  if (run.seenExit) {
    const ex = ox + (maze.exit.x + 0.5) * cell;
    const ey = oy + (maze.exit.y + 0.5) * cell;
    const pulse = 1 + Math.sin(time * 4) * 0.25;
    ctx.strokeStyle = '#ff7a59';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(4, cell * 0.55) * pulse, 0, Math.PI * 2);
    ctx.stroke();
    drawDiamond(ctx, ex, ey, Math.max(3, cell * 0.34), '#ffb199');
  }

  // Start marker and the keeper.
  drawDiamond(ctx, ox + (maze.start.x + 0.5) * cell, oy + (maze.start.y + 0.5) * cell,
    Math.max(2.5, cell * 0.28), '#8fd0c5');
  const kx = ox + (run.player.pos.x + 0.5) * cell;
  const ky = oy + (run.player.pos.y + 0.5) * cell;
  const glow = ctx.createRadialGradient(kx, ky, 0, kx, ky, cell * 1.6);
  glow.addColorStop(0, 'rgba(255,196,86,0.85)');
  glow.addColorStop(1, 'rgba(255,196,86,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(kx, ky, cell * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath();
  ctx.arc(kx, ky, Math.max(2.5, cell * 0.3), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return { ox, oy, cell };
}

function drawDiamond(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export { DIR_NAMES };
