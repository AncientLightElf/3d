export type QuestEvent = 'talk:paladin' | 'talk:shirayume' | 'mine' | 'level' | 'kill:iblis' | 'kill:wyrm' | 'kill:krovath' | 'kill:nyxarion';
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
  { title: 'Gerhana ungu', text: 'Terbang ke Celestial Peak dan kalahkan Nyxarion', on: 'kill:nyxarion', need: 1, place: 'celestial', xp: 900, stones: 40 },
  { title: 'Legenda lembah', text: 'Laporkan kemenanganmu kepada penjaga sekte', on: 'talk:paladin', need: 1, place: 'paladin', xp: 200, stones: 10 },
];

/** Advances a quest pointer; returns the finished quest, if any. */
export function advance(state: { quest: number; count: number }, event: QuestEvent): Quest | null {
  const q = QUESTS[state.quest]; if (!q || q.on !== event) return null;
  if (++state.count < q.need) return null;
  state.quest++; state.count = 0; return q;
}
