// main.js — boot Lanterndeep: wire the DOM, size the canvas, run the loop.
//
// The canvas backing store matches the window (capped for performance), so
// the game fills any desktop window crisply. A ?shot= parameter stages one
// of the deterministic screenshot scenes from shots.js instead of starting
// at the title.

import { Game } from './game.js';
import { Input } from './input.js';
import { stageShot } from './shots.js';

function collectDom() {
  const byId = (id) => document.getElementById(id);
  return {
    canvas: byId('game'),
    minimap: byId('minimap'),
    hud: byId('hud'),
    mapwrap: byId('mapwrap'),
    hintbar: byId('hintbar'),
    overlay: byId('overlay'),
    toast: byId('toast'),
    hudDepth: byId('hud-depth'),
    hudObjective: byId('hud-objective'),
    hudHearts: byId('hud-hearts'),
    hudKey: byId('hud-key'),
    hudGems: byId('hud-gems'),
    hudTime: byId('hud-time'),
    hudScore: byId('hud-score'),
    pad: byId('pad'),
  };
}

function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  return dpr;
}

function boot() {
  const dom = collectDom();
  const input = new Input(dom.pad);
  const game = new Game(dom, input);

  let dpr = fitCanvas(dom.canvas);
  window.addEventListener('resize', () => { dpr = fitCanvas(dom.canvas); });

  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) stageShot(game, shot);

  // Any pointer press is a user gesture: unlock audio for the bleeps.
  window.addEventListener('pointerdown', () => game.sound.unlock(), { passive: true });

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.update(dt);
    game.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    game.render(window.innerWidth, window.innerHeight);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
