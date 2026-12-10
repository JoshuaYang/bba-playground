import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadFighterAssets, type FighterAssets } from './engine/assets.ts';
import { fighterSfx } from './engine/audio.ts';
import {
  FighterEngine,
  type FighterHudSnapshot,
  type FighterResult,
} from './engine/FighterEngine.ts';
import {
  EXPR,
  FIGHTER_ARCHETYPES,
  type FighterDiff,
  type FighterMode,
} from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

export default function FighterGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FighterEngine | null>(null);

  const [assets, setAssets] = useState<FighterAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<FighterMode>('1p');
  const [diff, setDiff] = useState<FighterDiff>('normal');
  const [p1CharId, setP1CharId] = useState<string>('');
  const [p2CharId, setP2CharId] = useState<string>('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<FighterHudSnapshot | null>(null);
  const [result, setResult] = useState<FighterResult | null>(null);

  useEffect(() => {
    let active = true;
    loadFighterAssets().then((loaded) => {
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
    const engine = new FighterEngine(canvasRef.current, assets, {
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
      diff,
      p1CharId: p1CharId || assets.roster[0]?.id || '1',
      p2CharId: p2CharId || assets.roster[1]?.id || assets.roster[0]?.id || '2',
    });
    requestAnimationFrame(() => engine.resize());
  }, [assets, diff, mode, p1CharId, p2CharId]);

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090d1f] text-slate-100 relative">
      {/* Top Bar */}
      <header className="shrink-0 h-14 px-4 bg-slate-950/90 border-b border-white/10 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2">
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
              setMuted(fighterSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        <div className="flex items-center gap-2 font-black text-lg tracking-wider text-rose-300">
          <span>🥊</span>
          <span>CRAZY FIGHTER · 校园格斗王</span>
        </div>

        <div className="text-xs text-slate-400 font-bold hidden xl:block">
          1P: WASD+J轻/K技/L闪/Space大招 &nbsp;|&nbsp; 2P: ↑↓←→+N轻/M技/Shift闪/Enter大招
        </div>
      </header>

      {/* Main Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Classic Fighting Game Floating Top HUD */}
        {(screen === 'playing' || screen === 'paused') && hud && assets && (
          <div className="pointer-events-none absolute inset-x-0 top-3 px-6 flex items-start justify-between gap-4 z-10">
            {/* P1 Bar */}
            <div className="flex-1 max-w-[440px] flex items-center gap-3">
              <div
                className="w-16 h-16 rounded-2xl border-3 overflow-hidden bg-slate-950 shrink-0 shadow-lg"
                style={{ borderColor: hud.p1.color }}
              >
                <HeadPortrait
                  image={assets.heads.get(hud.p1.charId)}
                  exprIndex={hud.p1.rage >= 100 ? EXPR.SHOUT : EXPR.COOL}
                  size={128}
                  className="w-full h-full"
                />
              </div>
              <div className="flex-1 flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-white">
                    1P {hud.p1.name} <span style={{ color: hud.p1.color }}>· {hud.p1.styleName}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {[0, 1].map((i) => (
                      <span
                        key={i}
                        className={`w-3 h-3 rounded-full border border-yellow-300 ${
                          i < hud.p1.wins ? 'bg-yellow-400' : 'bg-slate-900'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {/* HP Bar */}
                <div className="w-full h-5 bg-slate-950/90 border-2 border-white/25 rounded-lg overflow-hidden relative">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all duration-100"
                    style={{ width: `${(hud.p1.hp / hud.p1.maxHp) * 100}%` }}
                  />
                  <span className="absolute inset-0 flex items-center justify-end pr-2 text-[11px] font-black text-white drop-shadow">
                    {hud.p1.hp}/{hud.p1.maxHp}
                  </span>
                </div>
                {/* Rage Bar */}
                <div className="w-full h-2.5 bg-slate-950/90 border border-white/15 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.p1.rage >= 100
                        ? 'bg-gradient-to-r from-yellow-300 via-orange-400 to-rose-500 animate-pulse'
                        : 'bg-sky-400'
                    }`}
                    style={{ width: `${hud.p1.rage}%` }}
                  />
                </div>
                {hud.p1.rage >= 100 && (
                  <div className="text-[11px] font-black text-yellow-300 animate-pulse">
                    🔥 怒气满！按 Space / U 放必杀大招！
                  </div>
                )}
              </div>
            </div>

            {/* Center Round & Timer */}
            <div className="flex flex-col items-center bg-slate-950/85 border-2 border-amber-400/50 rounded-2xl px-5 py-1.5 shadow-xl shrink-0">
              <div className="text-[11px] font-black tracking-widest text-amber-300">
                ROUND {hud.round}
              </div>
              <div
                className="text-3xl font-black text-white leading-none"
                style={{ fontFamily: '"Impact", monospace' }}
              >
                {hud.timeLeft}
              </div>
            </div>

            {/* P2 Bar */}
            <div className="flex-1 max-w-[440px] flex items-center gap-3 flex-row-reverse">
              <div
                className="w-16 h-16 rounded-2xl border-3 overflow-hidden bg-slate-950 shrink-0 shadow-lg"
                style={{ borderColor: hud.p2.color }}
              >
                <HeadPortrait
                  image={assets.heads.get(hud.p2.charId)}
                  exprIndex={hud.p2.rage >= 100 ? EXPR.SHOUT : EXPR.COOL}
                  size={128}
                  className="w-full h-full"
                />
              </div>
              <div className="flex-1 flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs font-black flex-row-reverse">
                  <span className="text-white">
                    {hud.p2.isAI ? 'AI' : '2P'} {hud.p2.name}{' '}
                    <span style={{ color: hud.p2.color }}>· {hud.p2.styleName}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {[0, 1].map((i) => (
                      <span
                        key={i}
                        className={`w-3 h-3 rounded-full border border-yellow-300 ${
                          i < hud.p2.wins ? 'bg-yellow-400' : 'bg-slate-900'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {/* HP Bar */}
                <div className="w-full h-5 bg-slate-950/90 border-2 border-white/25 rounded-lg overflow-hidden relative flex justify-end">
                  <div
                    className="h-full bg-gradient-to-l from-rose-500 to-orange-400 transition-all duration-100"
                    style={{ width: `${(hud.p2.hp / hud.p2.maxHp) * 100}%` }}
                  />
                  <span className="absolute inset-0 flex items-center justify-start pl-2 text-[11px] font-black text-white drop-shadow">
                    {hud.p2.hp}/{hud.p2.maxHp}
                  </span>
                </div>
                {/* Rage Bar */}
                <div className="w-full h-2.5 bg-slate-950/90 border border-white/15 rounded-full overflow-hidden flex justify-end">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.p2.rage >= 100
                        ? 'bg-gradient-to-l from-yellow-300 via-orange-400 to-rose-500 animate-pulse'
                        : 'bg-purple-400'
                    }`}
                    style={{ width: `${hud.p2.rage}%` }}
                  />
                </div>
                {hud.p2.rage >= 100 && !hud.p2.isAI && (
                  <div className="text-[11px] font-black text-yellow-300 text-right animate-pulse">
                    🔥 怒气满！按 Enter / 0 放必杀大招！
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Loading */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🥊</div>
            <div className="text-xl font-black text-rose-300">正在搭建天台格斗擂台...</div>
          </div>
        )}

        {/* Fighter & Mode Select */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-4xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-rose-400">CRAZY FIGHTER</div>
                  <h2 className="text-3xl font-black text-white">校园格斗王（三局两胜）</h2>
                </div>

                {/* Mode & Difficulty */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('1p')}
                    className={`px-4 py-2 rounded-xl text-sm font-black border cursor-pointer transition ${
                      mode === '1p'
                        ? 'bg-rose-500 border-rose-300 text-white'
                        : 'bg-slate-900 border-white/15 text-slate-300'
                    }`}
                  >
                    1P vs 电脑
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('2p')}
                    className={`px-4 py-2 rounded-xl text-sm font-black border cursor-pointer transition ${
                      mode === '2p'
                        ? 'bg-sky-500 border-sky-300 text-slate-950'
                        : 'bg-slate-900 border-white/15 text-slate-300'
                    }`}
                  >
                    2P 同屏格斗
                  </button>

                  {mode === '1p' && (
                    <div className="flex items-center gap-1 bg-slate-950 border border-white/15 rounded-xl p-1 ml-1">
                      {(['easy', 'normal', 'hard'] as FighterDiff[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiff(d)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer transition ${
                            diff === d ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {d === 'easy' ? '简单' : d === 'normal' ? '普通' : '地狱'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* P1 & P2 Pickers */}
              <div className="grid grid-cols-2 gap-4">
                {/* 1P */}
                <div className="bg-slate-900/80 border border-orange-400/35 rounded-2xl p-4">
                  <div className="flex items-center gap-2 text-sm font-black text-orange-300 mb-3">
                    <Users className="w-4 h-4" /> 选择 1P 格斗家
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {assets.roster.map((c, idx) => {
                      const arch = FIGHTER_ARCHETYPES[idx % FIGHTER_ARCHETYPES.length];
                      const sel = p1CharId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setP1CharId(c.id)}
                          className={`rounded-xl p-2.5 flex items-center gap-2.5 border-2 text-left cursor-pointer transition ${
                            sel
                              ? 'bg-orange-500/20 border-orange-400'
                              : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <HeadPortrait
                            image={assets.heads.get(c.id)}
                            exprIndex={sel ? EXPR.SHOUT : EXPR.COOL}
                            size={112}
                            className="w-14 h-14 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-black text-sm text-white truncate">{c.name}</div>
                            <div className="text-xs font-extrabold" style={{ color: arch.color }}>
                              {arch.styleName}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">{arch.specialName}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2P / AI */}
                <div className="bg-slate-900/80 border border-sky-400/35 rounded-2xl p-4">
                  <div className="flex items-center gap-2 text-sm font-black text-sky-300 mb-3">
                    <Swords className="w-4 h-4" /> 选择 {mode === '1p' ? '电脑对手' : '2P 格斗家'}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {assets.roster.map((c, idx) => {
                      const arch = FIGHTER_ARCHETYPES[idx % FIGHTER_ARCHETYPES.length];
                      const sel = p2CharId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setP2CharId(c.id)}
                          className={`rounded-xl p-2.5 flex items-center gap-2.5 border-2 text-left cursor-pointer transition ${
                            sel
                              ? 'bg-sky-500/20 border-sky-400'
                              : 'bg-slate-950/70 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <HeadPortrait
                            image={assets.heads.get(c.id)}
                            exprIndex={sel ? EXPR.SHOUT : EXPR.COOL}
                            size={112}
                            className="w-14 h-14 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-black text-sm text-white truncate">{c.name}</div>
                            <div className="text-xs font-extrabold" style={{ color: arch.color }}>
                              {arch.styleName}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">{arch.specialName}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Controls Legend */}
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-950/70 border border-white/10 rounded-2xl p-3 font-bold text-slate-300">
                <div>
                  <span className="text-orange-300 font-black">1P 操作：</span>
                  A/D 移动 · W 二段跳 · S 格挡/弹反 · J 轻连击 · K 必杀技 · L/Shift 闪避 · Space/U 满怒大招
                </div>
                <div>
                  <span className="text-sky-300 font-black">2P 操作：</span>
                  ←/→ 移动 · ↑ 二段跳 · ↓ 格挡/弹反 · N/1 轻连击 · M/2 必杀技 · Shift/3 闪避 · Enter/0 满怒大招
                </div>
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-rose-500/30 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                ROUND 1 · 开打！
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[280px]">
              <h3 className="text-3xl font-black text-rose-300">格斗暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-lg cursor-pointer transition"
              >
                继续对决
              </button>
              <button
                type="button"
                onClick={startMatch}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer transition"
              >
                重开一局
              </button>
              <button
                type="button"
                onClick={() => setScreen('select')}
                className="w-full py-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-slate-300 font-bold cursor-pointer transition"
              >
                更换格斗家
              </button>
            </div>
          </div>
        )}

        {/* Match Result Modal */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-lg bg-gradient-to-br from-slate-900 to-slate-950 border border-rose-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="w-28 h-28 rounded-full border-4 border-yellow-400 overflow-hidden bg-slate-900 shadow-lg">
                <HeadPortrait
                  image={assets.heads.get(result.winnerCharId)}
                  exprIndex={EXPR.CELEBRATE}
                  size={200}
                  className="w-full h-full"
                />
              </div>

              <div className="text-center">
                <div className="text-sm font-black text-amber-300 flex items-center justify-center gap-1">
                  <Flame className="w-4 h-4" /> 最终比分 {result.p1Wins} : {result.p2Wins}
                </div>
                <h2 className="text-3xl font-black text-yellow-300 flex items-center gap-2 mt-1">
                  <Trophy className="w-8 h-8 text-yellow-400" />
                  {result.winnerSlot === 0 ? '1P' : mode === '1p' ? 'AI' : '2P'} {result.winnerName} 获胜！
                </h2>
              </div>

              <div className="w-full grid grid-cols-2 gap-3 text-center text-xs">
                <div className="bg-slate-900/90 border border-orange-400/30 rounded-2xl p-3">
                  <div className="text-orange-300 font-black mb-1">1P 战绩</div>
                  <div className="text-slate-200 font-bold">
                    最高连击 {result.p1MaxCombo} · 总伤害 {result.p1Damage}
                  </div>
                </div>
                <div className="bg-slate-900/90 border border-sky-400/30 rounded-2xl p-3">
                  <div className="text-sky-300 font-black mb-1">{mode === '1p' ? 'AI' : '2P'} 战绩</div>
                  <div className="text-slate-200 font-bold">
                    最高连击 {result.p2MaxCombo} · 总伤害 {result.p2Damage}
                  </div>
                </div>
              </div>

              <div className="w-full flex gap-3">
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再打一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换人/模式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
