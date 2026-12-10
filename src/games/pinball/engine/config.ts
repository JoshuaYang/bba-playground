export const BOARD_W = 960;
export const BOARD_H = 640;
export const COLS = 10;
export const ROWS = 8;
export const CELL_W = BOARD_W / COLS; // 96
export const CELL_H = 68;
export const TOP_OFFSET = 20;
export const LAUNCH_Y = BOARD_H - 34;
export const DANGER_ROW = 7; // reaching row 7 (y >= TOP_OFFSET + 7*CELL_H) ends the run
export const BALL_R = 17;
export const BALL_SPEED = 900;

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
