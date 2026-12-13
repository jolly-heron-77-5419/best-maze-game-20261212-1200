// shots.js — deterministic screenshot staging (?shot=cover|play|deep|win).
//
// Each scene rebuilds the game from a fixed seed, walks a believable amount
// of progress into it (explored map, gathered gems, a sentinel mid-hunt),
// freezes the clock at a fixed instant and seeds fixed sparkle particles.
// The same URL therefore renders the same frame every time, which is what
// the screenshots in screenshots/ were captured from — real renders of the
// game's own code, staged rather than played by hand.

import { DEPTHS } from './levels.js';
import { bfsDistances, findPath } from './maze.js';

const SHOT_SEED = 'lanterndeep-still';

/** Ink the map as if the player had walked from the start to `cell`. */
function inkWalkedPath(game, cell, brush = 3) {
  const path = findPath(game.maze, game.start.x, game.start.y, cell.x, cell.y);
  const stops = [{ x: game.start.x, y: game.start.y }, ...path];
  for (const stop of stops) {
    const dist = bfsDistances(game.maze, stop.x, stop.y);
    for (let y = 0; y < game.maze.rows; y++) {
      for (let x = 0; x < game.maze.cols; x++) {
        if (dist[y][x] >= 0 && dist[y][x] <= brush) game.explored.add(y * game.maze.cols + x);
      }
    }
  }
  return path;
}

function seedSparkles(game, x, y, count, color) {
  for (let i = 0; i < count; i++) game.particles.spawnFixed(x, y, i, color);
}

function placePlayer(game, cell, faceX = 1) {
  game.player.x = cell.x + 0.5;
  game.player.y = cell.y + 0.5;
  game.player.faceX = faceX;
  game.player.faceY = 0.25;
  game.player.moving = true;
  game.camera.x = game.player.x;
  game.camera.y = game.player.y;
  game.markExplored();
}

function baseRun(game, depthIndex) {
  game.seedBase = SHOT_SEED;
  game.resetRunStats();
  game.gemsTotal = DEPTHS.reduce((sum, d) => sum + d.gems, 0);
  game.loadDepth(depthIndex);
  game.time = 12.34;
  game.frozen = true;
  game.particles.clear();
  game.hurtFlash = 0;
}

/** Cover: the title over a softly lit first depth, lantern at its heart. */
function stageCover(game) {
  baseRun(game, 0);
  const centre = { x: Math.floor(game.maze.cols / 2), y: Math.floor(game.maze.rows / 2) };
  inkWalkedPath(game, centre);
  // Lantern-bearer visible beside the panel, camera on the whole depth.
  placePlayer(game, { x: game.maze.cols - 3, y: game.maze.rows - 3 });
  game.camera.x = game.maze.cols / 2;
  game.camera.y = game.maze.rows / 2;
  game.lanternRadius = 10.5;
  game.fogAlpha = 0.38;
  // A few gems glinting around the title.
  seedSparkles(game, centre.x - 2.9, centre.y - 2.1, 12, '#3fd8bd');
  seedSparkles(game, centre.x + 3.1, centre.y + 0.7, 12, '#ffd968');
  seedSparkles(game, game.player.x, game.player.y - 0.4, 14, '#ffe9ad');
  game.showTitle();
}

/** Play: mid-run on Depth II — key just taken, sentinel hunting, map half inked. */
function stagePlay(game) {
  baseRun(game, 1);
  const key = game.items.find((i) => i.kind === 'key');
  // Anchor on the gem nearest the middle, so the lantern pool fills the
  // frame; ink the routes already walked (to the key, part-way to the door)
  // so the explored map reads as a journey, not a strip.
  const mid = { x: game.maze.cols / 2, y: game.maze.rows / 2 };
  const anchor = game.items
    .filter((i) => i.kind === 'gem')
    .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
  inkWalkedPath(game, key);
  inkWalkedPath(game, anchor);
  inkWalkedPath(game, game.door, 2);
  placePlayer(game, anchor);
  key.taken = true;
  game.keyHeld = true;
  game.hearts = 3;
  game.elapsed = 96;
  game.depthTime = 41;
  game.score = 1450;
  game.gemsGotThisDepth = 4;
  game.gemsRun = 9;
  let taken = 0;
  for (const item of game.items) {
    if (item.kind === 'gem' && taken < 4) { item.taken = true; taken += 1; }
  }
  // One sentinel close enough to read as a threat, eyes red.
  const hunter = game.sentinels[0];
  if (hunter) {
    const near = findPath(game.maze, anchor.x, anchor.y, game.start.x, game.start.y);
    const cell = near[Math.min(4, Math.max(0, near.length - 1))] ?? anchor;
    hunter.x = cell.x + 0.5;
    hunter.y = cell.y + 0.5;
    hunter.mode = 'chase';
    hunter.faceX = anchor.x >= cell.x ? 1 : -1;
  }
  const watcher = game.sentinels[1];
  if (watcher) {
    const toward = findPath(game.maze, anchor.x, anchor.y, game.door.x, game.door.y);
    const cell = toward[Math.min(6, Math.max(0, toward.length - 1))] ?? anchor;
    watcher.x = cell.x + 0.5;
    watcher.y = cell.y + 0.5;
    watcher.mode = 'patrol';
    watcher.faceX = anchor.x >= cell.x ? 1 : -1;
  }
  game.lanternRadius = game.cfg.lantern + 1.1;
  game.fogAlpha = 0.985;
  seedSparkles(game, game.player.x, game.player.y - 0.3, 10, '#ffd968');
  game.beginPlay();
  game.toast('The brass key! Now find the drowned door ✦  (+250)', 99);
  game.syncHud();
}

/** Deep: Depth IV's violet dark — traps, two sentinels, oil-lit lantern. */
function stageDeep(game) {
  baseRun(game, 3);
  const gems = game.items.filter((i) => i.kind === 'gem');
  const anchor = gems[Math.floor(gems.length / 2)] ?? { x: 8, y: 8 };
  inkWalkedPath(game, anchor);
  inkWalkedPath(game, game.items.find((i) => i.kind === 'key') ?? anchor, 2);
  inkWalkedPath(game, game.door, 2);
  placePlayer(game, anchor, -1);
  game.hearts = 2;
  game.elapsed = 402;
  game.depthTime = 88;
  game.score = 4875;
  game.gemsGotThisDepth = 9;
  game.gemsRun = 31;
  let taken = 0;
  for (const item of game.items) {
    if (item.kind === 'gem' && taken < 9) { item.taken = true; taken += 1; }
  }
  const path = findPath(game.maze, anchor.x, anchor.y, game.start.x, game.start.y);
  game.sentinels.forEach((s, i) => {
    const cell = path[Math.min(3 + i * 5, Math.max(0, path.length - 1))] ?? anchor;
    s.x = cell.x + 0.5;
    s.y = cell.y + 0.5;
    s.mode = i === 0 ? 'chase' : 'patrol';
    s.faceX = anchor.x >= cell.x ? 1 : -1;
  });
  game.oilTimer = 18;
  game.lanternRadius = game.cfg.lantern + 1.7;
  game.fogAlpha = 0.985;
  seedSparkles(game, game.player.x, game.player.y - 0.3, 14, '#c9a8ff');
  game.beginPlay();
  game.toast('Lantern oil — your light widens ✦', 99);
  game.syncHud();
}

/** Win: dawn after Depth V, final tally over the opened door. */
function stageWin(game) {
  baseRun(game, 4);
  inkWalkedPath(game, game.door);
  game.revealAll = true;
  placePlayer(game, game.door);
  game.door.open = true;
  game.keyHeld = true;
  game.hearts = 4;
  game.elapsed = 618;
  game.depthTime = 171;
  game.gemsRun = 52;
  game.gemsGotThisDepth = 15;
  game.score = 9840;
  for (const item of game.items) if (item.kind === 'key') item.taken = true;
  game.lanternRadius = 7.5;
  game.fogAlpha = 0.55;
  seedSparkles(game, game.door.x + 0.5, game.door.y + 0.2, 26, '#ffe9ad');
  seedSparkles(game, game.player.x - 2.6, game.player.y + 1.4, 12, '#7dffdf');
  game.showWin();
  game.syncHud();
}

export const SHOT_NAMES = ['cover', 'play', 'deep', 'win'];

/** Stage a named screenshot scene; returns false for an unknown name. */
export function stageShot(game, name) {
  if (name === 'cover') stageCover(game);
  else if (name === 'play') stagePlay(game);
  else if (name === 'deep') stageDeep(game);
  else if (name === 'win') stageWin(game);
  else return false;
  return true;
}
