export const EXPR = {
  SMILE: 0,
  LAUGH: 1,
  SHOUT: 2,
  WINK: 3,
  COOL: 4,
  SURPRISE: 5,
  NERVOUS: 6,
  ANGRY: 7,
  SAD: 8,
  CELEBRATE: 9,
} as const;

export type TossMode = '1p' | '2p';
export type TossDifficulty = 'easy' | 'normal' | 'hard';

export const CANVAS_W = 1080;
export const CANVAS_H = 560;
export const GROUND_Y = 482;

export const LEFT_PLAYER_X = 160;
export const RIGHT_PLAYER_X = 920;
export const PLAYER_BASE_Y = GROUND_Y;

// Center school divider wall (bookstack / podium wall)
export const WALL_X = CANVAS_W / 2;
export const WALL_W = 68;
export const WALL_H = 190;

export const MAX_HP = 100;
export const GRAVITY = 780;
export const MIN_POWER_SPEED = 320;
export const MAX_POWER_SPEED = 980;
export const MAX_WIND = 180; // px/s^2 horizontal acceleration

export type AmmoId = 'eraser' | 'basketball' | 'stinky_sock';

export interface AmmoDef {
  id: AmmoId;
  name: string;
  emoji: string;
  damage: number;
  gravityScale: number;
  windScale: number;
  radius: number;
  desc: string;
  color: string;
}

export const AMMOS: Record<AmmoId, AmmoDef> = {
  eraser: {
    id: 'eraser',
    name: '黑板擦',
    emoji: '🧽',
    damage: 22,
    gravityScale: 1.0,
    windScale: 1.0,
    radius: 17,
    desc: '均衡稳定，命中炸出粉笔灰',
    color: '#fde047',
  },
  basketball: {
    id: 'basketball',
    name: '铁篮球',
    emoji: '🏀',
    damage: 28,
    gravityScale: 1.28,
    windScale: 0.45,
    radius: 20,
    desc: '抗风高伤害，但沉重飞得近',
    color: '#fb923c',
  },
  stinky_sock: {
    id: 'stinky_sock',
    name: '陈年臭袜',
    emoji: '🧦',
    damage: 21,
    gravityScale: 0.78,
    windScale: 1.65,
    radius: 17,
    desc: '轻飘易受风影响，顺风神技',
    color: '#a3e635',
  },
};

export const AMMO_LIST: AmmoDef[] = [AMMOS.eraser, AMMOS.basketball, AMMOS.stinky_sock];

export type SkillId = 'double' | 'mega' | 'triple' | 'heal';

export interface SkillDef {
  id: SkillId;
  name: string;
  emoji: string;
  desc: string;
  usesPerMatch: number;
  color: string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  double: {
    id: 'double',
    name: '二连砸',
    emoji: '✌️',
    desc: '连续扔出 2 发',
    usesPerMatch: 2,
    color: '#38bdf8',
  },
  mega: {
    id: 'mega',
    name: '巨无霸',
    emoji: '💥',
    desc: '体积×2，伤害+65%',
    usesPerMatch: 2,
    color: '#ef4444',
  },
  triple: {
    id: 'triple',
    name: '三连散射',
    emoji: '🔱',
    desc: '扇形齐射 3 发覆盖打击',
    usesPerMatch: 1,
    color: '#c084fc',
  },
  heal: {
    id: 'heal',
    name: '偷吃辣条',
    emoji: '🩹',
    desc: '立刻回血 +28 HP（占本回合）',
    usesPerMatch: 2,
    color: '#4ade80',
  },
};

export const SKILL_IDS: SkillId[] = ['double', 'mega', 'triple', 'heal'];
