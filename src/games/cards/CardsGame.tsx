import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Heart,
  Infinity as InfinityIcon,
  Layers,
  RotateCcw,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { loadCardsAssets, type CardsAssets } from './engine/assets.ts';
import { cardsSfx } from './engine/audio.ts';
import {
  CARD_BY_ID,
  CARD_ENEMIES,
  EXPR,
  getFloorEncounter,
  REWARD_CARD_IDS,
  STARTER_DECK_IDS,
  type CardDef,
} from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'battle' | 'reward' | 'victory' | 'defeat';

interface CardInst {
  uid: number;
  defId: string;
}

type EnemyIntent =
  | { kind: 'attack'; value: number }
  | { kind: 'block'; value: number }
  | { kind: 'buff'; value: number };

interface BattleEnemy {
  uid: number;
  archId: string;
  name: string;
  hp: number;
  maxHp: number;
  block: number;
  strength: number;
  vulnerable: number;
  poison: number;
  frozen: boolean;
  intent: EnemyIntent;
  hitFlash: boolean;
}

const BEST_FLOOR_KEY = 'bba_cards_best_floor_v1';

function loadBestFloor(): number {
  try {
    return Number(localStorage.getItem(BEST_FLOOR_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBestFloor(f: number) {
  try {
    localStorage.setItem(BEST_FLOOR_KEY, String(f));
  } catch {
    // ignore
  }
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function SpriteCanvas({
  sheet,
  cols,
  cell,
  idx,
  className = 'w-12 h-12',
}: {
  sheet: HTMLImageElement | null;
  cols: number;
  cell: number;
  idx: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !sheet || !sheet.complete) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet, col * cell, row * cell, cell, cell, 0, 0, c.width, c.height);
  }, [sheet, cols, cell, idx]);

  return <canvas ref={ref} width={160} height={160} className={className} />;
}

export default function CardsGame({ onExit }: GameComponentProps) {
  const uidRef = useRef(1);
  const nextUid = () => uidRef.current++;

  const [assets, setAssets] = useState<CardsAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [muted, setMuted] = useState(false);
  const [bestFloor, setBestFloor] = useState(loadBestFloor);

  // Run state
  const [floor, setFloor] = useState(1);
  const [endless, setEndless] = useState(false);
  const [hp, setHp] = useState(80);
  const [maxHp] = useState(80);
  const [deckIds, setDeckIds] = useState<string[]>(STARTER_DECK_IDS);

  // Battle state
  const [energy, setEnergy] = useState(3);
  const [maxEnergy] = useState(3);
  const [bonusNextEnergy, setBonusNextEnergy] = useState(0);
  const [playerBlock, setPlayerBlock] = useState(0);
  const [playerStrength, setPlayerStrength] = useState(0);
  const [playerExpr, setPlayerExpr] = useState(EXPR.SMILE);
  const [playerHitFlash, setPlayerHitFlash] = useState(false);

  const [drawPile, setDrawPile] = useState<CardInst[]>([]);
  const [hand, setHand] = useState<CardInst[]>([]);
  const [discardPile, setDiscardPile] = useState<CardInst[]>([]);
  const [enemies, setEnemies] = useState<BattleEnemy[]>([]);
  const [targetUid, setTargetUid] = useState<number | null>(null);
  const [enemyActing, setEnemyActing] = useState(false);
  const [combatLog, setCombatLog] = useState<string>('点击手牌出招！');
  const [rewardChoices, setRewardChoices] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    loadCardsAssets().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
      if (loaded.roster.length > 0) setSelectedCharId(loaded.roster[0].id);
      setScreen('select');
    });
    return () => {
      active = false;
    };
  }, []);

  const rollIntent = (archId: string, floorNum: number, turnIdx: number): EnemyIntent => {
    const arch = CARD_ENEMIES[archId] || CARD_ENEMIES.slime;
    const scale = 1 + (floorNum - 1) * 0.14;
    const atk = Math.round(arch.baseAtk * scale);
    const r = Math.random();
    if (arch.isBoss && turnIdx % 3 === 1) {
      return { kind: 'buff', value: 3 };
    }
    if (r < 0.65) return { kind: 'attack', value: atk };
    if (r < 0.86) return { kind: 'block', value: Math.round(atk * 0.9) };
    return { kind: 'buff', value: 2 };
  };

  const drawCardsFromPiles = (
    count: number,
    curDraw: CardInst[],
    curHand: CardInst[],
    curDiscard: CardInst[]
  ) => {
    let d = [...curDraw];
    const h = [...curHand];
    let dis = [...curDiscard];
    for (let i = 0; i < count; i++) {
      if (h.length >= 9) break;
      if (d.length === 0) {
        if (dis.length === 0) break;
        d = shuffle(dis);
        dis = [];
      }
      const top = d.pop();
      if (top) h.push(top);
    }
    return { d, h, dis };
  };

  const startFloorBattle = useCallback(
    (floorNum: number, currentDeck: string[]) => {
      const archIds = getFloorEncounter(floorNum);
      const scale = 1 + (floorNum - 1) * 0.18 + Math.max(0, floorNum - 5) * 0.22;
      const spawned: BattleEnemy[] = archIds.map((archId) => {
        const arch = CARD_ENEMIES[archId] || CARD_ENEMIES.slime;
        const maxEnemyHp = Math.round(arch.baseHp * scale);
        return {
          uid: nextUid(),
          archId,
          name: arch.name,
          hp: maxEnemyHp,
          maxHp: maxEnemyHp,
          block: 0,
          strength: 0,
          vulnerable: 0,
          poison: 0,
          frozen: false,
          intent: rollIntent(archId, floorNum, 0),
          hitFlash: false,
        };
      });

      const fullDraw = shuffle(currentDeck.map((defId) => ({ uid: nextUid(), defId })));
      const { d, h, dis } = drawCardsFromPiles(5, fullDraw, [], []);

      setFloor(floorNum);
      setEnemies(spawned);
      setTargetUid(spawned[0]?.uid ?? null);
      setDrawPile(d);
      setHand(h);
      setDiscardPile(dis);
      setEnergy(3);
      setBonusNextEnergy(0);
      setPlayerBlock(0);
      setPlayerStrength(0);
      setPlayerExpr(EXPR.SMILE);
      setEnemyActing(false);
      setCombatLog(`第 ${floorNum} 层战斗开始！选择敌人并点击手牌出招！`);
      setScreen('battle');
    },
    []
  );

  const startNewRun = () => {
    setHp(80);
    setEndless(false);
    setDeckIds(STARTER_DECK_IDS);
    startFloorBattle(1, STARTER_DECK_IDS);
  };

  const calcPreviewDamage = (def: CardDef, enemy?: BattleEnemy): number => {
    if (!def.damage) return 0;
    let dmg = def.damage + playerStrength;
    if (enemy && enemy.vulnerable > 0) dmg = Math.round(dmg * 1.5);
    return Math.max(0, dmg);
  };

  const handleBattleWon = useCallback(
    (wonFloor: number) => {
      cardsSfx.win();
      setPlayerExpr(EXPR.CELEBRATE);
      if (wonFloor > loadBestFloor()) {
        saveBestFloor(wonFloor);
        setBestFloor(wonFloor);
      }

      if (!endless && wonFloor >= 5) {
        setScreen('victory');
        return;
      }

      // Heal +10 between floors & offer 3 unique reward cards
      setHp((cur) => Math.min(maxHp, cur + 10));
      const picks = shuffle(REWARD_CARD_IDS).slice(0, 3);
      setRewardChoices(picks);
      setScreen('reward');
    },
    [endless, maxHp]
  );

  const playCard = (card: CardInst) => {
    if (enemyActing || screen !== 'battle') return;
    const def = CARD_BY_ID[card.defId];
    if (!def || energy < def.cost) return;

    const aliveEnemies = enemies.filter((e) => e.hp > 0);
    if (aliveEnemies.length === 0) return;

    const focused =
      aliveEnemies.find((e) => e.uid === targetUid) || aliveEnemies[0];

    cardsSfx.playCard();
    let nextEnergyVal = energy - def.cost + (def.energy || 0);
    let nextBlock = playerBlock + (def.block || 0);
    let nextStr = playerStrength + (def.strength || 0);
    let nextHp = hp;
    if (def.heal) nextHp = Math.min(maxHp, nextHp + def.heal);
    if (def.nextEnergy) setBonusNextEnergy((b) => b + def.nextEnergy!);

    if (def.block) cardsSfx.shield();

    // Remove played card from hand -> discard (unless exhaust)
    let curHand = hand.filter((c) => c.uid !== card.uid);
    let curDiscard = def.exhaust ? [...discardPile] : [...discardPile, card];
    let curDraw = [...drawPile];

    if (def.draw) {
      const drawn = drawCardsFromPiles(def.draw, curDraw, curHand, curDiscard);
      curDraw = drawn.d;
      curHand = drawn.h;
      curDiscard = drawn.dis;
    }

    // Apply effects to enemies
    let logMsg = `打出【${def.name}】`;
    let updatedEnemies = enemies.map((e) => ({ ...e, hitFlash: false }));
    const targets =
      def.target === 'all'
        ? updatedEnemies.filter((e) => e.hp > 0)
        : def.target === 'single'
        ? updatedEnemies.filter((e) => e.uid === focused.uid)
        : [];

    if (targets.length > 0 && (def.damage || def.vulnerable || def.poison || def.freeze)) {
      cardsSfx.hit();
      setPlayerExpr(EXPR.SHOUT);
      const hits = def.hits || 1;
      for (const t of targets) {
        if (def.damage) {
          let totalDealt = 0;
          for (let h = 0; h < hits; h++) {
            let raw = def.damage + nextStr;
            if (t.vulnerable > 0) raw = Math.round(raw * 1.5);
            const blocked = Math.min(t.block, raw);
            t.block -= blocked;
            const through = Math.max(0, raw - blocked);
            t.hp = Math.max(0, t.hp - through);
            totalDealt += through;
          }
          t.hitFlash = true;
          logMsg += ` → ${t.name} -${totalDealt}`;
        }
        if (def.vulnerable) t.vulnerable += def.vulnerable;
        if (def.poison) t.poison += def.poison;
        if (def.freeze) {
          t.frozen = true;
          logMsg += `（❄️冰冻！）`;
        }
      }
    } else if (def.block || def.strength || def.heal) {
      setPlayerExpr(EXPR.COOL);
    }

    // Filter dead enemies & update target
    updatedEnemies = updatedEnemies.filter((e) => e.hp > 0);
    setEnergy(nextEnergyVal);
    setPlayerBlock(nextBlock);
    setPlayerStrength(nextStr);
    setHp(nextHp);
    setHand(curHand);
    setDrawPile(curDraw);
    setDiscardPile(curDiscard);
    setEnemies(updatedEnemies);
    setCombatLog(logMsg);

    if (updatedEnemies.length === 0) {
      setTimeout(() => handleBattleWon(floor), 380);
    } else if (!updatedEnemies.some((e) => e.uid === targetUid)) {
      setTargetUid(updatedEnemies[0].uid);
    }
  };

  const endPlayerTurn = useCallback(() => {
    if (enemyActing || screen !== 'battle') return;
    setEnemyActing(true);

    // Discard remaining hand
    const nextDiscard = [...discardPile, ...hand];
    setHand([]);
    setDiscardPile(nextDiscard);

    // Resolve enemy turn after brief beat
    setTimeout(() => {
      let curHp = hp;
      let curBlock = playerBlock;
      let tookDamage = false;
      const logs: string[] = [];

      const surviving: BattleEnemy[] = [];
      for (const e of enemies) {
        const copy = { ...e, hitFlash: false };
        copy.block = 0;

        // Poison tick
        if (copy.poison > 0) {
          copy.hp = Math.max(0, copy.hp - copy.poison);
          logs.push(`${copy.name}中毒 -${copy.poison}`);
          copy.poison = Math.max(0, copy.poison - 1);
          if (copy.hp <= 0) continue;
        }

        if (copy.frozen) {
          copy.frozen = false;
          logs.push(`${copy.name}被冰冻跳过回合`);
        } else if (copy.intent.kind === 'attack') {
          const dmg = copy.intent.value + copy.strength;
          const blocked = Math.min(curBlock, dmg);
          curBlock -= blocked;
          const through = Math.max(0, dmg - blocked);
          curHp = Math.max(0, curHp - through);
          if (through > 0) tookDamage = true;
          logs.push(`${copy.name}攻击 ${dmg}${blocked > 0 ? `(格挡${blocked})` : ''}`);
        } else if (copy.intent.kind === 'block') {
          copy.block += copy.intent.value;
          logs.push(`${copy.name}护盾 +${copy.intent.value}`);
        } else if (copy.intent.kind === 'buff') {
          copy.strength += copy.intent.value;
          logs.push(`${copy.name}力量 +${copy.intent.value}`);
        }

        if (copy.vulnerable > 0) copy.vulnerable -= 1;
        copy.intent = rollIntent(copy.archId, floor, Math.floor(Math.random() * 6));
        surviving.push(copy);
      }

      setHp(curHp);
      setEnemies(surviving);
      setCombatLog(logs.join(' · ') || '你的回合！');

      if (tookDamage) {
        cardsSfx.hit();
        setPlayerExpr(EXPR.SURPRISED);
        setPlayerHitFlash(true);
        setTimeout(() => setPlayerHitFlash(false), 260);
      } else {
        setPlayerExpr(EXPR.SMILE);
      }

      if (curHp <= 0) {
        cardsSfx.lose();
        setPlayerExpr(EXPR.SAD);
        setEnemyActing(false);
        setScreen('defeat');
        return;
      }

      if (surviving.length === 0) {
        setEnemyActing(false);
        handleBattleWon(floor);
        return;
      }

      // Start next player turn!
      const { d, h, dis } = drawCardsFromPiles(5, drawPile, [], nextDiscard);
      setDrawPile(d);
      setHand(h);
      setDiscardPile(dis);
      setPlayerBlock(0);
      setEnergy(maxEnergy + bonusNextEnergy);
      setBonusNextEnergy(0);
      if (!surviving.some((e) => e.uid === targetUid)) {
        setTargetUid(surviving[0].uid);
      }
      setEnemyActing(false);
    }, 360);
  }, [
    bonusNextEnergy,
    discardPile,
    drawPile,
    enemies,
    enemyActing,
    floor,
    hand,
    handleBattleWon,
    hp,
    maxEnergy,
    playerBlock,
    screen,
    targetUid,
  ]);

  const pickRewardCard = (cardId: string | null) => {
    const nextDeck = cardId ? [...deckIds, cardId] : [...deckIds];
    if (!cardId) {
      setHp((cur) => Math.min(maxHp, cur + 18));
    }
    setDeckIds(nextDeck);
    startFloorBattle(floor + 1, nextDeck);
  };

  const handleContinueEndless = () => {
    setEndless(true);
    setHp((cur) => Math.min(maxHp, cur + 25));
    const picks = shuffle(REWARD_CARD_IDS).slice(0, 3);
    setRewardChoices(picks);
    setScreen('reward');
  };

  const getSheetInfo = (def: CardDef) => {
    if (!assets) return { sheet: null, cols: 4, cell: 160 };
    if (def.sheet === 'items') return { sheet: assets.items, cols: 7, cell: 160 };
    if (def.sheet === 'rpgIcons') return { sheet: assets.rpgIcons, cols: 8, cell: 128 };
    return { sheet: assets.weapons, cols: 4, cell: 160 };
  };

  const getEnemySheetInfo = (archId: string) => {
    const arch = CARD_ENEMIES[archId] || CARD_ENEMIES.slime;
    if (!assets) return { sheet: null, cols: 4, cell: 160, idx: 0 };
    if (arch.sheet === 'slimeKing') return { sheet: assets.slimeKing, cols: 8, cell: 192, idx: 0 };
    if (arch.sheet === 'slime') return { sheet: assets.slime, cols: 8, cell: 128, idx: 0 };
    return { sheet: assets.monsters, cols: 4, cell: 160, idx: arch.iconIdx };
  };

  const playerChar = assets?.roster.find((c) => c.id === selectedCharId) || assets?.roster[0];
  const focusedEnemy = enemies.find((e) => e.uid === targetUid) || enemies[0];

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090d1f] text-slate-100 relative">
      {/* Top Bar */}
      <header className="shrink-0 h-14 px-4 bg-slate-950/90 border-b border-white/10 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4" />
            大厅
          </button>

          <button
            type="button"
            onClick={() => setMuted(cardsSfx.toggleMute())}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {screen === 'battle' || screen === 'reward' ? (
          <div className="flex items-center gap-3 text-sm font-black">
            <span className="bg-slate-900 border border-white/15 rounded-xl px-3.5 py-1 text-purple-300">
              {endless ? `♾️ 第 ${floor} 层` : `第 ${floor} / 5 层`}
            </span>
            <span className="bg-slate-900 border border-rose-400/30 rounded-xl px-3.5 py-1 text-rose-400 flex items-center gap-1">
              <Heart className="w-4 h-4 fill-rose-500" /> {hp}/{maxHp}
            </span>
            <span className="bg-slate-900 border border-white/15 rounded-xl px-3.5 py-1 text-slate-300 flex items-center gap-1">
              <Layers className="w-4 h-4 text-sky-400" /> 牌组 {deckIds.length} 张
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-purple-300">
            <span>🃏</span>
            <span>CRAZY SPIRE · 校园肉鸽卡牌</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden md:block">
          {bestFloor > 0 ? `🏅 最高爬塔：第 ${bestFloor} 层` : '构筑最强校园卡组，推翻史莱姆王！'}
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col relative">
        {/* Loading */}
        {screen === 'loading' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3">
            <div className="text-6xl animate-bounce">🃏</div>
            <div className="text-xl font-black text-purple-300">正在洗牌中...</div>
          </div>
        )}

        {/* Character Select */}
        {screen === 'select' && assets && (
          <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-7 shadow-2xl flex flex-col gap-6">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-purple-400">CRAZY SPIRE</div>
                  <h2 className="text-3xl font-black text-white">校园肉鸽卡牌</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    杀戮尖塔式回合制卡牌！每回合 3 点能量，打完一层三选一扩充卡组，一路通关 5 层史莱姆王与无尽爬塔！
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                {assets.roster.map((c) => {
                  const sel = selectedCharId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCharId(c.id)}
                      className={`rounded-2xl p-3 flex flex-col items-center gap-1.5 border-2 cursor-pointer transition ${
                        sel
                          ? 'bg-purple-500/20 border-purple-400 scale-[1.03]'
                          : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <HeadPortrait
                        image={assets.heads.get(c.id)}
                        exprIndex={sel ? EXPR.COOL : EXPR.SMILE}
                        size={144}
                        className="w-16 h-16"
                      />
                      <span className="text-sm font-black text-white">{c.name}</span>
                      <span className="text-[11px] text-slate-400 font-semibold">{c.nickname}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={startNewRun}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-rose-500 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-purple-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                抽牌开战！
              </button>
            </div>
          </div>
        )}

        {/* Battle Arena */}
        {screen === 'battle' && assets && playerChar && (
          <>
            {/* Upper Combat Stage */}
            <div className="flex-1 min-h-0 px-8 py-4 flex flex-col justify-between bg-gradient-to-b from-[#1a1638] via-[#111630] to-[#090d1f] relative">
              {/* Combat Log Banner */}
              <div className="text-center">
                <span className="inline-block bg-slate-950/75 border border-white/15 rounded-full px-5 py-1.5 text-sm font-extrabold text-yellow-200">
                  {combatLog}
                </span>
              </div>

              {/* Fighter Row: Player Left vs Enemies Right */}
              <div className="flex-1 flex items-center justify-around gap-8">
                {/* Player Side */}
                <div
                  className={`flex flex-col items-center gap-2.5 transition-transform ${
                    playerHitFlash ? 'scale-95 brightness-150' : ''
                  }`}
                >
                  <div className="relative">
                    <div className="w-36 h-36 rounded-full border-4 border-purple-400 bg-slate-900/90 overflow-hidden shadow-[0_0_35px_rgba(168,85,247,0.35)]">
                      <HeadPortrait
                        image={assets.heads.get(playerChar.id)}
                        exprIndex={playerExpr}
                        size={240}
                        className="w-full h-full"
                      />
                    </div>
                    {playerBlock > 0 && (
                      <div className="absolute -bottom-2 -right-2 bg-sky-500 text-slate-950 font-black text-sm px-3 py-1 rounded-full flex items-center gap-1 shadow-lg border-2 border-white">
                        <Shield className="w-4 h-4" /> {playerBlock}
                      </div>
                    )}
                    {playerStrength > 0 && (
                      <div className="absolute -top-2 -right-2 bg-orange-500 text-white font-black text-xs px-2.5 py-1 rounded-full shadow">
                        💪 +{playerStrength}
                      </div>
                    )}
                  </div>

                  <div className="text-center">
                    <div className="font-black text-lg text-white">{playerChar.name}</div>
                    <div className="w-44 h-4 bg-slate-950 rounded-full overflow-hidden border border-white/20 mt-1 relative">
                      <div
                        className="h-full bg-gradient-to-r from-rose-500 to-emerald-400 transition-all"
                        style={{ width: `${(hp / maxHp) * 100}%` }}
                      />
                      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-white">
                        {hp} / {maxHp}
                      </span>
                    </div>
                  </div>
                </div>

                {/* VS Divider */}
                <div className="text-3xl font-black text-slate-600 italic select-none">VS</div>

                {/* Enemies Side */}
                <div className="flex items-center gap-6">
                  {enemies.map((e) => {
                    const isFocused = focusedEnemy?.uid === e.uid;
                    const info = getEnemySheetInfo(e.archId);
                    return (
                      <button
                        key={e.uid}
                        type="button"
                        onClick={() => setTargetUid(e.uid)}
                        className={`flex flex-col items-center gap-2 p-4 rounded-3xl border-2 cursor-pointer transition ${
                          isFocused
                            ? 'bg-rose-500/15 border-rose-400 shadow-[0_0_28px_rgba(244,63,94,0.3)] scale-105'
                            : 'bg-slate-900/50 border-white/10 hover:border-white/25'
                        } ${e.hitFlash ? 'brightness-200 scale-95' : ''}`}
                      >
                        {/* Enemy Intent Pill */}
                        <div
                          className={`px-3 py-1 rounded-full text-xs font-black flex items-center gap-1 ${
                            e.frozen
                              ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                              : e.intent.kind === 'attack'
                              ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                              : e.intent.kind === 'block'
                              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                              : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                          }`}
                        >
                          {e.frozen ? (
                            <>
                              <Snowflake className="w-3.5 h-3.5" /> 冰冻跳过
                            </>
                          ) : e.intent.kind === 'attack' ? (
                            <>
                              <Swords className="w-3.5 h-3.5" /> 攻击 {e.intent.value + e.strength}
                            </>
                          ) : e.intent.kind === 'block' ? (
                            <>
                              <Shield className="w-3.5 h-3.5" /> 护盾 +{e.intent.value}
                            </>
                          ) : (
                            <>
                              <Flame className="w-3.5 h-3.5" /> 力量 +{e.intent.value}
                            </>
                          )}
                        </div>

                        <SpriteCanvas
                          sheet={info.sheet}
                          cols={info.cols}
                          cell={info.cell}
                          idx={info.idx}
                          className={e.archId === 'boss' ? 'w-36 h-36' : 'w-28 h-28'}
                        />

                        <div className="font-black text-base text-white">{e.name}</div>

                        {/* HP Bar */}
                        <div className="w-36 h-4 bg-slate-950 rounded-full overflow-hidden border border-white/20 relative">
                          <div
                            className="h-full bg-gradient-to-r from-rose-600 to-orange-400 transition-all"
                            style={{ width: `${(e.hp / e.maxHp) * 100}%` }}
                          />
                          <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-white">
                            {e.hp} / {e.maxHp}
                          </span>
                        </div>

                        {/* Status Badges */}
                        <div className="flex flex-wrap justify-center gap-1 min-h-[20px]">
                          {e.block > 0 && (
                            <span className="text-[11px] font-black bg-sky-500/30 text-sky-200 px-2 py-0.5 rounded-full">
                              🛡️{e.block}
                            </span>
                          )}
                          {e.strength > 0 && (
                            <span className="text-[11px] font-black bg-orange-500/30 text-orange-200 px-2 py-0.5 rounded-full">
                              💪+{e.strength}
                            </span>
                          )}
                          {e.vulnerable > 0 && (
                            <span className="text-[11px] font-black bg-amber-500/30 text-amber-200 px-2 py-0.5 rounded-full">
                              🎯易伤{e.vulnerable}
                            </span>
                          )}
                          {e.poison > 0 && (
                            <span className="text-[11px] font-black bg-lime-500/30 text-lime-200 px-2 py-0.5 rounded-full">
                              ☠️毒{e.poison}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Card Hand Dock */}
            <div className="shrink-0 h-60 px-5 py-2 bg-slate-950/95 border-t border-white/15 flex items-center justify-between gap-4 z-20">
              {/* Left: Energy Orb + Draw Pile */}
              <div className="flex flex-col items-center gap-2 shrink-0 w-24">
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 border-3 border-yellow-200 flex flex-col items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.45)]">
                  <Zap className="w-4 h-4 text-slate-950 fill-slate-950" />
                  <span className="text-xl font-black text-slate-950 leading-none">
                    {energy}/{maxEnergy}
                  </span>
                </div>
                <div className="text-xs font-extrabold text-slate-400">
                  抽牌堆 {drawPile.length}
                </div>
              </div>

              {/* Center: Hand of Cards */}
              <div className="flex-1 flex items-center justify-center gap-3 overflow-x-auto pt-6 pb-2 px-3">
                {hand.map((card) => {
                  const def = CARD_BY_ID[card.defId];
                  const canPlay = !enemyActing && energy >= def.cost;
                  const sInfo = getSheetInfo(def);
                  const dynDmg = calcPreviewDamage(def, def.target === 'single' ? focusedEnemy : undefined);

                  return (
                    <button
                      key={card.uid}
                      type="button"
                      disabled={!canPlay}
                      onClick={() => playCard(card)}
                      style={{ borderColor: canPlay ? def.color : 'rgba(255,255,255,0.12)' }}
                      className={`relative w-36 h-44 shrink-0 rounded-2xl p-2.5 border-2 flex flex-col items-center justify-between text-center bg-gradient-to-b from-slate-800 to-slate-950 transition-all ${
                        canPlay
                          ? 'hover:-translate-y-2.5 hover:shadow-[0_14px_30px_rgba(0,0,0,0.65)] cursor-pointer'
                          : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      {/* Cost Orb */}
                      <div className="absolute -top-2 -left-2 w-7 h-7 rounded-full bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center border-2 border-slate-950 shadow">
                        {def.cost}
                      </div>

                      <div className="text-xs font-black text-white truncate w-full pl-3">
                        {def.name}
                      </div>

                      <SpriteCanvas
                        sheet={sInfo.sheet}
                        cols={sInfo.cols}
                        cell={sInfo.cell}
                        idx={def.iconIdx}
                        className="w-16 h-16"
                      />

                      <div className="text-[11px] font-bold text-slate-200 leading-tight">
                        {def.damage ? (
                          <span>
                            {def.target === 'all' ? '全体 ' : ''}
                            <b className="text-yellow-300">{dynDmg}</b>
                            {def.hits ? `×${def.hits}` : ''} 伤
                            {def.vulnerable ? ` +${def.vulnerable}易伤` : ''}
                            {def.freeze ? ' +冰冻' : ''}
                            {def.draw ? ` +抽${def.draw}` : ''}
                          </span>
                        ) : (
                          def.desc
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right: End Turn + Discard */}
              <div className="flex flex-col items-center gap-2 shrink-0 w-28">
                <button
                  type="button"
                  disabled={enemyActing}
                  onClick={endPlayerTurn}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 disabled:opacity-50 text-base font-black text-white shadow-lg cursor-pointer transition"
                >
                  结束回合
                </button>
                <div className="text-xs font-extrabold text-slate-400">
                  弃牌堆 {discardPile.length}
                </div>
              </div>
            </div>
          </>
        )}

        {/* 3-Choice Card Reward Draft */}
        {screen === 'reward' && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-3xl flex flex-col items-center gap-6">
              <div className="text-center">
                <div className="inline-flex items-center gap-1.5 bg-yellow-400 text-slate-950 font-black text-sm px-4 py-1 rounded-full mb-2">
                  <Sparkles className="w-4 h-4" /> 第 {floor} 层胜利！生命已回复 +10
                </div>
                <h2 className="text-3xl font-black text-white">选 1 张新卡加入你的牌组</h2>
              </div>

              <div className="grid grid-cols-3 gap-5 w-full">
                {rewardChoices.map((id) => {
                  const def = CARD_BY_ID[id];
                  const sInfo = getSheetInfo(def);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => pickRewardCard(id)}
                      style={{ borderColor: def.color }}
                      className="rounded-3xl p-5 border-3 bg-gradient-to-b from-slate-800 to-slate-950 flex flex-col items-center text-center gap-3 hover:-translate-y-2 hover:shadow-2xl cursor-pointer transition"
                    >
                      <div className="w-full flex items-center justify-between">
                        <span className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center">
                          {def.cost}
                        </span>
                        <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200">
                          {def.type === 'attack' ? '攻击' : def.type === 'power' ? '能力' : '技能'}
                        </span>
                      </div>

                      <SpriteCanvas
                        sheet={sInfo.sheet}
                        cols={sInfo.cols}
                        cell={sInfo.cell}
                        idx={def.iconIdx}
                        className="w-24 h-24"
                      />

                      <div className="text-xl font-black text-white">{def.name}</div>
                      <p className="text-sm font-semibold text-slate-300 leading-snug">{def.desc}</p>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => pickRewardCard(null)}
                className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-sm font-extrabold text-emerald-300 cursor-pointer transition"
              >
                跳过选牌，额外回复 +18 生命
              </button>
            </div>
          </div>
        )}

        {/* Victory / Defeat Modal */}
        {(screen === 'victory' || screen === 'defeat') && assets && playerChar && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-md bg-gradient-to-br from-slate-900 to-slate-950 border border-purple-400/40 rounded-3xl p-8 text-center flex flex-col items-center gap-5 shadow-2xl">
              <div className="w-28 h-28 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900">
                <HeadPortrait
                  image={assets.heads.get(playerChar.id)}
                  exprIndex={screen === 'victory' ? EXPR.CELEBRATE : EXPR.SAD}
                  size={200}
                  className="w-full h-full"
                />
              </div>

              <h2 className="text-3xl font-black text-yellow-300 flex items-center gap-2">
                {screen === 'victory' ? (
                  <>
                    <Trophy className="w-8 h-8 text-yellow-400" /> 通关！击败史莱姆王！
                  </>
                ) : (
                  <>
                    <Skull className="w-8 h-8 text-rose-400" /> 止步第 {floor} 层
                  </>
                )}
              </h2>

              <p className="text-sm font-bold text-slate-400">
                当前牌组共 {deckIds.length} 张卡 · 历史最高纪录第 {bestFloor} 层
              </p>

              <div className="w-full flex flex-col gap-2.5">
                {screen === 'victory' && (
                  <button
                    type="button"
                    onClick={handleContinueEndless}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-fuchsia-500 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <InfinityIcon className="w-5 h-5" /> 继续无尽爬塔！
                  </button>
                )}
                <button
                  type="button"
                  onClick={startNewRun}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再开一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer transition"
                >
                  更换角色
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
