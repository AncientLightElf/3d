export type Action = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'sprint' | 'walk' | 'attack' | 'dodge' | 'use';

const KEYS: Record<string, Action> = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', ControlLeft: 'walk', KeyE: 'use',
};

/** Keyboard, mouse (pointer lock with drag fallback) and touch. Movement is exposed as an analogue axis so more devices can be added. */
export class Input {
  readonly held = new Set<Action>();
  lookX = 0; lookY = 0; zoom = 0;
  sensitivity = Number(localStorage.getItem('jade.sensitivity') ?? 1);
  enabled = false;
  private pressed = new Set<Action>();
  private touch = { x: 0, y: 0 };
  private dragging = false;
  private abort = new AbortController();

  constructor(private el: HTMLElement, private onKey: (code: string) => void) {
    const o = { signal: this.abort.signal };
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const a = KEYS[e.code];
      if (a && this.enabled) { this.held.add(a); this.pressed.add(a); e.preventDefault(); }
      else this.onKey(e.code);
    }, o);
    addEventListener('keyup', (e) => { const a = KEYS[e.code]; if (a) this.held.delete(a); }, o);
    addEventListener('blur', () => this.held.clear(), o);
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      const a: Action = e.button === 2 ? 'dodge' : 'attack'; if (e.button !== 1) this.press(a);
      this.dragging = true; if (document.pointerLockElement !== el) void Promise.resolve(el.requestPointerLock()).catch(() => undefined);
    }, o);
    addEventListener('mouseup', (e) => { this.dragging = false; this.held.delete(e.button === 2 ? 'dodge' : 'attack'); }, o);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    addEventListener('mousemove', (e) => {
      if (this.enabled && (this.locked || this.dragging)) { this.lookX += e.movementX; this.lookY += e.movementY; }
    }, o);
    el.addEventListener('wheel', (e) => { if (this.enabled) this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { ...o, passive: false });
    if (matchMedia('(pointer: coarse)').matches) this.bindTouch(o);
  }

  press(a: Action) { if (this.enabled) { this.held.add(a); this.pressed.add(a); } }
  lift(a: Action) { this.held.delete(a); }

  get locked() { return document.pointerLockElement === this.el; }

  axis(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    const h = this.held;
    let x = this.touch.x + (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0), y = this.touch.y + (h.has('forward') ? 1 : 0) - (h.has('back') ? 1 : 0);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  consume(a: Action): boolean { const p = this.pressed.has(a); this.pressed.delete(a); return p && this.enabled; }
  endFrame() { this.lookX = this.lookY = this.zoom = 0; }
  release() { this.held.clear(); this.pressed.clear(); if (this.locked) document.exitPointerLock(); }
  dispose() { this.abort.abort(); }

  private bindTouch(o: { signal: AbortSignal }) {
    const stick = { id: -1, x: 0, y: 0 }, look = { id: -1, x: 0, y: 0 };
    this.el.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const s = t.clientX < innerWidth * 0.45 ? stick : look;
        if (s.id < 0) { s.id = t.identifier; s.x = t.clientX; s.y = t.clientY; }
      }
      e.preventDefault();
    }, { ...o, passive: false });
    this.el.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stick.id) {
          this.touch.x = Math.max(-1, Math.min(1, (t.clientX - stick.x) / 55)); this.touch.y = Math.max(-1, Math.min(1, (stick.y - t.clientY) / 55));
          if (this.touch.y > 0.95) this.held.add('sprint'); else this.held.delete('sprint');
        } else if (t.identifier === look.id) { this.lookX += (t.clientX - look.x) * 2; this.lookY += (t.clientY - look.y) * 2; look.x = t.clientX; look.y = t.clientY; }
      }
      e.preventDefault();
    }, { ...o, passive: false });
    const end = (e: TouchEvent) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stick.id) { stick.id = -1; this.touch.x = this.touch.y = 0; this.held.delete('sprint'); }
        if (t.identifier === look.id) look.id = -1;
      }
    };
    this.el.addEventListener('touchend', end, o); this.el.addEventListener('touchcancel', end, o);
  }
}
