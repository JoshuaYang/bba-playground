import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Hammer,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { loadMergeAssets, type MergeAssets } from './engine/assets.ts';
import { mergeSfx } from './engine/audio.ts';
import {
  MergeEngine,
  type MergeHudSnapshot,
  type MergeResult,
} from './engine/MergeEngine.ts';
import { EXPR, MERGE_TIERS } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'playing' | 'paused' | 'gameover';

const BEST_KEY = 'bba_merge_best_v1';

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(s: number) {
  try {
    localStorage.setItem(BEST_KEY, String(s));
  } catch {
    // ignore
  }
}

export default function MergeGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MergeEngine | null>(null);

  const [assets, setAssets] = useState<MergeAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<MergeHudSnapshot | null>(null);
  const [result, setResult] = useState<MergeResult | null>(null);
  const [bestScore, setBestScore] = useState(loadBest);
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    let active = true;
    loadMergeAssets().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!assets || !canvasRef.current) return;
    const engine = new MergeEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        const prev = loadBest();
        const broke = res.score > prev;
        setIsNewRecord(broke);
        if (broke) {
          saveBest(res.score);
          setBestScore(res.score);
        }
        setResult(res);
        setScreen('gameover');
      },
    });
    engineRef.current = engine;

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(canvasRef.current);

    // Start immediately on enter!
    setScreen('playing');
    engine.start();
    requestAnimationFrame(() => engine.resize());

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

  const restart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setResult(null);
    setIsNewRecord(false);
    setScreen('playing');
    engine.start();
    requestAnimationFrame(() => engine.resize());
  }, []);

  const nextTier = hud ? MERGE_TIERS[hud.nextLevel] : MERGE_TIERS[0];
  const nextChar = assets ? assets.roster[nextTier.charSlot % assets.roster.length] : null;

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
            onClick={(e) => {
              e.currentTarget.blur();
              togglePause();
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold cursor-pointer transition"
          >
            {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {screen === 'paused' ? '继续' : '暂停'}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              restart();
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold cursor-pointer transition"
          >
            <RotateCcw className="w-4 h-4" />
            重来
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMuted(mergeSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        <div className="flex items-center gap-2 font-black text-lg tracking-wider text-yellow-300">
          <span>🍉</span>
          <span>CRAZY MERGE · 合成大同学</span>
        </div>

        <div className="text-xs text-slate-400 font-bold hidden md:block">
          鼠标移动/点击投放 · A/D + Space 也可用
        </div>
      </header>

      {/* Main 3-Column Stage */}
      <div className="flex-1 min-h-0 flex items-stretch justify-center gap-4 p-4 relative">
        {/* Left: Evolution Ladder */}
        <aside className="hidden lg:flex w-60 bg-slate-900/75 border border-white/10 rounded-3xl p-4 flex-col gap-2 overflow-y-auto shrink-0">
          <div className="text-xs font-black tracking-wider text-yellow-300 flex items-center gap-1.5 mb-1">
            <Sparkles className="w-4 h-4" /> 进化图鉴（10阶）
          </div>
          {MERGE_TIERS.map((t) => {
            const unlocked = (hud?.maxTier ?? 0) >= t.level;
            const ch = assets?.roster[t.charSlot % (assets?.roster.length || 1)];
            return (
              <div
                key={t.level}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border transition ${
                  unlocked
                    ? 'bg-slate-800/80 border-white/15'
                    : 'bg-slate-950/50 border-white/5 opacity-45'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-full overflow-hidden border-2 shrink-0"
                    style={{ borderColor: t.color, backgroundColor: t.bg }}
                  >
                    {ch && (
                      <HeadPortrait
                        image={assets?.heads.get(ch.id)}
                        exprIndex={t.expr}
                        size={64}
                        className="w-full h-full"
                      />
                    )}
                  </div>
                  <span className="text-xs font-black text-slate-100">
                    {t.level === 9 ? '👑 ' : `${t.level + 1}. `}
                    {t.name}
                  </span>
                </div>
                <span className="text-[11px] font-extrabold text-yellow-300">+{t.points}</span>
              </div>
            );
          })}
        </aside>

        {/* Center: Physics Jar Canvas */}
        <div className="flex-1 min-w-0 max-w-[560px] relative flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className={`w-full h-full block ${hud?.hammerMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
          />

          {hud?.hammerMode && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 bg-rose-600 text-white font-black text-sm px-4 py-1.5 rounded-full shadow-lg animate-bounce">
              🔨 点击瓶内任意同学将其消除！
            </div>
          )}
        </div>

        {/* Right: Score, Next Preview & Rescue Skills */}
        <aside className="w-60 bg-slate-900/75 border border-white/10 rounded-3xl p-4 flex flex-col justify-between gap-4 shrink-0">
          <div className="flex flex-col gap-3">
            {/* Score Card */}
            <div className="bg-slate-950/80 border border-yellow-400/30 rounded-2xl p-4 text-center">
              <div className="text-xs font-bold text-slate-400">当前得分</div>
              <div className="text-4xl font-black text-yellow-300 mt-0.5">{hud?.score ?? 0}</div>
              <div className="text-xs font-bold text-slate-400 mt-1 flex items-center justify-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                最高纪录：{Math.max(bestScore, hud?.score ?? 0)}
              </div>
            </div>

            {/* Next Ball Preview */}
            <div className="bg-slate-950/80 border border-white/10 rounded-2xl p-3.5 flex flex-col items-center gap-2">
              <div className="text-xs font-black text-slate-400">下一个投放</div>
              <div
                className="w-16 h-16 rounded-full border-3 overflow-hidden flex items-center justify-center shadow-lg"
                style={{ borderColor: nextTier.color, backgroundColor: nextTier.bg }}
              >
                {nextChar && assets && (
                  <HeadPortrait
                    image={assets.heads.get(nextChar.id)}
                    exprIndex={nextTier.expr}
                    size={120}
                    className="w-full h-full"
                  />
                )}
              </div>
              <div className="text-xs font-black" style={{ color: nextTier.color }}>
                {nextTier.name}
              </div>
            </div>
          </div>

          {/* 3 Campus Rescue Skills */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-black text-slate-400">救命搞怪道具</div>

            <button
              type="button"
              disabled={!hud || hud.shakesLeft <= 0}
              onClick={() => engineRef.current?.useShakeDesk()}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/35 hover:to-orange-500/35 disabled:opacity-40 border border-amber-400/40 text-sm font-black text-amber-200 cursor-pointer transition"
            >
              <span className="flex items-center gap-2">
                <Wind className="w-4 h-4" /> 狂晃课桌
              </span>
              <span className="bg-slate-950/80 px-2 py-0.5 rounded-lg text-xs">×{hud?.shakesLeft ?? 0}</span>
            </button>

            <button
              type="button"
              disabled={!hud || hud.hammersLeft <= 0}
              onClick={() => engineRef.current?.toggleHammerMode()}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-black cursor-pointer transition disabled:opacity-40 ${
                hud?.hammerMode
                  ? 'bg-rose-600 border-rose-300 text-white shadow-lg'
                  : 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/40 text-rose-200'
              }`}
            >
              <span className="flex items-center gap-2">
                <Hammer className="w-4 h-4" /> {hud?.hammerMode ? '取消点杀' : '木锤点杀'}
              </span>
              <span className="bg-slate-950/80 px-2 py-0.5 rounded-lg text-xs">×{hud?.hammersLeft ?? 0}</span>
            </button>

            <button
              type="button"
              disabled={!hud || hud.swapsLeft <= 0}
              onClick={() => engineRef.current?.useSwapNext()}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 disabled:opacity-40 border border-sky-400/40 text-sm font-black text-sky-200 cursor-pointer transition"
            >
              <span className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4" /> 换一个
              </span>
              <span className="bg-slate-950/80 px-2 py-0.5 rounded-lg text-xs">×{hud?.swapsLeft ?? 0}</span>
            </button>
          </div>
        </aside>

        {/* Loading Overlay */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🍉</div>
            <div className="text-xl font-black text-yellow-300">正在准备合成玻璃瓶...</div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[280px]">
              <h3 className="text-3xl font-black text-yellow-300">游戏暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续合成
              </button>
              <button
                type="button"
                onClick={restart}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer transition"
              >
                重新开始
              </button>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-md bg-gradient-to-br from-slate-900 to-slate-950 border border-yellow-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="w-24 h-24 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900 shadow-lg">
                <HeadPortrait
                  image={
                    assets.heads.get(
                      assets.roster[MERGE_TIERS[result.maxTier].charSlot % assets.roster.length]?.id || '1'
                    )
                  }
                  exprIndex={result.megaCount > 0 ? EXPR.CELEBRATE : EXPR.SURPRISED}
                  size={180}
                  className="w-full h-full"
                />
              </div>

              <div className="text-center">
                <div className="text-sm font-black text-amber-300">
                  最高合成：{MERGE_TIERS[result.maxTier].name}
                </div>
                <h2 className="text-4xl font-black text-white mt-1">{result.score} 分</h2>
                {isNewRecord && (
                  <span className="inline-block mt-2 bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-black text-xs px-3.5 py-1 rounded-full">
                    <Flame className="w-3.5 h-3.5 inline mr-1" />
                    刷新历史最高分！
                  </span>
                )}
              </div>

              <div className="w-full grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">总合成</div>
                  <div className="text-xl font-black text-emerald-400">{result.merges}次</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">巨无霸</div>
                  <div className="text-xl font-black text-yellow-300">👑 {result.megaCount}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">历史最佳</div>
                  <div className="text-xl font-black text-cyan-300">{bestScore}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={restart}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-yellow-400 via-orange-500 to-rose-500 hover:brightness-110 text-lg font-black text-slate-950 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <RotateCcw className="w-5 h-5" />
                再来一局！
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
