// maze.js — procedural maze generation and grid pathfinding.
//
// Mazes are carved with an iterative recursive-backtracker over a cell grid,
// then a handful of extra walls are knocked through so the maze has loops:
// a wrong turn costs time and hearts, but rarely a full dead-end backtrack.
// Breadth-first search over the same grid drives placement (key and door far
// from the start), sentinel hunting, and the explored-map reveal.

import { Rng } from './rng.js';

export const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };

/**
 * Generate a maze of cols × rows cells.
 * Returns { cols, rows, cells } where cells[y][x] = { x, y, walls: {north…} }.
 */
export function generateMaze(cols, rows, seed, loopChance = 0.09) {
  const rng = new Rng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walls: { north: true, east: true, south: true, west: true }, seen: false });
    }
    cells.push(row);
  }

  // Recursive backtracker, iterative so big depths cannot overflow the stack.
  const stack = [cells[0][0]];
  cells[0][0].seen = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !cells[ny][nx].seen) {
        options.push({ dir, cell: cells[ny][nx] });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, cell: next } = rng.pick(options);
    current.walls[dir.name] = false;
    next.walls[OPPOSITE[dir.name]] = false;
    next.seen = true;
    stack.push(next);
  }

  // Knock through a few extra walls to create loops and shortcuts.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = cells[y][x];
      for (const dir of DIRS) {
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        if (cell.walls[dir.name] && rng.chance(loopChance)) {
          cell.walls[dir.name] = false;
          cells[ny][nx].walls[OPPOSITE[dir.name]] = false;
        }
      }
    }
  }

  for (const row of cells) for (const cell of row) delete cell.seen;
  return { cols, rows, cells };
}

/** True when cell (x, y) has a wall on the given side. */
export function hasWall(maze, x, y, side) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return true;
  return maze.cells[y][x].walls[side];
}

/**
 * Breadth-first distances from (sx, sy) through open passages.
 * Returns a rows×cols array of step counts, -1 for unreachable.
 */
export function bfsDistances(maze, sx, sy) {
  const dist = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(-1));
  const queue = [{ x: sx, y: sy }];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const dir of DIRS) {
      if (maze.cells[y][x].walls[dir.name]) continue;
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (dist[ny][nx] !== -1) continue;
      dist[ny][nx] = dist[y][x] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/**
 * Shortest path from (sx, sy) to (tx, ty) as a list of cells, start excluded,
 * target included. Empty when already there or unreachable.
 */
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const prev = new Map();
  const key = (x, y) => y * maze.cols + x;
  const queue = [{ x: sx, y: sy }];
  prev.set(key(sx, sy), null);
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (x === tx && y === ty) break;
    for (const dir of DIRS) {
      if (maze.cells[y][x].walls[dir.name]) continue;
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), { x, y });
      queue.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(key(tx, ty))) return [];
  const path = [];
  let at = { x: tx, y: ty };
  while (at && !(at.x === sx && at.y === sy)) {
    path.push(at);
    at = prev.get(key(at.x, at.y));
  }
  return path.reverse();
}

/** The reachable cell farthest (by corridor steps) from (sx, sy). */
export function farthestCell(maze, sx, sy) {
  const dist = bfsDistances(maze, sx, sy);
  let best = { x: sx, y: sy, dist: 0 };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (dist[y][x] > best.dist) best = { x, y, dist: dist[y][x] };
    }
  }
  return best;
}

/** Cells whose corridor distance from (sx, sy) lies in [minDist, maxDist]. */
export function cellsInBand(maze, sx, sy, minDist, maxDist) {
  const dist = bfsDistances(maze, sx, sy);
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (dist[y][x] >= minDist && dist[y][x] <= maxDist) out.push({ x, y, dist: dist[y][x] });
    }
  }
  return out;
}
