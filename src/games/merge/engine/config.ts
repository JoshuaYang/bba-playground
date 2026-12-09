export const JAR_W = 460;
export const JAR_H = 590;
export const DANGER_Y = 92;
export const DROP_Y = 44;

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

export interface MergeTierDef {
  level: number;
  name: string;
  radius: number;
  points: number;
  color: string;
  bg: string;
  charSlot: number;
  expr: number;
}

export const MERGE_TIERS: MergeTierDef[] = [
  { level: 0, name: '小萌新', radius: 19, points: 2, color: '#38bdf8', bg: '#0c4a6e', charSlot: 0, expr: EXPR.SMILE },
  { level: 1, name: '眨眼怪', radius: 24, points: 4, color: '#4ade80', bg: '#14532d', charSlot: 1, expr: EXPR.WINK },
  { level: 2, name: '偷笑王', radius: 30, points: 8, color: '#facc15', bg: '#713f12', charSlot: 2, expr: EXPR.LAUGH },
  { level: 3, name: '紧张仔', radius: 37, points: 16, color: '#fb923c', bg: '#7c2d12', charSlot: 3, expr: EXPR.TENSE },
  { level: 4, name: '吃惊脸', radius: 45, points: 32, color: '#f472b6', bg: '#831843', charSlot: 0, expr: EXPR.SURPRISED },
  { level: 5, name: '酷炫哥', radius: 54, points: 64, color: '#a855f7', bg: '#581c87', charSlot: 1, expr: EXPR.COOL },
  { level: 6, name: '暴走怒', radius: 64, points: 128, color: '#ef4444', bg: '#7f1d1d', charSlot: 2, expr: EXPR.ANGRY },
  { level: 7, name: '狮吼功', radius: 75, points: 256, color: '#2dd4bf', bg: '#134e4a', charSlot: 3, expr: EXPR.SHOUT },
  { level: 8, name: '学霸王', radius: 86, points: 512, color: '#e2e8f0', bg: '#334155', charSlot: 0, expr: EXPR.CELEBRATE },
  { level: 9, name: '巨无霸同学', radius: 98, points: 1200, color: '#fde047', bg: '#854d0e', charSlot: 1, expr: EXPR.CELEBRATE },
];
