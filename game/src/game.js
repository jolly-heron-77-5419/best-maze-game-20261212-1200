// game.js — Lanterndeep's state machine and simulation.
//
// Screens: title → playing ⇄ paused → depth-clear → next depth … → win,
// with game-over when the lantern-bearer's hearts run out. The simulation
// is continuous movement inside a cell maze: the player slides along stone
// walls, sentinels pathfind through corridors (patrolling until your light
// gives you away, then hunting), and every pickup, trap and locked door is
// resolved by distance. Rendering lives in render.js; this file only owns
// state and rules.

import { generateMaze, bfsDistances, findPath, farthestCell, cellsInBand } from './maze.js';
import { DEPTHS, SCORE } from './levels.js';
import { Rng } from './rng.js';
import { Particles } from './particles.js';
import { SoundKit } from './audio.js';
import { renderScene, drawMinimap } from './render.js';

const PLAYER_SPEED = 4.45; // cells per second
const PLAYER_RADIUS = 0.3;
const WALL_HALF = 0.17; // half the drawn wall thickness, in cells

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Game {
  constructor(dom, input) {
    this.dom = dom;
    this.input = input;
    this.ctx = dom.canvas.getContext('2d');
    this.mapCtx = dom.minimap.getContext('2d');
    this.sound = new SoundKit();
    this.particles = new Particles();
    this.screen = 'title';
    this.frozen = false; // screenshot staging freezes the clock
    this.time = 0;
    this.hurtFlash = 0;
    this.toastTimer = 0;
    this.seedBase = `run-${Date.now().toString(36)}`;

    input.onTap = (action) => this.handleTap(action);
    dom.overlay.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button) this.handleTap(button.dataset.action);
    });

    this.resetRunStats();
    this.loadDepth(0);
    this.showTitle();
  }

  resetRunStats() {
    this.depthIndex = 0;
    this.hearts = 3;
    this.maxHearts = 5;
    this.score = 0;
    this.gemsTotal = 0;
    this.gemsRun = 0;
    this.elapsed = 0;
    this.depthsCleared = 0;
  }

  // ---------------------------------------------------------- depth setup

  loadDepth(index) {
    const cfg = DEPTHS[index];
    this.depthIndex = index;
    this.cfg = cfg;
    this.palette = cfg.palette;
    this.maze = generateMaze(cfg.cols, cfg.rows, `${this.seedBase}-depth-${index}`, cfg.loopChance);
    this.start = { x: 0, y: cfg.rows - 1 };
    this.doorCell = farthestCell(this.maze, this.start.x, this.start.y);
    this.door = { x: this.doorCell.x, y: this.doorCell.y, open: false };
    this.keyHeld = false;
    this.revealAll = false;
    this.explored = new Set();
    this.depthTime = 0;
    this.oilTimer = 0;
    this.slowTimer = 0;
    this.lockedToastAt = -10;
    this.distFromPlayer = null;
    this.distTimer = 0;
    this.fogAlpha = 0.985;

    this.player = {
      x: this.start.x + 0.5,
      y: this.start.y + 0.5,
      faceX: 1,
      faceY: 0,
      moving: false,
      invuln: 0,
      stepTimer: 0,
    };
    this.camera = { x: this.player.x, y: this.player.y };
    this.lanternRadius = cfg.lantern;

    this.placeEntities(new Rng(`${this.seedBase}-place-${index}`));
    this.markExplored();
    this.syncHud();
  }

  placeEntities(rng) {
    const { maze, cfg, start, door } = this;
    const occupied = new Set([start.y * maze.cols + start.x, door.y * maze.cols + door.x]);
    const claim = (cell) => occupied.add(cell.y * maze.cols + cell.x);
    const free = (cell) => !occupied.has(cell.y * maze.cols + cell.x);

    // The brass key hides far from the start, but not beside the door:
    // finding it should bend your route across the whole depth.
    const keyBand = cellsInBand(maze, start.x, start.y, Math.floor(this.doorCell.dist * 0.55), this.doorCell.dist)
      .filter((c) => free(c) && Math.abs(c.x - door.x) + Math.abs(c.y - door.y) > 3);
    const keyCell = keyBand.length ? rng.pick(keyBand) : farthestCell(maze, door.x, door.y);
    claim(keyCell);

    const scatter = (count, minDist) => {
      const pool = rng.shuffle(cellsInBand(maze, start.x, start.y, minDist, 9999).filter(free));
      const chosen = pool.slice(0, count);
      chosen.forEach(claim);
      return chosen;
    };

    this.items = [{ kind: 'key', x: keyCell.x, y: keyCell.y, taken: false, phase: rng.range(0, 6.28) }];
    for (const c of scatter(cfg.gems, 4)) {
      this.items.push({ kind: 'gem', x: c.x, y: c.y, taken: false, phase: rng.range(0, 6.28) });
    }
    for (const c of scatter(1, 6)) this.items.push({ kind: 'oil', x: c.x, y: c.y, taken: false, phase: rng.range(0, 6.28) });
    if (this.depthIndex >= 1) {
      for (const c of scatter(1, 8)) this.items.push({ kind: 'scroll', x: c.x, y: c.y, taken: false, phase: rng.range(0, 6.28) });
      for (const c of scatter(1, 7)) this.items.push({ kind: 'heart', x: c.x, y: c.y, taken: false, phase: rng.range(0, 6.28) });
    }
    this.gemsThisDepth = cfg.gems;
    this.gemsGotThisDepth = 0;

    this.traps = scatter(cfg.traps, 5).map((c) => ({ x: c.x, y: c.y, phase: rng.range(0, 6.28), cooldown: 0 }));

    // Sentinels start far away and spread out, so the first corridor is safe.
    const sentinelPool = rng.shuffle(cellsInBand(maze, start.x, start.y, 9, 9999).filter(free));
    this.sentinels = [];
    for (const cell of sentinelPool) {
      if (this.sentinels.length >= cfg.sentinels) break;
      if (this.sentinels.some((s) => Math.abs(s.x - cell.x) + Math.abs(s.y - cell.y) < 6)) continue;
      this.sentinels.push({
        x: cell.x + 0.5,
        y: cell.y + 0.5,
        faceX: -1,
        faceY: 0,
        mode: 'patrol',
        path: [],
        repath: rng.range(0, 0.5),
        stun: 0,
        phase: rng.range(0, 6.28),
        warnCooldown: 0,
      });
    }
  }

  // ---------------------------------------------------------- screens

  setChrome(playing) {
    this.dom.hud.classList.toggle('hidden', !playing);
    this.dom.mapwrap.classList.toggle('hidden', !playing);
    this.dom.hintbar.classList.toggle('hidden', !playing);
  }

  showTitle() {
    this.screen = 'title';
    this.setChrome(false);
    this.dom.overlay.innerHTML = `
      <div class="eyebrow">Five depths · One lantern</div>
      <h1 class="title">LANTERNDEEP</h1>
      <div class="subtitle">— the sunken maze —</div>
      <div class="flame-rule">✦</div>
      <div class="panel">
        <p>Below the flooded ruins, five stone mazes sleep in the dark. Your
        lantern is the only light: corridors vanish beyond its glow, and the
        map fills in <b>only where you have walked</b>.</p>
        <p>On every depth, find the <b>brass key</b>, gather the
        <span class="teal">sunken gems</span>, and unlock the drowned door —
        but the <span class="pale">pale sentinels</span> hunt by lantern-light,
        and the floors are <span class="danger">trapped</span>. The run is
        timed and scored; a wrong turn costs hearts and seconds.</p>
        <div class="legend">
          <span><b style="color:#ffd968">✦</b> brass key</span>
          <span><b style="color:#3fd8bd">◆</b> gem +100</span>
          <span><b style="color:#ffb84d">✦</b> lantern oil</span>
          <span><b style="color:#e9d9ae">▤</b> map scroll</span>
          <span><b style="color:#ff7d6b">♥</b> heart</span>
          <span><b style="color:#cfe8ff">☾</b> sentinel</span>
        </div>
      </div>
      <button class="big-button" data-action="confirm">Descend</button>
      <div class="press-hint">WASD / ARROWS OR TOUCH PAD · ENTER TO BEGIN</div>`;
  }

  showPause() {
    this.screen = 'paused';
    this.dom.overlay.innerHTML = `
      <h2 class="screen-title">The lantern rests</h2>
      <div class="flame-rule">✦</div>
      <div class="panel"><p>${this.cfg.name} · ${this.cfg.title} — ${formatTime(this.elapsed)} elapsed,
      score ${this.score}. The sentinels wait in the dark.</p></div>
      <button class="big-button" data-action="confirm">Keep going</button>
      <div class="press-hint">P OR ENTER TO RESUME · R RESTARTS THE DEPTH</div>`;
  }

  showDepthClear(bonus) {
    this.screen = 'clear';
    const last = this.depthIndex >= DEPTHS.length - 1;
    this.dom.overlay.innerHTML = `
      <div class="eyebrow">${this.cfg.name} cleared</div>
      <h2 class="screen-title">${last ? 'The heart is open' : 'The door sighs open'}</h2>
      <div class="flame-rule">✦</div>
      <dl class="stat-grid">
        <dt>Depth time</dt><dd>${formatTime(this.depthTime)} <span style="color:#b9cdbd">(par ${formatTime(this.cfg.par)})</span></dd>
        <dt>Gems gathered</dt><dd>${this.gemsGotThisDepth} / ${this.gemsThisDepth}</dd>
        <dt>Clear bonus</dt><dd>+${bonus}</dd>
        <dt>Run time</dt><dd>${formatTime(this.elapsed)}</dd>
        <div class="total" style="display:contents"><dt>Score</dt><dd>${this.score}</dd></div>
      </dl>
      <button class="big-button" data-action="confirm">${last ? 'Claim the dawn' : 'Go deeper'}</button>
      <div class="press-hint">ENTER TO CONTINUE</div>`;
  }

  showGameOver() {
    this.screen = 'over';
    this.dom.overlay.innerHTML = `
      <div class="eyebrow">The light goes out</div>
      <h2 class="screen-title">Lost in the deep</h2>
      <div class="flame-rule">✦</div>
      <dl class="stat-grid">
        <dt>Reached</dt><dd>${this.cfg.name} · ${this.cfg.title}</dd>
        <dt>Depths cleared</dt><dd>${this.depthsCleared} / ${DEPTHS.length}</dd>
        <dt>Gems gathered</dt><dd>${this.gemsRun}</dd>
        <dt>Run time</dt><dd>${formatTime(this.elapsed)}</dd>
        <div class="total" style="display:contents"><dt>Final score</dt><dd>${this.score}</dd></div>
      </dl>
      <button class="big-button" data-action="confirm">Light the lantern again</button>
      <div class="press-hint">ENTER FOR A NEW DESCENT</div>`;
  }

  showWin() {
    this.screen = 'win';
    this.setChrome(true);
    this.dom.overlay.innerHTML = `
      <div class="eyebrow">All five depths cleared</div>
      <h2 class="screen-title">Dawn, at last</h2>
      <div class="flame-rule">✦</div>
      <div class="panel"><p>You carried the lantern through the Mossy Threshold, the Flooded
      Galleries, the Ember Vault, the Violet Dark and the Drowned Heart itself —
      and the sunken maze let you go.</p></div>
      <dl class="stat-grid">
        <dt>Total time</dt><dd>${formatTime(this.elapsed)}</dd>
        <dt>Gems gathered</dt><dd>${this.gemsRun} / ${this.gemsTotal}</dd>
        <dt>Hearts kept</dt><dd>${'♥'.repeat(this.hearts)}${'♡'.repeat(Math.max(0, this.maxHearts - this.hearts))}</dd>
        <div class="total" style="display:contents"><dt>Final score</dt><dd>${this.score}</dd></div>
      </dl>
      <button class="big-button" data-action="confirm">Descend again</button>
      <div class="press-hint">ENTER FOR A NEW DESCENT</div>`;
  }

  toast(message, seconds = 2.6) {
    this.dom.toast.textContent = message;
    this.dom.toast.classList.remove('hidden');
    this.toastTimer = seconds;
  }

  syncHud() {
    const d = this.dom;
    d.hudDepth.textContent = `${this.cfg.name} · ${this.cfg.title}`;
    d.hudObjective.textContent = this.door.open
      ? 'Through the door — deeper!'
      : this.keyHeld
        ? 'Key in hand — find the drowned door ✦'
        : 'Find the brass key ✦';
    d.hudHearts.innerHTML =
      '♥'.repeat(this.hearts) + `<span class="lost">${'♥'.repeat(Math.max(0, this.maxHearts - this.hearts))}</span>`;
    d.hudKey.textContent = this.keyHeld ? '✦ KEY' : '✦ —';
    d.hudKey.classList.toggle('held', this.keyHeld);
    d.hudGems.textContent = `◆ ${this.gemsGotThisDepth}/${this.gemsThisDepth}`;
    d.hudTime.textContent = formatTime(this.elapsed);
    d.hudScore.textContent = `Score ${this.score}`;
  }

  handleTap(action) {
    this.sound.unlock();
    if (action === 'mute') {
      const muted = this.sound.toggleMute();
      this.toast(muted ? 'Sound off' : 'Sound on', 1.4);
      return;
    }
    if (action === 'pause') {
      if (this.screen === 'playing') this.showPause();
      else if (this.screen === 'paused') this.resume();
      return;
    }
    if (action === 'restart' && (this.screen === 'playing' || this.screen === 'paused')) {
      this.restartDepth();
      return;
    }
    if (action === 'confirm' || action === 'any') {
      if (this.screen === 'title') this.startRun();
      else if (this.screen === 'paused' && action === 'confirm') this.resume();
      else if (this.screen === 'clear' && action === 'confirm') this.nextDepth();
      else if ((this.screen === 'over' || this.screen === 'win') && action === 'confirm') this.startRun();
    }
  }

  startRun() {
    this.seedBase = `run-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;
    this.resetRunStats();
    this.gemsTotal = DEPTHS.reduce((sum, d) => sum + d.gems, 0);
    this.loadDepth(0);
    this.beginPlay();
    this.toast('Depth I — find the brass key ✦');
  }

  beginPlay() {
    this.screen = 'playing';
    this.dom.overlay.innerHTML = '';
    this.setChrome(true);
    this.sound.unlock();
    this.sound.startAmbient();
    this.syncHud();
  }

  resume() {
    this.screen = 'playing';
    this.dom.overlay.innerHTML = '';
    this.setChrome(true);
  }

  restartDepth() {
    this.score = Math.max(0, this.score - 150);
    this.hearts = Math.max(this.hearts, 2);
    this.loadDepth(this.depthIndex);
    this.beginPlay();
    this.toast('The depth reshapes itself… (−150)');
  }

  nextDepth() {
    if (this.depthIndex >= DEPTHS.length - 1) {
      this.score += this.hearts * SCORE.heartKept;
      this.sound.win();
      this.sound.stopAmbient();
      this.showWin();
      return;
    }
    this.loadDepth(this.depthIndex + 1);
    this.beginPlay();
    this.toast(`${this.cfg.name} · ${this.cfg.title} — darker now…`);
  }

  // ---------------------------------------------------------- simulation

  /** Wall rectangles (in cells) around a point, for circle collision. */
  wallRectsNear(x, y) {
    const rects = [];
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        if (i < 0 || j < 0 || i >= this.maze.cols || j >= this.maze.rows) continue;
        const walls = this.maze.cells[j][i].walls;
        if (walls.north) rects.push({ x0: i - WALL_HALF, y0: j - WALL_HALF, x1: i + 1 + WALL_HALF, y1: j + WALL_HALF });
        if (walls.south) rects.push({ x0: i - WALL_HALF, y0: j + 1 - WALL_HALF, x1: i + 1 + WALL_HALF, y1: j + 1 + WALL_HALF });
        if (walls.west) rects.push({ x0: i - WALL_HALF, y0: j - WALL_HALF, x1: i + WALL_HALF, y1: j + 1 + WALL_HALF });
        if (walls.east) rects.push({ x0: i + 1 - WALL_HALF, y0: j - WALL_HALF, x1: i + 1 + WALL_HALF, y1: j + 1 + WALL_HALF });
      }
    }
    return rects;
  }

  collides(x, y) {
    for (const r of this.wallRectsNear(x, y)) {
      const nearestX = Math.min(Math.max(x, r.x0), r.x1);
      const nearestY = Math.min(Math.max(y, r.y0), r.y1);
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy < PLAYER_RADIUS * PLAYER_RADIUS) return true;
    }
    return false;
  }

  movePlayer(dt) {
    const v = this.input.vector();
    const speed = PLAYER_SPEED * (this.slowTimer > 0 ? 0.55 : 1);
    this.player.moving = v.x !== 0 || v.y !== 0;
    if (!this.player.moving) return;

    if (Math.abs(v.x) > 0.2) this.player.faceX = Math.sign(v.x);
    this.player.faceY = v.y;

    // Axis-separated movement gives a satisfying slide along stone.
    const nextX = this.player.x + v.x * speed * dt;
    if (!this.collides(nextX, this.player.y)) this.player.x = nextX;
    else if (Math.abs(v.x) > 0.7) this.maybeBump();
    const nextY = this.player.y + v.y * speed * dt;
    if (!this.collides(this.player.x, nextY)) this.player.y = nextY;
    else if (Math.abs(v.y) > 0.7) this.maybeBump();

    this.player.stepTimer -= dt;
    if (this.player.stepTimer <= 0) {
      this.player.stepTimer = 0.34;
      this.sound.step();
      this.particles.spawn(this.player.x, this.player.y + 0.32, {
        count: 2, color: 'rgba(200,220,200,0.8)', speed: 0.35, life: 0.5, size: 0.035,
      });
    }
  }

  maybeBump() {
    if (this.time - (this.lastBumpAt ?? -1) > 0.45) {
      this.lastBumpAt = this.time;
      this.sound.bump();
    }
  }

  markExplored() {
    const px = Math.floor(this.player.x);
    const py = Math.floor(this.player.y);
    this.distFromPlayer = bfsDistances(this.maze, px, py);
    for (let y = 0; y < this.maze.rows; y++) {
      for (let x = 0; x < this.maze.cols; x++) {
        if (this.distFromPlayer[y][x] >= 0 && this.distFromPlayer[y][x] <= 3) {
          this.explored.add(y * this.maze.cols + x);
        }
      }
    }
  }

  updateSentinels(dt) {
    const playerCell = { x: Math.floor(this.player.x), y: Math.floor(this.player.y) };
    for (const s of this.sentinels) {
      s.warnCooldown -= dt;
      if (s.stun > 0) {
        s.stun -= dt;
        s.mode = 'stun';
        continue;
      }
      const cell = { x: Math.floor(s.x), y: Math.floor(s.y) };
      const corridorDist = this.distFromPlayer?.[cell.y]?.[cell.x] ?? 99;
      const straightDist = Math.hypot(s.x - this.player.x, s.y - this.player.y);

      // Your lantern gives you away: inside six corridors, it hunts.
      if (s.mode !== 'chase' && (corridorDist <= 6 || straightDist < 2.1)) {
        s.mode = 'chase';
        s.repath = 0;
        if (s.warnCooldown <= 0) {
          s.warnCooldown = 4;
          this.sound.sentinelNear();
          this.toast('A sentinel has your light! ☾', 1.8);
        }
      } else if (s.mode === 'chase' && corridorDist > 10 && straightDist > 5) {
        s.mode = 'patrol';
        s.path = [];
      }

      s.repath -= dt;
      if (s.repath <= 0) {
        s.repath = s.mode === 'chase' ? 0.35 : 1.2;
        if (s.mode === 'chase') {
          s.path = findPath(this.maze, cell.x, cell.y, playerCell.x, playerCell.y);
        } else if (s.path.length === 0) {
          const wander = cellsInBand(this.maze, cell.x, cell.y, 4, 11);
          if (wander.length) {
            const target = wander[Math.floor(Math.random() * wander.length)];
            s.path = findPath(this.maze, cell.x, cell.y, target.x, target.y);
          }
        }
      }

      // Follow the path cell-centre to cell-centre; in chase, home in
      // directly once in the same corridor stretch.
      let tx = null;
      let ty = null;
      if (s.mode === 'chase' && straightDist < 1.6) {
        tx = this.player.x;
        ty = this.player.y;
      } else if (s.path.length > 0) {
        tx = s.path[0].x + 0.5;
        ty = s.path[0].y + 0.5;
        if (Math.hypot(tx - s.x, ty - s.y) < 0.09) {
          s.path.shift();
          tx = null;
        }
      }
      if (tx !== null) {
        const dx = tx - s.x;
        const dy = ty - s.y;
        const len = Math.hypot(dx, dy) || 1;
        const speed = (s.mode === 'chase' ? 2.62 : 1.66) + this.depthIndex * 0.14;
        s.x += (dx / len) * speed * dt;
        s.y += (dy / len) * speed * dt;
        if (Math.abs(dx) > 0.05) s.faceX = Math.sign(dx);
        s.faceY = dy / len;
      }

      if (straightDist < 0.56 && this.player.invuln <= 0) {
        const away = Math.atan2(this.player.y - s.y, this.player.x - s.x);
        this.hurt('The sentinel dims your lantern! ♥');
        // Knock the player back and stun the wraith, so one touch is fair.
        const kx = this.player.x + Math.cos(away) * 0.85;
        const ky = this.player.y + Math.sin(away) * 0.85;
        if (!this.collides(kx, ky)) {
          this.player.x = kx;
          this.player.y = ky;
        }
        s.stun = 2.2;
        s.path = [];
      }
    }
  }

  hurt(message) {
    if (this.player.invuln > 0 || this.screen !== 'playing') return;
    this.hearts -= 1;
    this.player.invuln = 1.7;
    this.hurtFlash = 1;
    this.sound.hurt();
    this.particles.burst(this.player.x, this.player.y, '#ff7d6b');
    this.syncHud();
    if (this.hearts <= 0) {
      this.sound.gameOver();
      this.sound.stopAmbient();
      this.showGameOver();
    } else {
      this.toast(message, 2.2);
    }
  }

  checkPickupsAndDoor() {
    for (const item of this.items) {
      if (item.taken) continue;
      const dist = Math.hypot(item.x + 0.5 - this.player.x, item.y + 0.5 - this.player.y);
      if (dist > 0.58) continue;
      item.taken = true;
      if (item.kind === 'gem') {
        this.gemsGotThisDepth += 1;
        this.gemsRun += 1;
        this.score += SCORE.gem;
        this.sound.gem();
        this.particles.burst(item.x + 0.5, item.y + 0.5, '#3fd8bd');
        this.toast(`Sunken gem ◆ ${this.gemsGotThisDepth}/${this.gemsThisDepth}  (+100)`, 1.6);
      } else if (item.kind === 'key') {
        this.keyHeld = true;
        this.score += SCORE.key;
        this.sound.key();
        this.particles.ring(item.x + 0.5, item.y + 0.5, '#ffd968');
        this.toast('The brass key! Now find the drowned door ✦  (+250)', 3);
      } else if (item.kind === 'heart') {
        if (this.hearts < this.maxHearts) this.hearts += 1;
        else this.score += SCORE.heart;
        this.sound.heart();
        this.particles.burst(item.x + 0.5, item.y + 0.5, '#ff7d6b');
        this.toast('A mended heart ♥', 1.8);
      } else if (item.kind === 'oil') {
        this.oilTimer = 24;
        this.score += SCORE.oil;
        this.sound.oil();
        this.particles.burst(item.x + 0.5, item.y + 0.5, '#ffb84d');
        this.toast('Lantern oil — your light widens ✦', 2.2);
      } else if (item.kind === 'scroll') {
        this.revealAll = true;
        this.score += SCORE.scroll;
        this.sound.scroll();
        this.particles.ring(item.x + 0.5, item.y + 0.5, '#e9d9ae');
        this.toast('A map scroll — the whole depth is inked ▤', 2.6);
      }
      this.syncHud();
    }

    for (const trap of this.traps) {
      trap.cooldown -= 1 / 60;
      const dist = Math.hypot(trap.x + 0.5 - this.player.x, trap.y + 0.5 - this.player.y);
      if (dist < 0.4 && trap.cooldown <= 0 && this.player.invuln <= 0) {
        trap.cooldown = 2.5;
        this.slowTimer = 1.1;
        this.sound.trap();
        this.hurt('Spike trap! Watch the floor plates ▲');
      }
    }

    const doorDist = Math.hypot(this.door.x + 0.5 - this.player.x, this.door.y + 0.5 - this.player.y);
    if (doorDist < 0.66 && !this.door.open) {
      if (this.keyHeld) {
        this.door.open = true;
        this.depthsCleared += 1;
        const parBonus = Math.max(0, Math.round(this.cfg.par - this.depthTime)) * SCORE.parSecond;
        const bonus = SCORE.depthClear + parBonus;
        this.score += bonus;
        this.sound.doorOpen();
        this.sound.clear();
        this.particles.ring(this.door.x + 0.5, this.door.y + 0.5, '#ffe9ad');
        this.particles.burst(this.door.x + 0.5, this.door.y + 0.5, '#ffd968');
        this.syncHud();
        this.showDepthClear(bonus);
      } else if (this.time - this.lockedToastAt > 2.4) {
        this.lockedToastAt = this.time;
        this.sound.locked();
        this.toast('Chained shut — it wants the brass key ✦', 2.2);
      }
    }
  }

  update(dt) {
    if (this.frozen) return;
    this.time += dt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.8);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.dom.toast.classList.add('hidden');
    }
    this.particles.update(dt);

    if (this.screen !== 'playing') {
      // Title backdrop: slow drift across the first depth.
      if (this.screen === 'title') {
        const t = this.time * 0.05;
        this.camera.x = this.maze.cols / 2 + Math.sin(t) * 2.4;
        this.camera.y = this.maze.rows / 2 + Math.cos(t * 0.8) * 1.4;
        this.player.x = this.camera.x;
        this.player.y = this.camera.y;
      }
      return;
    }

    this.elapsed += dt;
    this.depthTime += dt;
    this.player.invuln = Math.max(0, this.player.invuln - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    this.oilTimer = Math.max(0, this.oilTimer - dt);
    const targetRadius = this.cfg.lantern + (this.oilTimer > 0 ? 1.7 : 0);
    this.lanternRadius += (targetRadius - this.lanternRadius) * Math.min(1, dt * 2.4);

    this.movePlayer(dt);

    this.distTimer -= dt;
    if (this.distTimer <= 0) {
      this.distTimer = 0.22;
      this.markExplored();
    }

    this.updateSentinels(dt);
    if (this.screen === 'playing') this.checkPickupsAndDoor();

    // Lantern dust drifting in the light.
    if (Math.random() < dt * 7) {
      this.particles.spawn(
        this.player.x + (Math.random() - 0.5) * 5,
        this.player.y + (Math.random() - 0.5) * 4,
        { count: 1, color: 'rgba(255,220,160,0.85)', speed: 0.16, life: 2.2, size: 0.03 },
      );
    }

    // Camera eases after the player.
    const ease = Math.min(1, dt * 5.2);
    this.camera.x += (this.player.x - this.camera.x) * ease;
    this.camera.y += (this.player.y - this.camera.y) * ease;

    this.dom.hudTime.textContent = formatTime(this.elapsed);
  }

  render(viewW, viewH) {
    renderScene(this.ctx, this, viewW, viewH);
    if (this.screen !== 'title') {
      const size = this.dom.minimap.width;
      drawMinimap(this.mapCtx, this, size);
    }
  }
}
