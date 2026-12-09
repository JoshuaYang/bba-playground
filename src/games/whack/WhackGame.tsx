import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Heart,
  Infinity as InfinityIcon,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadWhackAssets, type WhackAssets } from './engine/assets.ts';
import { whackSfx } from './engine/audio.ts';
import {
  WhackEngine,
  type WhackHudSnapshot,
  type WhackResult,
} from './engine/WhackEngine.ts';
import { EXPR, type WhackMode } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

const BEST_KEY = 'bba_whack_best_v1';

interface WhackBest {
  arcade: number;
  endless: number;
}

function loadBest(): WhackBest {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { arcade: 0, endless: 0 };
    const p = JSON.parse(raw);
    return { arcade: Number(p.arcade) || 0, endless: Number(p.endless) || 0 };
  } catch {
    return { arcade: 0, endless: 0 };
  }
}

function saveBest(b: WhackBest) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    // ignore
  }
}

export default function WhackGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WhackEngine | null>(null);

  const [assets, setAssets] = useState<WhackAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<WhackMode>('arcade');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<WhackHudSnapshot | null>(null);
  const [result, setResult] = useState<WhackResult | null>(null);
  const [best, setBest] = useState<WhackBest>(loadBest);
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    let active = true;
    loadWhackAssets().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
      setScreen('select');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!assets || !canvasRef.current) return;
    const engine = new WhackEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        const prev = loadBest();
        const prevScore = res.mode === 'arcade' ? prev.arcade : prev.endless;
        const broke = res.score > prevScore;
        setIsNewRecord(broke);
        if (broke) {
          const next = { ...prev, [res.mode]: res.score };
          saveBest(next);
          setBest(next);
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

  const startMatch = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setResult(null);
    setIsNewRecord(false);
    setScreen('playing');
    engine.start(mode);
    requestAnimationFrame(() => engine.resize());
  }, [mode]);

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090d1f] text-slate-100 relative">
      {/* Top HUD Bar */}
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
              setMuted(whackSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Live Score & Timer/Hearts */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3">
            {hud.mode === 'arcade' ? (
              <div
                className={`px-4 py-1 rounded-xl font-black text-lg tracking-wider border ${
                  hud.fever
                    ? 'bg-amber-500/30 border-amber-400 text-yellow-200 animate-pulse'
                    : 'bg-slate-900 border-white/15 text-cyan-300'
                }`}
              >
                {hud.fever ? '🔥 ' : '⏱️ '}
                {hud.timeLeft}s
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-slate-900 border border-white/15 rounded-xl px-3.5 py-1">
                {[0, 1, 2].map((i) => (
                  <Heart
                    key={i}
                    className={`w-5 h-5 ${
                      i < hud.lives ? 'text-rose-500 fill-rose-500' : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center gap-3 bg-slate-900 border border-white/15 rounded-xl px-4 py-1 text-base font-black">
              <span className="text-yellow-300">得分 {hud.score}</span>
              {hud.combo >= 2 && (
                <span className="text-orange-400 text-sm">🔥 {hud.combo} 连击</span>
              )}
              {hud.fever && (
                <span className="bg-amber-400 text-slate-950 text-xs px-2 py-0.5 rounded-full">
                  ×2 FEVER
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-rose-300">
            <span>🔨</span>
            <span>CRAZY WHACK · 教室打地鼠</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden md:block">
          鼠标点击 / 键盘 QWE·ASD·ZXC 极速砸头
        </div>
      </header>

      {/* Main Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas
          ref={canvasRef}
          className={`w-full h-full block ${screen === 'playing' ? 'cursor-none' : ''}`}
        />

        {/* Loading */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🔨</div>
            <div className="text-xl font-black text-rose-300">正在擦亮大红木锤...</div>
          </div>
        )}

        {/* Mode Select & Rules */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-rose-400">CRAZY WHACK</div>
                  <h2 className="text-3xl font-black text-white">教室打地鼠</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    课桌里冒出偷懒摸鱼的同学，抡起大红木锤狂砸！支持鼠标点击或键盘 QWE / ASD / ZXC 九宫格！
                  </p>
                </div>

                {(best.arcade > 0 || best.endless > 0) && (
                  <div className="bg-slate-900 border border-yellow-400/30 rounded-2xl px-4 py-2 text-xs font-extrabold text-yellow-200 flex flex-col items-end">
                    <span>🏆 街机最高：{best.arcade}</span>
                    <span>♾️ 无尽最高：{best.endless}</span>
                  </div>
                )}
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('arcade')}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    mode === 'arcade'
                      ? 'bg-gradient-to-br from-rose-500/25 to-amber-500/25 border-rose-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <Trophy className="w-5 h-5 text-yellow-400" /> 60秒街机冲分
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-400/20 text-rose-300">
                      推荐
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    越往后越疯，最后 15 秒双倍 FEVER 时刻，连击越高分越炸！
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('endless')}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    mode === 'endless'
                      ? 'bg-gradient-to-br from-purple-500/25 to-rose-600/25 border-purple-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <InfinityIcon className="w-5 h-5 text-purple-400" /> 无尽生存
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-purple-400/20 text-purple-300">
                      3 条命
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    漏砸摸鱼同学或误伤三好学生/炸弹都会扣心，挑战极限手速！
                  </p>
                </button>
              </div>

              {/* Target Guide */}
              <div className="grid grid-cols-5 gap-2.5 text-center text-xs">
                <div className="bg-slate-900/80 border border-emerald-400/30 rounded-2xl p-3 flex flex-col items-center gap-1">
                  <span className="text-2xl">😜</span>
                  <span className="font-black text-emerald-300">摸鱼同学</span>
                  <span className="text-slate-400">砸！+100</span>
                </div>
                <div className="bg-slate-900/80 border border-yellow-400/40 rounded-2xl p-3 flex flex-col items-center gap-1">
                  <span className="text-2xl">✨</span>
                  <span className="font-black text-yellow-300">黄金同学</span>
                  <span className="text-slate-400">+350 / +2秒</span>
                </div>
                <div className="bg-slate-900/80 border border-purple-400/40 rounded-2xl p-3 flex flex-col items-center gap-1">
                  <span className="text-2xl">👑</span>
                  <span className="font-black text-purple-300">教导主任</span>
                  <span className="text-slate-400">连砸5下爆狂热</span>
                </div>
                <div className="bg-slate-900/80 border border-sky-400/40 rounded-2xl p-3 flex flex-col items-center gap-1">
                  <span className="text-2xl">😇</span>
                  <span className="font-black text-sky-300">三好学生</span>
                  <span className="text-rose-400 font-bold">别砸！-200</span>
                </div>
                <div className="bg-slate-900/80 border border-rose-500/40 rounded-2xl p-3 flex flex-col items-center gap-1">
                  <span className="text-2xl">💣</span>
                  <span className="font-black text-rose-400">恶作剧炸弹</span>
                  <span className="text-rose-400 font-bold">别点！-150</span>
                </div>
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-rose-500 via-pink-600 to-amber-500 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-rose-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                抡锤开砸！
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <h3 className="text-3xl font-black text-rose-300">课间暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-lg cursor-pointer transition"
              >
                继续狂砸
              </button>
              <button
                type="button"
                onClick={startMatch}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer transition"
              >
                重新开局
              </button>
              <button
                type="button"
                onClick={() => setScreen('select')}
                className="w-full py-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 font-bold cursor-pointer transition"
              >
                切换模式
              </button>
            </div>
          </div>
        )}

        {/* Result Modal */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-xl bg-gradient-to-br from-slate-900 to-slate-950 border border-rose-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="flex flex-col items-center gap-2">
                <div className="w-24 h-24 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900 shadow-lg">
                  <HeadPortrait
                    image={assets.heads.get(result.mvpCharId)}
                    exprIndex={result.score >= 4500 ? EXPR.CELEBRATE : EXPR.LAUGH}
                    size={180}
                    className="w-full h-full"
                  />
                </div>
                <div className="text-sm font-black text-amber-300">{result.rankLabel}</div>
                <h2 className="text-4xl font-black text-white">{result.score} 分</h2>
                {isNewRecord && (
                  <span className="bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-black text-xs px-3.5 py-1 rounded-full">
                    <Flame className="w-3.5 h-3.5 inline mr-1" />
                    刷新最高分纪录！
                  </span>
                )}
              </div>

              <div className="w-full grid grid-cols-4 gap-2.5 text-center">
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">总命中</div>
                  <div className="text-xl font-black text-emerald-400">{result.hits}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">最高连击</div>
                  <div className="text-xl font-black text-orange-400">{result.maxCombo}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">击飞主任</div>
                  <div className="text-xl font-black text-purple-300">👑 {result.bossesKo}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">误伤/踩雷</div>
                  <div className="text-xl font-black text-rose-400">{result.badHits}</div>
                </div>
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" />
                  再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  切换模式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
