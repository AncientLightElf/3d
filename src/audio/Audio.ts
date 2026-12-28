import type { Vector3 } from 'three';
import { clamp, damp, rng } from '../core/math';

export type VoiceLanguage = 'id' | 'ja' | 'off';
export type Sfx = 'bow' | 'arrowHit' | 'slash' | 'heavySlash' | 'clang' | 'cast' | 'orb' | 'burst' | 'explosion' | 'ice' | 'thunder' | 'mine' | 'shatter' | 'pickup' | 'breakthrough' | 'dodge' | 'hurt' | 'growl' | 'roar' | 'slam' | 'dark' | 'gong' | 'ui' | 'mount' | 'chime' | 'denied' | 'step' | 'chop' | 'fell' | 'splash';
export interface AudioSettings { music: number; sfx: number; voice: number; language: VoiceLanguage }

const KEY = 'jade.audio', LANGS: readonly VoiceLanguage[] = ['id', 'ja', 'off'];
export function parseAudio(text: string | null): AudioSettings {
  let o: Partial<AudioSettings> = {}; try { o = (JSON.parse(text ?? '{}') as Partial<AudioSettings> | null) ?? {}; } catch { /* defaults */ }
  const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v) : d);
  return { music: n(o.music, 0.55), sfx: n(o.sfx, 0.8), voice: n(o.voice, 1), language: LANGS.includes(o.language as VoiceLanguage) ? o.language! : 'id' };
}

/** D minor pentatonic with an added second, in semitones from D. */
const SCALE = [0, 2, 3, 7, 9], ROOT = 146.83, BAR = 60 / 66 * 4;
const note = (step: number, octave = 0) => ROOT * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * (Math.floor(step / 5) + octave)) / 12);

/** Procedural effects and score plus streamed voice lines. Everything is created after the first user gesture. */
export class Audio {
  settings = parseAudio(localStorage.getItem(KEY));
  /** 0 calm .. 1 battle; the score follows it. */
  tension = 0;
  private ctx: AudioContext | null = null;
  private bus!: Record<'music' | 'sfx' | 'voice' | 'reverb' | 'duck', GainNode>;
  private noise!: AudioBuffer;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private water!: GainNode;
  private rand = rng(9);
  private bar = 0;
  private nextBar = 0;
  private level = 0;
  private melody = 7;
  private voices = new Map<string, Promise<AudioBuffer>>();
  private speaking: { node: AudioBufferSourceNode; rank: number; until: number } | null = null;
  private ear: Vector3 | null = null;
  private right: Vector3 | null = null;
  private recent = new Map<Sfx, number>();

  constructor(private url: (path: string) => string) {}

  /** Must be called from a click or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const C = window.AudioContext; if (!C) return;
    const c = this.ctx = new C({ latencyHint: 'interactive' }), limit = c.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.connect(c.destination);
    const g = (to: AudioNode, v = 1) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, duck = g(limit);
    const conv = c.createConvolver(), len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; } conv.buffer = ir; conv.connect(g(duck, 0.5));
    this.bus = { duck, reverb: g(conv), music: g(duck, 0), sfx: g(duck, 0), voice: g(limit, 0) }; g(this.bus.reverb, 0.55); this.bus.music.connect(g(this.bus.reverb, 0.5)); this.bus.sfx.connect(g(this.bus.reverb, 0.16)); this.bus.voice.connect(g(this.bus.reverb, 0.07));
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (freq: number, q: number, type: BiquadFilterType) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), v = g(this.bus.sfx, 0); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(v); s.start(); return { gain: v, filter: f }; };
    this.wind = loop(380, 0.8, 'bandpass'); this.water = loop(900, 0.4, 'lowpass').gain; this.nextBar = c.currentTime + 0.3; this.apply();
    document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else void c.resume(); });
  }

  set(patch: Partial<AudioSettings>) { this.settings = { ...this.settings, ...patch }; localStorage.setItem(KEY, JSON.stringify(this.settings)); this.apply(); }
  private apply() { if (!this.ctx) return; const t = this.ctx.currentTime, s = this.settings; this.bus.music.gain.setTargetAtTime(s.music * 0.5, t, 0.1); this.bus.sfx.gain.setTargetAtTime(s.sfx * 0.8, t, 0.1); this.bus.voice.gain.setTargetAtTime(s.voice * 1.15, t, 0.1); }

  listener(ear: Vector3, right: Vector3) { this.ear = ear; this.right = right; }

  /** `speed` is the player's speed, `river` 0..1 closeness to open water. */
  update(dt: number, speed: number, river: number) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime;
    this.wind.gain.gain.setTargetAtTime(0.035 + clamp((speed - 5) / 30) * 0.34, t, 0.3); this.wind.filter.frequency.setTargetAtTime(300 + speed * 26 + Math.sin(t * 0.4) * 90, t, 0.3); this.water.gain.setTargetAtTime(river * 0.11, t, 0.6);
    this.level = damp(this.level, this.tension, 0.7, dt); if (this.nextBar < t) this.nextBar = t + 0.05; if (this.nextBar < t + 0.35) { this.compose(this.nextBar); this.nextBar += BAR; this.bar++; }
  }

  // --- synthesis helpers -------------------------------------------------

  private env(peak: number, t: number, attack: number, decay: number, to: AudioNode) { const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); g.connect(to); return g; }

  private tone(to: AudioNode, t: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', attack = 0.004) {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 10), t + dur); o.connect(this.env(vol, t, attack, dur, to)); o.start(t); o.stop(t + attack + dur + 0.05);
  }

  private hiss(to: AudioNode, t: number, f0: number, f1: number, dur: number, vol: number, q = 1, attack = 0.004, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 30), t + attack + dur); s.connect(f).connect(this.env(vol, t, attack, dur, to)); s.start(t, Math.random()); s.stop(t + attack + dur + 0.05);
  }

  /** Karplus-Strong string rendered once per call: a zither pluck. */
  private pluck(to: AudioNode, t: number, freq: number, vol: number, bright = 0.5, dur = 2.4) {
    const c = this.ctx!, sr = c.sampleRate, n = Math.floor(sr * dur), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), p = Math.max(2, Math.round(sr / freq)); let prev = 0;
    for (let i = 0; i < p; i++) { const w = Math.random() * 2 - 1; prev = d[i] = w * bright + prev * (1 - bright); }
    const k = 0.9965 - Math.min(freq / 90000, 0.012); for (let i = p; i < n; i++) d[i] = (d[i - p] * 0.55 + d[Math.max(i - p - 1, 0)] * 0.45) * k;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.12); s.connect(g).connect(to); s.start(t);
  }

  private flute(t: number, freq: number, dur: number, vol: number) {
    const c = this.ctx!, o = c.createOscillator(), h = c.createOscillator(), v = c.createOscillator(), vg = c.createGain(), g = c.createGain(), hg = c.createGain(); o.type = 'sine'; h.type = 'triangle'; h.frequency.value = freq * 2; hg.gain.value = 0.16; v.frequency.value = 5.1; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(freq * 0.011, t + dur * 0.6);
    o.frequency.setValueAtTime(freq * 0.965, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.12); v.connect(vg).connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.16); g.gain.setTargetAtTime(0, t + dur * 0.78, dur * 0.10); o.connect(g); h.connect(hg).connect(g); g.connect(this.bus.music);
    for (const n of [o, h, v]) { n.start(t); n.stop(t + dur * 1.6); } this.hiss(this.bus.music, t, freq * 3, freq * 3, dur * 0.7, vol * 0.10, 3, 0.1);
  }

  private drum(t: number, vol: number, f = 78) { this.tone(this.bus.music, t, f * 1.7, f * 0.62, 0.55, vol, 'sine', 0.002); this.hiss(this.bus.music, t, 900, 120, 0.12, vol * 0.45, 0.8); }

  /** Writes one bar: pad, zither and flute when calm; drums, low strings and faster plucks as tension rises. */
  private compose(t: number) {
    const m = this.bus.music, r = this.rand, L = this.level, beat = BAR / 4, chord = [[0, 3, 5], [-2, 1, 3], [1, 4, 6], [-1, 2, 4]][Math.floor(this.bar / 2) % 4], night = this.bar % 16 >= 12;
    for (const s of chord) for (const d of [-3, 3]) { const o = this.ctx!.createOscillator(), f = this.ctx!.createBiquadFilter(), g = this.ctx!.createGain(); o.type = 'sawtooth'; o.frequency.value = note(s); o.detune.value = d * 2; f.type = 'lowpass'; f.frequency.value = 420 + L * 700; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.020 + L * 0.012, t + BAR * 0.45); g.gain.linearRampToValueAtTime(0, t + BAR * 1.25); o.connect(f).connect(g).connect(m); o.start(t); o.stop(t + BAR * 1.3); }
    const steps = L > 0.45 ? 16 : 8;
    for (let i = 0; i < steps; i++) if (r() < (L > 0.45 ? 0.62 : 0.42) - (night && L < 0.45 ? 0.15 : 0)) { this.melody = clamp(this.melody + Math.floor(r() * 5) - 2, 2, 14); this.pluck(m, t + (i * BAR) / steps + r() * 0.012, note(i % 4 === 0 ? chord[Math.floor(r() * 3)] + 5 : this.melody), 0.16 + r() * 0.10, 0.45 + L * 0.3); }
    if (r() < 0.5 && L < 0.6) { let at = t + beat * Math.floor(r() * 2); for (let i = 0, n = 2 + Math.floor(r() * 3); i < n; i++) { const d = beat * (0.8 + Math.floor(r() * 3) * 0.6); this.flute(at, note(chord[i % 3] + 5 + Math.floor(r() * 3), 0), d, 0.07); at += d; } }
    if (L > 0.3) { for (const [b, v] of [[0, 1], [0.75, 0.5], [1.5, 0.8], [2, 1], [2.75, 0.5], [3, 0.7], [3.5, 0.75]] as const) this.drum(t + b * beat, 0.42 * v * L, b % 1 === 0 ? 70 : 96); for (let i = 0; i < 8; i++) this.tone(m, t + (i * BAR) / 8, note(chord[0], -1), note(chord[0], -1), BAR / 10, 0.10 * L, 'sawtooth', 0.01); }
    else if (this.bar % 8 === 0) this.gong(t, 0.10, m);
  }

  private gong(t: number, vol: number, to: AudioNode) { for (const [k, v, d] of [[1, 1, 5], [1.48, 0.6, 4], [2.13, 0.5, 3], [2.77, 0.35, 2.2], [3.9, 0.2, 1.4]] as const) this.tone(to, t, 92 * k, 91 * k, d, vol * v, 'sine', 0.01); }

  // --- effects -----------------------------------------------------------

  /** Plays an effect; with a position it is attenuated and panned. */
  play(name: Sfx, at?: Vector3, volume = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || this.settings.sfx === 0) return; const t = c.currentTime;
    if (t - (this.recent.get(name) ?? -1) < 0.035) return; this.recent.set(name, t);
    let vol = volume, pan = 0; if (at && this.ear && this.right) { const dx = at.x - this.ear.x, dy = at.y - this.ear.y, dz = at.z - this.ear.z, d = Math.hypot(dx, dy, dz); vol /= 1 + Math.max(0, d - 6) * 0.075; if (vol < 0.02) return; pan = clamp((dx * this.right.x + dz * this.right.z) / Math.max(d, 1), -1, 1) * 0.8; }
    const out = c.createGain(), p = c.createStereoPanner(); out.gain.value = vol; p.pan.value = pan; out.connect(p).connect(this.bus.sfx); const v = 0.92 + Math.random() * 0.16, o = out;
    switch (name) {
      case 'bow': this.pluck(o, t, 92 * v, 0.55, 0.8, 0.5); this.hiss(o, t, 1200, 4200 * v, 0.22, 0.28, 1.2); break;
      case 'arrowHit': this.hiss(o, t, 2600, 500, 0.10, 0.5, 1); this.tone(o, t, 210 * v, 70, 0.12, 0.5, 'triangle'); break;
      case 'slash': this.hiss(o, t, 900 * v, 5200, 0.17, 0.5, 1.6, 0.03); this.tone(o, t + 0.03, 2100 * v, 3300, 0.12, 0.05, 'triangle'); break;
      case 'heavySlash': this.hiss(o, t, 500 * v, 4200, 0.32, 0.7, 1.1, 0.05); this.tone(o, t, 160, 60, 0.35, 0.4); this.tone(o, t + 0.05, 1500, 2900, 0.35, 0.07, 'sawtooth'); break;
      case 'clang': for (const k of [1, 2.41, 3.87, 5.2]) this.tone(o, t, 820 * k * v, 815 * k * v, 0.35 / Math.sqrt(k), 0.13 / k, 'square'); this.hiss(o, t, 5000, 2500, 0.06, 0.4); break;
      case 'cast': this.tone(o, t, 330 * v, 990, 0.35, 0.16, 'triangle', 0.05); this.tone(o, t, 495 * v, 1480, 0.40, 0.09, 'sine', 0.05); this.hiss(o, t, 2500, 7000, 0.35, 0.10, 2, 0.1); break;
      case 'orb': this.tone(o, t, 820 * v, 240, 0.28, 0.24, 'sine'); this.tone(o, t, 1240 * v, 420, 0.2, 0.09, 'triangle'); this.hiss(o, t, 3000, 900, 0.2, 0.15); break;
      case 'burst': this.hiss(o, t, 3200, 300, 0.35, 0.45, 0.7); this.tone(o, t, 260 * v, 60, 0.35, 0.5); break;
      case 'explosion': this.hiss(o, t, 1800, 60, 1.3, 1, 0.5, 0.005, 'lowpass'); this.tone(o, t, 120 * v, 28, 1.0, 1); this.hiss(o, t + 0.05, 5000, 700, 0.5, 0.25); break;
      case 'ice': for (let i = 0; i < 8; i++) this.tone(o, t + i * 0.035 * v, 1800 + Math.random() * 3200, 1600 + Math.random() * 3000, 0.35, 0.07, 'sine', 0.002); this.hiss(o, t, 7000, 3500, 0.5, 0.25, 1.5); this.tone(o, t, 180, 80, 0.3, 0.3); break;
      case 'thunder': this.hiss(o, t, 6000, 400, 0.16, 1.1, 0.5, 0.001); this.hiss(o, t + 0.04, 900, 50, 1.8, 0.9, 0.4, 0.02, 'lowpass'); this.tone(o, t, 85, 30, 1.2, 0.7); break;
      case 'mine': for (const k of [1, 1.62, 2.76]) this.tone(o, t, 1480 * k * v, 1460 * k * v, 0.22, 0.15 / k, 'triangle', 0.001); this.hiss(o, t, 3800, 900, 0.09, 0.6); this.tone(o, t, 150, 70, 0.1, 0.4); break;
      case 'chop': this.tone(o, t, 210 * v, 90, 0.10, 0.8, 'triangle', 0.001); this.hiss(o, t, 1700, 420, 0.10, 0.75, 0.9, 0.001); break;
      case 'fell': for (let i = 0; i < 7; i++) this.hiss(o, t + Math.random() * 0.7, 2600, 500, 0.07, 0.5, 1.2, 0.001); this.tone(o, t + 1.15, 95, 32, 0.7, 1.1); this.hiss(o, t + 1.15, 1400, 120, 0.8, 0.8, 0.6, 0.004, 'lowpass'); break;
      case 'splash': this.hiss(o, t, 900, 3200, 0.3, 0.5, 0.7, 0.02); this.tone(o, t, 420 * v, 170, 0.16, 0.25, 'sine'); break;
      case 'shatter': this.hiss(o, t, 6000, 1500, 0.4, 0.5, 0.8); for (let i = 0; i < 9; i++) this.tone(o, t + Math.random() * 0.3, 1500 + Math.random() * 3500, 1400, 0.25, 0.07, 'triangle', 0.001); break;
      case 'pickup': [0, 2, 4].forEach((s, i) => this.pluck(o, t + i * 0.07, note(s + 10), 0.3, 0.7, 0.9)); break;
      case 'chime': [5, 7, 10].forEach((s, i) => this.pluck(o, t + i * 0.11, note(s, 1), 0.3, 0.6, 1.6)); break;
      case 'breakthrough': this.gong(t, 0.5, o); this.hiss(o, t, 200, 6000, 2.2, 0.35, 0.8, 0.8); [0, 3, 5, 8, 10, 13].forEach((s, i) => this.pluck(o, t + 0.9 + i * 0.09, note(s + 5), 0.4, 0.7, 2.4)); this.tone(o, t + 0.8, 55, 40, 1.8, 0.9); break;
      case 'dodge': this.hiss(o, t, 700, 2600, 0.24, 0.45, 1.4, 0.05); break;
      case 'hurt': this.tone(o, t, 190 * v, 70, 0.2, 0.6, 'triangle'); this.hiss(o, t, 1500, 300, 0.12, 0.45); break;
      case 'growl': case 'roar': { const big = name === 'roar', dur = big ? 1.5 : 0.55, b = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), f = c.createBiquadFilter(); b.type = 'sawtooth'; b.frequency.setValueAtTime((big ? 74 : 105) * v, t); b.frequency.exponentialRampToValueAtTime(big ? 42 : 62, t + dur); mod.frequency.value = big ? 23 : 31; mg.gain.value = 26; mod.connect(mg).connect(b.frequency); f.type = 'bandpass'; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(big ? 950 : 640, t + dur * 0.3); f.frequency.exponentialRampToValueAtTime(260, t + dur); f.Q.value = 1.2; b.connect(f).connect(this.env(big ? 1.6 : 0.8, t, 0.06, dur, o)); b.start(t); mod.start(t); b.stop(t + dur + 0.2); mod.stop(t + dur + 0.2); this.hiss(o, t, 700, 250, dur, big ? 0.5 : 0.22, 1, 0.08); break; }
      case 'slam': this.tone(o, t, 110, 26, 0.8, 1.1); this.hiss(o, t, 1200, 90, 0.7, 0.8, 0.6, 0.003, 'lowpass'); break;
      case 'dark': this.tone(o, t, 95 * v, 190, 0.5, 0.35, 'sawtooth', 0.1); this.tone(o, t, 142 * v, 71, 0.6, 0.3, 'triangle', 0.05); this.hiss(o, t, 600, 2200, 0.45, 0.25, 2, 0.1); break;
      case 'gong': this.gong(t, 0.55, o); break;
      case 'mount': this.hiss(o, t, 400, 5200, 0.5, 0.35, 1.2, 0.1); this.tone(o, t, 660, 1980, 0.6, 0.10, 'triangle', 0.02); this.tone(o, t + 0.05, 1320, 2640, 0.7, 0.05); break;
      case 'denied': this.tone(o, t, 170, 150, 0.12, 0.25, 'triangle'); break;
      case 'ui': this.pluck(o, t, note(9), 0.22, 0.6, 0.6); break;
      case 'step': this.hiss(o, t, 480 * v, 190, 0.07, 0.16, 0.8); break;
    }
    setTimeout(() => { out.disconnect(); p.disconnect(); }, 6000);
  }

  // --- voices ------------------------------------------------------------

  private clip(key: string): Promise<AudioBuffer> {
    const path = `assets/voice/${this.settings.language}/${key}.mp3`; let p = this.voices.get(path);
    if (!p) { p = fetch(this.url(path)).then((r) => { if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => this.ctx!.decodeAudioData(b)); p.catch(() => this.voices.delete(path)); this.voices.set(path, p); }
    return p;
  }

  preload(keys: string[]) { if (this.ctx && this.settings.language !== 'off') for (const k of keys) this.clip(k).catch(() => undefined); }

  /** Speaks a line unless something at least as important is being said. Resolves with its length in seconds, or 0. */
  async say(key: string, rank = 1): Promise<number> {
    const c = this.ctx; if (!c || this.settings.language === 'off' || this.settings.voice === 0) return 0;
    if (this.speaking && this.speaking.until > c.currentTime && this.speaking.rank >= rank) return 0;
    try {
      const b = await this.clip(key); if (this.speaking && this.speaking.until > c.currentTime) { if (this.speaking.rank >= rank) return 0; this.speaking.node.stop(); }
      const n = c.createBufferSource(); n.buffer = b; n.connect(this.bus.voice); n.start(); this.speaking = { node: n, rank, until: c.currentTime + b.duration };
      const d = this.bus.duck.gain, t = c.currentTime; d.cancelScheduledValues(t); d.setTargetAtTime(0.55, t, 0.06); d.setTargetAtTime(1, t + b.duration, 0.3); return b.duration;
    } catch { return 0; }
  }

  get debug() { return { state: this.ctx?.state ?? 'none', bars: this.bar, speaking: !!this.speaking && !!this.ctx && this.speaking.until > this.ctx.currentTime, loaded: this.voices.size }; }
}
