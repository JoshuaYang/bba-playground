import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crown,
  Flame,
  Infinity as InfinityIcon,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { loadSnakeAssets, type SnakeAssets } from './engine/assets.ts';
import { snakeSfx } from './engine/audio.ts';
import {
  SnakeEngine,
  type SnakeHudSnapshot,
  type SnakeResult,
} from './engine/SnakeEngine.ts';
import { EXPR, SNAKE_POWERUPS, type SnakeMode } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

const BEST_KEY = 'bba_snake_best_v1';

interface SnakeRecord {
  bestLength: number;
  bestKills: number;
}

function loadBest(): SnakeRecord {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { bestLength: 0, bestKills: 0 };
    const p = JSON.parse(raw);
    return { bestLength: Number(p.bestLength) || 0, bestKills: Number(p.bestKills) || 0 };
  } catch {
    return { bestLength: 0, bestKills: 0 };
  }
}

function saveBest(rec: SnakeRecord) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(rec));
  } catch {
    // ignore
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function SnakeGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SnakeEngine | null>(null);

  const [assets, setAssets] = useState<SnakeAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<SnakeMode>('timed');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<SnakeHudSnapshot | null>(null);
  const [result, setResult] = useState<SnakeResult | null>(null);
  const [best, setBest] = useState<SnakeRecord>(loadBest);
  const [isNewRecord, setIsNewRecord] = useState(false);

  useEffect(() => {
    let active = true;
    loadSnakeAssets().then((loaded) => {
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
    const engine = new SnakeEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        const prev = loadBest();
        const broke = res.maxLength > prev.bestLength || res.kills > prev.bestKills;
        setIsNewRecord(broke);
        if (broke) {
          const next = {
            bestLength: Math.max(prev.bestLength, res.maxLength),
            bestKills: Math.max(prev.bestKills, res.kills),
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, togglePause]);

  const startMatch = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !assets) return;
    const char = assets.roster.find((c) => c.id === selectedCharId) || assets.roster[0];
    if (!char) return;
    setResult(null);
    setIsNewRecord(false);
    setScreen('playing');
    engine.start(char, mode);
    requestAnimationFrame(() => engine.resize());
  }, [assets, mode, selectedCharId]);

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#070b1a] text-slate-100 relative">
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
              setMuted(snakeSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Live Stats */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3">
            <div
              className={`px-4 py-1 rounded-xl font-black text-lg tracking-wider border ${
                hud.mode === 'timed' && hud.timeLeft <= 15
                  ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-slate-900 border-white/15 text-cyan-300'
              }`}
            >
              {hud.mode === 'timed' ? `⏱️ ${formatClock(hud.timeLeft)}` : `♾️ ${formatClock(hud.elapsed)}`}
            </div>

            <div className="flex items-center gap-3 bg-slate-900 border border-white/15 rounded-xl px-4 py-1 text-sm font-black">
              <span className="text-yellow-300">长度 {hud.length}</span>
              <span className="text-slate-600">|</span>
              <span className="text-rose-400">击杀 {hud.kills}</span>
              <span className="text-slate-600">|</span>
              <span className="text-emerald-400">
                排名 #{hud.rank}/{hud.totalSnakes}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-sky-300">
            <span>🐍</span>
            <span>CRAZY SNAKE · 校园贪吃蛇</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden md:block">
          鼠标 / WASD 转向 · 左键 / Space 加速截杀
        </div>
      </header>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas ref={canvasRef} className="w-full h-full block cursor-crosshair" />

        {/* Floating Top-5 Leaderboard */}
        {hud && (screen === 'playing' || screen === 'paused') && (
          <div className="pointer-events-none absolute top-3 right-3 w-52 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-2xl p-3 z-10">
            <div className="flex items-center gap-1.5 text-xs font-black text-yellow-300 mb-2">
              <Crown className="w-3.5 h-3.5" /> 实时长度榜 TOP 5
            </div>
            <div className="flex flex-col gap-1.5">
              {hud.leaderboard.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between text-xs px-2 py-1 rounded-lg ${
                    entry.isPlayer
                      ? 'bg-amber-500/25 border border-amber-400/50 text-yellow-200 font-black'
                      : 'text-slate-200 font-bold'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="w-4 text-slate-400">{idx === 0 ? '👑' : `${idx + 1}.`}</span>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                    <span className="truncate">{entry.name}</span>
                  </div>
                  <span className="ml-2 shrink-0">{entry.length}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active Buff Pills (bottom-left) */}
        {hud && (screen === 'playing' || screen === 'paused') && (
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2 z-10">
            {hud.magnetTimer > 0 && (
              <div className="flex items-center gap-2 bg-rose-600/85 text-white px-3.5 py-1.5 rounded-xl text-sm font-black shadow-lg">
                🧲 超级磁铁 {hud.magnetTimer.toFixed(1)}s
              </div>
            )}
            {hud.shieldTimer > 0 && (
              <div className="flex items-center gap-2 bg-sky-600/85 text-white px-3.5 py-1.5 rounded-xl text-sm font-black shadow-lg">
                <Shield className="w-4 h-4" /> 防护盾 {hud.shieldTimer.toFixed(1)}s
              </div>
            )}
            {hud.nitroTimer > 0 && (
              <div className="flex items-center gap-2 bg-orange-600/85 text-white px-3.5 py-1.5 rounded-xl text-sm font-black shadow-lg">
                <Zap className="w-4 h-4" /> 无限氮气 {hud.nitroTimer.toFixed(1)}s
              </div>
            )}
          </div>
        )}

        {/* Respawn Indicator in Timed Mode */}
        {hud && screen === 'playing' && hud.respawnTimer > 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
            <div className="bg-slate-950/85 border border-rose-400/60 rounded-2xl px-8 py-4 text-center shadow-2xl">
              <div className="text-2xl font-black text-rose-300 flex items-center gap-2 justify-center">
                <Skull className="w-6 h-6" /> 复活倒计时 {Math.ceil(hud.respawnTimer)}s
              </div>
            </div>
          </div>
        )}

        {/* Loading Overlay */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#070b1a]/95 z-30">
            <div className="text-6xl animate-bounce">🐍</div>
            <div className="text-xl font-black text-sky-300">正在铺设贪吃蛇竞技场...</div>
          </div>
        )}

        {/* Mode & Character Select */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-sky-400">CRAZY SNAKE</div>
                  <h2 className="text-3xl font-black text-white">校园贪吃蛇</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    头像当蛇头、360°丝滑游走！加速超车用身体截杀对手，把对方炸成满地大能量豆！
                  </p>
                </div>

                {(best.bestLength > 0 || best.bestKills > 0) && (
                  <div className="bg-slate-900 border border-yellow-400/30 rounded-2xl px-4 py-2 text-xs font-extrabold text-yellow-200 flex flex-col items-end">
                    <span>🏅 历史最长：{best.bestLength}</span>
                    <span>💥 最高击杀：{best.bestKills}</span>
                  </div>
                )}
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('timed')}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    mode === 'timed'
                      ? 'bg-gradient-to-br from-sky-500/25 to-indigo-600/25 border-sky-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <Trophy className="w-5 h-5 text-yellow-400" /> 90秒限时称霸
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-sky-400/20 text-sky-300">
                      推荐
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    被截杀 2 秒后自动复活，时间结束按最终长度决出冠军！
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('endless')}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    mode === 'endless'
                      ? 'bg-gradient-to-br from-purple-500/25 to-fuchsia-600/25 border-purple-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <InfinityIcon className="w-5 h-5 text-purple-400" /> 无尽冲榜
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-purple-400/20 text-purple-300">
                      一命制
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    不限时间，撞墙或撞到对手即结算，挑战全班最长蛇王纪录！
                  </p>
                </button>
              </div>

              {/* Character Picker */}
              <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4">
                <div className="flex items-center gap-2 text-sm font-black text-sky-300 mb-3">
                  <Users className="w-4 h-4" /> 选择你的蛇头角色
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
                            ? 'bg-sky-500/20 border-sky-400 scale-[1.03]'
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
              </div>

              {/* Power-ups Legend */}
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
                {SNAKE_POWERUPS.map((p) => (
                  <span
                    key={p.kind}
                    className="inline-flex items-center gap-1.5 bg-slate-900 border border-white/10 rounded-full px-3 py-1 font-bold"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                    {p.name}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-violet-600 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-sky-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                立即开游！
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <h3 className="text-3xl font-black text-sky-300">游戏暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续游走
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
                返回选人
              </button>
            </div>
          </div>
        )}

        {/* Game Over Overlay */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-xl bg-gradient-to-br from-slate-900 to-slate-950 border border-sky-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="flex flex-col items-center gap-2">
                <div className="w-24 h-24 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900 shadow-lg">
                  <HeadPortrait
                    image={assets.heads.get(result.char.id)}
                    exprIndex={result.rank === 1 ? EXPR.CELEBRATE : EXPR.SMILE}
                    size={180}
                    className="w-full h-full"
                  />
                </div>
                <h2 className="text-3xl font-black text-yellow-300 flex items-center gap-2">
                  {result.rank === 1 ? (
                    <>
                      <Crown className="w-8 h-8 text-yellow-400" /> 蛇王登顶！第 1 名！
                    </>
                  ) : (
                    <>最终排名：第 {result.rank} 名</>
                  )}
                </h2>
                {isNewRecord && (
                  <span className="bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-black text-xs px-3.5 py-1 rounded-full">
                    <Flame className="w-3.5 h-3.5 inline mr-1" />
                    刷新历史纪录！
                  </span>
                )}
              </div>

              <div className="w-full grid grid-cols-3 gap-3 text-center">
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">最高长度</div>
                  <div className="text-2xl font-black text-yellow-300">{result.maxLength}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">截杀人数</div>
                  <div className="text-2xl font-black text-rose-400">{result.kills}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">存活时间</div>
                  <div className="text-2xl font-black text-cyan-300">{formatClock(result.elapsed)}</div>
                </div>
              </div>

              {/* Final Top 5 */}
              <div className="w-full bg-slate-900/60 border border-white/10 rounded-2xl p-3 flex flex-col gap-1.5">
                {result.leaderboard.slice(0, 5).map((e, i) => (
                  <div
                    key={e.id}
                    className={`flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg ${
                      e.isPlayer ? 'bg-amber-500/20 text-yellow-200 font-black' : 'text-slate-300 font-bold'
                    }`}
                  >
                    <span>
                      {i === 0 ? '👑 ' : `${i + 1}. `}
                      {e.name}
                    </span>
                    <span>
                      长度 {e.length} · 击杀 {e.kills}
                    </span>
                  </div>
                ))}
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-sky-500 to-violet-600 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" />
                  再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换角色/模式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
