// input.js — keyboard, on-screen pad, swipe and click-to-start.
//
// Movement is a held-direction vector the game polls each frame; taps
// (pause, restart, mute, confirm) go through a small callback table so the
// game state machine decides what they mean on each screen.

const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
};

export class Input {
  constructor(padElement) {
    this.held = new Set();
    this.onTap = () => {};
    this.swipeVector = null;

    window.addEventListener('keydown', (event) => {
      const dir = KEY_DIRS[event.code];
      if (dir) {
        this.held.add(dir);
        event.preventDefault();
        return;
      }
      if (event.repeat) return;
      if (event.code === 'KeyP' || event.code === 'Escape') this.onTap('pause');
      else if (event.code === 'KeyR') this.onTap('restart');
      else if (event.code === 'KeyM') this.onTap('mute');
      else if (event.code === 'Enter' || event.code === 'Space') this.onTap('confirm');
    });
    window.addEventListener('keyup', (event) => {
      const dir = KEY_DIRS[event.code];
      if (dir) this.held.delete(dir);
    });
    window.addEventListener('blur', () => this.held.clear());

    // On-screen pad: pointer down holds a direction until release.
    if (padElement) {
      for (const button of padElement.querySelectorAll('button[data-dir]')) {
        const dir = button.dataset.dir;
        const press = (event) => { event.preventDefault(); this.held.add(dir); this.onTap('any'); };
        const release = () => this.held.delete(dir);
        button.addEventListener('pointerdown', press);
        button.addEventListener('pointerup', release);
        button.addEventListener('pointerleave', release);
        button.addEventListener('pointercancel', release);
      }
    }

    // Swipe anywhere on the stage steers while the finger is down.
    let touchStart = null;
    window.addEventListener('touchstart', (event) => {
      const t = event.changedTouches[0];
      touchStart = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    window.addEventListener('touchmove', (event) => {
      if (!touchStart) return;
      const t = event.changedTouches[0];
      const dx = t.clientX - touchStart.x;
      const dy = t.clientY - touchStart.y;
      const len = Math.hypot(dx, dy);
      this.swipeVector = len > 18 ? { x: dx / len, y: dy / len } : null;
    }, { passive: true });
    const endTouch = () => { touchStart = null; this.swipeVector = null; };
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);
  }

  /** Current movement vector, normalised; {0,0} when idle. */
  vector() {
    let x = 0;
    let y = 0;
    if (this.held.has('left')) x -= 1;
    if (this.held.has('right')) x += 1;
    if (this.held.has('up')) y -= 1;
    if (this.held.has('down')) y += 1;
    if (x === 0 && y === 0 && this.swipeVector) return this.swipeVector;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }
}
