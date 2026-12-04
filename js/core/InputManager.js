/**
 * 双端输入管理器：
 * - PC: WASD / 方向键移动，Space 释放羽翼解放，Escape 暂停
 * - 移动端/触屏: Canvas 任意区域按下自动生成虚拟摇杆
 */
export class InputManager {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();

    // 虚拟摇杆状态（用于 Canvas 绘制与方向读取）
    this.joystick = {
      active: false,
      pointerId: null,
      originX: 0,
      originY: 0,
      currX: 0,
      currY: 0,
      maxRadius: 56,
      vx: 0,
      vy: 0,
    };

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        if (document.activeElement === document.body) {
          e.preventDefault();
        }
      }
      this.keys.add(code);

      if (code === 'Space' && !e.repeat) {
        this.callbacks.onUltimate?.();
      } else if (code === 'Escape' && !e.repeat) {
        this.callbacks.onPause?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this._resetJoystick();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (this.joystick.active) return;
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId;
      this.joystick.originX = e.clientX;
      this.joystick.originY = e.clientY;
      this.joystick.currX = e.clientX;
      this.joystick.currY = e.clientY;
      this.joystick.vx = 0;
      this.joystick.vy = 0;
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.joystick.active || e.pointerId !== this.joystick.pointerId) return;
      const dx = e.clientX - this.joystick.originX;
      const dy = e.clientY - this.joystick.originY;
      const dist = Math.hypot(dx, dy);
      const maxR = this.joystick.maxRadius;

      if (dist > maxR) {
        this.joystick.currX = this.joystick.originX + (dx / dist) * maxR;
        this.joystick.currY = this.joystick.originY + (dy / dist) * maxR;
      } else {
        this.joystick.currX = e.clientX;
        this.joystick.currY = e.clientY;
      }

      if (dist > 6) {
        const strength = Math.min(1, dist / maxR);
        this.joystick.vx = (dx / dist) * strength;
        this.joystick.vy = (dy / dist) * strength;
      } else {
        this.joystick.vx = 0;
        this.joystick.vy = 0;
      }
    });

    const endPointer = (e) => {
      if (this.joystick.active && e.pointerId === this.joystick.pointerId) {
        this._resetJoystick();
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }

  _resetJoystick() {
    this.joystick.active = false;
    this.joystick.pointerId = null;
    this.joystick.vx = 0;
    this.joystick.vy = 0;
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;

    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    }

    if (this.joystick.active) {
      return { x: this.joystick.vx, y: this.joystick.vy };
    }

    return { x: 0, y: 0 };
  }
}
