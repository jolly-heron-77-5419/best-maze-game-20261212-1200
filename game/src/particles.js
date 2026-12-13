// particles.js — lantern dust, pickup sparkles, hurt bursts, door motes.
//
// One small pooled system in world coordinates (maze cells). Particles are
// pure decoration: they never affect gameplay, and the screenshot staging
// seeds a fixed arrangement so stills look alive without drifting.

export class Particles {
  constructor() {
    this.list = [];
  }

  spawn(x, y, { count = 10, color = '#ffd968', speed = 1.6, life = 0.8, size = 0.05, gravity = 0, spread = Math.PI * 2, angle = -Math.PI / 2 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.list.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: 0,
        life: life * (0.6 + Math.random() * 0.7),
        size: size * (0.6 + Math.random() * 0.9),
        color,
        gravity,
      });
    }
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
  }

  /** Deterministic sparkle for screenshot staging (no Math.random). */
  spawnFixed(x, y, i, color = '#ffd968') {
    const a = i * 2.399963; // golden angle
    const r = 0.12 + (i % 7) * 0.09;
    this.list.push({
      x: x + Math.cos(a) * r,
      y: y + Math.sin(a) * r * 0.8,
      vx: Math.cos(a) * 0.25,
      vy: -0.35 - (i % 5) * 0.08,
      age: (i % 9) * 0.07,
      life: 1.4,
      size: 0.035 + (i % 4) * 0.014,
      color,
      gravity: 0,
    });
  }

  burst(x, y, color) {
    this.spawn(x, y, { count: 22, color, speed: 2.4, life: 0.75, size: 0.055 });
  }

  ring(x, y, color) {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      this.list.push({
        x, y,
        vx: Math.cos(a) * 2.1,
        vy: Math.sin(a) * 2.1,
        age: 0, life: 0.65, size: 0.05, color, gravity: 0,
      });
    }
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.list.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /** Draw in screen space; project(x, y) maps world cells to pixels. */
  draw(ctx, project, cellPx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      const fade = 1 - p.age / p.life;
      const [sx, sy] = project(p.x, p.y);
      ctx.globalAlpha = Math.max(0, fade) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1, p.size * cellPx), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  clear() {
    this.list.length = 0;
  }
}
