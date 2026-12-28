import { Vector3, type Object3D } from 'three';
import type { Arena } from '../combat/Arena';
import { Foe, type FoeKind } from '../combat/Foe';
import { FOES } from '../combat/moves';
import type { Assets } from '../core/Assets';
import { Elder, PEOPLE, type Person } from '../npc/Cast';
import { Puppet } from '../npc/Puppet';
import { CharacterModel } from '../player/CharacterModel';
import { shared } from '../rendering/shared';
import type { Buildings } from '../world/Buildings';
import type { Lands } from '../world/Lands';
import type { WorldData } from '../world/WorldData';

export type Body = CharacterModel | Puppet;
interface Camp { kind: FoeKind; at: Vector3; n: number; spread: number; homes?: Vector3[]; state: 'far' | 'loading' | 'near'; foes: Foe[]; wake: number[] }
interface Seat { who: Person; at: Vector3; yaw: number; state: 'far' | 'loading' | 'near'; elder: Elder | null; home: boolean }
const NEAR = 400, FAR = 620;

/** Territories: who lives where, streamed in around the player and freed again behind them. */
export class Realm {
  readonly elders: Elder[] = [];
  /** True once everything near the player has been loaded. */
  ready = false;
  private camps: Camp[] = [];
  private seats: Seat[] = [];
  private users = new Map<string, number>();
  private job: Promise<void> | null = null;
  private timer = 0;

  constructor(private assets: Assets, private data: WorldData, private buildings: Buildings, private lands: Lands, private arena: Arena, private show: (o: Object3D) => Promise<void>, private hide: (o: Object3D) => void) {
    const lm = data.meta.landmarks, at = (k: string, dx = 0, dz = 0) => new Vector3(lm[k][0] + dx, 0, lm[k][2] + dz), camp = (kind: FoeKind, p: Vector3, n = 1, spread = 0, homes?: Vector3[]) => this.camps.push({ kind, at: p, n, spread, homes, state: 'far', foes: [], wake: [] });
    camp('iblis', at('demonCamp'), 6, 11); camp('iblis', at('westGate'), 3, 9); camp('iblis', at('eastCourt'), 3, 13); camp('iblis', at('celestialGate'), 4, 11); camp('wyrm', at('westGate')); camp('krovath', at('eastCourt')); camp('nyxarion', at('celestial'));
    const [cx, cz] = data.meta.lava, ring = (a: number, r = 150) => new Vector3(cx + Math.sin(a) * r, 0, cz + Math.cos(a) * r); for (let i = 0; i < 4; i++) camp('iblis', ring(-0.9 + i * 1.5), 3, 9); camp('krovath', at('krovathPit')); camp('wyrm', at('wyrmPit'));
    camp('durnhelm', at('dwarfCave')); camp('dwarf', at('dwarfCave'), 5, 19); const c = data.meta.cave, along = (d: number) => new Vector3(c.x + Math.sin(c.yaw) * d, 0, c.z + Math.cos(c.yaw) * d); camp('rat', along(46), 4, 3);
    const seats = lands.decks.filter((d) => d.r > 5 && d.r0 === 0); camp('darkelf', at('worldTree'), seats.length + 2, 0, [...seats.map((d) => new Vector3(d.x + 4.6, d.y, d.z + 1.5)), lands.spots.get('treeRing')!.at, lands.spots.get('treeHigh')!.at]);
    camp('thragmor', at('ogreCamp')); camp('ogre', at('ogreCamp'), 4, 15); camp('morvessa', at('thornGrove')); camp('naga', at('nagaMarsh')); camp('dino', at('dinoValley'), 3, 20); camp('boar', at('boarHill'), 4, 17); camp('bear', at('bearWood'), 3, 19); camp('lioness', at('savanna', 14, -12), 3, 14); camp('hyena', at('savanna', -26, 16), 3, 9); camp('buffalo', at('savanna', 10, 26), 4, 11); camp('moose', at('mooseMeadow'), 4, 18); camp('wolf2', at('wolfPeak'), 5, 15);
    camp('lizard', at('lizardGorge'), 4, 18); camp('godzilla', at('titanShore')); camp('ghidorah', at('stormPeak')); camp('kong', at('kongWood')); const trench = this.water(at('islet'), 150, 5.4, 1); if (trench.length) camp('tylosaurus', trench[0], 1, 0, trench);
    const deep = this.water(at('islet'), 150, 2.4, 8); if (deep.length) camp('shark', at('islet'), Math.min(4, deep.length), 0, deep); for (const [x, z] of [[90, 320], [120, 360], [130, -260]]) camp('alligator', new Vector3(x, 0, z), 2, 6);
  }

  /** Deep water spots spread over a lake. */
  private water(c: Vector3, r: number, depth: number, n: number) { const out: Vector3[] = []; for (let i = 0; i < 700 && out.length < n; i++) { const a = i * 2.39996, d = Math.sqrt(i / 700) * r, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d, w = this.data.waterLevel(x, z); if (w - this.data.coarseHeight(x, z) > depth && out.every((o) => Math.hypot(o.x - x, o.z - z) > 24)) out.push(new Vector3(x, w - 1, z)); } return out; }

  /** Flattest open ground between two distances from a point. */
  open(c: Vector3, r0: number, r1: number, room = 3): Vector3 {
    const { data } = this; let best = c, score = 1e9;
    for (let r = r0; r <= r1; r += 1.5) for (let i = 0; i < 16; i++) { const q = (i / 16) * 6.283, x = c.x + Math.sin(q) * r, z = c.z + Math.cos(q) * r; let lo = 1e9, hi = -1e9, bad = 0; for (let k = 0; k < 8; k++) { const a = k * 0.785, px = x + Math.sin(a) * room, pz = z + Math.cos(a) * room, h = data.coarseHeight(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < data.waterLevel(px, pz) + 0.3 || this.lands.molten(px, pz, h)) bad += 3; for (const f of this.buildings.footprints) if (Math.hypot(f.x - px, f.z - pz) < f.r + 0.5) bad++; } const s = hi - lo + bad * 6 + r * 0.03; if (s < score) { score = s; best = new Vector3(x, data.coarseHeight(x, z), z); } if (r === 0) break; }
    return best;
  }

  /** A loaded copy of a model; the asset is freed once the last copy is returned. */
  async borrow(model: string, puppet?: string[]): Promise<Body> { this.users.set(model, (this.users.get(model) ?? 0) + 1); try { return puppet ? await Puppet.load(this.assets, model, puppet) : await CharacterModel.creature(this.assets, model); } catch (e) { this.free(model); throw e; } }
  private free(model: string) { const n = (this.users.get(model) ?? 1) - 1; this.users.set(model, n); if (n <= 0) this.assets.release(model); }
  giveBack(model: string, body: Body) { this.hide(body.root); body.dispose(); this.free(model); }

  /** Seats everyone; people in `home` live beside the player's house instead. */
  settle(spots: Map<string, Vector3>, face: Vector3, home: { at: Vector3; yaw: number } | null, wives: readonly string[]) {
    for (const who of PEOPLE) {
      const i = wives.indexOf(who.id), l = this.lands.spots.get(who.spot), q = home ? home.yaw + (i - (wives.length - 1) / 2) * 0.42 : 0, moved = home !== null && i >= 0, at = moved ? home.at.clone().add(new Vector3(Math.sin(q) * 14, 0, Math.cos(q) * 14)) : (l?.at ?? spots.get(who.spot)!).clone(); if (moved) at.y = this.data.coarseHeight(at.x, at.z);
      const yaw = moved ? q : l ? l.yaw + (who.turn ?? 0) : Math.atan2(face.x - at.x, face.z - at.z), old = this.seats.find((s) => s.who === who); spots.set(who.id, at);
      if (!old) this.seats.push({ who, at, yaw, state: 'far', elder: null, home: moved }); else if (old.at.distanceToSquared(at) > 1) { this.leave(old); old.at = at; old.yaw = yaw; old.home = moved; }
    }
  }

  private leave(s: Seat) { if (s.elder) { this.giveBack(s.who.model, s.elder.body); this.elders.splice(this.elders.indexOf(s.elder), 1); s.elder = null; } if (s.state === 'near') s.state = 'far'; }

  update(dt: number, p: Vector3) {
    if ((this.timer -= dt) > 0) return; this.timer = 0.4; const off = (a: Vector3) => Math.hypot(a.x - p.x, a.z - p.z);
    for (const c of this.camps) if (c.state === 'near' && off(c.at) > FAR) { c.wake = c.foes.map((f) => (f.alive ? 0 : shared.uTime.value + Math.max(0, f.type.respawn - f.clock))); for (const f of c.foes) { const i = this.arena.foes.indexOf(f); if (i >= 0) this.arena.foes.splice(i, 1); this.giveBack(f.type.model ?? f.type.kind, f.body); } c.foes = []; c.state = 'far'; }
    for (const s of this.seats) if (s.state === 'near' && off(s.at) > FAR) this.leave(s);
    if (this.job) return;
    let best: Camp | Seat | null = null, d = NEAR; for (const x of [...this.seats, ...this.camps]) if (x.state === 'far') { const e = off(x.at); if (e < d) { d = e; best = x; } }
    if (!best) { this.ready = true; return; }
    best.state = 'loading'; this.ready = false; this.job = ('kind' in best ? this.fill(best) : this.seat(best)).catch((e: unknown) => console.error(e)).finally(() => { best.state = 'near'; this.job = null; this.timer = 0; });
  }

  private async fill(c: Camp) {
    const t = FOES[c.kind], g = this.arena; for (let i = 0; i < c.n; i++) {
      const home = c.homes ? c.homes[i].clone() : t.boss ? this.open(c.at, c.kind === 'durnhelm' ? 5 : 0, 24, 6) : this.open(c.at.clone().add(new Vector3(Math.sin(i * 2.4) * c.spread, 0, Math.cos(i * 2.4) * c.spread)), 0, 10, Math.min(3, 1 + t.radius)), f = new Foe(t, await this.borrow(t.model ?? t.kind, t.puppet), home);
      if ((c.wake[i] ?? 0) > shared.uTime.value) f.bury(c.wake[i] - shared.uTime.value); await this.show(f.root); c.foes.push(f); g.foes.push(f);
    }
  }

  private async seat(s: Seat) { const at = s.at, b = await this.borrow(s.who.model, s.who.puppet); if (s.at !== at) { this.giveBack(s.who.model, b); return; } s.elder = new Elder(s.who, b, s.at, s.yaw); await this.show(b.root); this.elders.push(s.elder); }

  /** Loads what surrounds a point right away; used after travelling. */
  async around(p: Vector3) { do { this.timer = 0; this.update(0, p); await (this.job ?? Promise.resolve()); } while (!this.ready); }
}
