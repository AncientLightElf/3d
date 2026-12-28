/** Skill glyphs drawn on a 32 px grid with currentColor. */
const P: Record<string, string> = {
  rain: '<path d="M8 4v14m-3-4 3 5 3-5M16 9v14m-3-4 3 5 3-5M24 4v14m-3-4 3 5 3-5"/><path d="M5 28h22" opacity=".5"/>',
  dragon: '<path d="M4 24c5 3 8-1 8-5s3-7 8-7h6"/><path d="m22 7 7 5-7 5" /><path d="M8 13c1-5 6-8 11-7" opacity=".6"/>',
  suns: '<circle cx="16" cy="16" r="5"/><path d="M16 3v5m0 16v5M3 16h5m16 0h5M7 7l3.500 3.500m11 11L25 25M25 7l-3.500 3.500m-11 11L7 25"/>',
  moon: '<path d="M21 4c-9 1-14 9-11 17 2 5 7 7 12 6-7-3-10-9-8-15 1-4 4-7 7-8Z"/><path d="M26 10c2 4 1 9-2 12" opacity=".6"/>',
  dash: '<path d="M18 3 8 17h7l-3 12 12-16h-7l1-10Z"/><path d="M3 11h4M2 18h3M4 25h4" opacity=".6"/>',
  swords: '<path d="M16 3v19m-3-3h6m-3 3v5M7 8v13m-2-2h4m-2 2v4M25 8v13m-2-2h4m-2 2v4"/>',
  lotus: '<path d="M16 26c-5-3-6-12 0-20 6 8 5 17 0 20Z"/><path d="M14 26C7 26 3 20 4 13c5 1 8 4 9 8m5 5c7 0 11-6 10-13-5 1-8 4-9 8"/>',
  bolt: '<path d="M19 3 9 17h6l-3 12L24 13h-7l2-10Z"/>',
  meteor: '<circle cx="12" cy="20" r="7"/><path d="m18 14 9-10M20 18l8-7M14 12l6-8" opacity=".8"/>',
  fly: '<path d="M3 21 27 9m-5 6 3 5M6 25l5-3"/><path d="M4 12h6M2 16h5" opacity=".6"/>',
  lotusSeat: '<circle cx="16" cy="8" r="4"/><path d="M16 13c-5 0-6 4-6 8m6-8c5 0 6 4 6 8M5 25c4-4 18-4 22 0-5 3-17 3-22 0Z"/>',
  hand: '<path d="M6 26 18 14m-6-7c6-3 12 0 15 6-5-3-9-4-13-2"/>',
  dodge: '<path d="M5 22c4-10 12-14 21-12m-6-5 7 5-6 6"/><path d="M5 28h9" opacity=".6"/>',
  attack: '<path d="M5 27 22 10l5-6-1 7L9 28m-4-7 6 6"/>',
  down: '<path d="M16 6v19m-7-7 7 8 7-8"/>',
  bag: '<path d="M7 12h18l2 15H5l2-15Z"/><path d="M11 12c0-9 10-9 10 0"/>', map: '<path d="m4 8 8-3 8 3 8-3v19l-8 3-8-3-8 3V8Zm8-3v19m8-16v19"/>', pause: '<path d="M6 9h20M6 16h20M6 23h20"/>', full: '<path d="M5 12V5h7m8 0h7v7M27 20v7h-7m-8 0H5v-7"/>',
  log: '<path d="M7 20 20 7l5 5-13 13c-4 1-6-1-5-5Z"/><path d="M20 7c3-2 7 2 5 5M11 18l3 3"/>', ore: '<path d="m5 22 4-11 8-5 9 7 1 10-10 4-12-5Z"/><path d="m9 11 8 5 9-3m-9 3v11"/>', gem: '<path d="M10 5h12l5 7-11 15L5 12l5-7Z"/><path d="M5 12h22M12 12l4 15 4-15"/>', meat: '<path d="M8 21c-3-6 3-15 11-15 7 0 8 7 4 12-4 4-11 6-15 3Z"/><path d="m8 21-3 3m13-12h.1"/>', hide: '<path d="M8 5c5 3 11 3 16 0 0 4 1 5 3 7-3 4-3 8 0 13-7-1-15-1-22 0 3-5 3-9 0-13 2-2 3-3 3-7Z"/>', fang: '<path d="M7 5c0 12 5 19 16 22C16 21 15 13 17 5H7Z"/>', scale: '<path d="M16 5c8 4 9 14 0 22-9-8-8-18 0-22Zm0 0v22m-6-13 6 4 6-4"/>', orb: '<circle cx="16" cy="16" r="10"/><path d="M11 13c1-3 4-4 6-4"/>', leaf: '<path d="M6 26C5 12 13 5 27 5c1 14-7 22-20 20m-1 1C11 18 16 13 21 11"/>', fish: '<path d="M4 16c5-9 14-9 19 0-5 9-14 9-19 0Zm19 0 6-6v12l-6-6Z"/><path d="M10 15h.1"/>', fruit: '<path d="M16 10c-9-4-13 5-9 12 3 5 7 5 9 4 2 1 6 1 9-4 4-7 0-16-9-12Zm0 0c0-4 2-6 5-7"/>', seed: '<path d="M16 5c7 7 7 17 0 22-7-5-7-15 0-22Zm0 7v9"/>', bowl: '<path d="M4 14h24c0 8-5 12-12 12S4 22 4 14Z"/><path d="M12 9c-2-2 2-3 0-6m8 6c-2-2 2-3 0-6"/>', pill: '<circle cx="12" cy="13" r="7"/><circle cx="21" cy="21" r="6"/>', ring: '<circle cx="16" cy="19" r="8"/><path d="m12 11 4-6 4 6"/>', blade: '<path d="M27 5 13 19l-3-3L24 2m-14 14-3 6 3 3 6-3M8 24l-4 4"/>', robe: '<path d="m11 5 5 5 5-5 7 6-4 5-1-1 1 12H8l1-12-1 1-4-5 7-6Z"/>', charm: '<path d="M8 4c0 8 16 8 16 0"/><path d="m16 11 6 7-6 9-6-9 6-7Z"/>', house: '<path d="M3 14c6-1 10-4 13-9 3 5 7 8 13 9M7 14v12h18V14M13 26v-7h6v7"/>', heart: '<path d="M16 27C3 18 4 7 11 7c3 0 5 3 5 5 0-2 2-5 5-5 7 0 8 11-5 20Z"/>', paw: '<path d="M9 23c0-5 4-8 7-8s7 3 7 8c0 4-4 3-7 3s-7 1-7-3Z"/><path d="M8 13h.1M13 8h.1M19 8h.1M24 13h.1" stroke-width="4"/>', sect: '<path d="M4 9c8 1 16 1 24 0M6 14h20M9 9v18m14-18v18"/>', craft: '<path d="m6 26 11-11m-3-7 5-4 9 9-4 5-10-10Z"/>',
  jump: '<path d="M16 26V7m-7 7 7-8 7 8"/>',
};
export const icon = (name: string) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`;
