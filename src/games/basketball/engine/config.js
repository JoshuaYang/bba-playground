export const GAME_W = 1280;
export const GAME_H = 720;

export const COURT = {
  floorY: 616,
  leftWall: 36,
  rightWall: 1244,
  centerX: 640,
  threePtDist: 350, // distance from hoop X for 3-pointer
};

export const HOOPS = {
  // Left hoop: P2 attacks this hoop, P1 defends it
  left: {
    side: 'left',
    rimX: 148,
    rimY: 320,
    rimRadius: 34,
    boardX: 98,
    boardTop: 222,
    boardBottom: 346,
    postX: 62,
  },
  // Right hoop: P1 attacks this hoop, P2 defends it
  right: {
    side: 'right',
    rimX: 1132,
    rimY: 320,
    rimRadius: 34,
    boardX: 1182,
    boardTop: 222,
    boardBottom: 346,
    postX: 1218,
  },
};

export const PHYSICS = {
  gravity: 2150,
  ballGravity: 1550,
  ballRadius: 24,
  ballRestitution: 0.76,
  ballAirDrag: 0.9985,
  playerBaseSpeed: 410,
  playerJumpVel: -820,
  dashSpeed: 980,
  dashDuration: 0.18,
  dashCooldown: 1.25,
  stealCooldown: 0.55,
  stunDuration: 0.48,
};

// 2x5 Head Sprite Sheet Layout (1280x512, 256x256 per cell)
export const HEAD_SHEET = {
  cols: 5,
  rows: 2,
  cellSize: 256,
};

export const EXPR = {
  NEUTRAL: 0, // 常态、移动、运球
  HAPPY: 1, // 2分得分
  ROAR: 2, // 暴扣、释放必杀
  WINK: 3, // 三分命中
  COOL: 4, // 连续得分 / On Fire
  SURPRISED: 5, // 被抢断
  NERVOUS: 6, // 最后 10 秒 / 加时
  ANGRY: 7, // 被盖帽 / 撞击
  SAD: 8, // 投篮打铁 / 输球
  CELEBRATE: 9, // 赢得比赛（含握拳手势，用于结算大头贴）
};

export const SPECIAL_LABELS = {
  fireball: { name: '烈焰流星', color: '#ff5722', icon: '🔥' },
  thunder_dunk: { name: '闪电暴扣', color: '#3b82f6', icon: '⚡' },
  frost_wave: { name: '冰霜冲击', color: '#06b6d4', icon: '❄️' },
  mega_leap: { name: '引力狂飙', color: '#10b981', icon: '🌀' },
};
