export const STAGE_W = 960;
export const STAGE_H = 600;
export const SURFACE_Y = 122;
export const WINCH_X = STAGE_W / 2;
export const WINCH_Y = 96;
export const STAGE_DURATION = 55; // seconds per level

export type ShopItemId = 'strength' | 'dynamite' | 'clover' | 'polish';

export interface ShopItemDef {
  id: ShopItemId;
  name: string;
  desc: string;
  cost: number;
  emoji: string;
  color: string;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  {
    id: 'strength',
    name: '大力药水',
    desc: '下一关拉取重物速度大幅提升（×1.85）',
    cost: 220,
    emoji: '🧪',
    color: '#4ade80',
  },
  {
    id: 'dynamite',
    name: '随身炸药',
    desc: '抓到垃圾大石头时按 E / ↑ 瞬间炸掉秒收钩',
    cost: 160,
    emoji: '🧨',
    color: '#fb7185',
  },
  {
    id: 'clover',
    name: '幸运草',
    desc: '下一关盲盒宝箱必出大奖且全宝物价值 +20%',
    cost: 260,
    emoji: '🍀',
    color: '#facc15',
  },
  {
    id: 'polish',
    name: '钻石抛光剂',
    desc: '下一关极品蓝钻价值翻倍（+$450）',
    cost: 300,
    emoji: '💎',
    color: '#38bdf8',
  },
];

export function getStageTarget(stage: number): number {
  return Math.round(650 + (stage - 1) * 580 + (stage - 1) * (stage - 1) * 140);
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
