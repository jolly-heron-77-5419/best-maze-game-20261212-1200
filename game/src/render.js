// render.js — canvas painting for Lanterndeep.
//
// The maze is drawn as worn stone: chequered flagstone floors with moss and
// standing water, thick walls with a lit top edge and a shadowed face, then
// the glowing things (gems, key, door-light, lantern flame) on top, and
// finally the darkness itself — a radial fog centred on the player's
// lantern, so corridors genuinely disappear beyond the light. The minimap
// is painted separately from the explored set: it only ever shows where
// the player has actually been (or what a map scroll revealed).

import { cellHash } from './rng.js';

export const CELL_PX = 64;

/** Camera (top-left, in cells) centred on a point, clamped to the maze. */
export function cameraFor(maze, focusX, focusY, viewW, viewH) {
  const cellsWide = viewW / CELL_PX;
  const cellsHigh = viewH / CELL_PX;
  const clampAxis = (focus, span, total) => {
    if (total <= span) return (total - span) / 2;
    return Math.min(Math.max(focus - span / 2, -0.6), total - span + 0.6);
  };
  return {
    x: clampAxis(focusX, cellsWide, maze.cols),
    y: clampAxis(focusY, cellsHigh, maze.rows),
  };
}

function makeProjector(cam) {
  return (wx, wy) => [(wx - cam.x) * CELL_PX, (wy - cam.y) * CELL_PX];
}

function visibleRange(maze, cam, viewW, viewH) {
  return {
    x0: Math.max(0, Math.floor(cam.x) - 1),
    y0: Math.max(0, Math.floor(cam.y) - 1),
    x1: Math.min(maze.cols - 1, Math.ceil(cam.x + viewW / CELL_PX) + 1),
    y1: Math.min(maze.rows - 1, Math.ceil(cam.y + viewH / CELL_PX) + 1),
  };
}

/** Flagstone floor with per-cell wear, moss and puddles. */
function drawFloor(ctx, state, cam, range) {
  const { maze, palette, time } = state;
  const project = makeProjector(cam);
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const [sx, sy] = project(x, y);
      ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
      ctx.fillRect(sx, sy, CELL_PX + 1, CELL_PX + 1);

      const wear = cellHash(x, y, 11);
      if (wear > 0.55) {
        ctx.fillStyle = `rgba(0,0,0,${(wear - 0.55) * 0.35})`;
        ctx.beginPath();
        ctx.ellipse(sx + CELL_PX * (0.25 + wear * 0.5), sy + CELL_PX * 0.62, CELL_PX * 0.3, CELL_PX * 0.18, wear * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Standing water that catches the lantern light.
      if (cellHash(x, y, 23) > 0.82) {
        const shimmer = 0.75 + 0.25 * Math.sin(time * 1.7 + x * 1.3 + y * 2.1);
        ctx.save();
        ctx.globalAlpha = shimmer;
        ctx.fillStyle = palette.water;
        ctx.beginPath();
        ctx.ellipse(sx + CELL_PX * 0.5, sy + CELL_PX * 0.58, CELL_PX * 0.36, CELL_PX * 0.2, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Moss creeping in from a corner.
      if (cellHash(x, y, 37) > 0.62) {
        ctx.fillStyle = palette.moss;
        const mx = sx + (cellHash(x, y, 41) > 0.5 ? 4 : CELL_PX - 16);
        const my = sy + (cellHash(x, y, 43) > 0.5 ? 4 : CELL_PX - 14);
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(mx + cellHash(x, y, 50 + i) * 14, my + cellHash(x, y, 60 + i) * 11, 2.5 + cellHash(x, y, 70 + i) * 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = palette.floorLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 0.5, sy + 0.5, CELL_PX - 1, CELL_PX - 1);
    }
  }
}

/** One thick stone wall segment between two grid points. */
function drawWallSegment(ctx, palette, x1, y1, x2, y2, seedX, seedY) {
  const thick = CELL_PX * 0.34;
  const horizontal = y1 === y2;
  const left = Math.min(x1, x2) - (horizontal ? thick / 2 : thick / 2);
  const top = Math.min(y1, y2) - thick / 2;
  const width = horizontal ? Math.abs(x2 - x1) + thick : thick;
  const height = horizontal ? thick : Math.abs(y2 - y1) + thick;

  // Cast shadow onto the floor below-right.
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.roundRect(left + 5, top + 9, width, height, 7);
  ctx.fill();

  // Stone body: lit top, shadowed face.
  const grad = ctx.createLinearGradient(left, top, left, top + height);
  grad.addColorStop(0, palette.wallTop);
  grad.addColorStop(0.45, palette.wallFace);
  grad.addColorStop(1, palette.wallFace);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, 7);
  ctx.fill();

  // Bright worn edge along the top.
  ctx.strokeStyle = palette.wallEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(left + 3, top + 2.5);
    ctx.lineTo(left + width - 3, top + 2.5);
  } else {
    ctx.moveTo(left + 2.5, top + 3);
    ctx.lineTo(left + 2.5, top + height - 3);
  }
  ctx.stroke();

  // Block joints and chips, stable per segment.
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.4;
  const joints = 2;
  for (let i = 1; i <= joints; i++) {
    const t = i / (joints + 1) + (cellHash(seedX, seedY, i) - 0.5) * 0.12;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(left + width * t, top + 3);
      ctx.lineTo(left + width * t, top + height - 3);
    } else {
      ctx.moveTo(left + 3, top + height * t);
      ctx.lineTo(left + width - 3, top + height * t);
    }
    ctx.stroke();
  }
  if (cellHash(seedX, seedY, 99) > 0.66) {
    ctx.fillStyle = palette.moss;
    ctx.beginPath();
    ctx.arc(left + width * cellHash(seedX, seedY, 101), top + height * 0.3, 4.5, 0, Math.PI * 2);
    ctx.arc(left + width * cellHash(seedX, seedY, 103), top + height * 0.42, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWalls(ctx, state, cam, range) {
  const { maze, palette } = state;
  const project = makeProjector(cam);
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const cell = maze.cells[y][x];
      if (cell.walls.north) {
        const [ax, ay] = project(x, y);
        const [bx] = project(x + 1, y);
        drawWallSegment(ctx, palette, ax, ay, bx, ay, x * 3, y * 5);
      }
      if (cell.walls.west) {
        const [ax, ay] = project(x, y);
        const [, by] = project(x, y + 1);
        drawWallSegment(ctx, palette, ax, ay, ax, by, x * 7, y * 3);
      }
      if (y === maze.rows - 1 && cell.walls.south) {
        const [ax, ay] = project(x, y + 1);
        const [bx] = project(x + 1, y + 1);
        drawWallSegment(ctx, palette, ax, ay, bx, ay, x * 3, y * 5 + 2);
      }
      if (x === maze.cols - 1 && cell.walls.east) {
        const [ax, ay] = project(x + 1, y);
        const [, by] = project(x + 1, y + 1);
        drawWallSegment(ctx, palette, ax, ay, ax, by, x * 7 + 2, y * 3);
      }
    }
  }
}

/** Spike trap: a dark plate with pale teeth, glinting in the light. */
function drawTrap(ctx, sx, sy, time, phase) {
  const s = CELL_PX;
  ctx.fillStyle = 'rgba(8,8,10,0.55)';
  ctx.beginPath();
  ctx.roundRect(sx + s * 0.16, sy + s * 0.16, s * 0.68, s * 0.68, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,210,220,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const rise = 0.72 + 0.28 * Math.sin(time * 2.2 + phase);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const cx = sx + s * (0.3 + i * 0.2);
      const base = sy + s * (0.36 + j * 0.2);
      const h = s * 0.17 * rise;
      const grad = ctx.createLinearGradient(cx, base - h, cx, base);
      grad.addColorStop(0, '#e8f2f8');
      grad.addColorStop(1, '#5a6a76');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.055, base);
      ctx.lineTo(cx, base - h);
      ctx.lineTo(cx + s * 0.055, base);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function glowDot(ctx, sx, sy, radius, color, alpha) {
  const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Pickups: gems, brass key, heart, lantern oil, map scroll. */
function drawItem(ctx, item, sx, sy, time) {
  const bob = Math.sin(time * 2.6 + item.phase) * 4;
  const cy = sy + bob;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 16, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (item.kind === 'gem') {
    glowDot(ctx, sx, cy, 34, 'rgba(90,235,210,0.55)', 0.8);
    const grad = ctx.createLinearGradient(sx, cy - 15, sx, cy + 15);
    grad.addColorStop(0, '#c8fff2');
    grad.addColorStop(0.5, '#3fd8bd');
    grad.addColorStop(1, '#157a6b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx, cy - 16);
    ctx.lineTo(sx + 11, cy - 3);
    ctx.lineTo(sx, cy + 16);
    ctx.lineTo(sx - 11, cy - 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,255,250,0.85)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - 11, cy - 3);
    ctx.lineTo(sx + 11, cy - 3);
    ctx.moveTo(sx, cy - 16);
    ctx.lineTo(sx, cy + 16);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.stroke();
  } else if (item.kind === 'key') {
    glowDot(ctx, sx, cy, 42, 'rgba(255,205,80,0.6)', 0.9);
    ctx.save();
    ctx.translate(sx, cy);
    ctx.rotate(-0.6 + Math.sin(time * 1.8 + item.phase) * 0.12);
    ctx.strokeStyle = '#ffd968';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-11, 0, 8.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(17, 0);
    ctx.moveTo(11, 0);
    ctx.lineTo(11, 8);
    ctx.moveTo(17, 0);
    ctx.lineTo(17, 10);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,210,0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-11, 0, 8.5, Math.PI * 0.9, Math.PI * 1.7);
    ctx.stroke();
    ctx.restore();
  } else if (item.kind === 'heart') {
    glowDot(ctx, sx, cy, 36, 'rgba(255,110,95,0.55)', 0.85);
    const s = 1 + Math.sin(time * 4 + item.phase) * 0.07;
    ctx.save();
    ctx.translate(sx, cy);
    ctx.scale(s, s);
    const grad = ctx.createLinearGradient(0, -13, 0, 15);
    grad.addColorStop(0, '#ffb0a0');
    grad.addColorStop(0.45, '#f2604c');
    grad.addColorStop(1, '#b02a1e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.bezierCurveTo(-17, 2, -14, -13, -6.5, -13);
    ctx.bezierCurveTo(-2.5, -13, 0, -9.5, 0, -6);
    ctx.bezierCurveTo(0, -9.5, 2.5, -13, 6.5, -13);
    ctx.bezierCurveTo(14, -13, 17, 2, 0, 14);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-6, -7, 3.4, 2.2, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (item.kind === 'oil') {
    glowDot(ctx, sx, cy, 34, 'rgba(255,170,60,0.5)', 0.8);
    ctx.save();
    ctx.translate(sx, cy);
    ctx.fillStyle = '#7a4a1e';
    ctx.beginPath();
    ctx.roundRect(-4, -17, 8, 7, 2);
    ctx.fill();
    const grad = ctx.createLinearGradient(0, -11, 0, 15);
    grad.addColorStop(0, '#ffd98a');
    grad.addColorStop(1, '#c46a12');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-4, -11);
    ctx.bezierCurveTo(-12, -4, -12, 6, -9, 12);
    ctx.quadraticCurveTo(0, 16, 9, 12);
    ctx.bezierCurveTo(12, 6, 12, -4, 4, -11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(-4.5, 1, 2.4, 5.5, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (item.kind === 'scroll') {
    glowDot(ctx, sx, cy, 34, 'rgba(240,220,170,0.45)', 0.8);
    ctx.save();
    ctx.translate(sx, cy);
    ctx.rotate(0.35);
    ctx.fillStyle = '#e9d9ae';
    ctx.beginPath();
    ctx.roundRect(-14, -9, 28, 18, 4);
    ctx.fill();
    ctx.strokeStyle = '#b39b62';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,90,50,0.75)';
    ctx.beginPath();
    ctx.moveTo(-9, -3);
    ctx.lineTo(2, -3);
    ctx.lineTo(2, 4);
    ctx.lineTo(9, 4);
    ctx.stroke();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.arc(8, -4, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** The drowned door: chained shut, or open with light spilling out. */
function drawDoor(ctx, state, sx, sy) {
  const { door, time, palette } = state;
  const w = CELL_PX * 0.92;
  const h = CELL_PX * 1.06;
  const left = sx - w / 2;
  const top = sy - h / 2 - 4;

  if (door.open) {
    glowDot(ctx, sx, sy, CELL_PX * 1.9, 'rgba(255,220,140,0.75)', 0.95);
  } else {
    glowDot(ctx, sx, sy, CELL_PX * 0.95, 'rgba(255,200,100,0.35)', 0.7);
  }

  // Stone arch.
  ctx.fillStyle = palette.wallTop;
  ctx.beginPath();
  ctx.moveTo(left - 6, top + h);
  ctx.lineTo(left - 6, top + h * 0.34);
  ctx.quadraticCurveTo(sx, top - h * 0.24, left + w + 6, top + h * 0.34);
  ctx.lineTo(left + w + 6, top + h);
  ctx.lineTo(left + w - 4, top + h);
  ctx.lineTo(left + w - 4, top + h * 0.36);
  ctx.quadraticCurveTo(sx, top - h * 0.1, left + 4, top + h * 0.36);
  ctx.lineTo(left + 4, top + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = palette.wallEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Door leaf / opening.
  const inner = ctx.createLinearGradient(sx, top, sx, top + h);
  if (door.open) {
    inner.addColorStop(0, '#fff3cf');
    inner.addColorStop(0.6, '#ffd98a');
    inner.addColorStop(1, '#e8a83e');
  } else {
    inner.addColorStop(0, '#4a3620');
    inner.addColorStop(1, '#2c1e10');
  }
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.moveTo(left + 4, top + h);
  ctx.lineTo(left + 4, top + h * 0.36);
  ctx.quadraticCurveTo(sx, top - h * 0.1, left + w - 4, top + h * 0.36);
  ctx.lineTo(left + w - 4, top + h);
  ctx.closePath();
  ctx.fill();

  if (!door.open) {
    // Planks, iron bands, padlock and chain.
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const px = left + 4 + ((w - 8) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(px, top + h * 0.2);
      ctx.lineTo(px, top + h);
      ctx.stroke();
    }
    ctx.fillStyle = '#3d454e';
    ctx.fillRect(left + 4, top + h * 0.42, w - 8, 7);
    ctx.fillRect(left + 4, top + h * 0.78, w - 8, 7);
    ctx.strokeStyle = '#9fb2c0';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(left + 6, top + h * 0.3);
    ctx.lineTo(left + w - 6, top + h * 0.66);
    ctx.moveTo(left + w - 6, top + h * 0.3);
    ctx.lineTo(left + 6, top + h * 0.66);
    ctx.stroke();
    ctx.setLineDash([]);
    const pulse = 0.75 + 0.25 * Math.sin(time * 3);
    glowDot(ctx, sx, top + h * 0.5, 30, 'rgba(255,215,110,0.7)', pulse);
    ctx.fillStyle = '#e8b93e';
    ctx.beginPath();
    ctx.roundRect(sx - 10, top + h * 0.5 - 2, 20, 17, 4);
    ctx.fill();
    ctx.strokeStyle = '#e8b93e';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(sx, top + h * 0.5 - 2, 7.5, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#4a3205';
    ctx.beginPath();
    ctx.arc(sx, top + h * 0.5 + 5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(sx - 1.6, top + h * 0.5 + 5, 3.2, 6);
  } else {
    // Light rays and rising motes from the opening.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16 + 0.05 * Math.sin(time * 2.4);
    ctx.fillStyle = '#ffe9ad';
    ctx.beginPath();
    ctx.moveTo(left + 8, top + h);
    ctx.lineTo(left - CELL_PX * 0.7, top + h + CELL_PX * 0.85);
    ctx.lineTo(left + w + CELL_PX * 0.7, top + h + CELL_PX * 0.85);
    ctx.lineTo(left + w - 8, top + h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** The lantern-bearer: teal cloak, hood, and a swinging brass lantern. */
function drawPlayer(ctx, state, sx, sy) {
  const { player, time } = state;
  const bob = player.moving ? Math.abs(Math.sin(time * 11)) * 3.2 : Math.sin(time * 2.2) * 1.1;
  const blink = player.invuln > 0 && Math.floor(time * 14) % 2 === 0;

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 20, 16, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  ctx.translate(sx, sy - bob);

  // Cloak.
  const cloak = ctx.createLinearGradient(0, -22, 0, 22);
  cloak.addColorStop(0, '#2e7d74');
  cloak.addColorStop(0.55, '#1d5a54');
  cloak.addColorStop(1, '#123c39');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.bezierCurveTo(13, -20, 16, -2, 15, 14);
  ctx.quadraticCurveTo(8, 21, 0, 20);
  ctx.quadraticCurveTo(-8, 21, -15, 14);
  ctx.bezierCurveTo(-16, -2, -13, -20, 0, -24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,240,220,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Hood and shadowed face, lit from the lantern side.
  ctx.fillStyle = '#17504b';
  ctx.beginPath();
  ctx.arc(0, -15, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b2422';
  ctx.beginPath();
  ctx.ellipse(player.faceX * 2.4, -14, 6.4, 7.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(player.faceX * 3.4 - 2.4, -15, 1.35, 0, Math.PI * 2);
  ctx.arc(player.faceX * 3.4 + 2.4, -15, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Scarf knot.
  ctx.fillStyle = '#e8a83e';
  ctx.beginPath();
  ctx.arc(0, -5, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lantern, held out toward the facing direction, flame flickering.
  const lx = sx + player.faceX * 21;
  const ly = sy - bob + 2 + player.faceY * 9 + Math.sin(time * 7.3) * 1.6;
  const flicker = 0.86 + 0.14 * Math.sin(time * 13.7) * Math.sin(time * 7.1 + 1.7);
  glowDot(ctx, lx, ly, 58 * flicker, 'rgba(255,190,90,0.65)', 0.95);
  ctx.strokeStyle = '#8a6a2e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sx + player.faceX * 9, sy - bob - 4);
  ctx.lineTo(lx, ly - 11);
  ctx.stroke();
  ctx.fillStyle = '#3a2c12';
  ctx.beginPath();
  ctx.roundRect(lx - 7.5, ly - 11, 15, 21, 3.5);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 0, lx, ly, 9);
  flame.addColorStop(0, '#fff6d8');
  flame.addColorStop(0.45, '#ffcf6e');
  flame.addColorStop(1, 'rgba(240,130,30,0.15)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.ellipse(lx, ly, 5.6 * flicker, 8.2 * flicker, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9a24d';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(lx - 7.5, ly - 11, 15, 21, 3.5);
  ctx.stroke();
}

/** A pale sentinel wraith; eyes burn red while it hunts. */
function drawSentinel(ctx, sentinel, sx, sy, time) {
  const hover = Math.sin(time * 2.8 + sentinel.phase) * 4;
  const hunting = sentinel.mode === 'chase';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 21, 14, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  glowDot(ctx, sx, sy + hover, 46, hunting ? 'rgba(255,90,80,0.4)' : 'rgba(170,210,255,0.42)', 0.85);

  ctx.save();
  ctx.translate(sx, sy + hover);
  const body = ctx.createLinearGradient(0, -26, 0, 24);
  body.addColorStop(0, 'rgba(238,248,255,0.96)');
  body.addColorStop(0.55, 'rgba(190,220,245,0.82)');
  body.addColorStop(1, 'rgba(150,190,230,0.12)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -27);
  ctx.bezierCurveTo(14, -24, 17, -6, 15, 8);
  // Tattered trailing hem.
  for (let i = 0; i < 5; i++) {
    const hx = 15 - i * 7.5;
    const wave = Math.sin(time * 5.2 + sentinel.phase + i * 1.4) * 4;
    ctx.quadraticCurveTo(hx - 3.5, 20 + wave, hx - 7.5, 10 + wave * 0.4);
  }
  ctx.bezierCurveTo(-17, -6, -14, -24, 0, -27);
  ctx.fill();

  // Hollow hood and eyes.
  ctx.fillStyle = 'rgba(16,30,48,0.92)';
  ctx.beginPath();
  ctx.ellipse(sentinel.faceX * 2.6, -16, 7.6, 8.8, 0, 0, Math.PI * 2);
  ctx.fill();
  const eye = hunting ? '#ff5348' : '#aee2ff';
  glowDot(ctx, sentinel.faceX * 3.4 - 3, -17, 9, hunting ? 'rgba(255,80,70,0.8)' : 'rgba(140,210,255,0.8)', 0.95);
  glowDot(ctx, sentinel.faceX * 3.4 + 3, -17, 9, hunting ? 'rgba(255,80,70,0.8)' : 'rgba(140,210,255,0.8)', 0.95);
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(sentinel.faceX * 3.4 - 3, -17, 1.8, 0, Math.PI * 2);
  ctx.arc(sentinel.faceX * 3.4 + 3, -17, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // Mouth: a small dark wail.
  ctx.fillStyle = 'rgba(10,20,36,0.9)';
  ctx.beginPath();
  ctx.ellipse(sentinel.faceX * 3.4, -9.5, 2.2, hunting ? 3.6 : 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (hunting) {
    ctx.fillStyle = '#ff6a5e';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', sx, sy + hover - 38 + Math.sin(time * 8) * 2);
  }
}

/**
 * Darkness beyond the lantern, plus a warm pool of light inside it and a
 * soft vignette. state.fogAlpha < 1 softens it (title backdrop).
 */
function drawFog(ctx, state, cam, viewW, viewH) {
  const { player, palette, time } = state;
  const project = makeProjector(cam);
  const [px, py] = project(player.x, player.y);
  const flicker = 1 + 0.022 * Math.sin(time * 11.3) * Math.sin(time * 5.7 + 0.6);
  const radius = state.lanternRadius * CELL_PX * flicker;
  const alpha = state.fogAlpha ?? 0.985;

  const fog = ctx.createRadialGradient(px, py, radius * 0.32, px, py, radius);
  fog.addColorStop(0, `${palette.fog}0)`);
  fog.addColorStop(0.55, `${palette.fog}${0.1 * alpha})`);
  fog.addColorStop(0.82, `${palette.fog}${0.55 * alpha})`);
  fog.addColorStop(1, `${palette.fog}${alpha})`);
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, viewW, viewH);

  // Warm light pool.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pool = ctx.createRadialGradient(px, py, 0, px, py, radius * 0.85);
  pool.addColorStop(0, 'rgba(255,186,92,0.20)');
  pool.addColorStop(0.6, 'rgba(255,160,70,0.07)');
  pool.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  // Hurt flash at the edges.
  if (state.hurtFlash > 0) {
    const hurt = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.32, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72);
    hurt.addColorStop(0, 'rgba(200,30,20,0)');
    hurt.addColorStop(1, `rgba(200,30,20,${0.5 * state.hurtFlash})`);
    ctx.fillStyle = hurt;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Vignette.
  const vig = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.42, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewW, viewH);
}

/** Paint one frame of the maze world. */
export function renderScene(ctx, state, viewW, viewH) {
  const { maze } = state;
  const cam = cameraFor(maze, state.camera.x, state.camera.y, viewW, viewH);
  const project = makeProjector(cam);
  const range = visibleRange(maze, cam, viewW, viewH);

  ctx.fillStyle = '#04100e';
  ctx.fillRect(0, 0, viewW, viewH);

  drawFloor(ctx, state, cam, range);

  // Traps sit on the floor, under the walls' shadows.
  for (const trap of state.traps) {
    if (trap.x < range.x0 || trap.x > range.x1 || trap.y < range.y0 || trap.y > range.y1) continue;
    const [sx, sy] = project(trap.x, trap.y);
    drawTrap(ctx, sx, sy, state.time, trap.phase);
  }

  // Start shrine marker.
  {
    const [sx, sy] = project(state.start.x + 0.5, state.start.y + 0.5);
    ctx.strokeStyle = 'rgba(190,240,215,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, CELL_PX * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(190,240,215,0.5)';
    ctx.font = '15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', sx, sy + 5);
  }

  drawWalls(ctx, state, cam, range);

  // Door, then pickups, then actors sorted by depth.
  {
    const [sx, sy] = project(state.door.x + 0.5, state.door.y + 0.5);
    drawDoor(ctx, state, sx, sy);
  }
  for (const item of state.items) {
    if (item.taken) continue;
    if (item.x < range.x0 || item.x > range.x1 || item.y < range.y0 || item.y > range.y1) continue;
    const [sx, sy] = project(item.x + 0.5, item.y + 0.5);
    drawItem(ctx, item, sx, sy, state.time);
  }

  const actors = [
    ...state.sentinels.map((s) => ({ y: s.y, draw: () => { const [sx, sy] = project(s.x, s.y); drawSentinel(ctx, s, sx, sy, state.time); } })),
    { y: state.player.y, draw: () => { const [sx, sy] = project(state.player.x, state.player.y); drawPlayer(ctx, state, sx, sy); } },
  ].sort((a, b) => a.y - b.y);
  for (const actor of actors) actor.draw();

  state.particles.draw(ctx, project, CELL_PX);
  drawFog(ctx, state, cam, viewW, viewH);
}

/**
 * The explored map. Only visited cells (and their walls) are inked, so the
 * map visibly fills in as the run progresses; a scroll inks the whole depth.
 */
export function drawMinimap(ctx, state, size) {
  const { maze, palette } = state;
  const cell = size / Math.max(maze.cols, maze.rows);
  const ox = (size - cell * maze.cols) / 2;
  const oy = (size - cell * maze.rows) / 2;

  ctx.fillStyle = '#060f11';
  ctx.fillRect(0, 0, size, size);

  const inked = (x, y) => state.revealAll || state.explored.has(y * maze.cols + x);

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!inked(x, y)) continue;
      ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
      ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    }
  }

  ctx.strokeStyle = palette.wallEdge;
  ctx.lineWidth = Math.max(1.2, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!inked(x, y)) continue;
      const walls = maze.cells[y][x].walls;
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (walls.north) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls.west) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (y === maze.rows - 1 && walls.south) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (x === maze.cols - 1 && walls.east) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  const dot = (cx, cy, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + cx * cell, oy + cy * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };

  for (const item of state.items) {
    if (item.taken || !inked(item.x, item.y)) continue;
    if (item.kind === 'gem') dot(item.x + 0.5, item.y + 0.5, Math.max(1.6, cell * 0.16), '#3fd8bd');
    if (item.kind === 'key') dot(item.x + 0.5, item.y + 0.5, Math.max(2.4, cell * 0.26), '#ffd968');
  }
  if (inked(state.door.x, state.door.y)) {
    const pulse = 0.7 + 0.3 * Math.sin(state.time * 3.4);
    dot(state.door.x + 0.5, state.door.y + 0.5, Math.max(3, cell * 0.34) * pulse, state.door.open ? '#fff3cf' : '#ffb84d');
    ctx.strokeStyle = 'rgba(255,220,140,0.8)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(ox + state.door.x * cell + 1, oy + state.door.y * cell + 1, cell - 2, cell - 2);
  }
  for (const s of state.sentinels) {
    const cx = Math.floor(s.x);
    const cy = Math.floor(s.y);
    if (inked(cx, cy)) dot(s.x, s.y, Math.max(2, cell * 0.22), s.mode === 'chase' ? '#ff5348' : '#cfe8ff');
  }

  // Player: gold lantern dot with a soft halo.
  const px = ox + state.player.x * cell;
  const py = oy + state.player.y * cell;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, cell * 1.5);
  halo.addColorStop(0, 'rgba(255,205,90,0.55)');
  halo.addColorStop(1, 'rgba(255,205,90,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  dot(state.player.x, state.player.y, Math.max(2.6, cell * 0.3), '#ffe9ad');
  ctx.strokeStyle = '#8a6a2e';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.6, cell * 0.3), 0, Math.PI * 2);
  ctx.stroke();
}
