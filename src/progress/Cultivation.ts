import { clamp } from '../core/math';

export const REALMS = ['Pengumpulan Qi', 'Pembangunan Pondasi', 'Inti Emas', 'Jiwa Baru Lahir', 'Transformasi Dewa', 'Dewa Sejati'] as const;
const STAGES = ['awal', 'tengah', 'puncak'] as const;
export const MAX_LEVEL = REALMS.length * STAGES.length - 1;
export type Sect = 'none' | 'sword' | 'lotus';
export const SECTS: Record<Sect, string> = { none: 'Kultivator bebas', sword: 'Sekte Pedang Langit', lotus: 'Sekte Teratai Giok' };

export interface SaveState { level: number; xp: number; stones: number; sect: Sect; quest: number; count: number }
export const NEW_SAVE: SaveState = { level: 0, xp: 0, stones: 0, sect: 'none', quest: 0, count: 0 };

const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(clamp(v, 0, max)) : 0);
/** Accepts anything found in storage and returns a valid state. */
export function parseSave(text: string | null): SaveState {
  let o: Partial<Record<keyof SaveState, unknown>> = {};
  try { const v: unknown = JSON.parse(text ?? '{}'); if (v && typeof v === 'object') o = v; } catch { /* start fresh */ }
  return { level: int(o.level, MAX_LEVEL), xp: int(o.xp, 1e7), stones: int(o.stones, 1e6), quest: int(o.quest, 99), count: int(o.count, 999), sect: typeof o.sect === 'string' && Object.hasOwn(SECTS, o.sect) ? (o.sect as Sect) : 'none' };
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
  constructor(public state: SaveState) { this.hp = this.maxHp; this.qi = this.maxQi; }

  get maxHp() { return Math.round(120 * 1.17 ** this.state.level); }
  get maxQi() { return Math.round(100 + 14 * this.state.level); }
  get power() { return 1.21 ** this.state.level * (this.state.sect === 'sword' ? 1.15 : 1); }
  get need() { return xpFor(this.state.level); }
  get cost() { return stonesFor(this.state.level); }
  get full() { return this.state.level < MAX_LEVEL && this.state.xp >= this.need; }
  get ready() { return this.full && this.state.stones >= this.cost; }

  gain(xp: number) { if (this.state.level < MAX_LEVEL) this.state.xp = Math.min(this.state.xp + xp, this.need); }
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
    if (this.hp <= 0) return;
    this.calm += dt; const lotus = this.state.sect === 'lotus' ? 1.3 : 1;
    this.qi = Math.min(this.maxQi, this.qi + dt * (meditating ? 26 : 7) * lotus);
    this.hp = Math.min(this.maxHp, this.hp + dt * this.maxHp * (meditating ? 0.12 : this.calm > 6 ? 0.03 : 0) * lotus);
  }
}
