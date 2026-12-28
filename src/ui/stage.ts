/** The full-window play area. On a phone held upright that refuses to rotate, it is turned a quarter so play is always in landscape. */
export const stage = { w: innerWidth, h: innerHeight, turned: false, touch: matchMedia('(pointer: coarse)').matches };
const listeners: (() => void)[] = [];

/** Client coordinates to stage coordinates. */
export const toStage = (x: number, y: number) => (stage.turned ? { x: y, y: innerWidth - x } : { x, y });
export const onStage = (fn: () => void) => { listeners.push(fn); };

function measure() {
  stage.turned = stage.touch && innerHeight > innerWidth; stage.w = stage.turned ? innerHeight : innerWidth; stage.h = stage.turned ? innerWidth : innerHeight;
  document.getElementById('stage')!.classList.toggle('turned', stage.turned); for (const f of listeners) f();
}

type Lock = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
export const isFull = () => !!document.fullscreenElement || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
export const canFull = () => !!(root.requestFullscreen ?? root.webkitRequestFullscreen);

/** Enters fullscreen and locks landscape; needs a user gesture and quietly does nothing where unsupported. */
export async function goFull(): Promise<void> {
  try { if (!isFull()) await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.()); } catch { /* the browser said no */ }
  try { await (screen.orientation as Lock | undefined)?.lock?.('landscape'); } catch { /* desktop or iOS */ }
}
export async function toggleFull(): Promise<void> { if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined); else await goFull(); }

export function setupStage() {
  addEventListener('resize', measure); addEventListener('orientationchange', () => setTimeout(measure, 120)); measure();
  // the very first tap anywhere fills the screen
  if (stage.touch) { document.body.classList.add('touching'); addEventListener('pointerup', () => { void goFull(); }, { once: true, capture: true }); }
}
