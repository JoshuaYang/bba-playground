export type CardTarget = 'single' | 'all' | 'self';
export type CardType = 'attack' | 'skill' | 'power';

export interface CardDef {
  id: string;
  name: string;
  cost: number;
  type: CardType;
  target: CardTarget;
  desc: string;
  sheet: 'items' | 'weapons' | 'rpgIcons';
  iconIdx: number;
  color: string;
  // Effects
  damage?: number;
  hits?: number;
  block?: number;
  draw?: number;
  energy?: number;
  nextEnergy?: number;
  heal?: number;
  strength?: number;
  vulnerable?: number;
  poison?: number;
  freeze?: boolean;
  exhaust?: boolean;
}

export const CARD_DEFS: CardDef[] = [
  // Starter cards
  {
    id: 'glove_strike',
    name: '拳套重击',
    cost: 1,
    type: 'attack',
    target: 'single',
    desc: '对目标造成 7 点伤害',
    sheet: 'items',
    iconIdx: 7,
    color: '#ef4444',
    damage: 7,
  },
  {
    id: 'bball_shield',
    name: '篮球护盾',
    cost: 1,
    type: 'skill',
    target: 'self',
    desc: '获得 6 点护盾',
    sheet: 'items',
    iconIdx: 14,
    color: '#38bdf8',
    block: 6,
  },
  {
    id: 'hammer_smash',
    name: '大红木锤',
    cost: 2,
    type: 'attack',
    target: 'single',
    desc: '造成 13 点伤害，施加 2 回合易伤',
    sheet: 'items',
    iconIdx: 8,
    color: '#f97316',
    damage: 13,
    vulnerable: 2,
  },
  {
    id: 'energy_potion',
    name: '能量药水',
    cost: 0,
    type: 'skill',
    target: 'self',
    desc: '抽 1 张牌，能量 +1',
    sheet: 'items',
    iconIdx: 12,
    color: '#22c55e',
    draw: 1,
    energy: 1,
  },

  // Draftable reward cards
  {
    id: 'fire_bball',
    name: '烈焰投篮',
    cost: 1,
    type: 'attack',
    target: 'all',
    desc: '对全体敌人造成 9 点伤害',
    sheet: 'weapons',
    iconIdx: 0,
    color: '#fb923c',
    damage: 9,
  },
  {
    id: 'lightning_combo',
    name: '雷霆二连',
    cost: 1,
    type: 'attack',
    target: 'single',
    desc: '造成 5 点伤害 × 2 次（双倍享受力量）',
    sheet: 'weapons',
    iconIdx: 9,
    color: '#a855f7',
    damage: 5,
    hits: 2,
  },
  {
    id: 'ice_freeze',
    name: '极寒冰块',
    cost: 2,
    type: 'attack',
    target: 'single',
    desc: '造成 9 点伤害，冰冻目标使其跳过下回合！',
    sheet: 'items',
    iconIdx: 18,
    color: '#22d3ee',
    damage: 9,
    freeze: true,
  },
  {
    id: 'banana_draw',
    name: '香蕉皮战术',
    cost: 1,
    type: 'skill',
    target: 'self',
    desc: '获得 5 点护盾，抽 2 张牌',
    sheet: 'items',
    iconIdx: 11,
    color: '#facc15',
    block: 5,
    draw: 2,
  },
  {
    id: 'mace_crit',
    name: '流星重锤',
    cost: 2,
    type: 'attack',
    target: 'single',
    desc: '对单体造成 20 点巨额伤害',
    sheet: 'items',
    iconIdx: 10,
    color: '#f43f5e',
    damage: 20,
  },
  {
    id: 'fortress',
    name: '绝对防线',
    cost: 2,
    type: 'skill',
    target: 'self',
    desc: '获得 16 点护盾，下回合能量 +1',
    sheet: 'rpgIcons',
    iconIdx: 24,
    color: '#60a5fa',
    block: 16,
    nextEnergy: 1,
  },
  {
    id: 'poison_flask',
    name: '毒液烧瓶',
    cost: 1,
    type: 'skill',
    target: 'all',
    desc: '对全体敌人施加 5 层剧毒',
    sheet: 'weapons',
    iconIdx: 8,
    color: '#a3e635',
    poison: 5,
  },
  {
    id: 'rocket_aoe',
    name: '追踪导弹',
    cost: 2,
    type: 'attack',
    target: 'all',
    desc: '轰炸全体敌人造成 15 点伤害',
    sheet: 'weapons',
    iconIdx: 11,
    color: '#fb7185',
    damage: 15,
  },
  {
    id: 'guitar_power',
    name: '摇滚战歌',
    cost: 1,
    type: 'power',
    target: 'self',
    desc: '本场战斗永久 +3 力量（消耗）',
    sheet: 'weapons',
    iconIdx: 15,
    color: '#ec4899',
    strength: 3,
    exhaust: true,
  },
  {
    id: 'katana_zero',
    name: '疾风快斩',
    cost: 0,
    type: 'attack',
    target: 'single',
    desc: '0 费造成 5 点伤害并抽 1 张牌',
    sheet: 'weapons',
    iconIdx: 3,
    color: '#38bdf8',
    damage: 5,
    draw: 1,
  },
  {
    id: 'hourglass',
    name: '时间沙漏',
    cost: 1,
    type: 'skill',
    target: 'all',
    desc: '全体敌人施加 2 回合易伤，抽 1 张牌',
    sheet: 'items',
    iconIdx: 20,
    color: '#eab308',
    vulnerable: 2,
    draw: 1,
  },
  {
    id: 'medkit',
    name: '超级急救包',
    cost: 1,
    type: 'skill',
    target: 'self',
    desc: '回复 12 生命 + 6 护盾（消耗）',
    sheet: 'rpgIcons',
    iconIdx: 17,
    color: '#4ade80',
    heal: 12,
    block: 6,
    exhaust: true,
  },
];

export const CARD_BY_ID: Record<string, CardDef> = Object.fromEntries(
  CARD_DEFS.map((c) => [c.id, c])
);

export const STARTER_DECK_IDS = [
  'glove_strike',
  'glove_strike',
  'glove_strike',
  'glove_strike',
  'bball_shield',
  'bball_shield',
  'bball_shield',
  'bball_shield',
  'hammer_smash',
  'energy_potion',
];

export const REWARD_CARD_IDS = CARD_DEFS.slice(4).map((c) => c.id);

export interface CardEnemyArch {
  id: string;
  name: string;
  sheet: 'slime' | 'monsters' | 'slimeKing';
  iconIdx: number;
  baseHp: number;
  baseAtk: number;
  isBoss?: boolean;
}

export const CARD_ENEMIES: Record<string, CardEnemyArch> = {
  slime: { id: 'slime', name: '蓝史莱姆', sheet: 'slime', iconIdx: 0, baseHp: 28, baseAtk: 7 },
  exam: { id: 'exam', name: '100分试卷怪', sheet: 'monsters', iconIdx: 0, baseHp: 34, baseAtk: 9 },
  book: { id: 'book', name: '作业本怪', sheet: 'monsters', iconIdx: 1, baseHp: 42, baseAtk: 8 },
  ghost: { id: 'ghost', name: '摸鱼幽灵', sheet: 'monsters', iconIdx: 5, baseHp: 38, baseAtk: 11 },
  robot: { id: 'robot', name: '铁甲机器人', sheet: 'monsters', iconIdx: 3, baseHp: 64, baseAtk: 13 },
  golem: { id: 'golem', name: '重装石头人', sheet: 'monsters', iconIdx: 9, baseHp: 78, baseAtk: 14 },
  boss: { id: 'boss', name: '👑 史莱姆王', sheet: 'slimeKing', iconIdx: 0, baseHp: 135, baseAtk: 16, isBoss: true },
};

export function getFloorEncounter(floor: number): string[] {
  const mod = ((floor - 1) % 5) + 1;
  if (mod === 1) return ['slime', 'slime'];
  if (mod === 2) return ['exam', 'book'];
  if (mod === 3) return ['robot', 'ghost'];
  if (mod === 4) return ['golem', 'exam'];
  return ['boss', 'slime'];
}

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
