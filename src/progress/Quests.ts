export type QuestEvent = `talk:${string}` | `kill:${string}` | `craft:${string}` | `build:${string}` | 'mine' | 'level' | 'chop' | 'fish' | 'harvest' | 'tame' | 'marry' | 'join';
export interface Quest { title: string; text: string; on: QuestEvent; need: number; place: string; xp: number; stones: number }

/** Main story. `place` is a landmark or NPC spot used for markers. */
export const QUESTS: readonly Quest[] = [
  { title: 'Penjaga gerbang', text: 'Bicara dengan penjaga Sekte Pedang Langit', on: 'talk:paladin', need: 1, place: 'paladin', xp: 20, stones: 0 },
  { title: 'Tambang batu spiritual', text: 'Tambang kristal batu spiritual', on: 'mine', need: 4, place: 'mine', xp: 40, stones: 1 },
  { title: 'Menembus batas', text: 'Bermeditasi sampai kultivasi penuh, lalu lakukan terobosan', on: 'level', need: 1, place: '', xp: 20, stones: 2 },
  { title: 'Perkemahan iblis', text: 'Basmi iblis di perkemahan', on: 'kill:iblis', need: 6, place: 'demonCamp', xp: 90, stones: 4 },
  { title: 'Roh ekor sembilan', text: 'Temui Shirayume di Spirit Spring', on: 'talk:shirayume', need: 1, place: 'shirayume', xp: 60, stones: 3 },
  { title: 'Ksatria di Gerbang Kabut', text: 'Kalahkan Ksatria Wyrm', on: 'kill:wyrm', need: 1, place: 'westGate', xp: 220, stones: 8 },
  { title: 'Raja iblis bertanduk', text: 'Kalahkan Krovath di Quiet Court', on: 'kill:krovath', need: 1, place: 'eastCourt', xp: 420, stones: 14 },
  { title: 'Gerhana ungu', text: 'Terbang ke Celestial Peak dengan pedang atau tunggangan jinak, lalu kalahkan Nyxarion', on: 'kill:nyxarion', need: 1, place: 'celestial', xp: 900, stones: 40 },
  { title: 'Legenda lembah', text: 'Laporkan kemenanganmu kepada penjaga sekte', on: 'talk:paladin', need: 1, place: 'paladin', xp: 200, stones: 10 },
  { title: 'Menetap di lembah', text: 'Tebang pohon untuk mendapatkan kayu', on: 'chop', need: 5, place: '', xp: 80, stones: 2 },
  { title: 'Atap sendiri', text: 'Bangun rumah lewat menu Bangun', on: 'build:rumah', need: 1, place: '', xp: 160, stones: 6 },
  { title: 'Tukang kebun', text: 'Tanam benih di Herb Terrace dan panen hasilnya', on: 'harvest', need: 2, place: 'herbTerrace', xp: 140, stones: 5 },
  { title: 'Kail di danau', text: 'Pancing ikan di tepi sungai', on: 'fish', need: 3, place: 'islet', xp: 140, stones: 5 },
  { title: 'Sahabat liar', text: 'Lemahkan binatang buas, lalu jinakkan dengan umpan', on: 'tame', need: 1, place: 'boarHill', xp: 240, stones: 8 },
  { title: 'Penempa bawah gunung', text: 'Kalahkan Durnhelm di gua dwarf', on: 'kill:durnhelm', need: 1, place: 'dwarfCave', xp: 420, stones: 14 },
  { title: 'Penunggu rawa', text: 'Kalahkan Naga Rawa', on: 'kill:naga', need: 1, place: 'nagaMarsh', xp: 420, stones: 14 },
  { title: 'Bisikan Pohon Dunia', text: 'Panjat Pohon Dunia dan temui Vaelshira', on: 'talk:vaelshira', need: 1, place: 'worldTree', xp: 300, stones: 10 },
  { title: 'Kepala suku ogre', text: 'Kalahkan Thragmor di benteng ogre', on: 'kill:thragmor', need: 1, place: 'ogreCamp', xp: 620, stones: 20 },
  { title: 'Ratu kebun duri', text: 'Kalahkan Morvessa', on: 'kill:morvessa', need: 1, place: 'thornGrove', xp: 720, stones: 24 },
  { title: 'Menyeberang ke dunia iblis', text: 'Lewati gerbang di Demon Camp dan temui Patriark Sekte Iblis', on: 'talk:wyrm', need: 1, place: 'lavaHeart', xp: 700, stones: 24 },
  { title: 'Ikatan hati', text: 'Dekati seseorang dengan hadiah, lalu lamar dengan Cincin sumpah', on: 'marry', need: 1, place: '', xp: 600, stones: 20 },
  { title: 'Bayangan di palung', text: 'Kalahkan Tylosaurus di danau Jade Islet', on: 'kill:tylosaurus', need: 1, place: 'islet', xp: 500, stones: 16 },
  { title: 'Raja rimba', text: 'Kalahkan Kong di hutan selatan Pohon Dunia', on: 'kill:kong', need: 1, place: 'kongWood', xp: 1000, stones: 34 },
  { title: 'Naga badai', text: 'Kalahkan Ghidorah di Puncak Badai', on: 'kill:ghidorah', need: 1, place: 'stormPeak', xp: 1100, stones: 38 },
  { title: 'Raja para titan', text: 'Kalahkan Godzilla di Tepian Titan', on: 'kill:godzilla', need: 1, place: 'titanShore', xp: 1300, stones: 50 },
];
/** Last chapter of the war against the demons. */
export const FINALE = 8;

/** Advances a quest pointer; returns the finished quest, if any. */
export function advance(state: { quest: number; count: number }, event: QuestEvent): Quest | null {
  const q = QUESTS[state.quest]; if (!q || q.on !== event) return null;
  if (++state.count < q.need) return null;
  state.quest++; state.count = 0; return q;
}
