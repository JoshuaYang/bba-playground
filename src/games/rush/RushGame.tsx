import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { loadSharedRoster } from '../../shared/roster.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';
import { rushSfx } from './engine/audio.ts';
import {
  CANVAS_H,
  CANVAS_W,
  EXPR,
  POWERUP_IDS,
  POWERUPS,
  TRACK_DISTANCES,
  type RushPlayersMode,
  type RushTrackLength,
} from './engine/config.ts';
import {
  RushEngine,
  type RushAssets,
  type RushHudSnapshot,
  type RushResult,
} from './engine/RushEngine.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

export default function RushGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<RushEngine | null>(null);

  const [assets, setAssets] = useState<RushAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [playersMode, setPlayersMode] = useState<RushPlayersMode>('1p');
  const [trackLength, setTrackLength] = useState<RushTrackLength>('short');
  const [p1CharId, setP1CharId] = useState('');
  const [p2CharId, setP2CharId] = useState('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<RushHudSnapshot | null>(null);
  const [result, setResult] = useState<RushResult | null>(null);

  useEffect(() => {
    let active = true;
    loadSharedRoster().then((loaded) => {
      if (!active) return;
      setAssets(loaded);
      if (loaded.roster.length > 0) {
        setP1CharId(loaded.roster[0].id);
        setP2CharId(loaded.roster[1]?.id || loaded.roster[0].id);
      }
      setScreen('select');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!assets || !canvasRef.current) return;
    const engine = new RushEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        setResult(res);
        setScreen('gameover');
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [assets]);

  const togglePause = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (screen === 'playing' || screen === 'paused') {
      const p = engine.togglePause();
      setScreen(p ? 'paused' : 'playing');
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

  const startGame = () => {
    if (!engineRef.current) return;
    setResult(null);
    setScreen('playing');
    engineRef.current.start({
      playersMode,
      trackLength,
      p1CharId,
      p2CharId,
    });
  };

  const toggleMute = () => {
    const next = !muted;
    rushSfx.muted = next;
    setMuted(next);
  };

  const humanRunners = hud?.runners.filter((r) => r.isHuman) ?? [];

  return (
    <div className="w-screen h-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-white/10 shrink-0 gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-bold cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4" />
            大厅
          </button>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🚽</span>
            <div>
              <div className="text-base font-black leading-tight text-sky-300">课间抢厕所</div>
              <div className="text-[11px] font-bold text-slate-400">CRAZY RUSH</div>
            </div>
          </div>
        </div>

        {/* Live Corridor Progress Bar */}
        {hud && (screen === 'playing' || screen === 'paused') && (
          <div className="flex-1 max-w-xl flex items-center gap-3">
            <span className="text-sm font-black text-slate-300 shrink-0">🏫</span>
            <div className="relative flex-1 h-4 bg-slate-800 border border-white/15 rounded-full overflow-visible">
              <div className="absolute inset-0 rounded-full bg-gradient-to-r from-sky-500/20 via-amber-500/20 to-rose-500/30" />
              {hud.runners.map((r) => (
                <div
                  key={r.slotLabel + r.id}
                  style={{ left: `calc(${Math.min(100, r.progress * 100)}% - 12px)` }}
                  className="absolute top-1/2 -translate-y-1/2 flex flex-col items-center transition-all duration-75"
                >
                  <div
                    className="w-6 h-6 rounded-full border-2 flex items-center justify-center text-[10px] font-black text-slate-950 shadow-md"
                    style={{ backgroundColor: r.color, borderColor: '#ffffff' }}
                  >
                    {r.slotLabel === 'AI' ? '🤖' : r.slotLabel}
                  </div>
                </div>
              ))}
            </div>
            <span className="text-base font-black text-amber-300 shrink-0">🚽</span>
            <span className="text-sm font-black text-slate-300 w-12 text-right shrink-0">
              {hud.elapsed.toFixed(1)}s
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {(screen === 'playing' || screen === 'paused') && (
            <button
              type="button"
              onClick={togglePause}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-bold cursor-pointer"
            >
              {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {screen === 'paused' ? '继续' : '暂停'}
            </button>
          )}
        </div>
      </header>

      {/* Human Player Item & Sprint Status Strip during gameplay */}
      {hud && (screen === 'playing' || screen === 'paused') && (
        <div className="px-4 py-1.5 bg-slate-900/70 border-b border-white/5 flex items-center justify-center gap-6 shrink-0">
          {humanRunners.map((r) => (
            <div
              key={r.slotLabel}
              className="flex items-center gap-3 bg-slate-800/80 border border-white/15 rounded-xl px-3.5 py-1"
            >
              <span
                className="text-xs font-black px-2 py-0.5 rounded-md text-slate-950"
                style={{ backgroundColor: r.color }}
              >
                {r.slotLabel} · 第{r.rank}名
              </span>
              <span className="text-xs font-bold text-slate-200">{r.name}</span>
              <div className="flex items-center gap-1.5 text-xs font-black">
                <span className="text-slate-400">道具:</span>
                {r.item ? (
                  <span className="text-amber-300">
                    {POWERUPS[r.item].emoji} {POWERUPS[r.item].name}
                  </span>
                ) : (
                  <span className="text-slate-500">空</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-yellow-400" />
                <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      r.sprintMeter >= 50 ? 'bg-yellow-400' : 'bg-slate-500'
                    }`}
                    style={{ width: `${r.sprintMeter}%` }}
                  />
                </div>
              </div>
              {r.hasShield && <span className="text-xs font-black text-white">🧻护盾</span>}
            </div>
          ))}
        </div>
      )}

      {/* Main Content */}
      <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center p-2">
        {/* Canvas */}
        <div
          className={`relative flex items-center justify-center w-full h-full ${
            screen === 'playing' || screen === 'paused' || screen === 'gameover'
              ? 'flex'
              : 'hidden'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="max-w-full max-h-full aspect-[1080/560] rounded-2xl border-2 border-sky-400/40 shadow-[0_20px_60px_rgba(0,0,0,0.65)] bg-slate-900"
          />

          {hud?.banner && screen === 'playing' && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-black text-base px-5 py-2 rounded-full shadow-2xl border border-white/30 pointer-events-none">
              {hud.banner}
            </div>
          )}
        </div>

        {/* Loading */}
        {screen === 'loading' && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-6xl animate-bounce">🚽</div>
            <div className="text-xl font-black text-sky-300">下课铃马上要响了...</div>
          </div>
        )}

        {/* Select Screen */}
        {screen === 'select' && assets && (
          <div className="w-full max-w-5xl max-h-full overflow-y-auto bg-slate-900/95 border border-white/15 rounded-3xl p-6 flex flex-col gap-5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-black bg-gradient-to-r from-sky-300 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
                  课间冲刺抢厕所！
                </h1>
                <p className="text-sm text-slate-400 font-semibold mt-0.5">
                  全班憋不住了！走廊尽头只剩 1 个空隔间，二段跳、滑铲、丢香蕉皮和飞天书包坑翻对手！
                </p>
              </div>

              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2 bg-gradient-to-r from-sky-400 to-cyan-500 hover:from-sky-300 hover:to-cyan-400 text-slate-950 font-black text-xl px-7 py-3 rounded-2xl shadow-lg shadow-sky-500/30 cursor-pointer transition"
              >
                <Flag className="w-6 h-6" />
                下课开冲！
              </button>
            </div>

            {/* Mode & Track */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400" />
                  参赛模式
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPlayersMode('1p')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      playersMode === '1p'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">1P 四人竞速</div>
                    <div className="text-xs mt-0.5 opacity-80">单挑 3 名全班 AI 同学</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayersMode('2p')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      playersMode === '2p'
                        ? 'bg-rose-500/20 border-rose-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">2P 同屏互坑</div>
                    <div className="text-xs mt-0.5 opacity-80">互相丢香蕉皮与书包！</div>
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 flex items-center gap-1.5">
                  <Flag className="w-4 h-4 text-amber-400" />
                  走廊长度
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['short', 'long'] as RushTrackLength[]).map((len) => (
                    <button
                      key={len}
                      type="button"
                      onClick={() => setTrackLength(len)}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                        trackLength === len
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-black text-sm">{TRACK_DISTANCES[len].label}</div>
                      <div className="text-xs mt-0.5 opacity-80">{TRACK_DISTANCES[len].desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Character Selection */}
            <div className={`grid gap-4 ${playersMode === '2p' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
              <div className="bg-slate-800/60 border border-sky-400/30 rounded-2xl p-4">
                <div className="text-sm font-black text-sky-300 mb-2.5">
                  1P 选手（W/空格 二段跳 · S 滑铲 · D/F 放道具或冲刺）
                </div>
                <div className="grid grid-cols-5 gap-2 max-h-36 overflow-y-auto pr-1">
                  {assets.roster.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setP1CharId(c.id)}
                      className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-pointer transition ${
                        p1CharId === c.id
                          ? 'bg-sky-500/25 border-sky-400 scale-[1.03]'
                          : 'bg-slate-900/60 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      <HeadPortrait
                        image={assets.heads.get(c.id)}
                        exprIndex={p1CharId === c.id ? EXPR.SHOUT : EXPR.NERVOUS}
                        size={96}
                        className="w-11 h-11"
                      />
                      <span className="text-xs font-bold truncate max-w-full">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {playersMode === '2p' && (
                <div className="bg-slate-800/60 border border-rose-400/30 rounded-2xl p-4">
                  <div className="text-sm font-black text-rose-300 mb-2.5">
                    2P 选手（↑ 二段跳 · ↓ 滑铲 · →/Enter 放道具或冲刺）
                  </div>
                  <div className="grid grid-cols-5 gap-2 max-h-36 overflow-y-auto pr-1">
                    {assets.roster.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setP2CharId(c.id)}
                        className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-pointer transition ${
                          p2CharId === c.id
                            ? 'bg-rose-500/25 border-rose-400 scale-[1.03]'
                            : 'bg-slate-900/60 border-white/10 hover:bg-slate-800'
                        }`}
                      >
                        <HeadPortrait
                          image={assets.heads.get(c.id)}
                          exprIndex={p2CharId === c.id ? EXPR.COOL : EXPR.NERVOUS}
                          size={96}
                          className="w-11 h-11"
                        />
                        <span className="text-xs font-bold truncate max-w-full">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Powerups preview */}
            <div className="bg-slate-800/50 border border-white/10 rounded-2xl p-4">
              <div className="text-xs font-black text-amber-300 mb-2.5">
                🎁 走廊悬浮盲盒 · 5 种爆笑互坑道具（没道具时按动作键可消耗能量条爆发冲刺！）
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {POWERUP_IDS.map((id) => {
                  const p = POWERUPS[id];
                  return (
                    <div
                      key={id}
                      className="bg-slate-900/80 border border-white/10 rounded-xl p-2.5 flex flex-col gap-1"
                    >
                      <div className="text-2xl">{p.emoji}</div>
                      <div className="text-sm font-black text-white">{p.name}</div>
                      <div className="text-[11px] text-slate-400 leading-tight">{p.desc}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Pause */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/20 rounded-3xl p-7 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <div className="text-4xl">⏸️</div>
              <h2 className="text-2xl font-black">先憋一下（暂停中）</h2>
              <div className="flex flex-col gap-2.5 w-full">
                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black cursor-pointer"
                >
                  继续冲刺
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer"
                >
                  重新开跑
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer"
                >
                  返回选人
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Game Over Podium */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-30 p-4">
            <div className="bg-gradient-to-b from-slate-800 to-slate-950 border border-sky-400/40 rounded-3xl p-7 max-w-lg w-full flex flex-col items-center gap-5 shadow-2xl">
              <div className="flex flex-col items-center gap-2 text-center">
                <HeadPortrait
                  image={assets.heads.get(result.winner.char.id)}
                  exprIndex={EXPR.CELEBRATE}
                  size={160}
                  className="w-24 h-24 ring-4 ring-yellow-400 rounded-full"
                />
                <div className="inline-flex items-center gap-1.5 bg-yellow-400/20 border border-yellow-400/50 text-yellow-300 text-xs font-black px-3 py-1 rounded-full">
                  <Trophy className="w-3.5 h-3.5" />
                  唯一空隔间占领者
                </div>
                <h2 className="text-3xl font-black text-white">
                  🚽 {result.winner.char.name}（{result.winner.slotLabel}）抢坑成功！
                </h2>
                <p className="text-sm text-slate-400 font-semibold">
                  用时 {result.winner.finishTime?.toFixed(2)} 秒，其余同学被锁在门外狂拍门！
                </p>
              </div>

              {/* Rankings */}
              <div className="w-full flex flex-col gap-2">
                {result.rankings.map((entry) => (
                  <div
                    key={entry.slotLabel + entry.char.id}
                    className={`flex items-center justify-between rounded-2xl px-4 py-2.5 border ${
                      entry.rank === 1
                        ? 'bg-yellow-400/15 border-yellow-400/50'
                        : 'bg-slate-900/75 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-black w-7 text-center">
                        {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : '4'}
                      </span>
                      <HeadPortrait
                        image={assets.heads.get(entry.char.id)}
                        exprIndex={entry.rank === 1 ? EXPR.CELEBRATE : EXPR.SAD}
                        size={80}
                        className="w-10 h-10"
                      />
                      <div>
                        <div className="font-black text-white text-sm">
                          {entry.char.name}{' '}
                          <span className="text-xs text-sky-300">({entry.slotLabel})</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          使用道具 {entry.itemsUsed} 次 · 被绊倒 {entry.tripsHit} 次
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      {entry.rank === 1 ? (
                        <span className="text-xs font-black text-emerald-400">🚽 舒坦了!</span>
                      ) : (
                        <span className="text-xs font-bold text-rose-400">💢 门外憋哭</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-3 w-full">
                <button
                  type="button"
                  onClick={startGame}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-500 text-slate-950 font-black cursor-pointer"
                >
                  <RotateCcw className="w-5 h-5" />
                  下节课再抢！
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer"
                >
                  换人
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Hint */}
      {(screen === 'playing' || screen === 'paused') && (
        <footer className="px-4 py-1.5 bg-slate-900/90 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 shrink-0">
          <div className="flex items-center gap-4 font-bold">
            <span className="text-sky-300">
              1P: W/空格 二段跳 · S 滑铲/速降 · D/F 道具&amp;爆发冲刺
            </span>
            {playersMode === '2p' && (
              <span className="text-rose-300">
                2P: ↑ 二段跳 · ↓ 滑铲/速降 · →/Enter 道具&amp;爆发冲刺
              </span>
            )}
          </div>
          <div className="text-slate-400 font-semibold">
            红色📐必须滑铲钻过 · 跳起撞🎁抽互坑道具！
          </div>
        </footer>
      )}
    </div>
  );
}
