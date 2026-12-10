export type TileKind = 'start' | 'property' | 'chance' | 'tax' | 'detention' | 'lottery' | 'goto_detention' | 'slip';

export interface BoardTile {
  index: number;
  name: string;
  kind: TileKind;
  emoji: string;
  gridRow: number; // 0..6
  gridCol: number; // 0..6
  group?: 'study' | 'food' | 'sport' | 'vip';
  groupColor?: string;
  price?: number;
  baseRent?: number;
}

export type MonopolyItemKind = 'bomb' | 'banana' | 'magnet' | 'dice';

export interface MonopolyItemDef {
  kind: MonopolyItemKind;
  name: string;
  emoji: string;
  desc: string;
  color: string;
}

export const MONOPOLY_ITEMS: Record<MonopolyItemKind, MonopolyItemDef> = {
  bomb: {
    kind: 'bomb',
    name: '拆迁炸弹',
    emoji: '💣',
    desc: '炸毁任意对手一块地盘（降1级，1级直接变空地）',
    color: '#fb7185',
  },
  banana: {
    kind: 'banana',
    name: '香蕉皮',
    emoji: '🍌',
    desc: '在当前格埋下陷阱，下个踩中的对手滑退2格并赔 $80',
    color: '#facc15',
  },
  magnet: {
    kind: 'magnet',
    name: '超级磁铁',
    emoji: '🧲',
    desc: '直接从当前最有钱的对手口袋吸走 $130',
    color: '#f87171',
  },
  dice: {
    kind: 'dice',
    name: '遥控骰子',
    emoji: '🎯',
    desc: '本回合自选点数 1~6，精准落点抢地或躲高租',
    color: '#38bdf8',
  },
};

export const ITEM_KEYS: MonopolyItemKind[] = ['bomb', 'banana', 'magnet', 'dice'];

export const MAX_ROUNDS = 15;
export const START_CASH = 1200;
export const PASS_START_BONUS = 220;
export const PLAYER_COLORS = ['#fb923c', '#38bdf8', '#c084fc', '#4ade80'];

// 24 perimeter tiles clockwise starting at bottom-right (row 6, col 6)
const RAW_TILES: Array<Omit<BoardTile, 'index' | 'gridRow' | 'gridCol'>> = [
  // Bottom row: col 6 -> 0 (row 6)
  { name: '校门起点', kind: 'start', emoji: '🏁' },
  { name: '语文角', kind: 'property', emoji: '📖', group: 'study', groupColor: '#38bdf8', price: 100, baseRent: 35 },
  { name: '校园奇遇', kind: 'chance', emoji: '❓' },
  { name: '数学实验室', kind: 'property', emoji: '📐', group: 'study', groupColor: '#38bdf8', price: 120, baseRent: 45 },
  { name: '英语广播站', kind: 'property', emoji: '🎙️', group: 'study', groupColor: '#38bdf8', price: 140, baseRent: 55 },
  { name: '缴纳班费', kind: 'tax', emoji: '📝' },
  { name: '教导处', kind: 'detention', emoji: '🚔' },

  // Left col: row 5 -> 0 (col 0)
  { name: '校门烤肠摊', kind: 'property', emoji: '🌭', group: 'food', groupColor: '#f59e0b', price: 160, baseRent: 65 },
  { name: '课间小卖部', kind: 'property', emoji: '🧃', group: 'food', groupColor: '#f59e0b', price: 180, baseRent: 75 },
  { name: '校园奇遇', kind: 'chance', emoji: '❓' },
  { name: '豪华大食堂', kind: 'property', emoji: '🍱', group: 'food', groupColor: '#f59e0b', price: 210, baseRent: 85 },
  { name: '奶茶秘密基地', kind: 'property', emoji: '🧋', group: 'food', groupColor: '#f59e0b', price: 230, baseRent: 95 },
  { name: '课间大抽奖', kind: 'lottery', emoji: '🎁' },

  // Top row: col 1 -> 6 (row 0)
  { name: '乒乓球台', kind: 'property', emoji: '🏓', group: 'sport', groupColor: '#10b981', price: 240, baseRent: 100 },
  { name: '校园奇遇', kind: 'chance', emoji: '❓' },
  { name: '篮球半场', kind: 'property', emoji: '🏀', group: 'sport', groupColor: '#10b981', price: 270, baseRent: 115 },
  { name: '绿茵足球场', kind: 'property', emoji: '⚽', group: 'sport', groupColor: '#10b981', price: 300, baseRent: 130 },
  { name: '香蕉皮弯道', kind: 'slip', emoji: '🍌' },
  { name: '抓去值日!', kind: 'goto_detention', emoji: '🧹' },

  // Right col: row 1 -> 5 (col 6)
  { name: '室内体育馆', kind: 'property', emoji: '🏟️', group: 'sport', groupColor: '#10b981', price: 320, baseRent: 140 },
  { name: '电脑机房', kind: 'property', emoji: '💻', group: 'vip', groupColor: '#a855f7', price: 360, baseRent: 160 },
  { name: '校园奇遇', kind: 'chance', emoji: '❓' },
  { name: '天台秘密基地', kind: 'property', emoji: '🌇', group: 'vip', groupColor: '#a855f7', price: 400, baseRent: 185 },
  { name: '校长办公室', kind: 'property', emoji: '👑', group: 'vip', groupColor: '#a855f7', price: 450, baseRent: 220 },
];

function indexToCoords(i: number): { gridRow: number; gridCol: number } {
  if (i <= 6) return { gridRow: 6, gridCol: 6 - i };
  if (i <= 12) return { gridRow: 6 - (i - 6), gridCol: 0 };
  if (i <= 18) return { gridRow: 0, gridCol: i - 12 };
  return { gridRow: i - 18, gridCol: 6 };
}

export const BOARD_TILES: BoardTile[] = RAW_TILES.map((t, index) => ({
  ...t,
  index,
  ...indexToCoords(index),
}));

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
