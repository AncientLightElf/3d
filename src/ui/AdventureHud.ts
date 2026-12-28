import { Vector3, type PerspectiveCamera } from 'three';
import type { Foe } from '../combat/Foe';
import type { Skill } from '../combat/arsenal';
import { SECTS, title, type Cultivation } from '../progress/Cultivation';
import type { Quest } from '../progress/Quests';
import { icon } from './icons';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const v = new Vector3(), c = new Vector3();
interface Tag { el: HTMLElement; at: Vector3; t: number; drift: number }
export const KEYS = ['KeyQ', 'KeyR', 'KeyF', 'KeyV', 'KeyC'] as const;

/** Combat, cultivation, quest and dialogue overlays. */
export class AdventureHud {
  private slots: { el: HTMLElement; ring: HTMLElement; text: HTMLElement }[] = [];
  private tags: Tag[] = [];
  private bars: { el: HTMLElement; fill: HTMLElement }[] = [];
  private free: HTMLElement[] = [];
  private speech = 0;
  private banner = 0;
  private shown = new Map<string, string>();

  constructor(press: (code: string) => void, private touch: { down(a: string): void; up(a: string): void }) {
    const host = $('skills'); KEYS.forEach((code, i) => {
      const b = document.createElement('button'), key = code.slice(3); b.type = 'button'; b.className = 'slot'; b.tabIndex = -1; b.innerHTML = `<span class="glyph"></span><i class="cool"></i><b class="left"></b><kbd>${key}</kbd>`; b.onpointerdown = (e) => { e.preventDefault(); press(code); }; host.append(b);
      this.slots.push({ el: b, ring: b.querySelector<HTMLElement>('.cool')!, text: b.querySelector<HTMLElement>('.left')! }); if (i > 2) b.querySelector('.glyph')!.innerHTML = icon(i === 3 ? 'fly' : 'lotusSeat'); if (i === 3) { b.title = 'Terbang di pedang'; b.classList.add('gap'); } if (i === 4) b.title = 'Meditasi';
    });
    for (const b of document.querySelectorAll<HTMLElement>('[data-touch]')) { const a = b.dataset.touch!; b.innerHTML = icon({ attack: 'attack', dodge: 'dodge', use: 'hand', jump: 'jump' }[a] ?? 'hand'); b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.touch.down(a); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => this.touch.up(a)); }
    $('prompt').onpointerdown = (e) => { e.preventDefault(); press($('prompt').dataset.code ?? 'KeyE'); };
    for (let i = 0; i < 10; i++) { const el = document.createElement('div'); el.className = 'foe'; el.hidden = true; el.innerHTML = '<i></i>'; $('float').append(el); this.bars.push({ el, fill: el.firstElementChild as HTMLElement }); }
  }

  private text(id: string, s: string) { if (this.shown.get(id) !== s) { this.shown.set(id, s); $(id).textContent = s; } }

  skills(list: readonly Skill[]) { list.forEach((s, i) => { const b = this.slots[i]; b.el.querySelector('.glyph')!.innerHTML = icon(s.icon); b.el.title = `${s.name}, ${s.qi} qi`; }); }

  number(at: Vector3, text: string, kind: string) { const el = this.free.pop() ?? document.createElement('span'); el.className = `num ${kind}`; el.textContent = text; $('float').append(el); this.tags.push({ el, at: at.clone(), t: 0, drift: (Math.random() - 0.5) * 60 }); }

  say(who: string, line: string, seconds: number, shout = false) { $('speech').classList.toggle('shout', shout); $('speaker').textContent = who; $('line').textContent = line; $('speech').classList.add('show'); this.speech = seconds; }
  announce(big: string, small: string) { $('announce-big').textContent = big; $('announce-small').textContent = small; $('announce').classList.add('show'); this.banner = 3.4; }
  prompt(code: string | null, label = '') { const e = $('prompt'); e.classList.toggle('show', !!code); if (code) { e.dataset.code = code; this.text('prompt-key', code.replace('Key', '')); this.text('prompt-text', label); } }
  mining(k: number) { $('dig').style.transform = `scaleX(${k})`; $('dig').parentElement!.classList.toggle('show', k > 0); }
  hurt() { const e = $('wound'); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  fallen(on: boolean) { document.body.classList.toggle('fallen', on); }

  quest(q: Quest | undefined, count: number, distance: number | null) {
    this.text('quest-title', q?.title ?? 'Lembah tenteram'); const n = q && q.need > 1 ? ` ${count}/${q.need}` : ''; this.text('quest-text', q ? `${q.text}${n}` : 'Lanjutkan kultivasimu dan jaga lembah dari iblis.'); this.text('quest-far', distance === null ? '' : `${Math.round(distance)} m`);
  }

  update(dt: number, s: Cultivation, cool: readonly number[], skills: readonly Skill[], flying: boolean, sitting: boolean, foes: readonly Foe[], boss: Foe | null, cam: PerspectiveCamera, aimed: boolean, combat: boolean) {
    const st = s.state; $('hp').style.transform = `scaleX(${s.hp / s.maxHp})`; $('qi').style.transform = `scaleX(${s.qi / s.maxQi})`; $('xp').style.transform = `scaleX(${st.xp / s.need})`;
    this.text('hp-text', `${Math.ceil(s.hp)} / ${s.maxHp}`); this.text('qi-text', `${Math.floor(s.qi)} / ${s.maxQi}`); this.text('realm', title(st.level)); this.text('stones', String(st.stones)); this.text('sect', SECTS[st.sect]); $('vitals').classList.toggle('low', s.hp < s.maxHp * 0.3);
    this.slots.forEach((b, i) => { const k = i < 3 ? cool[i] / skills[i].cooldown : 0; b.ring.style.setProperty('--k', String(Math.max(0, k))); const left = i < 3 && cool[i] > 0.05 ? (cool[i] < 1 ? cool[i].toFixed(1) : String(Math.ceil(cool[i]))) : ''; if (b.text.textContent !== left) b.text.textContent = left; b.el.classList.toggle('dry', i < 3 && s.qi < skills[i].qi); b.el.classList.toggle('on', (i === 3 && flying) || (i === 4 && sitting)); });
    this.speech -= dt; if (this.speech <= 0) $('speech').classList.remove('show'); this.banner -= dt; if (this.banner <= 0) $('announce').classList.remove('show'); $('cross').classList.toggle('show', combat || aimed); $('cross').classList.toggle('lock', aimed);
    const w = innerWidth, h = innerHeight, place = (el: HTMLElement, p: Vector3, dx = 0, dy = 0) => { v.copy(p).project(cam); const ok = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; if (ok) el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w + dx}px, ${(-v.y * 0.5 + 0.5) * h + dy}px) translate(-50%, -50%)`; return ok; };
    for (const t of this.tags) { t.t += dt; const k = t.t / 0.95; t.el.style.opacity = String(Math.min(1, (1 - k) * 2.5) * (place(t.el, t.at, t.drift * k, -70 * k + 40 * k * k) ? 1 : 0)); } for (const t of this.tags) if (t.t > 0.95) { t.el.remove(); this.free.push(t.el); } this.tags = this.tags.filter((t) => t.t <= 0.95);
    let n = 0; for (const f of foes) { if (n >= this.bars.length) break; if (!f.alive || f.type.boss || !f.root.visible || (f.hp >= f.type.hp && !f.fighting) || f.position.distanceTo(cam.position) > 45) continue; c.copy(f.position).setY(f.position.y + f.type.height + 0.35); const b = this.bars[n]; if (!place(b.el, c)) continue; b.el.hidden = false; b.fill.style.transform = `scaleX(${f.hp / f.type.hp})`; n++; } for (; n < this.bars.length; n++) this.bars[n].el.hidden = true;
    $('boss').classList.toggle('show', !!boss); if (boss) { this.text('boss-name', boss.type.label); $('boss-hp').style.transform = `scaleX(${Math.max(0, boss.hp / boss.type.hp)})`; }
  }
}
