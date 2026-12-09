import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadMinerAssets, type MinerAssets } from './engine/assets.ts';
import { minerSfx } from './engine/audio.ts';
import {
  MinerEngine,
  type MinerHudSnapshot,
  type MinerStageSummary,
} from './engine/MinerEngine.ts';
import { EXPR, SHOP_ITEMS, type ShopItemId } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'shop' | 'gameover';

const BEST_KEY = 'bba_miner_best_v1';

interface MinerBest {
  bestStage: number;
  bestCash: number;
}

function loadBest(): MinerBest {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { bestStage: 0, bestCash: 0 };
    const p = JSON.parse(raw);
    return { bestStage: Number(p.bestStage) || 0, bestCash: Number(p.bestCash) || 0 };
  } catch {
    return { bestStage: 0, bestCash: 0 };
  }
}

function saveBest(b: MinerBest) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    // ignore
  }
}

export default function MinerGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MinerEngine | null>(null);

  const [assets, setAssets] = useState<MinerAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<MinerHudSnapshot | null>(null);
  const [summary, setSummary] = useState<MinerStageSummary | null>(null);
  const [shopCash, setShopCash] = useState(0);
  const [shopDynamites, setShopDynamites] = useState(1);
  const [boughtBuffs, setBoughtBuffs] = useState<Set<ShopItemId>>(new Set());
  const [best, setBest] = useState<MinerBest>(loadBest);
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    let active = true;
    loadMinerAssets().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
      if (loaded.roster.length > 0) setSelectedCharId(loaded.roster[0].id);
      setScreen('select');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!assets || !canvasRef.current) return;
    const engine = new MinerEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onStageEnd: (sum) => {
        const prev = loadBest();
        const broke = sum.stage > prev.bestStage || sum.cash > prev.bestCash;
        if (broke) {
          const next = {
            bestStage: Math.max(prev.bestStage, sum.stage),
            bestCash: Math.max(prev.bestCash, sum.cash),
          };
          saveBest(next);
          setBest(next);
        }
        setIsNewRecord(broke);
        setSummary(sum);
        if (sum.cleared) {
          setShopCash(sum.cash);
          setShopDynamites(sum.dynamites);
          setBoughtBuffs(new Set());
          setScreen('shop');
        } else {
          setScreen('gameover');
        }
      },
    });
    engineRef.current = engine;

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(canvasRef.current);

    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [assets]);

  const togglePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (screen === 'playing' || screen === 'paused') {
      const paused = engine.togglePause();
      setScreen(paused ? 'paused' : 'playing');
    }
  }, [screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (screen === 'playing' || screen === 'paused') {
          e.preventDefault();
          togglePause();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, togglePause]);

  const startRun = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !assets) return;
    const char = assets.roster.find((c) => c.id === selectedCharId) || assets.roster[0];
    if (!char) return;
    setSummary(null);
    setIsNewRecord(false);
    setScreen('playing');
    engine.startNewRun(char);
    requestAnimationFrame(() => engine.resize());
  }, [assets, selectedCharId]);

  const buyShopItem = (id: ShopItemId, cost: number) => {
    if (shopCash < cost) return;
    if (id !== 'dynamite' && boughtBuffs.has(id)) return;
    setShopCash((c) => c - cost);
    minerSfx.cash(false);
    if (id === 'dynamite') {
      setShopDynamites((d) => d + 1);
    } else {
      setBoughtBuffs((prev) => new Set(prev).add(id));
    }
  };

  const proceedNextStage = () => {
    if (!engineRef.current) return;
    setScreen('playing');
    engineRef.current.startNextStage(boughtBuffs, shopCash, shopDynamites);
    requestAnimationFrame(() => engineRef.current?.resize());
  };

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

          {(screen === 'playing' || screen === 'paused') && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                togglePause();
              }}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold cursor-pointer transition"
            >
              {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {screen === 'paused' ? '继续' : '暂停'}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMuted(minerSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Live HUD */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3">
            <span className="bg-slate-900 border border-white/15 rounded-xl px-3 py-1 text-sm font-black text-amber-300">
              第 {hud.stage} 关
            </span>
            <span
              className={`bg-slate-900 border rounded-xl px-3.5 py-1 text-base font-black flex items-center gap-1 ${
                hud.cash >= hud.target
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-yellow-400/40 text-yellow-300'
              }`}
            >
              <Coins className="w-4 h-4" /> ${hud.cash} / ${hud.target}
            </span>
            <span
              className={`bg-slate-900 border rounded-xl px-3.5 py-1 text-base font-black ${
                hud.timeLeft <= 10
                  ? 'border-rose-400 text-rose-300 animate-pulse'
                  : 'border-white/15 text-cyan-300'
              }`}
            >
              ⏱️ {hud.timeLeft}s
            </span>

            {hud.canDynamite ? (
              <button
                type="button"
                onClick={() => engineRef.current?.useDynamite()}
                className="bg-rose-600 hover:bg-rose-500 text-white border border-rose-300 rounded-xl px-3.5 py-1 text-sm font-black cursor-pointer animate-bounce"
              >
                🧨 炸掉 [E] (×{hud.dynamites})
              </button>
            ) : (
              <span className="bg-slate-900 border border-white/10 rounded-xl px-3 py-1 text-xs font-bold text-slate-300">
                🧨 ×{hud.dynamites}
                {hud.hasStrength && ' · 🧪大力'}
                {hud.hasClover && ' · 🍀幸运'}
                {hud.hasPolish && ' · 💎抛光'}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-amber-300">
            <span>🎣</span>
            <span>CRAZY MINER · 校园黄金矿工</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden lg:block">
          点击 / Space 下钩 · E / ↑ 炸掉重物
        </div>
      </header>

      {/* Main Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas ref={canvasRef} className="w-full h-full block cursor-pointer" />

        {/* Loading */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🎣</div>
            <div className="text-xl font-black text-amber-300">正在布置地下宝藏...</div>
          </div>
        )}

        {/* Character Select */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-amber-400">CRAZY MINER</div>
                  <h2 className="text-3xl font-black text-white">校园黄金矿工</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    抓金球、蓝钻、神秘盲盒和埋在土里摸鱼的同学！避开重石头和 TNT，每关结束逛小卖部买神装！
                  </p>
                </div>
                {best.bestCash > 0 && (
                  <div className="bg-slate-900 border border-yellow-400/30 rounded-2xl px-4 py-2 text-xs font-extrabold text-yellow-200 flex flex-col items-end">
                    <span>🏅 最高关卡：第 {best.bestStage} 关</span>
                    <span>💰 最高资产：${best.bestCash}</span>
                  </div>
                )}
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
                          ? 'bg-amber-500/20 border-amber-400 scale-[1.03]'
                          : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <HeadPortrait
                        image={assets.heads.get(c.id)}
                        exprIndex={sel ? EXPR.LAUGH : EXPR.SMILE}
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
                onClick={startRun}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500 hover:brightness-110 text-xl font-black text-slate-950 shadow-xl shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                下钩挖宝！
              </button>
            </div>
          </div>
        )}

        {/* Between-Stage Campus Shop */}
        {screen === 'shop' && summary && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-400/40 rounded-3xl p-7 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black text-emerald-400">
                    ✅ 第 {summary.stage} 关达成目标！
                  </div>
                  <h2 className="text-3xl font-black text-white flex items-center gap-2">
                    <ShoppingBag className="w-7 h-7 text-amber-400" /> 课间小卖部
                  </h2>
                </div>
                <div className="bg-slate-950 border border-yellow-400/40 rounded-2xl px-5 py-2 text-2xl font-black text-yellow-300 flex items-center gap-2">
                  <Coins className="w-6 h-6" /> ${shopCash}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {SHOP_ITEMS.map((item) => {
                  const owned = item.id !== 'dynamite' && boughtBuffs.has(item.id);
                  const afford = shopCash >= item.cost;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={owned || !afford}
                      onClick={() => buyShopItem(item.id, item.cost)}
                      style={{ borderColor: owned ? '#4ade80' : item.color }}
                      className={`rounded-2xl p-4 border-2 bg-slate-900/90 flex flex-col items-center text-center gap-2 transition ${
                        owned
                          ? 'opacity-70 cursor-default'
                          : afford
                          ? 'hover:-translate-y-1 cursor-pointer'
                          : 'opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <span className="text-4xl">{item.emoji}</span>
                      <div className="font-black text-base text-white">{item.name}</div>
                      <p className="text-xs text-slate-400 leading-snug flex-1">{item.desc}</p>
                      <div
                        className={`w-full py-1.5 rounded-xl text-sm font-black ${
                          owned ? 'bg-emerald-500/20 text-emerald-300' : 'bg-yellow-400 text-slate-950'
                        }`}
                      >
                        {owned ? '已购买' : `$${item.cost}`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={proceedNextStage}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-xl font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
              >
                进入第 {summary.stage + 1} 关 <ArrowRight className="w-6 h-6" />
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[280px]">
              <h3 className="text-3xl font-black text-amber-300">挖矿暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续挖宝
              </button>
              <button
                type="button"
                onClick={startRun}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer transition"
              >
                重新开始
              </button>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {screen === 'gameover' && summary && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-md bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-400/40 rounded-3xl p-8 text-center flex flex-col items-center gap-5 shadow-2xl">
              <Trophy className="w-14 h-14 text-yellow-400" />
              <div>
                <h2 className="text-3xl font-black text-white">止步第 {summary.stage} 关</h2>
                <p className="text-sm font-bold text-slate-400 mt-1">
                  最终资产 ${summary.cash}（目标 ${summary.target}）
                </p>
                {isNewRecord && (
                  <span className="inline-block mt-2 bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-black text-xs px-3.5 py-1 rounded-full">
                    <Flame className="w-3.5 h-3.5 inline mr-1" />
                    刷新挖矿纪录！
                  </span>
                )}
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startRun}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再挖一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换矿工
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
