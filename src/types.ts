export type GameMode = '1p' | '2p';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type SpecialType = 'fireball' | 'thunder_dunk' | 'frost_wave' | 'mega_leap';

export interface CharacterConfig {
  id: string;
  name: string;
  nickname: string;
  number: string;
  sheet: string;
  jerseyColor: string;
  jerseySecondary: string;
  shortsColor: string;
  skinTone: string;
  shoeColor: string;
  special: SpecialType;
  specialName: string;
  specialDesc: string;
  stats: {
    speed: number;
    jump: number;
    shoot: number;
    defense: number;
  };
}

export interface PlayerMatchSummary {
  slot: 0 | 1;
  char: CharacterConfig;
  score: number;
  stats: {
    dunks: number;
    threes: number;
    blocks: number;
    steals: number;
  };
}

export interface MatchResult {
  winner: PlayerMatchSummary;
  loser: PlayerMatchSummary;
  p1: PlayerMatchSummary;
  p2: PlayerMatchSummary;
  isOvertime: boolean;
}
