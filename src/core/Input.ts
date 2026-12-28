import { stage, toStage } from '../ui/stage';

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
  private letGo: () => void = () => undefined;
  private abort = new AbortController();

  constructor(private el: HTMLElement, private onKey: (code: string) => void) {
    const o = { signal: this.abort.signal };
    addEventListener('keydown', (e) => {
      if (e.repeat) return; if (e.code === 'Tab') e.preventDefault();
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
    if (stage.touch) this.bindTouch(o);
  }

  look(dx: number, dy: number) { if (this.enabled) { this.lookX += dx; this.lookY += dy; } }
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
  release() { this.letGo(); this.held.clear(); this.pressed.clear(); if (this.locked) document.exitPointerLock(); }
  dispose() { this.abort.abort(); }

  /** Left half steers with a stick that follows the thumb, the rest turns the camera. */
  private bindTouch(o: { signal: AbortSignal }) {
    const stick = { id: -1, x: 0, y: 0 }, look = { id: -1, x: 0, y: 0 }, R = 54, pad = document.getElementById('stick')!, knob = pad.firstElementChild as HTMLElement;
    const draw = (x: number, y: number) => { knob.style.transform = `translate(${x * R}px, ${y * R}px)`; };
    this.el.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const p = toStage(t.clientX, t.clientY), s = p.x < stage.w * 0.42 ? stick : look; if (s.id >= 0) continue; s.id = t.identifier; s.x = p.x; s.y = p.y;
        if (s === stick) { pad.style.left = `${p.x}px`; pad.style.top = `${p.y}px`; pad.classList.add('on'); }
      }
      e.preventDefault();
    }, { ...o, passive: false });
    this.el.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        const p = toStage(t.clientX, t.clientY);
        if (t.identifier === stick.id) {
          let x = (p.x - stick.x) / R, y = (p.y - stick.y) / R; const l = Math.hypot(x, y); if (l > 1.35) this.held.add('sprint'); else if (l < 1.1) this.held.delete('sprint'); if (l > 1) { x /= l; y /= l; }
          const dead = l < 0.14 ? 0 : 1; this.touch.x = x * dead; this.touch.y = -y * dead; draw(x, y); pad.classList.toggle('sprint', this.held.has('sprint'));
        } else if (t.identifier === look.id) { this.lookX += (p.x - look.x) * 2; this.lookY += (p.y - look.y) * 2; look.x = p.x; look.y = p.y; }
      }
      e.preventDefault();
    }, { ...o, passive: false });
    const drop = () => { stick.id = -1; this.touch.x = this.touch.y = 0; this.held.delete('sprint'); draw(0, 0); pad.classList.remove('on', 'sprint'); pad.style.left = pad.style.top = ''; };
    const end = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === stick.id) drop(); if (t.identifier === look.id) look.id = -1; } };
    this.el.addEventListener('touchend', end, o); this.el.addEventListener('touchcancel', end, o); this.letGo = () => { drop(); look.id = -1; };
  }
}
