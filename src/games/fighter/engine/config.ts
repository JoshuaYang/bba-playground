export const STAGE_W = 1120;
export const STAGE_H = 600;
export const FLOOR_Y = 510;
export const WALL_PAD = 56;
export const ROUND_TIME = 60;
export const MAX_HP = 120;

export type FighterMode = '1p' | '2p';
export type FighterDiff = 'easy' | 'normal' | 'hard';

export interface FighterArchetype {
  id: 'brawler' | 'swordsman' | 'hammer' | 'gunner';
  styleName: string;
  weaponSheet: 'items' | 'weapons';
  weaponIdx: number;
  specialName: string;
  ultName: string;
  color: string;
  speed: number;
  lightDmg: number;
  lightRange: number;
  specialDmg: number;
}

export const FIGHTER_ARCHETYPES: FighterArchetype[] = [
  {
    id: 'brawler',
    styleName: '烈焰拳王',
    weaponSheet: 'items',
    weaponIdx: 7, // boxing glove
    specialName: '🔥 升龙烈焰拳',
    ultName: '☄️ 爆燃流星连击!!',
    color: '#fb923c',
    speed: 370,
    lightDmg: 9,
    lightRange: 96,
    specialDmg: 18,
  },
  {
    id: 'swordsman',
    styleName: '疾风剑豪',
    weaponSheet: 'weapons',
    weaponIdx: 3, // katana
    specialName: '💨 居合突进斩',
    ultName: '⚡ 雷霆十连斩!!',
    color: '#38bdf8',
    speed: 400,
    lightDmg: 8,
    lightRange: 118,
    specialDmg: 17,
  },
  {
    id: 'hammer',
    styleName: '寒冰重锤',
    weaponSheet: 'items',
    weaponIdx: 8, // big red hammer
    specialName: '❄️ 极寒冲击波',
    ultName: '🔨 泰山震地大锤!!',
    color: '#a855f7',
    speed: 335,
    lightDmg: 11,
    lightRange: 110,
    specialDmg: 19,
  },
  {
    id: 'gunner',
    styleName: '雷电炮手',
    weaponSheet: 'items',
    weaponIdx: 10, // mace / energy
    specialName: '⚡ 雷电火球',
    ultName: '🚀 追踪导弹齐射!!',
    color: '#f43f5e',
    speed: 365,
    lightDmg: 8,
    lightRange: 102,
    specialDmg: 16,
  },
];

export const EXPR = {
  SMILE: 0,
  LAUGH: 1,
  SHOUT: 2,
  WINK: 3,
  COOL: 4,
  SURPRISED: 5,
  TENSE: 6,
  ANGRY: 7,
  SAD: 8,
  CELEBRATE: 9,
};
