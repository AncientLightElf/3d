export type CharacterId = 'swordsman' | 'maiden' | 'fenwillow' | 'exorcist' | 'assassin' | 'morvessa' | 'shirayume' | 'paladin' | 'thragmor' | 'durnhelm' | 'wyrm' | 'nyxarion';

export interface Character {
  id: CharacterId; label: string; /** Fighting class shown in the picker. */ role: string; /** Short name for subtitles. */ name: string; icon: string;
  scale?: number; /** Damage taken off every blow. */ guard?: number; /** Ground speed factor. */ pace?: number;
  dodge?: { clip: string; cost: number; speed: number; safe: number };
  /** Stands on a flying sword; everyone else needs a tamed mount. */ sword?: boolean;
}
const nimble = { clip: 'evade', cost: 6, speed: 15, safe: 0.62 };

/** Playable characters, in the order of the number keys. */
export const CHARACTERS: readonly Character[] = [
  { id: 'swordsman', label: 'Pendekar Pedang', role: 'Pendekar', name: 'Pendekar', icon: 'swords', sword: true },
  { id: 'maiden', label: 'Miko Pemanah', role: 'Pemanah', name: 'Miko', icon: 'rain', pace: 1.1, dodge: nimble },
  { id: 'fenwillow', label: 'Fenwillow', role: 'Biksu', name: 'Fenwillow', icon: 'fist', guard: 0.08, pace: 1.05, dodge: { clip: 'somersault', cost: 8, speed: 13, safe: 0.55 } },
  { id: 'shirayume', label: 'Shirayume', role: 'Siluman Rubah', name: 'Shirayume', icon: 'claw', pace: 1.12, dodge: { clip: 'evade', cost: 7, speed: 15, safe: 0.58 } },
  { id: 'exorcist', label: 'Yan Hua', role: 'Penombak', name: 'Yan Hua', icon: 'spear', guard: 0.05 },
  { id: 'assassin', label: 'Elf Bayangan', role: 'Asasin', name: 'Elf Bayangan', icon: 'dagger', pace: 1.16, dodge: nimble },
  { id: 'morvessa', label: 'Morvessa', role: 'Penyihir Gelap', name: 'Morvessa', icon: 'lotus' },
  { id: 'paladin', label: 'Sang Penyelamat', role: 'Tank', name: 'Sang Penyelamat', icon: 'shield', guard: 0.3, pace: 0.94 },
  { id: 'thragmor', label: 'Thragmor', role: 'Berserker', name: 'Thragmor', icon: 'fang', scale: 0.8, guard: 0.15, pace: 0.96 },
  { id: 'durnhelm', label: 'Durnhelm', role: 'Penjaga Lentera', name: 'Durnhelm', icon: 'flame', guard: 0.2, pace: 0.92 },
  { id: 'wyrm', label: 'Ksatria Wyrm', role: 'Ksatria Gelap', name: 'Ksatria Wyrm', icon: 'blade', guard: 0.15 },
  { id: 'nyxarion', label: 'Nyxarion', role: 'Pencabut Nyawa', name: 'Nyxarion', icon: 'scythe', scale: 0.82, guard: 0.05 },
];
export const character = (id: CharacterId): Character => CHARACTERS.find((c) => c.id === id)!;
export const ROLL = { clip: 'roll', cost: 10, speed: 13, safe: 0.5 };
