export const GRID_COLS = 13;
export const GRID_ROWS = 11;
export const TILE_PX = 64;
export const BOARD_W = GRID_COLS * TILE_PX; // 832
export const BOARD_H = GRID_ROWS * TILE_PX; // 704

export const MATCH_DURATION = 120; // 2:00
export const SUDDEN_DEATH_TIME = 35; // last 35s spiral crush

export const BOMB_FUSE = 2.3;
export const BLAST_DURATION = 0.48;

export type BomberMode = '1p_ffa' | '2p_ffa' | '2p_duel';

export type PowerupKind = 'bomb_up' | 'fire_up' | 'speed_up' | 'kick' | 'shield' | 'pierce' | 'super_gold';

export interface PowerupDef {
  kind: PowerupKind;
  name: string;
  short: string;
  itemIdx: number; // index in assets/items.webp (7x3, cell 160)
  color: string;
  weight: number;
}

export const POWERUP_DEFS: PowerupDef[] = [
  { kind: 'bomb_up', name: '炸弹 +1', short: '+弹', itemIdx: 13, color: '#94a3b8', weight: 26 },
  { kind: 'fire_up', name: '火力 +1', short: '+火', itemIdx: 0, color: '#fb923c', weight: 26 },
  { kind: 'speed_up', name: '飞翼加速', short: '+速', itemIdx: 15, color: '#f43f5e', weight: 20 },
  { kind: 'shield', name: '防护盾', short: '护盾', itemIdx: 14, color: '#38bdf8', weight: 10 },
  { kind: 'kick', name: '踢弹神脚', short: '踢弹', itemIdx: 6, color: '#f97316', weight: 10 },
  { kind: 'pierce', name: '雷电穿刺', short: '穿墙', itemIdx: 2, color: '#a855f7', weight: 5 },
  { kind: 'super_gold', name: '双倍金球', short: '超级', itemIdx: 3, color: '#facc15', weight: 3 },
];

export const POWERUP_BY_KIND: Record<PowerupKind, PowerupDef> = Object.fromEntries(
  POWERUP_DEFS.map((p) => [p.kind, p])
) as Record<PowerupKind, PowerupDef>;

export const PLAYER_SLOT_COLORS = ['#fb923c', '#38bdf8', '#a855f7', '#4ade80'];

export const SPAWN_CORNERS: Array<{ c: number; r: number }> = [
  { c: 1, r: 1 },
  { c: GRID_COLS - 2, r: GRID_ROWS - 2 },
  { c: GRID_COLS - 2, r: 1 },
  { c: 1, r: GRID_ROWS - 2 },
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
