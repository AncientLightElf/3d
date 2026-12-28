import { clamp } from '../core/math';
import { def, isItem, type Bag, type Effect, type ItemId, type Slot } from './Items';

export const REALMS = ['Pengumpulan Qi', 'Pembangunan Pondasi', 'Inti Emas', 'Jiwa Baru Lahir', 'Transformasi Dewa', 'Dewa Sejati'] as const;
const STAGES = ['awal', 'tengah', 'puncak'] as const;
export const MAX_LEVEL = REALMS.length * STAGES.length - 1;
export type Sect = 'none' | 'sword' | 'lotus' | 'blade' | 'hehuan' | 'qingyun' | 'buddha' | 'demon' | 'elf';
export const SECTS: Record<Sect, string> = { none: 'Kultivator bebas', sword: 'Sekte Pedang Langit', lotus: 'Sekte Teratai Giok', blade: 'Paviliun Pedang', hehuan: 'Sekte Hehuan', qingyun: 'Sekte Qingyun', buddha: 'Kuil Buddha Emas', demon: 'Sekte Iblis', elf: 'Klan Pohon Dunia' };
/** What disciples gain. */
export const PERKS: Record<Sect, string> = { none: '', sword: 'Serangan +15%', lotus: 'Pemulihan qi dan darah +30%', blade: 'Peluang serangan kritis dua kali lipat', hehuan: 'Qi +25%, kedekatan dari hadiah +50%', qingyun: 'Kultivasi +25%, terbang lebih cepat', buddha: 'Kerusakan yang diterima -20%', demon: 'Setiap musuh yang tumbang memulihkan 8% darah', elf: 'Peluang drop dan hasil alam +25%' };

export interface Built { k: string; x: number; y: number; z: number; r: number }
export interface Plot { seed: ItemId; t: number; wet: boolean }
export interface SaveState {
  level: number; xp: number; stones: number; sect: Sect; quest: number; count: number;
  bag: Bag; gear: Partial<Record<Slot, ItemId>>; kills: Record<string, number>; found: string[]; favour: Record<string, number>; wives: string[]; pets: string[]; pet: string; built: Built[]; farm: Record<string, Plot>; gifts: Record<string, number>;
}
export const newSave = (): SaveState => ({ level: 0, xp: 0, stones: 0, sect: 'none', quest: 0, count: 0, bag: { bpadi: 3, daging: 1 }, gear: {}, kills: {}, found: [], favour: {}, wives: [], pets: [], pet: '', built: [], farm: {}, gifts: {} });
export const NEW_SAVE: Readonly<SaveState> = newSave();

const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(clamp(v, 0, max)) : 0);
const record = (v: unknown): [string, unknown][] => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).slice(0, 400) : []);
const words = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && /^\w{1,24}$/.test(s)))].slice(0, 80) : []);
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : 0);
const counts = (v: unknown, max: number) => Object.fromEntries(record(v).filter(([k]) => /^\w{1,24}$/.test(k) && k !== '__proto__').map(([k, n]) => [k, int(n, max)]));
/** Accepts anything found in storage and returns a valid state. */
export function parseSave(text: string | null): SaveState {
  let o: Partial<Record<keyof SaveState, unknown>> = {};
  try { const v: unknown = JSON.parse(text ?? '{}'); if (v && typeof v === 'object') o = v; } catch { /* start fresh */ }
  const fresh = newSave(), gear: SaveState['gear'] = {}; for (const [k, v] of record(o.gear)) if (typeof v === 'string' && isItem(v) && def(v).gear?.slot === k) gear[k as Slot] = v;
  const farm: SaveState['farm'] = {}; for (const [k, v] of record(o.farm)) { const p = v as Partial<Plot> | null; if (/^-?\d{1,5},-?\d{1,5}$/.test(k) && p && typeof p.seed === 'string' && isItem(p.seed)) farm[k] = { seed: p.seed, t: num(p.t, 0, 1e14), wet: p.wet === true }; }
  const built = (Array.isArray(o.built) ? (o.built as (Partial<Built> | null)[]) : []).filter((b) => b && typeof b.k === 'string' && /^\w{1,16}$/.test(b.k)).slice(0, 80).map((b) => ({ k: b!.k!, x: num(b!.x, -2000, 2000), y: num(b!.y, -500, 1100), z: num(b!.z, -2000, 2000), r: num(b!.r, -10, 10) }));
  const pets = words(o.pets);
  return { bag: o.bag === undefined ? fresh.bag : Object.fromEntries(Object.entries(counts(o.bag, 9999)).filter(([k, n]) => isItem(k) && n > 0)), gear, kills: counts(o.kills, 1e6), found: words(o.found), favour: counts(o.favour, 100), wives: words(o.wives), pets, pet: typeof o.pet === 'string' && pets.includes(o.pet) ? o.pet : '', built, farm, gifts: Object.fromEntries(record(o.gifts).filter(([k]) => /^\w{1,24}$/.test(k) && k !== '__proto__').map(([k, v]) => [k, num(v, 0, 1e14)])), level: int(o.level, MAX_LEVEL), xp: int(o.xp, 1e7), stones: int(o.stones, 1e6), quest: int(o.quest, 99), count: int(o.count, 999), sect: typeof o.sect === 'string' && Object.hasOwn(SECTS, o.sect) ? (o.sect as Sect) : 'none' };
}

export const realmOf = (level: number) => Math.floor(level / STAGES.length);
export const title = (level: number) => `${REALMS[realmOf(level)]}, tahap ${STAGES[level % STAGES.length]}`;
/** Cultivation needed to leave a level. */
export const xpFor = (level: number) => Math.round(60 * 1.42 ** level);
/** Spirit stones burnt by a breakthrough; crossing into a new realm costs far more. */
export const stonesFor = (level: number) => (level % STAGES.length === STAGES.length - 1 ? 6 + realmOf(level) * 8 : 1 + realmOf(level));

/** Life, qi, cultivation and spirit stones of the player. */
export class Cultivation {
  hp: number;
  qi: number;
  private calm = 0;
  private buffs = new Map<string, { t: number; power: number; guard: number }>();
  constructor(public state: SaveState) { this.hp = this.maxHp; this.qi = this.maxQi; }

  private worn(k: 'power' | 'hp' | 'qi') { return Object.values(this.state.gear).reduce((s, id) => s + (id ? def(id).gear?.[k] ?? 0 : 0), 0); }
  private boost(k: 'power' | 'guard') { let s = 0; for (const b of this.buffs.values()) s += b[k]; return s; }
  /** Every spouse adds a little to life and qi. */
  private get harmony() { return this.state.wives.length * 0.05; }
  get maxHp() { return Math.round(120 * 1.17 ** this.state.level * (1 + this.worn('hp') + this.harmony)); }
  get maxQi() { return Math.round((100 + 14 * this.state.level) * (1 + this.worn('qi') + this.harmony + (this.state.sect === 'hehuan' ? 0.25 : 0))); }
  get power() { return 1.21 ** this.state.level * (this.state.sect === 'sword' ? 1.15 : 1) * (1 + this.worn('power') + this.boost('power')); }
  get crit() { return this.state.sect === 'blade' ? 0.32 : 0.16; }
  get guard() { return Math.min(0.7, (this.state.sect === 'buddha' ? 0.2 : 0) + this.boost('guard')); }
  get luck() { return this.state.sect === 'elf' ? 1.25 : 1; }
  get buffList() { return [...this.buffs].map(([name, b]) => `${name} ${Math.ceil(b.t)} dtk`); }
  get need() { return xpFor(this.state.level); }
  get cost() { return stonesFor(this.state.level); }
  get full() { return this.state.level < MAX_LEVEL && this.state.xp >= this.need; }
  get ready() { return this.full && this.state.stones >= this.cost; }

  gain(xp: number) { if (this.state.level < MAX_LEVEL) this.state.xp = Math.min(this.state.xp + xp * (this.state.sect === 'qingyun' ? 1.25 : 1), this.need); }
  heal(share: number) { if (this.hp > 0) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * share); }
  has(need: Bag, stones = 0) { return this.state.stones >= stones && Object.entries(need).every(([k, n]) => (this.state.bag[k as ItemId] ?? 0) >= n); }
  add(id: ItemId, n = 1) { this.state.bag[id] = Math.min(9999, (this.state.bag[id] ?? 0) + n); }
  take(need: Bag, stones = 0) { if (!this.has(need, stones)) return false; this.state.stones -= stones; for (const [k, n] of Object.entries(need) as [ItemId, number][]) { const left = (this.state.bag[k] ?? 0) - n; if (left > 0) this.state.bag[k] = left; else delete this.state.bag[k]; } return true; }
  /** Eats, drinks or equips one item. */
  use(id: ItemId): boolean {
    const d = def(id); if (d.gear) { const old = this.state.gear[d.gear.slot]; if (!this.take({ [id]: 1 })) return false; if (old) this.add(old); this.state.gear[d.gear.slot] = id; this.hp = Math.min(this.hp, this.maxHp); return true; }
    if (!d.use || !this.take({ [id]: 1 })) return false; this.feel(d.name, d.use); return true;
  }
  unequip(slot: Slot) { const id = this.state.gear[slot]; if (!id) return; delete this.state.gear[slot]; this.add(id); this.hp = Math.min(this.hp, this.maxHp); this.qi = Math.min(this.qi, this.maxQi); }
  feel(name: string, e: Effect) { if (e.hp) this.heal(e.hp); if (e.qi) this.qi = Math.min(this.maxQi, this.qi + this.maxQi * e.qi); if (e.xp) this.gain(e.xp); if (e.seconds) this.buffs.set(name, { t: e.seconds, power: e.power ?? 0, guard: e.guard ?? 0 }); }
  spend(qi: number) { if (this.qi < qi) return false; this.qi -= qi; return true; }
  /** Returns true when the blow is fatal. */
  hurt(n: number) { if (this.hp <= 0) return false; this.hp = Math.max(0, this.hp - n); this.calm = 0; return this.hp === 0; }
  revive() { this.hp = this.maxHp; this.qi = this.maxQi; this.calm = 0; }

  breakthrough() {
    if (!this.ready) return false;
    const realm = realmOf(this.state.level); this.state.stones -= this.cost; this.state.level++; this.state.xp = 0; this.revive();
    return { newRealm: realmOf(this.state.level) > realm };
  }

  update(dt: number, meditating: boolean) {
    for (const [k, b] of this.buffs) if ((b.t -= dt) <= 0) this.buffs.delete(k);
    if (this.hp <= 0) return;
    this.calm += dt; const lotus = this.state.sect === 'lotus' ? 1.3 : 1;
    this.qi = Math.min(this.maxQi, this.qi + dt * (meditating ? 26 : 7) * lotus);
    this.hp = Math.min(this.maxHp, this.hp + dt * this.maxHp * (meditating ? 0.12 : this.calm > 6 ? 0.03 : 0) * lotus);
  }
}
