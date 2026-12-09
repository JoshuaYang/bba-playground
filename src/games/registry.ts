import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export interface GameComponentProps {
  onExit: () => void;
}

export interface GameMeta {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  emoji: string;
  tags: string[];
  players: string;
  gradient: string;
  accent: string;
  status: 'ready' | 'coming_soon';
  component?: LazyExoticComponent<ComponentType<GameComponentProps>>;
}

export const GAME_REGISTRY: GameMeta[] = [
  {
    id: 'basketball',
    title: '热血大头篮球',
    subtitle: 'CRAZY BALL',
    description: '21种武器道具大混战、暴扣拆篮筐、踩头杀、日式漫画必杀特写与最后15秒双倍疯狂时刻！',
    emoji: '🏀',
    players: '1P / 2P 同屏',
    tags: ['21 道具混战', '暴扣拆框', '必杀特写'],
    gradient: 'from-orange-500 via-rose-500 to-purple-700',
    accent: '#fb923c',
    status: 'ready',
    component: lazy(() => import('./basketball/BasketballGame.tsx')),
  },
  {
    id: 'survivor',
    title: '校园大头幸存者',
    subtitle: 'CRAZY SURVIVOR',
    description: '吸血鬼幸存者风格割草肉鸽！10把炫彩武器 + 8种被动，迎战100分试卷潮与史莱姆王Boss！',
    emoji: '⚔️',
    players: '单人割草肉鸽',
    tags: ['10 把炫彩武器', '100分试卷潮', '史莱姆王 Boss'],
    gradient: 'from-emerald-500 via-teal-600 to-cyan-800',
    accent: '#34d399',
    status: 'ready',
    component: lazy(() => import('./survivor/SurvivorGame.tsx')),
  },
  {
    id: 'bomber',
    title: '校园大头炸弹人',
    subtitle: 'CRAZY BOMBER',
    description: '经典泡泡堂/炸弹人4人大混战！连环爆、踢弹神脚、雷电穿墙与最后35秒陨石缩圈！',
    emoji: '💣',
    players: '1P / 2P + AI 四人混战',
    tags: ['连环爆', '7 种强力道具', '陨石缩圈'],
    gradient: 'from-amber-500 via-red-600 to-rose-900',
    accent: '#f59e0b',
    status: 'ready',
    component: lazy(() => import('./bomber/BomberGame.tsx')),
  },
  {
    id: 'dodgeball',
    title: '校园大头躲避球',
    subtitle: 'CRAZY DODGEBALL',
    description: '经典 FC 热血高校躲避球，极限接球反杀、魔球变轨，把对手轰出场外！',
    emoji: '🏐',
    players: '1P / 2P 同屏',
    tags: ['魔球必杀', '接球反杀', '快节奏'],
    gradient: 'from-sky-500 via-indigo-600 to-violet-800',
    accent: '#38bdf8',
    status: 'coming_soon',
  },
];

export function getGameById(id: string): GameMeta | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}
