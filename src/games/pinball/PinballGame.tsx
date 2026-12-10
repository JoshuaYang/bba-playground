import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadPinballAssets, type PinballAssets } from './engine/assets.ts';
import { pinballSfx } from './engine/audio.ts';
import {
  PinballEngine,
  type PinballHudSnapshot,
  type PinballResult,
} from './engine/PinballEngine.ts';
import { EXPR } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

const BEST_KEY = 'bba_pinball_best_v1';

interface PinballBest {
  bestWave: number;
  bestScore: number;
}

function loadBest(): PinballBest {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { bestWave: 0, bestScore: 0 };
    const p = JSON.parse(raw);
    return { bestWave: Number(p.bestWave) || 0, bestScore: Number(p.bestScore) || 0 };
  } catch {
    return { bestWave: 0, bestScore: 0 };
  }
}

function saveBest(b: PinballBest) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    // ignore
  }
}

export default function PinballGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PinballEngine | null>(null);

  const [assets, setAssets] = useState<PinballAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<PinballHudSnapshot | null>(null);
  const [result, setResult] = useState<PinballResult | null>(null);
  const [best, setBest] = useState<PinballBest>(loadBest);
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    let active = true;
    loadPinballAssets().then((loaded) => {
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
    const engine = new PinballEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        const prev = loadBest();
        const broke = res.wave > prev.bestWave || res.score > prev.bestScore;
        setIsNewRecord(broke);
        if (broke) {
          const next = {
            bestWave: Math.max(prev.bestWave, res.wave),
            bestScore: Math.max(prev.bestScore, res.score),
          };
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
      } else if (e.code === 'Space' && screen === 'playing') {
        e.preventDefault();
        engineRef.current?.boostOrRecall();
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
    setResult(null);
    setIsNewRecord(false);
    setScreen('playing');
    engine.start(char);
    requestAnimationFrame(() => engine.resize());
  }, [assets, selectedCharId]);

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
              setMuted(pinballSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Live HUD */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3">
            <span className="bg-slate-900 border border-sky-400/35 rounded-xl px-3.5 py-1 text-sm font-black text-sky-300">
              第 {hud.wave} 波
            </span>
            <span className="bg-slate-900 border border-yellow-400/35 rounded-xl px-3.5 py-1 text-base font-black text-yellow-300">
              得分 {hud.score}
            </span>
            <span className="bg-slate-900 border border-emerald-400/35 rounded-xl px-3 py-1 text-sm font-black text-emerald-300">
              弹珠 ×{hud.ballCount}
            </span>
            {hud.turnCombo >= 4 && (
              <span className="text-sm font-black text-orange-400">🔥 {hud.turnCombo} 连撞</span>
            )}
            {hud.shooting && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.boostOrRecall();
                }}
                className="flex items-center gap-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl px-3.5 py-1 text-sm font-black cursor-pointer transition"
              >
                <FastForward className="w-4 h-4" />
                {hud.speedMult < 2 ? '加速 2.5x [Space]' : '立即收回 [Space]'}
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-cyan-300">
            <span>🎱</span>
            <span>CRAZY PINBALL · 校园弹珠王</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden lg:block">
          鼠标瞄准/拖拽松手连发 · Space 加速/收回
        </div>
      </header>

      {/* Main Stage */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center">
        <canvas ref={canvasRef} className="w-full h-full block cursor-crosshair" />

        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🎱</div>
            <div className="text-xl font-black text-cyan-300">正在装填同学弹珠...</div>
          </div>
        )}

        {/* Select Screen */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-cyan-400">CRAZY PINBALL</div>
                  <h2 className="text-3xl font-black text-white">校园弹珠王</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    瞄准松手连发同学弹珠！吃 +1 球越弹越多、撞炸药桶 3×3 爆破、触发横排闪电清屏！
                  </p>
                </div>
                {best.bestWave > 0 && (
                  <div className="bg-slate-900 border border-yellow-400/30 rounded-2xl px-4 py-2 text-xs font-extrabold text-yellow-200 flex flex-col items-end">
                    <span>🏅 最高波次：第 {best.bestWave} 波</span>
                    <span>🔥 最高得分：{best.bestScore}</span>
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
                          ? 'bg-cyan-500/20 border-cyan-400 scale-[1.03]'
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

              <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                <div className="bg-slate-900/80 border border-emerald-400/30 rounded-2xl p-2.5 font-bold text-emerald-300">
                  ➕ 绿球：下回合弹珠数量 +1
                </div>
                <div className="bg-slate-900/80 border border-orange-400/30 rounded-2xl p-2.5 font-bold text-orange-300">
                  💣 炸药桶：一碰引爆 3×3 范围
                </div>
                <div className="bg-slate-900/80 border border-purple-400/30 rounded-2xl p-2.5 font-bold text-purple-300">
                  ⚡ 激光晶：穿透激发横排闪电
                </div>
              </div>

              <button
                type="button"
                onClick={startRun}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-600 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-cyan-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                拉弓开弹！
              </button>
            </div>
          </div>
        )}

        {/* Pause */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[280px]">
              <h3 className="text-3xl font-black text-cyan-300">游戏暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续弹射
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

        {/* Game Over */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-md bg-gradient-to-br from-slate-900 to-slate-950 border border-cyan-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="w-24 h-24 rounded-full border-4 border-cyan-400 overflow-hidden bg-slate-900">
                <HeadPortrait
                  image={assets.heads.get(result.char.id)}
                  exprIndex={result.wave >= 10 ? EXPR.CELEBRATE : EXPR.SURPRISED}
                  size={180}
                  className="w-full h-full"
                />
              </div>

              <div className="text-center">
                <div className="text-sm font-black text-cyan-300 flex items-center justify-center gap-1">
                  <Trophy className="w-4 h-4 text-yellow-400" /> 坚守到第 {result.wave} 波
                </div>
                <h2 className="text-4xl font-black text-white mt-1">{result.score} 分</h2>
                {isNewRecord && (
                  <span className="inline-block mt-2 bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-black text-xs px-3.5 py-1 rounded-full">
                    <Flame className="w-3.5 h-3.5 inline mr-1" />
                    刷新历史纪录！
                  </span>
                )}
              </div>

              <div className="w-full grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">最高连撞</div>
                  <div className="text-xl font-black text-orange-400">{result.maxCombo}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">最终球数</div>
                  <div className="text-xl font-black text-emerald-400">×{result.ballCount}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">总击破</div>
                  <div className="text-xl font-black text-yellow-300">{result.kills}</div>
                </div>
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startRun}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换弹珠
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
