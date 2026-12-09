export const ARENA_RADIUS = 1350;
export const TIMED_DURATION = 90; // 90s timed showdown

export type SnakeMode = 'timed' | 'endless';

export type SnakePowerupKind = 'magnet' | 'shield' | 'nitro' | 'frost';

export interface SnakePowerupDef {
  kind: SnakePowerupKind;
  name: string;
  short: string;
  itemIdx: number; // index in assets/items.webp (7x3, cell 160)
  color: string;
  duration: number;
}

export const SNAKE_POWERUPS: SnakePowerupDef[] = [
  { kind: 'magnet', name: '超级磁铁', short: '磁吸', itemIdx: 4, color: '#f87171', duration: 6.5 },
  { kind: 'shield', name: '防护盾', short: '护盾', itemIdx: 14, color: '#38bdf8', duration: 10 },
  { kind: 'nitro', name: '无限氮气', short: '氮气', itemIdx: 6, color: '#fb923c', duration: 5.5 },
  { kind: 'frost', name: '冰霜风暴', short: '冰冻', itemIdx: 18, color: '#22d3ee', duration: 4.5 },
];

export const SNAKE_POWERUP_BY_KIND: Record<SnakePowerupKind, SnakePowerupDef> = Object.fromEntries(
  SNAKE_POWERUPS.map((p) => [p.kind, p])
) as Record<SnakePowerupKind, SnakePowerupDef>;

export const SNAKE_PALETTES = [
  ['#fb923c', '#f97316', '#fde047'], // Solar Orange
  ['#38bdf8', '#2563eb', '#a5f3fc'], // Cyber Cyan
  ['#34d399', '#059669', '#bef264'], // Emerald Lime
  ['#c084fc', '#7c3aed', '#f472b6'], // Neon Purple
  ['#fb7185', '#e11d48', '#fda4af'], // Rose Crimson
  ['#facc15', '#ea580c', '#fef08a'], // Gold Flame
  ['#2dd4bf', '#0284c7', '#99f6e4'], // Ocean Mint
  ['#f472b6', '#db2777', '#fbcfe8'], // Bubblegum Pink
];

export const AI_NICKNAMES = [
  '闪电卷王',
  '食堂干饭王',
  '截杀大师',
  '秋名山蛇神',
  '摸鱼小霸王',
  '绝地反杀手',
  '暴走大胃王',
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
