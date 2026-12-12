// render.js — paints the sunken halls: wet teal stone, moss, warm lantern
// light pooling around the keeper, a coral exit gate you can spot across a
// dark room, and a brass-trimmed sidebar where the chart fills in. The
// palette is the point: cold stone, amber light, one hot exit.

import { DIR, cellKey } from './maze-gen.js';
import { cellHash } from './rng.js';
import { drawMinimap, roundRect } from './minimap.js';
import { compassTarget, exploredFraction, formatTime, lanternRadius } from './state.js';

export const PALETTE = {
  ink: '#0a1418', deep: '#0e2126', stone: '#2c4a4c', stoneTop: '#40686a',
  floor: '#17333a', floorAlt: '#1a3a40', moss: '#3f7d5a', brass: '#d6b26a',
  parchment: '#e8d9b0', amber: '#ffc456', coral: '#ff7a59', cream: '#fff3cf',
};

export function computeLayout(width, height) {
  const sidebarW = Math.min(330, Math.max(250, width * 0.26));
  return {
    width, height,
    viewport: { x: 0, y: 0, w: width - sidebarW, h: height },
    sidebar: { x: width - sidebarW, y: 0, w: sidebarW, h: height },
  };
}

function cameraFor(run, viewport) {
  const tile = Math.max(36, Math.min(62, Math.floor(Math.min(viewport.w, viewport.h) / 13)));
  const viewTilesX = viewport.w / tile;
  const viewTilesY = viewport.h / tile;
  let camX = run.player.pos.x + 0.5 - viewTilesX / 2;
  let camY = run.player.pos.y + 0.5 - viewTilesY / 2;
  camX = run.maze.width <= viewTilesX ? (run.maze.width - viewTilesX) / 2
    : Math.max(0, Math.min(run.maze.width - viewTilesX, camX));
  camY = run.maze.height <= viewTilesY ? (run.maze.height - viewTilesY) / 2
    : Math.max(0, Math.min(run.maze.height - viewTilesY, camY));
  return { tile, camX, camY };
}

export function screenToCell(layout, run, px, py) {
  const { tile, camX, camY } = cameraFor(run, layout.viewport);
  return {
    x: Math.floor(camX + (px - layout.viewport.x) / tile),
    y: Math.floor(camY + (py - layout.viewport.y) / tile),
  };
}

export function drawGame(ctx, layout, run, time) {
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 0, layout.width, layout.height);
  drawMazeView(ctx, layout, run, time);
  drawSidebar(ctx, layout, run, time);
  if (run.flash && time < run.flash.until) {
    const alpha = Math.max(0, (run.flash.until - time) / 0.4) * 0.28;
    ctx.fillStyle = `${run.flash.color}${alpha})`;
    ctx.fillRect(0, 0, layout.viewport.w, layout.viewport.h);
  }
  drawMessageToast(ctx, layout, run, time);
  if (run.screen === 'title') drawTitle(ctx, layout, run, time);
  else if (run.screen === 'won') drawWon(ctx, layout, run, time);
  else if (run.screen === 'paused') drawPaused(ctx, layout, run);
  else if (run.screen === 'lantern-out') drawLanternOut(ctx, layout, run);
}

function isLit(run, x, y) {
  return Math.hypot(x - run.player.pos.x, y - run.player.pos.y) <= lanternRadius(run);
}

function drawMazeView(ctx, layout, run, time) {
  const { viewport } = layout;
  const { tile, camX, camY } = cameraFor(run, viewport);
  const showAll = run.screen === 'title';
  const toPx = (x) => viewport.x + (x - camX) * tile;
  const toPy = (y) => viewport.y + (y - camY) * tile;
  const x0 = Math.max(0, Math.floor(camX) - 1);
  const y0 = Math.max(0, Math.floor(camY) - 1);
  const x1 = Math.min(run.maze.width - 1, Math.ceil(camX + viewport.w / tile) + 1);
  const y1 = Math.min(run.maze.height - 1, Math.ceil(camY + viewport.h / tile) + 1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(viewport.x, viewport.y, viewport.w, viewport.h);
  ctx.clip();
  ctx.fillStyle = '#081114';
  ctx.fillRect(viewport.x, viewport.y, viewport.w, viewport.h);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const explored = showAll || run.explored.has(cellKey(x, y));
      const lit = showAll || isLit(run, x, y);
      drawFloorTile(ctx, toPx(x), toPy(y), tile, x, y, explored, lit);
    }
  }
  drawTrapTiles(ctx, run, toPx, toPy, tile, showAll);
  drawChalkMarks(ctx, run, toPx, toPy, tile);
  for (const pickup of run.maze.pickups) {
    if (!pickup.taken && (showAll || run.explored.has(cellKey(pickup.x, pickup.y)))) {
      drawPickup(ctx, pickup, toPx(pickup.x + 0.5), toPy(pickup.y + 0.5), tile, time);
    }
  }
  for (const key of run.maze.keys) {
    if (!key.taken && (showAll || run.explored.has(cellKey(key.x, key.y)))) {
      drawBrassKey(ctx, toPx(key.x + 0.5), toPy(key.y + 0.5) + Math.sin(time * 2.4 + key.x) * tile * 0.05, tile);
    }
  }
  if (showAll || run.explored.has(cellKey(run.maze.exit.x, run.maze.exit.y))) {
    drawExitGate(ctx, run, toPx(run.maze.exit.x), toPy(run.maze.exit.y), tile, time);
  }
  drawWalls(ctx, run, toPx, toPy, tile, x0, y0, x1, y1, showAll);
  drawDoors(ctx, run, toPx, toPy, tile, showAll);
  for (const sentry of run.sentries) {
    if (showAll || isLit(run, sentry.pos.x, sentry.pos.y) || run.explored.has(cellKey(sentry.cell.x, sentry.cell.y))) {
      drawWisp(ctx, toPx(sentry.pos.x + 0.5), toPy(sentry.pos.y + 0.5), tile, time + sentry.phase);
    }
  }
  drawKeeper(ctx, run, toPx(run.player.pos.x + 0.5), toPy(run.player.pos.y + 0.5), tile, time);
  drawLanternLight(ctx, run, toPx(run.player.pos.x + 0.5), toPy(run.player.pos.y + 0.5), tile, time);
  if (time < run.compassPingUntil && run.screen === 'playing') {
    drawCompassArrow(ctx, run, toPx(run.player.pos.x + 0.5), toPy(run.player.pos.y + 0.5), tile, time);
  }
  ctx.restore();

  // Level banner, top-left of the halls.
  if (run.screen !== 'playing' && run.screen !== 'paused') return;
  ctx.save();
  ctx.fillStyle = 'rgba(8,20,24,0.72)';
  roundRect(ctx, 16, 14, 300, 54, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214,178,106,0.5)';
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Level ${run.level} · ${run.maze.config.name}`, 30, 33);
  ctx.fillStyle = '#9db8ad';
  ctx.font = '13px system-ui, sans-serif';
  const goal = run.keysCollected < run.maze.config.keysNeeded
    ? `Find ${run.maze.config.keysNeeded} brass key${run.maze.config.keysNeeded > 1 ? 's' : ''}, then reach the coral gate`
    : 'The gate can open — reach the coral exit!';
  ctx.fillText(goal, 30, 55);
  ctx.restore();
}

function drawFloorTile(ctx, px, py, tile, x, y, explored, lit) {
  if (!explored) {
    ctx.fillStyle = '#0a181c';
    ctx.fillRect(px, py, tile + 1, tile + 1);
    return;
  }
  const tint = cellHash(x, y, 3);
  ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floor : PALETTE.floorAlt;
  ctx.fillRect(px, py, tile + 1, tile + 1);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
  if (tint > 0.72) { // moss creeping between flagstones
    ctx.fillStyle = 'rgba(63,125,90,0.5)';
    for (let i = 0; i < 3; i++) {
      const mx = px + cellHash(x, y, 10 + i) * tile;
      const my = py + cellHash(x, y, 20 + i) * tile;
      ctx.beginPath();
      ctx.arc(mx, my, tile * (0.05 + cellHash(x, y, 30 + i) * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (tint < 0.14) { // a puddle catching the light
    ctx.fillStyle = 'rgba(120,190,200,0.16)';
    ctx.beginPath();
    ctx.ellipse(px + tile * 0.5, py + tile * 0.62, tile * 0.3, tile * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!lit) {
    ctx.fillStyle = 'rgba(4,12,16,0.52)';
    ctx.fillRect(px, py, tile + 1, tile + 1);
  }
}

function drawWalls(ctx, run, toPx, toPy, tile, x0, y0, x1, y1, showAll) {
  const thick = Math.max(7, tile * 0.2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const explored = showAll || run.explored.has(cellKey(x, y));
      const walls = run.maze.walls[y * run.maze.width + x];
      const px = toPx(x), py = toPy(y);
      const segments = [];
      if (walls & DIR.N.bit) segments.push([px - thick / 2, py - thick / 2, tile + thick, thick]);
      if (walls & DIR.W.bit) segments.push([px - thick / 2, py - thick / 2, thick, tile + thick]);
      if ((walls & DIR.E.bit) && x === run.maze.width - 1) segments.push([px + tile - thick / 2, py - thick / 2, thick, tile + thick]);
      if ((walls & DIR.S.bit) && y === run.maze.height - 1) segments.push([px - thick / 2, py + tile - thick / 2, tile + thick, thick]);
      for (const [sx, sy, sw, sh] of segments) {
        ctx.fillStyle = explored ? PALETTE.stone : '#0d1e23';
        ctx.fillRect(sx, sy + thick * 0.28, sw, sh);
        ctx.fillStyle = explored ? PALETTE.stoneTop : '#12262c';
        ctx.fillRect(sx, sy, sw, sh);
        if (explored) {
          ctx.fillStyle = 'rgba(232,217,176,0.20)';
          if (sw > sh) ctx.fillRect(sx, sy, sw, 2); else ctx.fillRect(sx, sy, 2, sh);
          if (cellHash(x, y, 7) > 0.8) {
            ctx.fillStyle = 'rgba(63,125,90,0.65)';
            ctx.beginPath();
            ctx.arc(sx + sw * cellHash(x, y, 8), sy + sh * 0.5, thick * 0.32, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }
}

function drawDoors(ctx, run, toPx, toPy, tile, showAll) {
  for (const door of run.maze.doors) {
    if (!showAll && !run.explored.has(cellKey(door.x, door.y)) && !run.explored.has(cellKey(door.nx, door.ny))) continue;
    const mx = toPx((door.x + door.nx) / 2 + 0.5);
    const my = toPy((door.y + door.ny) / 2 + 0.5);
    const vertical = door.dir === 'E';
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = door.open ? 'rgba(127,208,140,0.25)' : '#6b4a26';
    roundRect(ctx, -tile * 0.11, -tile * 0.42, tile * 0.22, tile * 0.84, 4);
    ctx.fill();
    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (!door.open) {
      ctx.fillStyle = PALETTE.brass;
      ctx.beginPath();
      ctx.arc(0, 0, tile * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-1.5, 0, 3, tile * 0.14);
    }
    ctx.restore();
  }
}

function drawExitGate(ctx, run, px, py, tile, time) {
  const cx = px + tile / 2, cy = py + tile / 2;
  const ready = run.keysCollected >= run.maze.config.keysNeeded;
  const pulse = 0.75 + Math.sin(time * 3.2) * 0.25;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 1.7);
  glow.addColorStop(0, ready ? `rgba(255,150,90,${0.55 * pulse})` : 'rgba(255,122,89,0.28)');
  glow.addColorStop(1, 'rgba(255,122,89,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, tile * 1.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#3a2418';
  roundRect(ctx, -tile * 0.34, -tile * 0.42, tile * 0.68, tile * 0.84, tile * 0.3);
  ctx.fill();
  const inner = ctx.createLinearGradient(0, -tile * 0.42, 0, tile * 0.42);
  inner.addColorStop(0, ready ? '#ffd9a0' : '#8a4a34');
  inner.addColorStop(1, ready ? '#ff7a59' : '#5c3226');
  ctx.fillStyle = inner;
  roundRect(ctx, -tile * 0.26, -tile * 0.35, tile * 0.52, tile * 0.7, tile * 0.24);
  ctx.fill();
  ctx.strokeStyle = PALETTE.coral;
  ctx.lineWidth = 2.5;
  roundRect(ctx, -tile * 0.34, -tile * 0.42, tile * 0.68, tile * 0.84, tile * 0.3);
  ctx.stroke();
  if (!run.gateOpen) { // chains until the keys are gathered
    ctx.strokeStyle = ready ? 'rgba(255,215,106,0.9)' : 'rgba(200,200,210,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-tile * 0.3, -tile * 0.18); ctx.lineTo(tile * 0.3, tile * 0.14);
    ctx.moveTo(tile * 0.3, -tile * 0.18); ctx.lineTo(-tile * 0.3, tile * 0.14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.brass;
    ctx.beginPath();
    ctx.arc(0, 0, tile * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Rising embers.
  for (let i = 0; i < 7; i++) {
    const phase = (time * 0.35 + cellHash(i, 99, 1)) % 1;
    const ex = cx + (cellHash(i, 99, 2) - 0.5) * tile * 0.7;
    const ey = cy + tile * 0.35 - phase * tile * 1.1;
    ctx.fillStyle = `rgba(255,${170 + Math.floor(phase * 60)},90,${(1 - phase) * 0.8})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffb199';
  ctx.font = `700 ${Math.max(11, tile * 0.24)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, py - tile * 0.08);
}

function drawBrassKey(ctx, cx, cy, tile) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6);
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = Math.max(2.5, tile * 0.07);
  ctx.beginPath();
  ctx.arc(-tile * 0.14, 0, tile * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-tile * 0.02, 0);
  ctx.lineTo(tile * 0.3, 0);
  ctx.moveTo(tile * 0.2, 0); ctx.lineTo(tile * 0.2, tile * 0.13);
  ctx.moveTo(tile * 0.3, 0); ctx.lineTo(tile * 0.3, tile * 0.17);
  ctx.stroke();
  ctx.restore();
}

function drawPickup(ctx, pickup, cx, cy, tile, time) {
  const bob = Math.sin(time * 2.6 + pickup.x * 1.3 + pickup.y) * tile * 0.04;
  ctx.save();
  ctx.translate(cx, cy + bob);
  if (pickup.kind === 'oil') {
    ctx.fillStyle = 'rgba(255,196,86,0.22)';
    ctx.beginPath(); ctx.arc(0, 0, tile * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b5762a';
    roundRect(ctx, -tile * 0.13, -tile * 0.1, tile * 0.26, tile * 0.32, 5); ctx.fill();
    ctx.fillStyle = PALETTE.brass;
    ctx.fillRect(-tile * 0.05, -tile * 0.22, tile * 0.1, tile * 0.12);
    ctx.fillStyle = '#ffe1a0';
    ctx.beginPath(); ctx.arc(0, tile * 0.05, tile * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (pickup.kind === 'compass') {
    ctx.fillStyle = '#20343c';
    ctx.beginPath(); ctx.arc(0, 0, tile * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.brass; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = PALETTE.coral;
    ctx.beginPath();
    ctx.moveTo(0, -tile * 0.16); ctx.lineTo(tile * 0.06, 0); ctx.lineTo(-tile * 0.06, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cfe3da';
    ctx.beginPath();
    ctx.moveTo(0, tile * 0.16); ctx.lineTo(tile * 0.06, 0); ctx.lineTo(-tile * 0.06, 0);
    ctx.closePath(); ctx.fill();
  } else if (pickup.kind === 'chalk') {
    ctx.rotate(0.5);
    ctx.fillStyle = '#f4f1e4';
    roundRect(ctx, -tile * 0.2, -tile * 0.06, tile * 0.4, tile * 0.12, 4); ctx.fill();
    ctx.fillStyle = 'rgba(244,241,228,0.75)';
    roundRect(ctx, -tile * 0.16, tile * 0.09, tile * 0.34, tile * 0.1, 4); ctx.fill();
  } else { // gem
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, tile * 0.34);
    glow.addColorStop(0, 'rgba(255,122,89,0.5)');
    glow.addColorStop(1, 'rgba(255,122,89,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, tile * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8a5c';
    ctx.beginPath();
    ctx.moveTo(0, -tile * 0.22); ctx.lineTo(tile * 0.15, 0); ctx.lineTo(0, tile * 0.22); ctx.lineTo(-tile * 0.15, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -tile * 0.22); ctx.lineTo(tile * 0.15, 0); ctx.lineTo(0, 0);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawTrapTiles(ctx, run, toPx, toPy, tile, showAll) {
  for (const trapKey of run.maze.traps) {
    const [x, y] = trapKey.split(',').map(Number);
    if (!showAll && !run.explored.has(trapKey)) continue;
    const px = toPx(x), py = toPy(y);
    ctx.strokeStyle = 'rgba(255,140,90,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let cx = px + tile * 0.2, cy = py + tile * 0.3;
    ctx.moveTo(cx, cy);
    for (let i = 0; i < 4; i++) {
      cx += tile * 0.16;
      cy += (cellHash(x, y, 40 + i) - 0.5) * tile * 0.34;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
}

function drawChalkMarks(ctx, run, toPx, toPy, tile) {
  ctx.strokeStyle = 'rgba(244,241,228,0.9)';
  ctx.lineWidth = Math.max(2, tile * 0.06);
  ctx.lineCap = 'round';
  for (const mark of run.chalkMarks) {
    const [x, y] = mark.split(',').map(Number);
    const cx = toPx(x + 0.5), cy = toPy(y + 0.5), r = tile * 0.2;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }
}

function drawWisp(ctx, cx, cy, tile, time) {
  const hover = Math.sin(time * 3.1) * tile * 0.06;
  ctx.save();
  ctx.translate(cx, cy + hover);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, tile * 0.62);
  glow.addColorStop(0, 'rgba(255,80,110,0.4)');
  glow.addColorStop(1, 'rgba(255,80,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, tile * 0.62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c94f6d';
  ctx.beginPath();
  ctx.moveTo(0, -tile * 0.34);
  ctx.bezierCurveTo(tile * 0.26, -tile * 0.2, tile * 0.24, tile * 0.12, tile * 0.1, tile * 0.3);
  ctx.lineTo(0, tile * 0.18);
  ctx.lineTo(-tile * 0.1, tile * 0.3);
  ctx.bezierCurveTo(-tile * 0.24, tile * 0.12, -tile * 0.26, -tile * 0.2, 0, -tile * 0.34);
  ctx.fill();
  ctx.fillStyle = '#ffe9ec';
  ctx.beginPath();
  ctx.arc(-tile * 0.09, -tile * 0.08, tile * 0.045, 0, Math.PI * 2);
  ctx.arc(tile * 0.09, -tile * 0.08, tile * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKeeper(ctx, run, cx, cy, tile, time) {
  const moving = !!run.player.moving;
  const bob = moving ? Math.abs(Math.sin(time * 14)) * tile * 0.05 : Math.sin(time * 2) * tile * 0.015;
  const blink = time < run.player.invulnerableUntil && Math.floor(time * 10) % 2 === 0;
  ctx.save();
  ctx.translate(cx, cy - bob);
  if (blink) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, tile * 0.34 + bob, tile * 0.24, tile * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#2e6f6a';
  ctx.beginPath();
  ctx.moveTo(0, -tile * 0.38);
  ctx.bezierCurveTo(tile * 0.3, -tile * 0.3, tile * 0.32, tile * 0.18, tile * 0.26, tile * 0.36);
  ctx.quadraticCurveTo(0, tile * 0.26, -tile * 0.26, tile * 0.36);
  ctx.bezierCurveTo(-tile * 0.32, tile * 0.18, -tile * 0.3, -tile * 0.3, 0, -tile * 0.38);
  ctx.fill();
  ctx.strokeStyle = PALETTE.brass;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-tile * 0.26, tile * 0.36);
  ctx.quadraticCurveTo(0, tile * 0.26, tile * 0.26, tile * 0.36);
  ctx.stroke();
  // Hood and shadowed face.
  ctx.fillStyle = '#24554f';
  ctx.beginPath(); ctx.arc(0, -tile * 0.24, tile * 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#10201f';
  ctx.beginPath(); ctx.arc(0, -tile * 0.22, tile * 0.12, 0, Math.PI * 2); ctx.fill();
  const look = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[run.player.facing];
  ctx.fillStyle = PALETTE.cream;
  ctx.beginPath();
  ctx.arc(look[0] * tile * 0.04 - tile * 0.045, -tile * 0.22 + look[1] * tile * 0.03, tile * 0.022, 0, Math.PI * 2);
  ctx.arc(look[0] * tile * 0.04 + tile * 0.045, -tile * 0.22 + look[1] * tile * 0.03, tile * 0.022, 0, Math.PI * 2);
  ctx.fill();
  // The lantern, held out toward the facing side.
  const lx = look[0] * tile * 0.34 || tile * 0.3;
  const ly = tile * 0.08 + look[1] * tile * 0.12;
  ctx.strokeStyle = '#8a6a34';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(lx * 0.4, ly - tile * 0.08); ctx.lineTo(lx, ly - tile * 0.1); ctx.stroke();
  ctx.fillStyle = '#5c421e';
  roundRect(ctx, lx - tile * 0.09, ly - tile * 0.1, tile * 0.18, tile * 0.24, 3); ctx.fill();
  const flame = 0.85 + Math.sin(time * 11) * 0.15;
  ctx.fillStyle = `rgba(255,${190 + Math.floor(flame * 40)},90,0.95)`;
  ctx.beginPath();
  ctx.ellipse(lx, ly + tile * 0.02, tile * 0.05 * flame, tile * 0.085 * flame, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLanternLight(ctx, run, cx, cy, tile, time) {
  const flicker = 1 + Math.sin(time * 9.3) * 0.02 + Math.sin(time * 23.7) * 0.012;
  const radius = lanternRadius(run) * tile * flicker;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  glow.addColorStop(0, 'rgba(255,190,90,0.20)');
  glow.addColorStop(0.55, 'rgba(255,160,70,0.08)');
  glow.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Darkness gathers beyond the flame (not on the title backdrop).
  if (run.screen === 'title') return;
  const dark = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius * 1.55);
  dark.addColorStop(0, 'rgba(3,10,14,0)');
  dark.addColorStop(1, 'rgba(3,10,14,0.55)');
  ctx.fillStyle = dark;
  ctx.fillRect(-2000, -2000, 6000, 6000);
}

function drawCompassArrow(ctx, run, cx, cy, tile, time) {
  const target = compassTarget(run);
  const angle = Math.atan2(target.y - run.player.pos.y, target.x - run.player.pos.x);
  const remaining = run.compassPingUntil - time;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.globalAlpha = Math.min(1, remaining);
  ctx.fillStyle = PALETTE.coral;
  const reach = tile * (0.85 + Math.sin(time * 6) * 0.08);
  ctx.beginPath();
  ctx.moveTo(reach, 0);
  ctx.lineTo(reach - tile * 0.3, -tile * 0.14);
  ctx.lineTo(reach - tile * 0.3, tile * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSidebar(ctx, layout, run, time) {
  const { sidebar } = layout;
  ctx.save();
  const gradient = ctx.createLinearGradient(sidebar.x, 0, sidebar.x + sidebar.w, 0);
  gradient.addColorStop(0, '#10262c');
  gradient.addColorStop(1, '#0b1a1f');
  ctx.fillStyle = gradient;
  ctx.fillRect(sidebar.x, 0, sidebar.w, sidebar.h);
  ctx.strokeStyle = 'rgba(214,178,106,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sidebar.x + 1, 0);
  ctx.lineTo(sidebar.x + 1, sidebar.h);
  ctx.stroke();

  const x = sidebar.x + 20;
  const w = sidebar.w - 40;
  let y = 34;
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 26px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Wick & Stone', x, y);
  y += 26;
  ctx.fillStyle = '#9db8ad';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('A lantern maze in the sunken halls', x, y);
  y += 30;

  const mapSize = Math.min(w, sidebar.h * 0.42);
  drawMinimap(ctx, { x, y, w, h: mapSize + 30 }, run, time);
  y += mapSize + 52;

  // The counted run: time, steps, score.
  const stats = [
    ['TIME', formatTime(run.elapsed + run.penaltySeconds)],
    ['STEPS', String(run.steps)],
    ['SCORE', String(run.totalScore + run.gems * 150)],
  ];
  const colW = w / 3;
  stats.forEach(([label, value], i) => {
    ctx.fillStyle = '#7e9a8e';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(label, x + i * colW, y);
    ctx.fillStyle = PALETTE.cream;
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(value, x + i * colW, y + 24);
  });
  y += 62;
  if (run.penaltySeconds > 0) {
    ctx.fillStyle = '#ff9a7a';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`includes +${run.penaltySeconds}s of mishaps`, x, y - 8);
  }

  // Keys toward the gate.
  ctx.fillStyle = '#7e9a8e';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('BRASS KEYS FOR THE GATE', x, y + 8);
  for (let i = 0; i < run.maze.config.keysNeeded; i++) {
    drawBrassKey(ctx, x + 18 + i * 42, y + 34, 44);
    if (i >= run.keysCollected) {
      ctx.fillStyle = 'rgba(11,26,31,0.72)';
      ctx.beginPath(); ctx.arc(x + 18 + i * 42, y + 34, 17, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (run.keysHeld > Math.max(0, run.maze.config.keysNeeded - run.keysCollected) && run.maze.doors.some((d) => !d.open)) {
    ctx.fillStyle = '#ffd76a';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('+ spare key for a shortcut door', x + run.maze.config.keysNeeded * 42 + 8, y + 34);
  }
  y += 66;

  // Lantern oil.
  ctx.fillStyle = '#7e9a8e';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('LANTERN OIL', x, y);
  y += 14;
  ctx.fillStyle = '#0d1d22';
  roundRect(ctx, x, y, w, 16, 8); ctx.fill();
  const oilColor = run.oil > 35 ? PALETTE.amber : run.oil > 15 ? '#ff9a4d' : '#ff5c40';
  ctx.fillStyle = oilColor;
  if (run.oil > 0) { roundRect(ctx, x, y, Math.max(16, w * run.oil / 100), 16, 8); ctx.fill(); }
  ctx.strokeStyle = 'rgba(214,178,106,0.5)';
  roundRect(ctx, x, y, w, 16, 8); ctx.stroke();
  y += 40;

  // Tools.
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`◎ Compass pings  × ${run.compassCharges}   (Space)`, x, y);
  y += 24;
  ctx.fillText(`✎ Chalk marks  × ${run.chalk}   (C)`, x, y);
  y += 24;
  ctx.fillText(`◆ Ember gems  × ${run.gems}`, x, y);
  y += 34;


  const best = run.progress.best[run.level];
  ctx.fillStyle = '#7e9a8e';
  ctx.font = '12.5px system-ui, sans-serif';
  ctx.fillText(best
    ? `Best on this level: ${formatTime(best.time)} · ${best.steps} steps · ${'★'.repeat(best.stars)}`
    : `Charted ${Math.round(exploredFraction(run) * 100)}% of ${run.maze.config.name}`, x, sidebar.h - 64);
  ctx.fillStyle = '#5f7d70';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('WASD / arrows move · click a tile to walk there', x, sidebar.h - 42);
  ctx.fillText('Space compass · C chalk · P pause · M mute · R retry', x, sidebar.h - 22);
  ctx.restore();
}

function drawMessageToast(ctx, layout, run, time) {
  if (!run.message || time >= run.messageUntil || run.screen !== 'playing') return;
  ctx.save();
  ctx.font = 'italic 16px Georgia, serif';
  const w = Math.min(layout.viewport.w - 48, ctx.measureText(run.message).width + 44);
  const x = (layout.viewport.w - w) / 2;
  const y = layout.height - 64;
  ctx.fillStyle = 'rgba(10,24,28,0.88)';
  roundRect(ctx, x, y, w, 42, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214,178,106,0.65)';
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchment;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(run.message, layout.viewport.w / 2, y + 22);
  ctx.restore();
}

export function overlayButtons(layout, run) {
  const cx = layout.viewport.w / 2;
  const cy = layout.height / 2;
  const button = (id, label, x, y, w = 240) => ({ id, label, rect: { x, y, w, h: 48 } });
  if (run.screen === 'title') {
    return [
      button('begin', `▶  Enter Level ${run.level}`, cx - 120, cy + 118),
      button('level-down', '◀', cx - 190, cy + 118, 52),
      button('level-up', '▶', cx + 138, cy + 118, 52),
    ];
  }
  if (run.screen === 'won') {
    return [
      button('next', `▶  Level ${run.level + 1}: deeper still`, cx - 150, cy + 112, 300),
      button('replay', '↺  Replay for a better time', cx - 150, cy + 170, 300),
    ];
  }
  if (run.screen === 'paused') {
    return [
      button('resume', '▶  Keep walking', cx - 120, cy + 30),
      button('restart', '↺  Restart the level', cx - 120, cy + 90),
    ];
  }
  if (run.screen === 'lantern-out') {
    return [button('restart', '↺  Relight and retry', cx - 130, cy + 70, 260)];
  }
  return [];
}

function drawButtons(ctx, layout, run) {
  for (const { label, rect } of overlayButtons(layout, run)) {
    ctx.fillStyle = 'rgba(46,111,106,0.92)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = PALETTE.cream;
    ctx.font = '600 17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  }
}

function panel(ctx, layout, w, h) {
  const x = layout.viewport.w / 2 - w / 2;
  const y = layout.height / 2 - h / 2;
  ctx.fillStyle = 'rgba(5,14,18,0.62)';
  ctx.fillRect(0, 0, layout.viewport.w, layout.height);
  ctx.fillStyle = 'rgba(13,32,38,0.96)';
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = PALETTE.brass;
  ctx.lineWidth = 2;
  ctx.stroke();
  return { x, y, w, h, cx: x + w / 2 };
}

function drawTitle(ctx, layout, run, time) {
  const p = panel(ctx, layout, 560, 430);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('Wick & Stone', p.cx, p.y + 66);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('The lantern keeper of the sunken halls', p.cx, p.y + 108);
  ctx.fillStyle = '#cfe3da';
  ctx.font = '15.5px system-ui, sans-serif';
  const lines = [
    'Find the brass keys hidden in the dead ends,',
    'then open the coral exit gate — before your oil dies.',
    '',
    '◎ Space pings a compass toward key or gate.',
    '✎ C chalks a junction so a wrong turn stays known.',
    'Cracked stone costs +5s. Wisps hunt your light: +8s.',
    'Spare keys open shortcut doors that change the route.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, p.cx, p.y + 146 + i * 23));
  drawButtons(ctx, layout, run);
  const best = run.progress.best[run.level];
  ctx.fillStyle = '#9db8ad';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(best
    ? `Level ${run.level} best: ${formatTime(best.time)} · ${'★'.repeat(best.stars)} — Enter to begin`
    : 'WASD / arrows / click to move · Enter to begin', p.cx, p.y + p.h - 26);
  void time;
}

function drawWon(ctx, layout, run, time) {
  const p = panel(ctx, layout, 520, 470);
  const score = run.scoreBreakdown;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 40px Georgia, serif';
  ctx.fillText('The gate sighs open', p.cx, p.y + 54);
  ctx.fillStyle = '#ffd76a';
  ctx.font = '34px Georgia, serif';
  ctx.fillText('★'.repeat(score.stars) + '☆'.repeat(3 - score.stars), p.cx, p.y + 98);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(`${run.maze.config.name} cleared in ${formatTime(run.finishedAt)} · ${run.steps} steps`, p.cx, p.y + 136);
  const rows = [
    ['Clearing the halls', score.base],
    ['Swift feet', score.timeBonus],
    ['Few wasted steps', score.stepBonus],
    ['Oil to spare', score.oilBonus],
    ['Ember gems', score.gemBonus],
  ];
  ctx.font = '15px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cfe3da';
    ctx.fillText(label, p.x + 90, p.y + 176 + i * 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(`+${value}`, p.x + p.w - 90, p.y + 176 + i * 26);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText(`Score ${score.total}   ·   Run total ${run.totalScore}`, p.cx, p.y + 176 + rows.length * 26 + 8);
  drawButtons(ctx, layout, run);
  void time;
}

function drawPaused(ctx, layout, run) {
  const p = panel(ctx, layout, 420, 300);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText('The flame rests', p.cx, p.y + 62);
  ctx.fillStyle = '#cfe3da';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`${formatTime(run.elapsed + run.penaltySeconds)} · ${run.steps} steps · oil ${Math.ceil(run.oil)}%`, p.cx, p.y + 102);
  drawButtons(ctx, layout, run);
}

function drawLanternOut(ctx, layout, run) {
  const p = panel(ctx, layout, 480, 320);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff9a7a';
  ctx.font = '700 38px Georgia, serif';
  ctx.fillText('The lantern dies', p.cx, p.y + 64);
  ctx.fillStyle = '#cfe3da';
  ctx.font = '15.5px system-ui, sans-serif';
  ctx.fillText('Darkness folds over the halls. The chart you drew', p.cx, p.y + 112);
  ctx.fillText('is lost — but the keeper remembers the way.', p.cx, p.y + 136);
  ctx.fillStyle = '#9db8ad';
  ctx.font = '13.5px system-ui, sans-serif';
  ctx.fillText(`You charted ${Math.round(exploredFraction(run) * 100)}% in ${formatTime(run.elapsed + run.penaltySeconds)} · ${run.steps} steps`, p.cx, p.y + 168);
  drawButtons(ctx, layout, run);
}
