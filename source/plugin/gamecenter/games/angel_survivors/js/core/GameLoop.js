export class GameLoop {
  constructor(onUpdate, onRender) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;
    this.running = false;
    this.paused = false;
    this.rafId = 0;
    this.lastTime = 0;
    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  setPaused(paused) {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  _tick(now) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._tick);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    // 防止切后台返回后瞬间巨额 delta 导致穿模
    const dt = Math.min(rawDt, 0.05);

    if (!this.paused) {
      this.onUpdate(dt);
    }
    this.onRender(dt);
  }
}
