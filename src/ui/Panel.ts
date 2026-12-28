import type { WorldData } from '../world/WorldData';
import { PLACES } from '../world/places';
import { icon } from './icons';
import { MAP } from './Minimap';

export type TabId = 'tas' | 'rakit' | 'bangun' | 'peta' | 'makhluk' | 'sekte' | 'pasangan';
export interface Card { icon: string; color: string; title: string; sub?: string; text?: string; count?: string; tier?: number; actions?: { label: string; run(): void; off?: boolean }[]; meter?: number }
export interface Section { title?: string; note?: string; cards: Card[] }
export interface Choice { label: string; run(): void; off?: boolean }
const TABS: [TabId, string, string][] = [['tas', 'Tas', 'bag'], ['rakit', 'Rakit', 'craft'], ['bangun', 'Bangun', 'house'], ['peta', 'Peta', 'map'], ['makhluk', 'Makhluk', 'paw'], ['sekte', 'Sekte', 'sect'], ['pasangan', 'Keluarga', 'heart']];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** Bag, crafting, map and the other screens, plus conversations. The world keeps running behind it. */
export class Panel {
  open = false;
  tab: TabId = 'tas';
  private root = document.getElementById('panel')!;
  private body = el('div', 'panel-body');
  private tabs = new Map<TabId, HTMLElement>();
  private talk = document.getElementById('talk')!;

  constructor(private content: (t: TabId) => Section[], private changed: (open: boolean) => void, private atlas: () => { map: HTMLCanvasElement; data: WorldData; at: { x: number; z: number; yaw: number }; marker: { x: number; z: number } | null; found: ReadonlySet<string>; travel(k: string): void } | null) {
    const bar = el('nav', 'panel-tabs'); for (const [id, label, i] of TABS) { const b = el('button'); b.type = 'button'; b.innerHTML = icon(i); b.append(el('span', '', label)); b.onclick = () => this.show(id); bar.append(b); this.tabs.set(id, b); }
    const x = el('button', 'panel-close', 'Tutup'); x.type = 'button'; x.onclick = () => this.close(); bar.append(x); this.root.append(bar, this.body);
  }

  show(t: TabId) { this.hush(); this.tab = t; if (!this.open) { this.open = true; this.root.classList.add('show'); this.changed(true); } for (const [k, b] of this.tabs) b.setAttribute('aria-pressed', String(k === t)); this.refresh(true); }
  close() { if (!this.open) return; this.open = false; this.root.classList.remove('show'); this.hush(); this.changed(false); }
  toggle(t: TabId) { if (this.open && this.tab === t) this.close(); else this.show(t); }

  refresh(top = false) {
    if (!this.open || this.talk.classList.contains('show')) return; const y = top ? 0 : this.body.scrollTop; this.body.replaceChildren(); if (this.tab === 'peta') this.atlasView();
    for (const s of this.content(this.tab)) { if (s.title) this.body.append(el('h3', '', s.title)); if (s.note) this.body.append(el('p', 'note', s.note)); const g = el('div', 'cards'); for (const c of s.cards) g.append(this.card(c)); if (s.cards.length) this.body.append(g); } this.body.scrollTop = y;
  }

  private card(c: Card) {
    const b = el('article', `card tier${c.tier ?? 0}`), i = el('i', 'pic'); i.innerHTML = icon(c.icon); i.style.color = c.color; const t = el('div', 'info'), h = el('h4', '', c.title); if (c.count) h.append(el('b', '', c.count)); t.append(h); if (c.sub) t.append(el('p', 'sub', c.sub)); if (c.text) t.append(el('p', '', c.text));
    if (c.meter !== undefined) { const g = el('div', 'meter'), f = el('i'); f.style.transform = `scaleX(${c.meter})`; g.append(f); t.append(g); }
    if (c.actions?.length) { const r = el('div', 'acts'); for (const a of c.actions) { const k = el('button', '', a.label); k.type = 'button'; k.disabled = !!a.off; k.onclick = () => { a.run(); this.refresh(); }; r.append(k); } t.append(r); } b.append(i, t); return b;
  }

  /** World map with travel to discovered places. */
  private atlasView() {
    const a = this.atlas(); if (!a) return; const box = el('div', 'atlas'), c = el('canvas'); c.width = c.height = MAP; box.append(c); this.body.append(box); const g = c.getContext('2d')!, S = a.data.meta.size, px = (v: number) => (v / S + 0.5) * 100; g.drawImage(a.map, 0, 0);
    for (const [k, [x, , z]] of Object.entries(a.data.meta.landmarks)) { const name = PLACES[k]; if (!name) continue; const known = a.found.has(k), b = el('button', known ? 'pin' : 'pin off', ''); b.type = 'button'; b.style.left = `${px(x)}%`; b.style.top = `${px(z)}%`; b.title = known ? name : 'Belum ditemukan'; b.append(el('span', '', known ? name : '?')); b.disabled = !known; b.onclick = () => this.ask(name, 'Terbang ke sana dengan pedang?', [{ label: 'Berangkat', run: () => { this.close(); a.travel(k); } }, { label: 'Batal', run: () => undefined }]); box.append(b); }
    const you = el('i', 'you'); you.style.left = `${px(a.at.x)}%`; you.style.top = `${px(a.at.z)}%`; you.style.transform = `translate(-50%,-50%) rotate(${Math.PI - a.at.yaw}rad)`; box.append(you); if (a.marker) { const m = el('i', 'goal'); m.style.left = `${px(a.marker.x)}%`; m.style.top = `${px(a.marker.z)}%`; box.append(m); }
    requestAnimationFrame(() => { const w = this.body, r = box.offsetWidth; w.scrollTo((px(a.at.x) / 100) * r - w.clientWidth / 2, (px(a.at.z) / 100) * r - w.clientHeight / 2); });
  }

  /** Conversation with a few answers. */
  ask(who: string, text: string, choices: Choice[]) {
    const t = this.talk; t.replaceChildren(el('b', '', who), el('p', '', text)); const r = el('div', 'acts'); for (const c of choices) { const b = el('button', '', c.label); b.type = 'button'; b.disabled = !!c.off; b.onclick = () => { this.hush(); c.run(); if (!this.talk.classList.contains('show')) { if (!this.open) this.changed(false); else this.refresh(); } }; r.append(b); } t.append(r); if (!this.busy) this.changed(true); t.classList.add('show'); r.querySelector('button')?.focus({ preventScroll: true });
  }
  get busy() { return this.open || this.talk.classList.contains('show'); }
  hush() { this.talk.classList.remove('show'); }
  /** Escape: leaves the conversation first, then the panel. */
  back() { if (this.talk.classList.contains('show')) { this.hush(); if (!this.open) this.changed(false); } else this.close(); }
}
