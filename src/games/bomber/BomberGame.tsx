import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bomb,
  Flame,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { loadBomberAssets, type BomberAssets } from './engine/assets.ts';
import { bomberSfx } from './engine/audio.ts';
import {
  BomberEngine,
  type BomberHudSnapshot,
  type BomberResult,
} from './engine/BomberEngine.ts';
import { EXPR, POWERUP_DEFS, type BomberMode } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

const MODE_OPTIONS: Array<{ id: BomberMode; title: string; desc: string; badge: string }> = [
  { id: '1p_ffa', title: '1P 四人混战', desc: '1P 对战 3 名 AI 同学', badge: '单人推荐' },
  { id: '2p_ffa', title: '2P 同屏混战', desc: '1P + 2P + 2 名 AI 乱斗', badge: '双人最嗨' },
  { id: '2p_duel', title: '2P 单挑决斗', desc: '1P vs 2P 纯粹炸弹对决', badge: '1v1' },
];

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function BomberGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BomberEngine | null>(null);

  const [assets, setAssets] = useState<BomberAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<BomberMode>('1p_ffa');
  const [p1CharId, setP1CharId] = useState<string>('');
  const [p2CharId, setP2CharId] = useState<string>('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<BomberHudSnapshot | null>(null);
  const [result, setResult] = useState<BomberResult | null>(null);

  useEffect(() => {
    let active = true;
    loadBomberAssets().then((loaded) => {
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
    const engine = new BomberEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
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
    setResult(null);
    setScreen('playing');
    engine.start({
      mode,
      p1CharId: p1CharId || assets.roster[0]?.id || '1',
      p2CharId: p2CharId || assets.roster[1]?.id || assets.roster[0]?.id || '2',
    });
    requestAnimationFrame(() => engine.resize());
  }, [assets, mode, p1CharId, p2CharId]);

  const toggleMute = () => {
    setMuted(bomberSfx.toggleMute());
  };

  const is2P = mode === '2p_ffa' || mode === '2p_duel';

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090d1f] text-slate-100 relative">
      {/* Top HUD Bar */}
      <header className="shrink-0 h-16 px-4 bg-slate-950/85 border-b border-white/10 flex items-center justify-between gap-3 z-20">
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
              onClick={togglePause}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-extrabold cursor-pointer transition"
            >
              {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {screen === 'paused' ? '继续' : '暂停'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
            title={muted ? '开启音效' : '静音'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Timer + Player Status Pills */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3 overflow-x-auto">
            <div
              className={`px-3.5 py-1 rounded-xl font-black text-lg tracking-wider border ${
                hud.suddenDeath
                  ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-slate-900 border-white/15 text-yellow-300'
              }`}
            >
              {hud.suddenDeath ? '⚠️ ' : '⏱️ '}
              {formatClock(hud.timeLeft)}
            </div>

            <div className="flex items-center gap-2">
              {hud.players.map((p) => (
                <div
                  key={p.slot}
                  className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-bold transition ${
                    p.alive
                      ? 'bg-slate-900/90 border-white/15'
                      : 'bg-slate-950/60 border-white/5 opacity-45 grayscale'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-full overflow-hidden border-2 shrink-0 bg-slate-950"
                    style={{ borderColor: p.color }}
                  >
                    <HeadPortrait
                      image={assets?.heads.get(p.charId)}
                      exprIndex={p.alive ? EXPR.SMILE : EXPR.SAD}
                      size={64}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span style={{ color: p.color }} className="font-black">
                        {p.label}
                      </span>
                      <span className="text-slate-200 max-w-[56px] truncate">{p.name}</span>
                      {!p.alive && <Skull className="w-3.5 h-3.5 text-rose-400" />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                      <span className="inline-flex items-center gap-0.5 text-slate-200">
                        <Bomb className="w-3 h-3 text-slate-400" />
                        {p.maxBombs}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-orange-300">
                        <Flame className="w-3 h-3" />
                        {p.fireRange}
                      </span>
                      {p.hasShield && <Shield className="w-3 h-3 text-sky-400" />}
                      {p.hasKick && <Footprints className="w-3 h-3 text-orange-400" />}
                      {p.hasPierce && <Zap className="w-3 h-3 text-purple-400" />}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-amber-300">
            <span>💣</span>
            <span>CRAZY BOMBER · 校园大头炸弹人</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden lg:block">
          1P: WASD + Space &nbsp;|&nbsp; 2P: ↑↓←→ + Enter
        </div>
      </header>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Loading Overlay */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">💣</div>
            <div className="text-xl font-black text-amber-300">正在装填炸弹与校园素材...</div>
          </div>
        )}

        {/* Mode & Character Select Overlay */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-4xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-amber-400">CRAZY BOMBER</div>
                  <h2 className="text-3xl font-black text-white">校园大头炸弹人</h2>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300 bg-slate-800/80 border border-white/10 rounded-xl px-3.5 py-2">
                  <span>1P: <kbd className="text-amber-300">WASD</kbd> + <kbd className="text-amber-300">Space / J</kbd></span>
                  <span className="text-slate-600">|</span>
                  <span>2P: <kbd className="text-sky-300">方向键</kbd> + <kbd className="text-sky-300">Enter / M</kbd></span>
                </div>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-3 gap-3">
                {MODE_OPTIONS.map((opt) => {
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`rounded-2xl p-3.5 text-left border-2 cursor-pointer transition ${
                        active
                          ? 'bg-gradient-to-br from-amber-500/25 to-rose-600/25 border-amber-400 shadow-lg shadow-amber-500/15'
                          : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-base text-white">{opt.title}</span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-white/10 text-amber-300">
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 font-semibold">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Character Pickers */}
              <div className={`grid gap-4 ${is2P ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <div className="bg-slate-900/80 border border-orange-400/30 rounded-2xl p-4">
                  <div className="flex items-center gap-2 text-sm font-black text-orange-300 mb-3">
                    <Users className="w-4 h-4" /> 选择 1P 角色
                  </div>
                  <div className="grid grid-cols-4 gap-2.5">
                    {assets.roster.map((c) => {
                      const sel = p1CharId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setP1CharId(c.id)}
                          className={`rounded-xl p-2 flex flex-col items-center gap-1 border-2 cursor-pointer transition ${
                            sel
                              ? 'bg-orange-500/20 border-orange-400 scale-[1.03]'
                              : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <HeadPortrait
                            image={assets.heads.get(c.id)}
                            exprIndex={sel ? EXPR.LAUGH : EXPR.SMILE}
                            size={128}
                            className="w-14 h-14"
                          />
                          <span className="text-xs font-black text-white truncate max-w-full">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {is2P && (
                  <div className="bg-slate-900/80 border border-sky-400/30 rounded-2xl p-4">
                    <div className="flex items-center gap-2 text-sm font-black text-sky-300 mb-3">
                      <Swords className="w-4 h-4" /> 选择 2P 角色
                    </div>
                    <div className="grid grid-cols-4 gap-2.5">
                      {assets.roster.map((c) => {
                        const sel = p2CharId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setP2CharId(c.id)}
                            className={`rounded-xl p-2 flex flex-col items-center gap-1 border-2 cursor-pointer transition ${
                              sel
                                ? 'bg-sky-500/20 border-sky-400 scale-[1.03]'
                                : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                            }`}
                          >
                            <HeadPortrait
                              image={assets.heads.get(c.id)}
                              exprIndex={sel ? EXPR.COOL : EXPR.SMILE}
                              size={128}
                              className="w-14 h-14"
                            />
                            <span className="text-xs font-black text-white truncate max-w-full">{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Power-ups Legend */}
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
                {POWERUP_DEFS.map((p) => (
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
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 hover:from-amber-400 hover:to-rose-500 text-xl font-black text-white shadow-xl shadow-orange-500/30 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                立即开炸！
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <h3 className="text-3xl font-black text-amber-300">游戏暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续战斗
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
            <div className="w-full max-w-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="flex flex-col items-center gap-2">
                <Trophy className="w-10 h-10 text-yellow-400" />
                {result.winnerCharId && (
                  <div className="w-24 h-24 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900 shadow-lg">
                    <HeadPortrait
                      image={assets.heads.get(result.winnerCharId)}
                      exprIndex={EXPR.CELEBRATE}
                      size={180}
                      className="w-full h-full"
                    />
                  </div>
                )}
                <h2 className="text-3xl font-black text-yellow-300">{result.winnerName}</h2>
                <p className="text-sm font-bold text-slate-400">本局耗时 {formatClock(result.elapsed)}</p>
              </div>

              {/* Match Stats */}
              <div className="w-full grid grid-cols-2 gap-2.5">
                {result.players.map((p) => (
                  <div
                    key={p.slot}
                    className={`rounded-2xl p-3 border flex items-center justify-between ${
                      p.slot === result.winnerSlot
                        ? 'bg-amber-500/15 border-amber-400/60'
                        : 'bg-slate-900/80 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-11 h-11 rounded-full overflow-hidden border-2 bg-slate-950"
                        style={{ borderColor: p.color }}
                      >
                        <HeadPortrait
                          image={assets.heads.get(p.charId)}
                          exprIndex={p.slot === result.winnerSlot ? EXPR.CELEBRATE : EXPR.SAD}
                          size={88}
                          className="w-full h-full"
                        />
                      </div>
                      <div>
                        <div className="font-black text-sm text-white">
                          <span style={{ color: p.color }}>{p.label}</span> {p.name}
                        </div>
                        <div className="text-xs text-slate-400 font-bold">
                          击杀 {p.kills} · 炸箱 {p.blocksBroken} · 道具 {p.pickupsGot}
                        </div>
                      </div>
                    </div>
                    {p.slot === result.winnerSlot && (
                      <span className="text-xs font-black px-2.5 py-1 rounded-full bg-yellow-400 text-slate-950">
                        WIN
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:from-amber-400 hover:to-rose-500 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" />
                  再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换模式/选人
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
