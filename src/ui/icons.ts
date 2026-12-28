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
  jump: '<path d="M16 26V7m-7 7 7-8 7 8"/>',
};
export const icon = (name: string) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`;
