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

export type RushPlayersMode = '1p' | '2p';
export type RushTrackLength = 'short' | 'long';

export const CANVAS_W = 1080;
export const CANVAS_H = 560;
export const GROUND_Y = 468;

export const TRACK_DISTANCES: Record<RushTrackLength, { meters: number; pixels: number; label: string; desc: string }> = {
  short: {
    meters: 600,
    pixels: 12000,
    label: '🏃 教学楼短跑 (600m)',
    desc: '约 30 秒极速冲刺，一局定胜负',
  },
  long: {
    meters: 1200,
    pixels: 24000,
    label: '🏫 跨楼马拉松 (1200m)',
    desc: '约 60 秒道具拉锯，反转名场面拉满',
  },
};

export type PowerupId = 'banana' | 'bag' | 'spicy' | 'ice' | 'shield';

export interface PowerupDef {
  id: PowerupId;
  name: string;
  emoji: string;
  desc: string;
  color: string;
}

export const POWERUPS: Record<PowerupId, PowerupDef> = {
  banana: {
    id: 'banana',
    name: '连环香蕉皮',
    emoji: '🍌',
    desc: '往身后扔 2 根香蕉皮阴死后方对手',
    color: '#facc15',
  },
  bag: {
    id: 'bag',
    name: '飞天书包',
    emoji: '🎒',
    desc: '往前发射重磅书包砸翻领跑同学',
    color: '#38bdf8',
  },
  spicy: {
    id: 'spicy',
    name: '魔鬼辣条',
    emoji: '🌶️',
    desc: '2.6 秒喷火无敌狂飙，直接撞碎障碍',
    color: '#ef4444',
  },
  ice: {
    id: 'ice',
    name: '冰镇冰棒',
    emoji: '🧊',
    desc: '冰冻其他所有对手，脚底打滑减速',
    color: '#67e8f9',
  },
  shield: {
    id: 'shield',
    name: '卷纸护盾',
    emoji: '🧻',
    desc: '抵挡下一次绊倒或对手道具袭击',
    color: '#f8fafc',
  },
};

export const POWERUP_IDS: PowerupId[] = ['banana', 'bag', 'spicy', 'ice', 'shield'];

export type ObstacleKind =
  | 'banana'
  | 'bucket'
  | 'desk'
  | 'chalk' // high obstacle -> slide under!
  | 'boost' // speed pad
  | 'box'; // item box

export interface ObstacleMeta {
  kind: ObstacleKind;
  w: number;
  h: number;
  yOffset: number; // height above GROUND_Y (0 = resting on ground)
  emoji: string;
  label: string;
}

export const OBSTACLE_META: Record<ObstacleKind, ObstacleMeta> = {
  banana: { kind: 'banana', w: 44, h: 32, yOffset: 0, emoji: '🍌', label: '香蕉皮' },
  bucket: { kind: 'bucket', w: 50, h: 52, yOffset: 0, emoji: '🪣', label: '拖把桶' },
  desk: { kind: 'desk', w: 66, h: 74, yOffset: 0, emoji: '🪑', label: '歪课桌' },
  chalk: { kind: 'chalk', w: 86, h: 52, yOffset: 62, emoji: '📐', label: '↓ 滑铲' },
  boost: { kind: 'boost', w: 92, h: 16, yOffset: 0, emoji: '⚡', label: '加速带' },
  box: { kind: 'box', w: 48, h: 48, yOffset: 86, emoji: '🎁', label: '道具' },
};
