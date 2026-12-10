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
    title: '热血校园篮球',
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
    title: '校园幸存者',
    subtitle: 'CRAZY SURVIVOR',
    description: '吸血鬼幸存者风格割草肉鸽！10把炫彩武器 + 8种被动，支持标准通关与无限进化无尽模式！',
    emoji: '⚔️',
    players: '单人割草肉鸽',
    tags: ['10 把炫彩武器', '史莱姆王 Boss', '♾️ 无尽模式'],
    gradient: 'from-emerald-500 via-teal-600 to-cyan-800',
    accent: '#34d399',
    status: 'ready',
    component: lazy(() => import('./survivor/SurvivorGame.tsx')),
  },
  {
    id: 'bomber',
    title: '校园炸弹人',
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
    id: 'snake',
    title: '校园贪吃蛇',
    subtitle: 'CRAZY SNAKE',
    description: '头像当蛇头的 360° 贪吃蛇大作战！加速截杀对手爆满地能量豆，支持 90 秒限时称霸与无尽冲榜！',
    emoji: '🐍',
    players: '单人 8 蛇混战',
    tags: ['360° 截杀', '4 种道具', '限时 / 无尽'],
    gradient: 'from-sky-500 via-indigo-600 to-violet-800',
    accent: '#38bdf8',
    status: 'ready',
    component: lazy(() => import('./snake/SnakeGame.tsx')),
  },
  {
    id: 'whack',
    title: '教室打地鼠',
    subtitle: 'CRAZY WHACK',
    description: '抡起大红木锤狂砸摸鱼同学！小心三好学生与炸弹，连砸史莱姆王教导主任触发双倍狂热派对！',
    emoji: '🔨',
    players: '单人手速挑战',
    tags: ['大红木锤', '教导主任 Boss', '街机 / 无尽'],
    gradient: 'from-rose-500 via-pink-600 to-amber-700',
    accent: '#fb7185',
    status: 'ready',
    component: lazy(() => import('./whack/WhackGame.tsx')),
  },
  {
    id: 'defense',
    title: '校园塔防',
    subtitle: 'CRAZY DEFENSE',
    description: '部署烈焰、寒冰、雷电、重炮 4 位同学防御塔，升级进化守卫教室，迎战史莱姆王 Boss 与无尽波次！',
    emoji: '🏰',
    players: '单人策略塔防',
    tags: ['4 种同学炮塔', '升级 + 核弹大招', '标准 / 无尽'],
    gradient: 'from-teal-500 via-emerald-600 to-cyan-900',
    accent: '#14b8a6',
    status: 'ready',
    component: lazy(() => import('./defense/DefenseGame.tsx')),
  },
  {
    id: 'merge',
    title: '合成大同学',
    subtitle: 'CRAZY MERGE',
    description: '合成大西瓜校园魔改版！相同同学撞一起越合越大，附带狂晃课桌、木锤点杀，冲刺终极巨无霸同学！',
    emoji: '🍉',
    players: '单人物理合成',
    tags: ['10 阶表情进化', '狂晃课桌', '木锤点杀'],
    gradient: 'from-yellow-400 via-orange-500 to-rose-600',
    accent: '#facc15',
    status: 'ready',
    component: lazy(() => import('./merge/MergeGame.tsx')),
  },
  {
    id: 'cards',
    title: '校园肉鸽卡牌',
    subtitle: 'CRAZY SPIRE',
    description: '简化版杀戮尖塔！16张道具武器技能卡构筑牌组，冰冻、剧毒、力量叠伤，一路爬塔推翻史莱姆王！',
    emoji: '🃏',
    players: '单人策略卡牌',
    tags: ['16 张构筑卡牌', '冰冻 / 剧毒流', '5层 + 无尽爬塔'],
    gradient: 'from-purple-600 via-fuchsia-700 to-slate-900',
    accent: '#c084fc',
    status: 'ready',
    component: lazy(() => import('./cards/CardsGame.tsx')),
  },
  {
    id: 'miner',
    title: '校园黄金矿工',
    subtitle: 'CRAZY MINER',
    description: '经典抓钩挖宝！抓金球、蓝钻、神秘盲盒和土里摸鱼的同学，逛课间小卖部买大力药水与炸药闯关！',
    emoji: '🎣',
    players: '单人经典闯关',
    tags: ['抓摸鱼同学', '课间小卖部', 'TNT 连环爆'],
    gradient: 'from-amber-500 via-yellow-600 to-orange-900',
    accent: '#fbbf24',
    status: 'ready',
    component: lazy(() => import('./miner/MinerGame.tsx')),
  },
  {
    id: 'fighter',
    title: '校园格斗王',
    subtitle: 'CRAZY FIGHTER',
    description: '1P/2P 同屏 2D 街机格斗！拳王/剑豪/冰锤/雷炮 4 大流派、完美弹反、日漫满怒必杀特写与三局两胜！',
    emoji: '🥊',
    players: '1P / 2P 同屏格斗',
    tags: ['4 大流派', '完美弹反', '满怒必杀特写'],
    gradient: 'from-red-600 via-rose-700 to-slate-900',
    accent: '#f43f5e',
    status: 'ready',
    component: lazy(() => import('./fighter/FighterGame.tsx')),
  },
  {
    id: 'monopoly',
    title: '校园极速大富翁',
    subtitle: 'CRAZY MONOPOLY',
    description: '24格校园棋盘买地收租！拆迁炸弹、香蕉皮、超级磁铁与遥控骰子，15回合极速角逐校园首富！',
    emoji: '🎲',
    players: '1P / 2P + AI 桌游',
    tags: ['买地升级', '拆迁炸弹', '15 回合极速'],
    gradient: 'from-amber-400 via-orange-600 to-indigo-900',
    accent: '#fbbf24',
    status: 'ready',
    component: lazy(() => import('./monopoly/MonopolyGame.tsx')),
  },
  {
    id: 'pinball',
    title: '校园弹珠王',
    subtitle: 'CRAZY PINBALL',
    description: '怪物弹珠式物理弹射清屏！连发同学弹珠撞爆史莱姆、3×3 炸药桶与横排闪电，越弹球越多！',
    emoji: '🎱',
    players: '单人弹射清屏',
    tags: ['连发弹珠雨', '3×3 炸药桶', '横排闪电'],
    gradient: 'from-cyan-500 via-blue-600 to-indigo-900',
    accent: '#22d3ee',
    status: 'ready',
    component: lazy(() => import('./pinball/PinballGame.tsx')),
  },
  {
    id: 'kitchen',
    title: '疯狂食堂',
    subtitle: 'CRAZY KITCHEN',
    description: '校园版分手厨房！切菜、煎肉、摇珍珠奶茶、灭火救场，单人手忙脚乱或双人同屏默契传菜互相撞飞！',
    emoji: '🍔',
    players: '1P / 2P 合作互坑',
    tags: ['5 种爆款菜谱', '着火灭火器', '午休高峰 / 无尽'],
    gradient: 'from-amber-500 via-orange-600 to-rose-700',
    accent: '#f59e0b',
    status: 'ready',
    component: lazy(() => import('./kitchen/KitchenGame.tsx')),
  },
];

export function getGameById(id: string): GameMeta | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}
