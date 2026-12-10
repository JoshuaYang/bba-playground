import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Crown,
  Dices,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadMonopolyAssets, type MonopolyAssets } from './engine/assets.ts';
import { monopolySfx } from './engine/audio.ts';
import {
  BOARD_TILES,
  EXPR,
  ITEM_KEYS,
  MAX_ROUNDS,
  MONOPOLY_ITEMS,
  PASS_START_BONUS,
  PLAYER_COLORS,
  START_CASH,
  type MonopolyItemKind,
} from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'gameover';
type MonopolyMode = '1p' | '2p';

interface PlayerState {
  slot: number;
  label: string;
  isAI: boolean;
  charId: string;
  name: string;
  color: string;
  pos: number;
  cash: number;
  detentionTurns: number;
  bankrupt: boolean;
  items: MonopolyItemKind[];
  expr: number;
}

interface Ownership {
  ownerSlot: number;
  level: number; // 1..3
}

interface PendingDecision {
  kind: 'buy' | 'upgrade';
  tileIdx: number;
  cost: number;
}

const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

function randomItem(): MonopolyItemKind {
  return ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
}

export default function MonopolyGame({ onExit }: GameComponentProps) {
  const [assets, setAssets] = useState<MonopolyAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<MonopolyMode>('1p');
  const [muted, setMuted] = useState(false);

  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [ownership, setOwnership] = useState<Record<number, Ownership>>({});
  const [bananaTraps, setBananaTraps] = useState<Record<number, number>>({}); // tileIdx -> ownerSlot
  const [turnIdx, setTurnIdx] = useState(0);
  const [round, setRound] = useState(1);
  const [diceVal, setDiceVal] = useState<number>(6);
  const [rolling, setRolling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [pending, setPending] = useState<PendingDecision | null>(null);
  const [bombMode, setBombMode] = useState(false);
  const [remoteDiceMode, setRemoteDiceMode] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  // Refs for async step animations
  const playersRef = useRef(players);
  const ownershipRef = useRef(ownership);
  const bananaRef = useRef(bananaTraps);
  playersRef.current = players;
  ownershipRef.current = ownership;
  bananaRef.current = bananaTraps;

  useEffect(() => {
    let active = true;
    loadMonopolyAssets().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
      setScreen('select');
    });
    return () => {
      active = false;
    };
  }, []);

  const pushLog = useCallback((msg: string) => {
    setLogs((prev) => [msg, ...prev].slice(0, 6));
  }, []);

  const calcNetWorth = (p: PlayerState, own: Record<number, Ownership>): number => {
    if (p.bankrupt) return 0;
    let total = p.cash;
    for (const [idxStr, o] of Object.entries(own)) {
      if (o.ownerSlot === p.slot) {
        const tile = BOARD_TILES[Number(idxStr)];
        total += (tile.price || 0) * o.level;
      }
    }
    return total;
  };

  const calcRent = (tileIdx: number, own: Record<number, Ownership>): number => {
    const tile = BOARD_TILES[tileIdx];
    const o = own[tileIdx];
    if (!tile || !o || !tile.baseRent) return 0;
    const levelMult = o.level === 1 ? 1 : o.level === 2 ? 2.1 : 3.6;
    // Check full color district monopoly bonus (x1.8!)
    const sameGroup = BOARD_TILES.filter((t) => t.group && t.group === tile.group);
    const ownsAll = sameGroup.every((t) => own[t.index]?.ownerSlot === o.ownerSlot);
    return Math.round(tile.baseRent * levelMult * (ownsAll ? 1.8 : 1));
  };

  const startGame = () => {
    if (!assets) return;
    const roster = assets.roster;
    const initial: PlayerState[] = [0, 1, 2, 3].map((slot) => {
      const ch = roster[slot % roster.length];
      const isHuman = slot === 0 || (mode === '2p' && slot === 1);
      return {
        slot,
        label: slot === 0 ? '1P' : slot === 1 && mode === '2p' ? '2P' : `AI${slot}`,
        isAI: !isHuman,
        charId: ch.id,
        name: ch.name,
        color: PLAYER_COLORS[slot],
        pos: 0,
        cash: START_CASH,
        detentionTurns: 0,
        bankrupt: false,
        items: [randomItem()],
        expr: EXPR.SMILE,
      };
    });

    setPlayers(initial);
    setOwnership({});
    setBananaTraps({});
    setTurnIdx(0);
    setRound(1);
    setDiceVal(6);
    setRolling(false);
    setMoving(false);
    setPending(null);
    setBombMode(false);
    setRemoteDiceMode(false);
    setLogs([`🎲 校园极速大富翁开局！共 ${MAX_ROUNDS} 回合，总资产最高获胜！`]);
    setScreen('playing');
  };

  const advanceTurn = useCallback(
    (curSlot: number, curRound: number, latestPlayers: PlayerState[]) => {
      const alive = latestPlayers.filter((p) => !p.bankrupt);
      if (alive.length <= 1) {
        monopolySfx.win();
        setScreen('gameover');
        return;
      }

      let next = (curSlot + 1) % latestPlayers.length;
      let nextRound = curRound;
      let loops = 0;
      while (latestPlayers[next].bankrupt && loops < 4) {
        if (next === 0) nextRound += 1;
        next = (next + 1) % latestPlayers.length;
        loops++;
      }
      if (next <= curSlot) {
        nextRound += 1;
      }

      if (nextRound > MAX_ROUNDS) {
        monopolySfx.win();
        setScreen('gameover');
        return;
      }

      setPending(null);
      setBombMode(false);
      setRemoteDiceMode(false);
      setRound(nextRound);
      setTurnIdx(next);
    },
    []
  );

  const resolveLanding = useCallback(
    (slot: number, tileIdx: number, curRound: number) => {
      const tile = BOARD_TILES[tileIdx];
      let nextPlayers = playersRef.current.map((p) => ({ ...p }));
      let nextOwn = { ...ownershipRef.current };
      let nextBananas = { ...bananaRef.current };
      const cur = nextPlayers[slot];

      // 1. Check Banana Trap first!
      if (nextBananas[tileIdx] !== undefined && nextBananas[tileIdx] !== slot) {
        delete nextBananas[tileIdx];
        setBananaTraps(nextBananas);
        const slippedPos = (tileIdx - 2 + BOARD_TILES.length) % BOARD_TILES.length;
        cur.pos = slippedPos;
        cur.cash -= 80;
        cur.expr = EXPR.SURPRISED;
        monopolySfx.pay();
        pushLog(`🍌 ${cur.name} 踩到香蕉皮！滑退 2 格并赔 $80！`);
        setPlayers(nextPlayers);
        setTimeout(() => advanceTurn(slot, curRound, nextPlayers), 550);
        return;
      }

      // 2. Tile effects
      if (tile.kind === 'start') {
        cur.cash += 120;
        cur.expr = EXPR.CELEBRATE;
        monopolySfx.cash();
        pushLog(`🏁 ${cur.name} 精准停在校门口，额外领奖 +$120！`);
      } else if (tile.kind === 'tax') {
        cur.cash -= 120;
        cur.expr = EXPR.SAD;
        monopolySfx.pay();
        pushLog(`📝 ${cur.name} 缴纳班费 -$120`);
      } else if (tile.kind === 'slip') {
        cur.pos = (tileIdx - 2 + BOARD_TILES.length) % BOARD_TILES.length;
        cur.expr = EXPR.SURPRISED;
        monopolySfx.pay();
        pushLog(`🍌 ${cur.name} 在香蕉皮弯道打滑，倒退 2 格！`);
      } else if (tile.kind === 'goto_detention') {
        cur.pos = 6;
        cur.detentionTurns = 1;
        cur.expr = EXPR.SAD;
        monopolySfx.pay();
        pushLog(`🧹 ${cur.name} 被抓去教导处值日！下回合暂停 1 次`);
      } else if (tile.kind === 'lottery') {
        const bonus = 160 + Math.floor(Math.random() * 4) * 50;
        cur.cash += bonus;
        if (cur.items.length < 2) cur.items = [...cur.items, randomItem()];
        cur.expr = EXPR.CELEBRATE;
        monopolySfx.cash();
        pushLog(`🎁 ${cur.name} 课间大抽奖中奖 +$${bonus} 并获赠道具！`);
      } else if (tile.kind === 'chance') {
        const r = Math.random();
        if (r < 0.28) {
          cur.cash += 220;
          cur.expr = EXPR.LAUGH;
          monopolySfx.cash();
          pushLog(`❓ 奇遇：${cur.name} 数学考满分，获奖励 +$220！`);
        } else if (r < 0.52) {
          let collected = 0;
          for (const o of nextPlayers) {
            if (!o.bankrupt && o.slot !== slot) {
              o.cash -= 70;
              collected += 70;
            }
          }
          cur.cash += collected;
          cur.expr = EXPR.CELEBRATE;
          monopolySfx.cash();
          pushLog(`❓ 奇遇：全班请 ${cur.name} 喝奶茶，每人凑 $70（共 +$${collected}）！`);
        } else if (r < 0.76) {
          if (cur.items.length < 2) {
            const it = randomItem();
            cur.items = [...cur.items, it];
            cur.expr = EXPR.COOL;
            monopolySfx.cash();
            pushLog(`❓ 奇遇：${cur.name} 捡到道具【${MONOPOLY_ITEMS[it].name}】！`);
          } else {
            cur.cash += 150;
            monopolySfx.cash();
            pushLog(`❓ 奇遇：${cur.name} 捡到食堂饭卡 +$150！`);
          }
        } else {
          cur.cash -= 130;
          cur.expr = EXPR.SAD;
          monopolySfx.pay();
          pushLog(`❓ 奇遇：${cur.name} 忘带作业本被罚买粉笔 -$130！`);
        }
      } else if (tile.kind === 'property' && tile.price) {
        const owned = nextOwn[tileIdx];
        if (!owned) {
          // Unowned property!
          if (!cur.isAI && cur.cash >= tile.price) {
            setPlayers(nextPlayers);
            setPending({ kind: 'buy', tileIdx, cost: tile.price });
            return;
          } else if (cur.isAI && cur.cash >= tile.price + 140) {
            cur.cash -= tile.price;
            cur.expr = EXPR.LAUGH;
            nextOwn[tileIdx] = { ownerSlot: slot, level: 1 };
            setOwnership(nextOwn);
            monopolySfx.cash();
            pushLog(`🏠 ${cur.name} 买下了【${tile.name}】(-$${tile.price})`);
          }
        } else if (owned.ownerSlot === slot) {
          // Own property -> upgrade!
          const upCost = Math.round(tile.price * 0.75);
          if (owned.level < 3) {
            if (!cur.isAI && cur.cash >= upCost) {
              setPlayers(nextPlayers);
              setPending({ kind: 'upgrade', tileIdx, cost: upCost });
              return;
            } else if (cur.isAI && cur.cash >= upCost + 220) {
              cur.cash -= upCost;
              cur.expr = EXPR.COOL;
              nextOwn[tileIdx] = { ownerSlot: slot, level: owned.level + 1 };
              setOwnership(nextOwn);
              monopolySfx.cash();
              pushLog(`⬆️ ${cur.name} 升级【${tile.name}】至 Lv.${owned.level + 1}！`);
            }
          }
        } else {
          // Opponent property -> PAY RENT!
          const owner = nextPlayers[owned.ownerSlot];
          if (!owner.bankrupt) {
            const rent = calcRent(tileIdx, nextOwn);
            cur.cash -= rent;
            owner.cash += rent;
            cur.expr = EXPR.SAD;
            owner.expr = EXPR.LAUGH;
            monopolySfx.pay();
            pushLog(`💸 ${cur.name} 踩进 ${owner.name} 的【${tile.name}】，交租 $${rent}！`);
          }
        }
      }

      // Check bankruptcy
      for (const p of nextPlayers) {
        if (!p.bankrupt && p.cash < 0) {
          p.bankrupt = true;
          p.cash = 0;
          p.expr = EXPR.SAD;
          for (const [k, o] of Object.entries(nextOwn)) {
            if (o.ownerSlot === p.slot) delete nextOwn[Number(k)];
          }
          setOwnership(nextOwn);
          pushLog(`💀 ${p.name} 破产退场！名下地盘全部回收！`);
        }
      }

      setPlayers(nextPlayers);
      setTimeout(() => advanceTurn(slot, curRound, nextPlayers), 480);
    },
    [advanceTurn, pushLog]
  );

  const executeRoll = useCallback(
    (forcedVal?: number) => {
      if (rolling || moving || pending) return;
      const cur = playersRef.current[turnIdx];
      if (!cur || cur.bankrupt) return;

      // Detention check
      if (cur.detentionTurns > 0) {
        const nextP = playersRef.current.map((p) =>
          p.slot === cur.slot ? { ...p, detentionTurns: p.detentionTurns - 1, expr: EXPR.TENSE } : p
        );
        setPlayers(nextP);
        pushLog(`🚔 ${cur.name} 在教导处写检讨，跳过本回合`);
        setTimeout(() => advanceTurn(cur.slot, round, nextP), 500);
        return;
      }

      setRemoteDiceMode(false);
      setBombMode(false);
      setRolling(true);
      monopolySfx.roll();

      const finalRoll = forcedVal ?? Math.floor(Math.random() * 6) + 1;

      // Brief dice spin animation
      let ticks = 0;
      const spinId = setInterval(() => {
        ticks++;
        setDiceVal(Math.floor(Math.random() * 6) + 1);
        if (ticks >= 6) {
          clearInterval(spinId);
          setDiceVal(finalRoll);
          setRolling(false);
          setMoving(true);

          // Hop step by step!
          let stepsLeft = finalRoll;
          let pos = cur.pos;
          let passedStart = false;

          const hopId = setInterval(() => {
            pos = (pos + 1) % BOARD_TILES.length;
            if (pos === 0) passedStart = true;
            monopolySfx.step();

            setPlayers((prev) =>
              prev.map((p) => {
                if (p.slot !== cur.slot) return p;
                const bonus = pos === 0 ? PASS_START_BONUS : 0;
                return { ...p, pos, cash: p.cash + bonus };
              })
            );

            stepsLeft--;
            if (stepsLeft <= 0) {
              clearInterval(hopId);
              if (passedStart) {
                pushLog(`🏁 ${cur.name} 经过起点，领取零花钱 +$${PASS_START_BONUS}！`);
              }
              setMoving(false);
              setTimeout(() => resolveLanding(cur.slot, pos, round), 160);
            }
          }, 125);
        }
      }, 55);
    },
    [advanceTurn, moving, pending, pushLog, resolveLanding, rolling, round, turnIdx]
  );

  // Trigger AI turns automatically
  useEffect(() => {
    if (screen !== 'playing' || rolling || moving || pending) return;
    const cur = players[turnIdx];
    if (!cur || !cur.isAI || cur.bankrupt) return;

    const timer = setTimeout(() => {
      // AI smartly uses Magnet or Bomb occasionally before rolling!
      if (cur.items.includes('magnet') && Math.random() < 0.6) {
        useItem(cur.slot, 'magnet');
      } else if (cur.items.includes('banana') && Math.random() < 0.45) {
        useItem(cur.slot, 'banana');
      }
      executeRoll();
    }, 520);
    return () => clearTimeout(timer);
  }, [executeRoll, moving, pending, players, rolling, screen, turnIdx]);

  const useItem = (slot: number, kind: MonopolyItemKind) => {
    const cur = playersRef.current[slot];
    if (!cur || !cur.items.includes(kind)) return;

    if (kind === 'dice') {
      setRemoteDiceMode(true);
      setBombMode(false);
      return;
    }

    if (kind === 'bomb') {
      const hasOppProp = Object.values(ownershipRef.current).some((o) => o.ownerSlot !== slot);
      if (!hasOppProp) {
        pushLog('💣 场上还没有对手的地盘可炸！');
        return;
      }
      setBombMode(true);
      setRemoteDiceMode(false);
      return;
    }

    const consume = (arr: MonopolyItemKind[]) => {
      const idx = arr.indexOf(kind);
      const copy = [...arr];
      if (idx !== -1) copy.splice(idx, 1);
      return copy;
    };

    if (kind === 'banana') {
      setBananaTraps((prev) => ({ ...prev, [cur.pos]: slot }));
      setPlayers((prev) =>
        prev.map((p) => (p.slot === slot ? { ...p, items: consume(p.items), expr: EXPR.WINK } : p))
      );
      monopolySfx.step();
      pushLog(`🍌 ${cur.name} 在【${BOARD_TILES[cur.pos].name}】偷偷放下香蕉皮！`);
    } else if (kind === 'magnet') {
      const rich = playersRef.current
        .filter((p) => !p.bankrupt && p.slot !== slot)
        .sort((a, b) => b.cash - a.cash)[0];
      if (!rich) return;
      const steal = Math.min(130, Math.max(0, rich.cash));
      setPlayers((prev) =>
        prev.map((p) => {
          if (p.slot === slot) return { ...p, cash: p.cash + steal, items: consume(p.items), expr: EXPR.LAUGH };
          if (p.slot === rich.slot) return { ...p, cash: p.cash - steal, expr: EXPR.ANGRY };
          return p;
        })
      );
      monopolySfx.cash();
      pushLog(`🧲 ${cur.name} 用超级磁铁从 ${rich.name} 口袋吸走 $${steal}！`);
    }
  };

  const handleBombTile = (tileIdx: number) => {
    if (!bombMode) return;
    const cur = players[turnIdx];
    const owned = ownership[tileIdx];
    if (!owned || owned.ownerSlot === cur.slot) return;

    const nextOwn = { ...ownership };
    if (owned.level > 1) {
      nextOwn[tileIdx] = { ...owned, level: owned.level - 1 };
    } else {
      delete nextOwn[tileIdx];
    }
    setOwnership(nextOwn);

    const idx = cur.items.indexOf('bomb');
    const nextItems = [...cur.items];
    if (idx !== -1) nextItems.splice(idx, 1);
    setPlayers((prev) =>
      prev.map((p) =>
        p.slot === cur.slot
          ? { ...p, items: nextItems, expr: EXPR.LAUGH }
          : p.slot === owned.ownerSlot
          ? { ...p, expr: EXPR.ANGRY }
          : p
      )
    );
    setBombMode(false);
    monopolySfx.bomb();
    pushLog(`💣 ${cur.name} 炸毁了【${BOARD_TILES[tileIdx].name}】！`);
  };

  const handleRemoteDicePick = (val: number) => {
    const cur = players[turnIdx];
    const idx = cur.items.indexOf('dice');
    const nextItems = [...cur.items];
    if (idx !== -1) nextItems.splice(idx, 1);
    setPlayers((prev) => prev.map((p) => (p.slot === cur.slot ? { ...p, items: nextItems } : p)));
    executeRoll(val);
  };

  const confirmDecision = (accept: boolean) => {
    if (!pending) return;
    const cur = players[turnIdx];
    const tile = BOARD_TILES[pending.tileIdx];
    let nextPlayers = players.map((p) => ({ ...p }));

    if (accept && cur.cash >= pending.cost) {
      nextPlayers[cur.slot].cash -= pending.cost;
      nextPlayers[cur.slot].expr = EXPR.LAUGH;
      if (pending.kind === 'buy') {
        setOwnership((prev) => ({ ...prev, [pending.tileIdx]: { ownerSlot: cur.slot, level: 1 } }));
        pushLog(`🏠 ${cur.name} 买下了【${tile.name}】(-$${pending.cost})`);
      } else {
        setOwnership((prev) => ({
          ...prev,
          [pending.tileIdx]: { ownerSlot: cur.slot, level: (prev[pending.tileIdx]?.level || 1) + 1 },
        }));
        pushLog(`⬆️ ${cur.name} 升级了【${tile.name}】(-$${pending.cost})`);
      }
      monopolySfx.cash();
    }
    setPlayers(nextPlayers);
    setPending(null);
    advanceTurn(cur.slot, round, nextPlayers);
  };

  const currentPlayer = players[turnIdx];
  const rankedPlayers = [...players].sort((a, b) => calcNetWorth(b, ownership) - calcNetWorth(a, ownership));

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
            onClick={() => setMuted(monopolySfx.toggleMute())}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-black text-lg tracking-wider text-amber-300">
            🎲 CRAZY MONOPOLY · 校园极速大富翁
          </span>
          {screen === 'playing' && (
            <span className="bg-slate-900 border border-amber-400/40 rounded-xl px-3 py-1 text-sm font-black text-yellow-300">
              第 {round} / {MAX_ROUNDS} 回合
            </span>
          )}
        </div>

        {screen === 'playing' ? (
          <button
            type="button"
            onClick={() => setScreen('select')}
            className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重开
          </button>
        ) : (
          <div className="text-xs text-slate-400 font-bold">15 回合极速房产争夺战</div>
        )}
      </header>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 relative">
        {screen === 'loading' && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-6xl animate-bounce">🎲</div>
            <div className="text-xl font-black text-amber-300">正在铺设校园大富翁棋盘...</div>
          </div>
        )}

        {/* Mode Select */}
        {screen === 'select' && assets && (
          <div className="w-full max-w-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-7 shadow-2xl flex flex-col gap-6">
            <div>
              <div className="text-xs font-black tracking-widest text-amber-400">CRAZY MONOPOLY</div>
              <h2 className="text-3xl font-black text-white">校园极速大富翁</h2>
              <p className="text-sm text-slate-400 font-semibold mt-1">
                24 格校园地盘、4 大色系垄断翻倍、拆迁炸弹 / 香蕉皮 / 超级磁铁 / 遥控骰子！15 回合按总资产决出校园首富！
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setMode('1p')}
                className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                  mode === '1p'
                    ? 'bg-amber-500/20 border-amber-400'
                    : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="font-black text-lg text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-amber-400" /> 1P vs 3 AI
                </div>
                <p className="text-xs text-slate-400 mt-1 font-semibold">单人与 3 名 AI 同学抢地收租</p>
              </button>

              <button
                type="button"
                onClick={() => setMode('2p')}
                className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                  mode === '2p'
                    ? 'bg-sky-500/20 border-sky-400'
                    : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="font-black text-lg text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-sky-400" /> 2P + 2 AI 同屏
                </div>
                <p className="text-xs text-slate-400 mt-1 font-semibold">双人轮流掷骰子 + 互丢炸弹</p>
              </button>
            </div>

            <button
              type="button"
              onClick={startGame}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-xl font-black text-white shadow-xl flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Sparkles className="w-6 h-6" />
              开始掷骰子！
            </button>
          </div>
        )}

        {/* 7x7 Board Stage */}
        {(screen === 'playing' || screen === 'gameover') && assets && (
          <div className="w-full h-full max-w-[1060px] grid grid-cols-7 grid-rows-7 gap-1.5">
            {/* Perimeter 24 Tiles */}
            {BOARD_TILES.map((tile) => {
              const own = ownership[tile.index];
              const owner = own ? players[own.ownerSlot] : null;
              const here = players.filter((p) => !p.bankrupt && p.pos === tile.index);
              const isBombTarget = bombMode && own && own.ownerSlot !== currentPlayer?.slot;
              const hasBanana = bananaTraps[tile.index] !== undefined;

              return (
                <div
                  key={tile.index}
                  onClick={() => isBombTarget && handleBombTile(tile.index)}
                  style={{
                    gridRow: tile.gridRow + 1,
                    gridColumn: tile.gridCol + 1,
                    borderColor: isBombTarget
                      ? '#fb7185'
                      : owner
                      ? owner.color
                      : 'rgba(255,255,255,0.12)',
                  }}
                  className={`relative rounded-xl bg-slate-900/90 border-2 p-1.5 flex flex-col justify-between overflow-hidden transition ${
                    isBombTarget ? 'cursor-pointer ring-2 ring-rose-400 animate-pulse bg-rose-950/50' : ''
                  }`}
                >
                  {/* District Color Top Strip */}
                  {tile.groupColor && (
                    <div
                      className="h-1.5 -mx-1.5 -mt-1.5 mb-0.5 shrink-0"
                      style={{ backgroundColor: tile.groupColor }}
                    />
                  )}

                  <div className="flex items-center justify-between text-[11px] leading-none">
                    <span className="text-base leading-none">{tile.emoji}</span>
                    {own ? (
                      <span className="text-[10px] font-black text-yellow-300">
                        {'⭐'.repeat(own.level)}
                      </span>
                    ) : tile.price ? (
                      <span className="text-[10px] font-extrabold text-amber-300">${tile.price}</span>
                    ) : null}
                  </div>

                  <div className="text-[11px] font-black text-white leading-tight truncate">
                    {tile.name}
                  </div>

                  {own && (
                    <div className="text-[10px] font-bold text-slate-300 leading-none">
                      租 ${calcRent(tile.index, ownership)}
                    </div>
                  )}

                  {hasBanana && (
                    <span className="absolute top-1 right-1 text-xs" title="香蕉皮陷阱">
                      🍌
                    </span>
                  )}

                  {/* Player Tokens on this tile */}
                  {here.length > 0 && (
                    <div className="absolute inset-0 flex items-center justify-center gap-0.5 bg-slate-950/35 pointer-events-none">
                      {here.map((p) => (
                        <div
                          key={p.slot}
                          style={{ borderColor: p.color }}
                          className="w-9 h-9 rounded-full border-2 overflow-hidden bg-slate-900 shadow-lg"
                        >
                          <HeadPortrait
                            image={assets.heads.get(p.charId)}
                            exprIndex={p.expr}
                            size={72}
                            className="w-full h-full"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Center Courtyard (5x5 inside 7x7) */}
            <div className="col-start-2 col-end-7 row-start-2 row-end-7 bg-slate-950/80 border border-white/10 rounded-3xl p-4 flex flex-col justify-between gap-3 overflow-hidden">
              {/* 4 Player Status Cards */}
              <div className="grid grid-cols-4 gap-2">
                {players.map((p) => {
                  const active = p.slot === turnIdx && screen === 'playing';
                  return (
                    <div
                      key={p.slot}
                      style={{ borderColor: active ? p.color : 'rgba(255,255,255,0.1)' }}
                      className={`rounded-2xl p-2 border-2 flex items-center gap-2 transition ${
                        p.bankrupt
                          ? 'opacity-40 grayscale bg-slate-950'
                          : active
                          ? 'bg-slate-800/90 shadow-lg'
                          : 'bg-slate-900/70'
                      }`}
                    >
                      <div
                        className="w-10 h-10 rounded-full border-2 overflow-hidden shrink-0 bg-slate-950"
                        style={{ borderColor: p.color }}
                      >
                        <HeadPortrait
                          image={assets.heads.get(p.charId)}
                          exprIndex={p.expr}
                          size={80}
                          className="w-full h-full"
                        />
                      </div>
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-black truncate">
                          <span style={{ color: p.color }}>{p.label}</span> {p.name}
                        </div>
                        <div className="text-xs font-black text-yellow-300 flex items-center gap-0.5 mt-0.5">
                          <Coins className="w-3 h-3" /> ${p.cash}
                        </div>
                        <div className="text-[10px] text-slate-400 font-bold">
                          资产 ${calcNetWorth(p, ownership)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Center Interactive Action Area */}
              <div className="flex-1 flex flex-col items-center justify-center gap-3">
                {bombMode ? (
                  <div className="bg-rose-950/80 border-2 border-rose-400 rounded-2xl px-6 py-4 text-center flex flex-col items-center gap-2">
                    <div className="text-lg font-black text-rose-200">
                      💣 请点击棋盘上任意闪烁的对手地盘将其炸毁！
                    </div>
                    <button
                      type="button"
                      onClick={() => setBombMode(false)}
                      className="px-4 py-1.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-200 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                ) : remoteDiceMode ? (
                  <div className="bg-sky-950/80 border-2 border-sky-400 rounded-2xl px-6 py-4 text-center flex flex-col items-center gap-3">
                    <div className="text-base font-black text-sky-200">🎯 遥控骰子：选择本回合点数！</div>
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5, 6].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => handleRemoteDicePick(v)}
                          className="w-11 h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xl cursor-pointer transition"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : pending && currentPlayer ? (
                  <div className="bg-slate-900 border-2 border-amber-400 rounded-2xl px-6 py-4 text-center flex flex-col items-center gap-3 shadow-xl">
                    <div className="text-lg font-black text-white">
                      {BOARD_TILES[pending.tileIdx].emoji}{' '}
                      {pending.kind === 'buy' ? '购买' : '升级'}【{BOARD_TILES[pending.tileIdx].name}】？
                    </div>
                    <div className="text-sm font-bold text-yellow-300">费用：${pending.cost}</div>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => confirmDecision(true)}
                        className="px-6 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer transition"
                      >
                        确认买下
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmDecision(false)}
                        className="px-5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold cursor-pointer transition"
                      >
                        放弃
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <div
                      className={`text-7xl leading-none select-none transition-transform ${
                        rolling ? 'animate-spin' : ''
                      }`}
                    >
                      {DICE_FACES[diceVal - 1]}
                    </div>

                    {currentPlayer && !currentPlayer.isAI ? (
                      <button
                        type="button"
                        disabled={rolling || moving}
                        onClick={() => executeRoll()}
                        className="px-9 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 disabled:opacity-50 text-lg font-black text-white shadow-xl flex items-center gap-2 cursor-pointer transition"
                      >
                        <Dices className="w-5 h-5" />
                        {currentPlayer.label} {currentPlayer.name} 掷骰子！
                      </button>
                    ) : (
                      <div className="text-sm font-black text-slate-300 animate-pulse">
                        🤖 {currentPlayer?.name} 正在思考行动...
                      </div>
                    )}
                  </div>
                )}

                {/* Human Held Items Bar */}
                {currentPlayer && !currentPlayer.isAI && !rolling && !moving && !pending && currentPlayer.items.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400">可用道具：</span>
                    {currentPlayer.items.map((kind, i) => {
                      const def = MONOPOLY_ITEMS[kind];
                      return (
                        <button
                          key={`${kind}-${i}`}
                          type="button"
                          onClick={() => useItem(currentPlayer.slot, kind)}
                          title={def.desc}
                          style={{ borderColor: def.color }}
                          className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border rounded-xl px-3 py-1 text-xs font-black text-white cursor-pointer transition"
                        >
                          <span>{def.emoji}</span>
                          <span>{def.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Event Log */}
              <div className="bg-slate-900/75 border border-white/10 rounded-2xl px-3.5 py-2 h-20 overflow-y-auto flex flex-col gap-0.5 text-xs font-bold">
                {logs.map((l, i) => (
                  <div key={i} className={i === 0 ? 'text-yellow-200' : 'text-slate-400'}>
                    {l}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {screen === 'gameover' && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-lg bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="flex flex-col items-center gap-2">
                <Trophy className="w-10 h-10 text-yellow-400" />
                {rankedPlayers[0] && (
                  <div className="w-24 h-24 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900">
                    <HeadPortrait
                      image={assets.heads.get(rankedPlayers[0].charId)}
                      exprIndex={EXPR.CELEBRATE}
                      size={180}
                      className="w-full h-full"
                    />
                  </div>
                )}
                <h2 className="text-3xl font-black text-yellow-300 flex items-center gap-2">
                  <Crown className="w-7 h-7 text-yellow-400" />
                  校园首富：{rankedPlayers[0]?.name}！
                </h2>
              </div>

              <div className="w-full flex flex-col gap-2">
                {rankedPlayers.map((p, idx) => (
                  <div
                    key={p.slot}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-2xl border ${
                      idx === 0
                        ? 'bg-amber-500/20 border-amber-400/60'
                        : 'bg-slate-900/80 border-white/10'
                    }`}
                  >
                    <span className="font-black text-sm">
                      {idx === 0 ? '👑 ' : `${idx + 1}. `}
                      <span style={{ color: p.color }}>{p.label}</span> {p.name}
                    </span>
                    <span className="font-black text-yellow-300 text-sm">
                      总资产 ${calcNetWorth(p, ownership)}（现金 ${p.cash}）
                    </span>
                  </div>
                ))}
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startGame}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换模式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
