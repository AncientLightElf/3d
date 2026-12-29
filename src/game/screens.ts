import { FOES } from '../combat/moves';
import type { FoeKind } from '../combat/Foe';
import { PEOPLE } from '../npc/Cast';
import { PERKS, SECTS, type Sect } from '../progress/Cultivation';
import { def, DROPS, PIECES, RARITY, RECIPES, STATIONS, type Bag, type ItemId, type Slot } from '../progress/Items';
import type { Card, Section, TabId } from '../ui/Panel';
import { PLACES } from '../world/places';
import type { Adventure } from './Adventure';

const SLOTS: [Slot, string, string][] = [['senjata', 'Senjata', 'blade'], ['jubah', 'Jubah', 'robe'], ['jimat', 'Jimat', 'charm']];
const pct = (p: number) => `${p >= 0.1 ? Math.round(p * 100) : +(p * 100).toFixed(1)}%`;

/** Contents of every panel tab, rebuilt from the current state. */
export function screen(a: Adventure, tab: TabId): Section[] {
  const s = a.soul, st = s.state, have = (k: ItemId) => st.bag[k] ?? 0, cost = (need: Bag, stones = 0) => [...(Object.entries(need) as [ItemId, number][]).map(([k, n]) => `${def(k).name} ${have(k)}/${n}`), ...(stones ? [`Batu spiritual ${st.stones}/${stones}`] : [])].join(', ');
  if (tab === 'tas') {
    const gear = SLOTS.map(([slot, name, icon]): Card => { const id = st.gear[slot]; return id ? { icon: def(id).icon, color: def(id).color, title: def(id).name, sub: name, text: def(id).about, tier: def(id).rarity, actions: [{ label: 'Lepas', run: () => { s.unequip(slot); a.save(); } }] } : { icon, color: '#6f858c', title: 'Kosong', sub: name }; });
    const items = (Object.keys(st.bag) as ItemId[]).filter((k) => have(k) > 0).sort((x, y) => def(y).rarity - def(x).rarity || def(x).kind.localeCompare(def(y).kind)), stats = `Serangan ${Math.round(s.power * 100)}%, darah ${s.maxHp}, qi ${s.maxQi}, kritis ${pct(s.crit)}, pertahanan ${pct(s.guard)}`;
    return [{ title: 'Dipakai', note: [stats, ...s.buffList].join('. '), cards: gear }, { title: 'Isi tas', note: items.length ? '' : 'Masih kosong. Tebang pohon, menambang, atau berburu.', cards: items.map((k): Card => { const d = def(k); return { icon: d.icon, color: d.color, title: d.name, count: `×${have(k)}`, sub: RARITY[d.rarity], text: d.about, tier: d.rarity, actions: d.gear || d.use ? [{ label: d.gear ? 'Pakai' : 'Gunakan', run: () => { if (s.use(k)) { a.audio.play(d.gear ? 'clang' : 'chime'); a.save(); } } }] : undefined }; }) }];
  }
  if (tab === 'rakit') return (['tangan', 'api', 'tempa'] as const).map((at) => { const here = a.station(at); return { title: { tangan: 'Kerajinan tangan', api: 'Masakan dan pil', tempa: 'Tempaan' }[at], note: here ? '' : `Hanya bisa dibuat ${STATIONS[at]}.`, cards: RECIPES.filter((r) => r.at === at).map((r): Card => { const d = def(r.out), ok = here && s.has(r.need, r.stones); return { icon: d.icon, color: d.color, title: d.name, count: r.n > 1 ? `×${r.n}` : '', sub: d.about, text: cost(r.need, r.stones), tier: d.rarity, actions: [{ label: 'Buat', off: !ok, run: () => a.craft(r) }] }; }) }; });
  if (tab === 'bangun') return [{ title: 'Bangunan', note: 'Pilih, arahkan ke tanah rata, lalu letakkan. Berdiri di dekat bangunanmu untuk membongkarnya.', cards: PIECES.map((p): Card => ({ icon: p.id === 'ladang' ? 'leaf' : p.id === 'api' || p.id === 'tempa' ? 'suns' : p.id === 'kolam' ? 'bowl' : 'house', color: '#f0d08a', title: p.name, sub: p.about, text: cost(p.cost, p.stones), actions: [{ label: 'Letakkan', off: !s.has(p.cost, p.stones) || a.busy, run: () => a.build(p) }] })) }];
  if (tab === 'peta') return [{ note: 'Tempat yang sudah kamu temukan bisa didatangi langsung. Titik jingga adalah tujuan misi.', cards: [] }];
  if (tab === 'makhluk') {
    const all = Object.keys(FOES) as FoeKind[], view = (k: FoeKind): Card => { const f = FOES[k], n = st.kills[k] ?? 0; return { icon: f.boss ? 'suns' : f.swim === 'fish' ? 'fish' : f.tame ? 'paw' : 'attack', color: f.boss ? '#ff8a5a' : f.tame ? '#8fe0b0' : '#e2b6b0', title: f.label, count: n ? `${n} tumbang` : '', sub: `${f.habitat}. Darah ${f.hp}${f.tame ? '. Bisa dijinakkan' : ''}${f.passive ? '. Tidak menyerang duluan' : ''}`, text: DROPS[k].map(([id, p]) => `${def(id).name} ${pct(Math.min(1, p * s.luck))}`).join(', '), tier: f.boss ? 3 : 0 }; };
    return [{ title: 'Penguasa wilayah', note: 'Persentase adalah peluang drop setiap kali tumbang.', cards: all.filter((k) => FOES[k].boss).map(view) }, { title: 'Penghuni', cards: all.filter((k) => !FOES[k].boss).map(view) }];
  }
  if (tab === 'sekte') return [{ title: SECTS[st.sect], note: PERKS[st.sect] || 'Temui tetua sebuah sekte untuk bergabung. Kamu hanya bisa mengikuti satu sekte pada satu waktu.', cards: PEOPLE.filter((p) => p.sect).map((p): Card => ({ icon: 'sect', color: st.sect === p.sect ? '#7fd6c2' : '#f0d08a', title: SECTS[p.sect as Sect], sub: p.label, text: PERKS[p.sect as Sect], count: st.sect === p.sect ? 'Sektemu' : '', actions: [{ label: 'Tandai di peta', run: () => a.pin(p.id) }] })) }];
  const love = PEOPLE.filter((p) => p.wed).map((p): Card => { const f = st.favour[p.id] ?? 0, w = st.wives.includes(p.id); return { icon: 'heart', color: w ? '#ff8ab0' : '#c8a0b0', title: p.label, count: w ? 'Pasanganmu' : `${f}/100`, sub: w ? 'Darah dan qi +5%' : f >= 100 ? 'Lamar dengan Cincin sumpah' : 'Beri hadiah untuk mendekat', meter: w ? 1 : f / 100, actions: [{ label: 'Tandai di peta', run: () => a.pin(p.id) }] }; });
  return [{ title: 'Ikatan hati', note: 'Hadiah: buket bunga, tusuk rambut giok, teh, koi emas, persik. Pasangan tinggal di rumahmu setelah kamu punya rumah.', cards: love }, { title: 'Sahabat binatang', note: st.pets.length ? 'Sahabat yang ikut akan bertarung bersamamu.' : 'Lemahkan binatang buas sampai darahnya di bawah 35%, lalu tekan Jinakkan. Hewan jinak bisa langsung didekati. Rusa Awan dan Wyvern Badai bisa ditunggangi terbang.', cards: st.pets.map((k): Card => ({ icon: 'paw', color: '#8fe0b0', title: FOES[k as FoeKind]?.label ?? k, count: st.pet === k ? 'Ikut' : '', actions: [{ label: st.pet === k ? 'Istirahatkan' : 'Ajak ikut', run: () => { st.pet = st.pet === k ? '' : k; a.save(); } }] })) }];
}
export const placeName = (k: string) => PLACES[k] ?? 'Jade Spirit Valley';
