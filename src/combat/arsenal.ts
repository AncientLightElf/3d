import type { CharacterId } from '../player/roster';
import { maiden } from './styles/archer';
import { shirayume } from './styles/fox';
import { durnhelm, nyxarion, paladin, thragmor, wyrm } from './styles/heavy';
import type { Style } from './styles/kit';
import { fenwillow } from './styles/monk';
import { assassin, exorcist, morvessa } from './styles/shadow';
import { swordsman } from './styles/swordsman';

export type { Cast, Skill, Style } from './styles/kit';
export const STYLES: Record<CharacterId, Style> = { swordsman, maiden, fenwillow, shirayume, exorcist, assassin, morvessa, paladin, thragmor, durnhelm, wyrm, nyxarion };
