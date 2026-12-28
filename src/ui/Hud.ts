import type { AudioSettings, VoiceLanguage } from '../audio/Audio';
import { QUALITY, type QualityName } from '../core/Quality';
import { CHARACTERS, type CharacterId } from '../player/CharacterModel';
import type { WorldData } from '../world/WorldData';
import { Minimap } from './Minimap';

export interface HudEvents {
  start(): void; resume(): void; character(id: CharacterId): void; quality(q: QualityName): void; time(h: number): void; flow(on: boolean): void; sensitivity(v: number): void;
  music(v: number): void; sfx(v: number): void; voice(v: number): void; language(l: VoiceLanguage): void;
}
const PLACES: Record<string, string> = {
  pavilion: 'Cloudwatch Pavilion', tigerRidge: 'White Tiger Ridge', eastHall: 'Azure Terrace', eastTower: 'River Pagoda', eastCourt: 'Quiet Court', upperHall: 'Upper Hall', westPagoda: 'Sunrise Pagoda', westHall: 'West Cloister', westGate: 'Mist Gate', midPavilion: 'Riverbend Pavilion', northHall: 'Pine Hall', northTower: 'Eagle Tower', farPavilion: 'Falls Overlook', celestial: 'Celestial Peak', celestialGate: 'Celestial Gate', herbTerrace: 'Herb Terrace', wolfDen: 'Wolf Hollow', spiritSpring: 'Spirit Spring', islet: 'Jade Islet', mine: 'Spirit Stone Mine', demonCamp: 'Demon Camp',
};
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  private map: Minimap | null = null;
  private place = '';
  private acc = 1;
  private toastTimer = 0;

  constructor(ev: HudEvents, state: { character: CharacterId; quality: QualityName; sensitivity: number; audio: AudioSettings }) {
    for (const host of document.querySelectorAll<HTMLElement>('[data-characters]')) for (const c of CHARACTERS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'choice'; b.dataset.character = c.id; b.textContent = c.label; b.onclick = () => ev.character(c.id); host.append(b);
    }
    this.character(state.character);
    // three turns of the compass so the strip never runs out; 720 px per turn
    const strip = $('strip'); for (let i = 0; i < 72; i++) { const e = document.createElement('span'), n = i % 24; e.style.left = `${i * 30}px`; if (n % 6 === 0) e.textContent = 'NESW'[n / 6]; else e.className = 'minor'; strip.append(e); }
    const q = $<HTMLSelectElement>('quality'); for (const k of Object.keys(QUALITY)) q.add(new Option(k[0].toUpperCase() + k.slice(1), k)); q.value = state.quality; q.onchange = () => ev.quality(q.value as QualityName);
    const s = $<HTMLInputElement>('sensitivity'); s.value = String(state.sensitivity); s.oninput = () => ev.sensitivity(Number(s.value));
    const t = $<HTMLInputElement>('time'); t.oninput = () => ev.time(Number(t.value)); $<HTMLInputElement>('flow').onchange = (e) => ev.flow((e.target as HTMLInputElement).checked);
    for (const k of ['music', 'sfx', 'voice'] as const) { const r = $<HTMLInputElement>(k); r.value = String(state.audio[k]); r.oninput = () => ev[k](Number(r.value)); }
    const langs = document.querySelectorAll<HTMLElement>('[data-language]'), mark = (l: string) => { for (const b of langs) b.setAttribute('aria-pressed', String(b.dataset.language === l)); }; mark(state.audio.language); for (const b of langs) b.onclick = () => { mark(b.dataset.language!); ev.language(b.dataset.language as VoiceLanguage); };
    $('start').onclick = () => ev.start(); $('resume').onclick = () => ev.resume();
  }

  attach(data: WorldData) { this.map = new Minimap($<HTMLCanvasElement>('map'), data); }
  progress(r: number, label?: string) { $('bar').style.transform = `scaleX(${r})`; if (label) $('status').textContent = label; }
  mode(m: 'loading' | 'title' | 'play' | 'pause') { document.body.dataset.mode = m; if (m === 'title') $('start').focus(); }
  character(id: CharacterId) { for (const b of document.querySelectorAll<HTMLElement>('[data-character]')) b.setAttribute('aria-pressed', String(b.dataset.character === id)); }
  busy(on: boolean) { document.body.classList.toggle('busy', on); }
  toggle() { document.body.classList.toggle('clean'); }
  setTime(h: number) { $<HTMLInputElement>('time').value = String(h); }
  toast(text: string) { const e = $('toast'); e.textContent = text; e.classList.add('show'); clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => e.classList.remove('show'), 3200); }
  error(message: string) { document.body.dataset.mode = 'error'; $('error').textContent = message; }

  update(dt: number, data: WorldData, p: { x: number; y: number; z: number }, yaw: number, camYaw: number, hour: number, marker: { x: number; z: number } | null = null) {
    this.acc += dt; if (this.acc < 0.05) return; this.acc = 0;
    this.map?.draw(p.x, p.z, yaw, camYaw, marker);
    $('coords').textContent = `${Math.round(p.x)}, ${Math.round(p.z)}, ${Math.round(p.y)}`;
    $('clock').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
    $('strip').style.transform = `translateX(${((((camYaw / (Math.PI * 2)) % 1) + 1) % 1) * 720 + 360}px)`;
    let near = ''; for (const [k, [x, , z, r]] of Object.entries(data.meta.landmarks)) if (PLACES[k] && Math.hypot(x - p.x, z - p.z) < Math.max(r * 1.4, 26)) near = PLACES[k];
    if (near !== this.place) { this.place = near; $('place').textContent = near || 'Jade Spirit Valley'; if (near) this.toast(near); }
  }
}
