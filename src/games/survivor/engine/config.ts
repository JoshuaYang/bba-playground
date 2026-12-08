export const WORLD_SIZE = 3200;
export const TILE_SIZE = 128;
export const MATCH_WIN_TIME = 300; // 5 minutes (Boss spawns at 4:00)
export const BOSS_SPAWN_TIME = 240; // 4:00

export const SHEETS = {
  heroBody: { cols: 8, rows: 4, cell: 160 },
  slime: { cols: 8, rows: 4, cell: 128 },
  slimeKing: { cols: 8, rows: 4, cell: 192 },
  monsters: { cols: 4, rows: 3, cell: 160 },
  weapons: { cols: 4, rows: 4, cell: 160 },
  rpgIcons: { cols: 8, rows: 5, cell: 128 },
  props: { cols: 4, rows: 4, cell: 192 },
  vfx: { cols: 4, rows: 4, cell: 192 },
  tiles: { cols: 8, rows: 1, cell: 128 },
};

export interface WeaponDef {
  id: string;
  name: string;
  iconIdx: number; // index in weapons.webp (4x4)
  color: string;
  maxLevel: number;
  desc: string;
  levelDesc: (nextLv: number) => string;
}

// 10 distinct weapons mapped to weapons.webp (4x4 row-major)
export const WEAPON_DEFS: WeaponDef[] = [
  {
    id: 'fire_bball',
    name: '烈焰篮球',
    iconIdx: 0,
    color: '#fb923c',
    maxLevel: 5,
    desc: '发射燃烧篮球，穿透敌人并引发火花爆炸',
    levelDesc: (lv) => `Lv.${lv}: 伤害+28%，投射数量与穿透提升`,
  },
  {
    id: 'magic_book',
    name: '环绕魔法书',
    iconIdx: 1,
    color: '#c084fc',
    maxLevel: 5,
    desc: '魔法书绕身高速旋转，击退一切靠近的怪物',
    levelDesc: (lv) => `Lv.${lv}: 环绕书本+1，旋转半径与伤害提升`,
  },
  {
    id: 'laser_gun',
    name: '脉冲激光枪',
    iconIdx: 2,
    color: '#38bdf8',
    maxLevel: 5,
    desc: '高频发射高速激光束，精准点杀最近敌人',
    levelDesc: (lv) => `Lv.${lv}: 射速大幅加快，连发数+1`,
  },
  {
    id: 'katana',
    name: '疾风太刀',
    iconIdx: 3,
    color: '#60a5fa',
    maxLevel: 5,
    desc: '朝面对方向劈出大范围月牙刀光，高暴击横扫',
    levelDesc: (lv) => `Lv.${lv}: 刀光范围+25%，前后双向斩击`,
  },
  {
    id: 'drone',
    name: '自动无人机',
    iconIdx: 6,
    color: '#22d3ee',
    maxLevel: 5,
    desc: '召唤无人机绕身巡航，自动锁定周围目标扫射',
    levelDesc: (lv) => `Lv.${lv}: 无人机开火更快，高阶增加第2架`,
  },
  {
    id: 'boomerang',
    name: '回旋镖',
    iconIdx: 7,
    color: '#3b82f6',
    maxLevel: 5,
    desc: '投出穿透回旋镖，飞出后自动折返造成双倍打击',
    levelDesc: (lv) => `Lv.${lv}: 回旋镖数量+1，飞行距离与伤害提升`,
  },
  {
    id: 'poison_flask',
    name: '毒液烧瓶',
    iconIdx: 8,
    color: '#a3e635',
    maxLevel: 5,
    desc: '向怪群投掷毒液瓶，留下持续腐蚀毒雾区',
    levelDesc: (lv) => `Lv.${lv}: 毒雾范围与持续时间提升，伤害+30%`,
  },
  {
    id: 'lightning_staff',
    name: '雷霆法杖',
    iconIdx: 9,
    color: '#a855f7',
    maxLevel: 5,
    desc: '召唤天雷随机劈落，爆发大范围连锁雷电伤害',
    levelDesc: (lv) => `Lv.${lv}: 每次落雷+1道，落雷范围与威力提升`,
  },
  {
    id: 'rockets',
    name: '追踪导弹',
    iconIdx: 11,
    color: '#f43f5e',
    maxLevel: 5,
    desc: '发射自动追踪导弹，命中引发范围爆炸清屏',
    levelDesc: (lv) => `Lv.${lv}: 齐射导弹+1，爆炸半径与伤害提升`,
  },
  {
    id: 'guitar',
    name: '音波电吉他',
    iconIdx: 15,
    color: '#ec4899',
    maxLevel: 5,
    desc: '释放 360° 摇滚音波冲击波，震飞并伤害周围敌人',
    levelDesc: (lv) => `Lv.${lv}: 音波圈扩大，击退更猛且冷却缩短`,
  },
];

export interface PassiveDef {
  id: string;
  name: string;
  iconIdx: number; // index in rpg_icons.webp (8x5)
  color: string;
  maxLevel: number;
  desc: string;
}

// 8 passives mapped to rpg_icons.webp (8x5 row-major)
export const PASSIVE_DEFS: PassiveDef[] = [
  { id: 'might', name: '力量强化', iconIdx: 27, color: '#f97316', maxLevel: 5, desc: '所有武器伤害 +18%' },
  { id: 'haste', name: '极客代码 </>', iconIdx: 33, color: '#38bdf8', maxLevel: 5, desc: '全武器攻击冷却 -12%' },
  { id: 'speed', name: '飞翼跑鞋', iconIdx: 25, color: '#fb7185', maxLevel: 5, desc: '移动速度 +14%' },
  { id: 'magnet', name: '超级磁铁', iconIdx: 24, color: '#ef4444', maxLevel: 5, desc: '经验宝石吸取范围 +35%' },
  { id: 'maxhp', name: '体能训练', iconIdx: 28, color: '#22c55e', maxLevel: 5, desc: '最大生命 +25 并立刻回满30%血' },
  { id: 'shield', name: '能量护盾', iconIdx: 26, color: '#3b82f6', maxLevel: 5, desc: '受伤减免 +15%，并周期性生成护盾' },
  { id: 'crit', name: '幸运四叶草', iconIdx: 39, color: '#4ade80', maxLevel: 5, desc: '暴击率 +10%，暴击伤害 +25%' },
  { id: 'area', name: '火焰扩散', iconIdx: 36, color: '#facc15', maxLevel: 5, desc: '技能与爆炸范围 +16%' },
];

export interface EnemyArchetype {
  id: string;
  name: string;
  sheet: 'slime' | 'monsters';
  iconIdx: number; // for monsters.webp (4x3)
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  drawSize: number;
  xp: number;
  ranged?: boolean;
}

// 12 enemy types mapped to slime.webp + monsters.webp (4x3)
export const ENEMY_TYPES: Record<string, EnemyArchetype> = {
  slime: { id: 'slime', name: '蓝史莱姆', sheet: 'slime', iconIdx: 0, hp: 28, speed: 92, damage: 8, radius: 22, drawSize: 66, xp: 6 },
  bat: { id: 'bat', name: '紫蝙蝠', sheet: 'monsters', iconIdx: 1, hp: 22, speed: 155, damage: 9, radius: 20, drawSize: 64, xp: 7 },
  book: { id: 'book', name: '魔法课本', sheet: 'monsters', iconIdx: 2, hp: 46, speed: 108, damage: 11, radius: 24, drawSize: 72, xp: 10 },
  exam: { id: 'exam', name: '100分试卷', sheet: 'monsters', iconIdx: 3, hp: 38, speed: 138, damage: 12, radius: 24, drawSize: 76, xp: 12 },
  robot: { id: 'robot', name: '巡逻机器人', sheet: 'monsters', iconIdx: 4, hp: 72, speed: 112, damage: 14, radius: 26, drawSize: 78, xp: 16 },
  virus: { id: 'virus', name: '紫毒病毒', sheet: 'monsters', iconIdx: 5, hp: 56, speed: 125, damage: 13, radius: 24, drawSize: 74, xp: 14 },
  ghost: { id: 'ghost', name: '校园幽灵', sheet: 'monsters', iconIdx: 6, hp: 48, speed: 142, damage: 13, radius: 24, drawSize: 74, xp: 14 },
  plant: { id: 'plant', name: '食人花', sheet: 'monsters', iconIdx: 7, hp: 92, speed: 82, damage: 16, radius: 28, drawSize: 82, xp: 18 },
  mushroom: { id: 'mushroom', name: '毒蘑菇', sheet: 'monsters', iconIdx: 8, hp: 64, speed: 96, damage: 12, radius: 24, drawSize: 70, xp: 13 },
  skeleton: { id: 'skeleton', name: '骷髅剑士', sheet: 'monsters', iconIdx: 9, hp: 105, speed: 118, damage: 17, radius: 26, drawSize: 82, xp: 22 },
  turret: { id: 'turret', name: '黄蜂炮台', sheet: 'monsters', iconIdx: 10, hp: 110, speed: 68, damage: 15, radius: 28, drawSize: 84, xp: 24, ranged: true },
  golem: { id: 'golem', name: '冰晶巨像', sheet: 'monsters', iconIdx: 11, hp: 220, speed: 74, damage: 24, radius: 34, drawSize: 102, xp: 38 },
};

export const WEAPON_BY_ID = Object.fromEntries(WEAPON_DEFS.map((w) => [w.id, w]));
export const PASSIVE_BY_ID = Object.fromEntries(PASSIVE_DEFS.map((p) => [p.id, p]));
