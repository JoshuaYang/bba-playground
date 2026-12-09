export const GRID_COLS = 14;
export const GRID_ROWS = 9;
export const TILE_PX = 64;
export const BOARD_W = GRID_COLS * TILE_PX; // 896
export const BOARD_H = GRID_ROWS * TILE_PX; // 576

export const STANDARD_WAVES = 10;
export const START_GOLD = 220;
export const START_LIVES = 20;

// Winding S-curve road through the campus lawn (grid coords)
export const PATH_WAYPOINTS: Array<{ c: number; r: number }> = [
  { c: 0, r: 1 },
  { c: 4, r: 1 },
  { c: 4, r: 7 },
  { c: 8, r: 7 },
  { c: 8, r: 2 },
  { c: 11, r: 2 },
  { c: 11, r: 6 },
  { c: 13, r: 6 },
];

export type TowerKind = 'fire' | 'frost' | 'lightning' | 'rocket';

export interface TowerDef {
  kind: TowerKind;
  name: string;
  desc: string;
  weaponIdx: number; // index in weapons.webp (4x4, cell 160)
  charSlot: number; // maps to roster[charSlot % roster.length]
  cost: number;
  upgradeCosts: [number, number]; // Lv1->2, Lv2->3
  range: [number, number, number];
  damage: [number, number, number];
  cooldown: [number, number, number];
  color: string;
}

export const TOWER_DEFS: TowerDef[] = [
  {
    kind: 'fire',
    name: '烈焰射手',
    desc: '高频发射烈焰球，性价比最高的单体/小范围输出',
    weaponIdx: 0,
    charSlot: 0,
    cost: 70,
    upgradeCosts: [85, 130],
    range: [175, 200, 230],
    damage: [24, 42, 72],
    cooldown: [0.58, 0.46, 0.36],
    color: '#fb923c',
  },
  {
    kind: 'frost',
    name: '寒冰法师',
    desc: '发射冰霜弹范围减速 45%，拖住高速怪群',
    weaponIdx: 1,
    charSlot: 1,
    cost: 90,
    upgradeCosts: [100, 150],
    range: [165, 190, 215],
    damage: [16, 28, 46],
    cooldown: [0.95, 0.8, 0.65],
    color: '#38bdf8',
  },
  {
    kind: 'lightning',
    name: '雷电法王',
    desc: '瞬发连锁闪电同时弹射 3~5 名敌人，清小怪神塔',
    weaponIdx: 9,
    charSlot: 2,
    cost: 120,
    upgradeCosts: [130, 190],
    range: [195, 225, 260],
    damage: [26, 46, 78],
    cooldown: [0.92, 0.78, 0.64],
    color: '#a855f7',
  },
  {
    kind: 'rocket',
    name: '重炮轰炸',
    desc: '超远射程追踪导弹，大范围爆炸轰碎重甲与 Boss',
    weaponIdx: 11,
    charSlot: 3,
    cost: 150,
    upgradeCosts: [160, 230],
    range: [240, 275, 315],
    damage: [58, 105, 180],
    cooldown: [1.55, 1.32, 1.08],
    color: '#f43f5e',
  },
];

export const TOWER_BY_KIND: Record<TowerKind, TowerDef> = Object.fromEntries(
  TOWER_DEFS.map((t) => [t.kind, t])
) as Record<TowerKind, TowerDef>;

export interface TdEnemyArch {
  id: string;
  name: string;
  sheet: 'slime' | 'monsters' | 'slimeKing';
  iconIdx: number;
  hp: number;
  speed: number;
  gold: number;
  livesCost: number;
  drawSize: number;
  isBoss?: boolean;
}

export const TD_ENEMIES: Record<string, TdEnemyArch> = {
  slime: {
    id: 'slime',
    name: '蓝史莱姆',
    sheet: 'slime',
    iconIdx: 0,
    hp: 62,
    speed: 74,
    gold: 10,
    livesCost: 1,
    drawSize: 52,
  },
  exam: {
    id: 'exam',
    name: '试卷怪',
    sheet: 'monsters',
    iconIdx: 0,
    hp: 48,
    speed: 108,
    gold: 11,
    livesCost: 1,
    drawSize: 50,
  },
  book: {
    id: 'book',
    name: '作业本怪',
    sheet: 'monsters',
    iconIdx: 1,
    hp: 105,
    speed: 76,
    gold: 14,
    livesCost: 1,
    drawSize: 54,
  },
  ghost: {
    id: 'ghost',
    name: '疾风幽灵',
    sheet: 'monsters',
    iconIdx: 5,
    hp: 82,
    speed: 126,
    gold: 16,
    livesCost: 1,
    drawSize: 54,
  },
  robot: {
    id: 'robot',
    name: '铁甲机器人',
    sheet: 'monsters',
    iconIdx: 3,
    hp: 240,
    speed: 58,
    gold: 24,
    livesCost: 2,
    drawSize: 64,
  },
  golem: {
    id: 'golem',
    name: '重装石头人',
    sheet: 'monsters',
    iconIdx: 9,
    hp: 420,
    speed: 48,
    gold: 34,
    livesCost: 2,
    drawSize: 70,
  },
  boss: {
    id: 'boss',
    name: '史莱姆王 Boss',
    sheet: 'slimeKing',
    iconIdx: 0,
    hp: 1450,
    speed: 46,
    gold: 140,
    livesCost: 5,
    drawSize: 96,
    isBoss: true,
  },
};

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
