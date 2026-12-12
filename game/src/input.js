// input.js — keyboard and mouse, translated into game intents. Held keys
// steer continuously (WASD and arrows), a click pathfinds to that tile, and
// single keys spend tools: Space compass, C chalk, P pause, M mute.

const KEY_DIRECTIONS = {
  ArrowUp: 'N', KeyW: 'N',
  ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S',
  ArrowLeft: 'W', KeyA: 'W',
};

export function attachInput(canvas, handlers) {
  const held = [];
  const press = (dir) => { if (!held.includes(dir)) held.push(dir); };
  const release = (dir) => {
    const index = held.indexOf(dir);
    if (index >= 0) held.splice(index, 1);
  };

  window.addEventListener('keydown', (event) => {
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) {
      event.preventDefault();
      if (!event.repeat) { press(dir); handlers.onDirection(dir); }
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Space') { event.preventDefault(); handlers.onAction('compass'); }
    else if (event.code === 'KeyC') handlers.onAction('chalk');
    else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onAction('pause');
    else if (event.code === 'KeyM') handlers.onAction('mute');
    else if (event.code === 'KeyR') handlers.onAction('restart');
    else if (event.code === 'Enter') handlers.onAction('confirm');
    else if (event.code === 'KeyH') handlers.onAction('help');
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) release(dir);
  });
  window.addEventListener('blur', () => { held.length = 0; });

  let pointerStart = null;
  canvas.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
    handlers.onPointerDown(event.clientX, event.clientY);
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointerStart) return;
    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;
    pointerStart = null;
    // A swipe steers; a tap clicks a tile (or a button).
    if (Math.hypot(dx, dy) > 36) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
      handlers.onDirection(dir);
    } else {
      handlers.onClick(event.clientX, event.clientY);
    }
  });

  return {
    heldDirection() { return held.length ? held[held.length - 1] : null; },
  };
}
