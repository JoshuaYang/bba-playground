import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { loadSharedRoster } from '../../shared/roster.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';
import { tossSfx } from './engine/audio.ts';
import {
  AMMO_LIST,
  CANVAS_H,
  CANVAS_W,
  EXPR,
  MAX_WIND,
  SKILL_IDS,
  SKILLS,
  type TossDifficulty,
  type TossMode,
} from './engine/config.ts';
import {
  TossEngine,
  type TossAssets,
  type TossHudSnapshot,
  type TossResult,
} from './engine/TossEngine.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

export default function TossGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TossEngine | null>(null);

  const [assets, setAssets] = useState<TossAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [mode, setMode] = useState<TossMode>('1p');
  const [difficulty, setDifficulty] = useState<TossDifficulty>('normal');
  const [p1CharId, setP1CharId] = useState('');
  const [p2CharId, setP2CharId] = useState('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<TossHudSnapshot | null>(null);
  const [result, setResult] = useState<TossResult | null>(null);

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
    const engine = new TossEngine(canvasRef.current, assets, {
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
      mode,
      difficulty,
      p1CharId,
      p2CharId,
    });
  };

  const toggleMute = () => {
    const next = !muted;
    tossSfx.muted = next;
    setMuted(next);
  };

  const activePlayer = hud ? hud.players[hud.turn] : null;
  const canHumanAct = Boolean(hud && hud.phase === 'aim' && activePlayer && !activePlayer.isAI);
  const windLevel = hud ? (Math.abs(hud.wind) / MAX_WIND) * 5 : 0;

  return (
    <div className="w-screen h-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-2 bg-slate-900/90 border-b border-white/10 shrink-0 gap-3">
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
            <span className="text-2xl">🎯</span>
            <div>
              <div className="text-base font-black leading-tight text-amber-300">课桌抛物大战</div>
              <div className="text-[11px] font-bold text-slate-400">CRAZY TOSS</div>
            </div>
          </div>
        </div>

        {/* Live HP + Wind HUD */}
        {hud && assets && (screen === 'playing' || screen === 'paused') && (
          <div className="flex-1 max-w-3xl flex items-center justify-between gap-4">
            {/* 1P HP */}
            <div className="flex items-center gap-2.5 flex-1">
              <HeadPortrait
                image={assets.heads.get(hud.players[0].char.id)}
                exprIndex={hud.turn === 0 ? EXPR.COOL : EXPR.SMILE}
                size={80}
                className={`w-10 h-10 rounded-full shrink-0 ${
                  hud.turn === 0 ? 'ring-2 ring-sky-400' : 'opacity-80'
                }`}
              />
              <div className="flex-1">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-sky-300">1P {hud.players[0].char.name}</span>
                  <span className="text-white">{hud.players[0].hp}/{hud.players[0].maxHp}</span>
                </div>
                <div className="h-3 bg-slate-800 rounded-full overflow-hidden border border-white/10 mt-0.5">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${(hud.players[0].hp / hud.players[0].maxHp) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Wind Indicator */}
            <div className="flex flex-col items-center bg-slate-800/90 border border-white/15 rounded-2xl px-4 py-1 shrink-0 min-w-[148px]">
              <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                <Wind className="w-3.5 h-3.5" />
                {Math.abs(hud.wind) < 12
                  ? '无风'
                  : hud.wind > 0
                    ? `向右风 ${windLevel.toFixed(1)} →`
                    : `← 向左风 ${windLevel.toFixed(1)}`}
              </div>
              <div className="w-28 h-2 bg-slate-950 rounded-full relative overflow-hidden mt-1">
                <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white/40" />
                <div
                  className="absolute top-0 bottom-0 bg-amber-400 rounded-full transition-all duration-300"
                  style={
                    hud.wind >= 0
                      ? { left: '50%', width: `${(hud.wind / MAX_WIND) * 50}%` }
                      : {
                          right: '50%',
                          width: `${(-hud.wind / MAX_WIND) * 50}%`,
                        }
                  }
                />
              </div>
            </div>

            {/* 2P / AI HP */}
            <div className="flex items-center gap-2.5 flex-1 flex-row-reverse">
              <HeadPortrait
                image={assets.heads.get(hud.players[1].char.id)}
                exprIndex={hud.turn === 1 ? EXPR.COOL : EXPR.SMILE}
                size={80}
                className={`w-10 h-10 rounded-full shrink-0 ${
                  hud.turn === 1 ? 'ring-2 ring-rose-400' : 'opacity-80'
                }`}
              />
              <div className="flex-1">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-white">{hud.players[1].hp}/{hud.players[1].maxHp}</span>
                  <span className="text-rose-300">
                    {hud.players[1].isAI ? 'AI' : '2P'} {hud.players[1].char.name}
                  </span>
                </div>
                <div className="h-3 bg-slate-800 rounded-full overflow-hidden border border-white/10 mt-0.5">
                  <div
                    className="h-full bg-gradient-to-l from-rose-500 to-amber-400 transition-all duration-300 ml-auto"
                    style={{ width: `${(hud.players[1].hp / hud.players[1].maxHp) * 100}%` }}
                  />
                </div>
              </div>
            </div>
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
            className="max-w-full max-h-full aspect-[1080/560] rounded-2xl border-2 border-amber-400/40 shadow-[0_20px_60px_rgba(0,0,0,0.65)] bg-slate-900 cursor-crosshair touch-none"
          />

          {hud?.banner && screen === 'playing' && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-slate-900/90 text-amber-300 font-black text-sm px-5 py-1.5 rounded-full shadow-xl border border-amber-400/40 pointer-events-none">
              {hud.banner}
            </div>
          )}
        </div>

        {/* Loading */}
        {screen === 'loading' && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-6xl animate-bounce">🎯</div>
            <div className="text-xl font-black text-amber-300">正在搭三八高墙...</div>
          </div>
        )}

        {/* Select Screen */}
        {screen === 'select' && assets && (
          <div className="w-full max-w-5xl max-h-full overflow-y-auto bg-slate-900/95 border border-white/15 rounded-3xl p-6 flex flex-col gap-5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-black bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 bg-clip-text text-transparent">
                  课桌抛物大战 · 猫狗大战校园版
                </h1>
                <p className="text-sm text-slate-400 font-semibold mt-0.5">
                  经典 2D 风力抛物线互砸！调角度、控力度、看风向，扔黑板擦/铁篮球/臭袜子越过三八高墙爆头对手！
                </p>
              </div>

              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2 bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xl px-7 py-3 rounded-2xl shadow-lg shadow-orange-500/30 cursor-pointer transition"
              >
                <Swords className="w-6 h-6" />
                开砸！
              </button>
            </div>

            {/* Mode & Difficulty */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400" />
                  对战模式
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('1p')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      mode === '1p'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">1P 人机对战</div>
                    <div className="text-xs mt-0.5 opacity-80">单挑会算抛物线的 AI</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('2p')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      mode === '2p'
                        ? 'bg-rose-500/20 border-rose-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">2P 同屏互砸</div>
                    <div className="text-xs mt-0.5 opacity-80">左右轮流瞄准互坑！</div>
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-400" />
                  {mode === '1p' ? 'AI 准度难度' : '双人同屏提示'}
                </div>
                {mode === '1p' ? (
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'easy', label: '新手 AI', desc: '经常砸墙' },
                        { id: 'normal', label: '标准 AI', desc: '有来有回' },
                        { id: 'hard', label: '神枪手', desc: '指哪打哪' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`p-2.5 rounded-xl border text-center cursor-pointer transition ${
                          difficulty === d.id
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        <div className="font-black text-sm">{d.label}</div>
                        <div className="text-[11px] opacity-80">{d.desc}</div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="bg-slate-900/70 border border-white/10 rounded-xl p-3 text-xs text-slate-300 leading-relaxed">
                    轮到谁出招，谁就可以直接<b>鼠标拖拽画面瞄准松手发射</b>，或用 <b>W/S（↑/↓）调角度 + 长按空格蓄力</b>，超顺手！
                  </div>
                )}
              </div>
            </div>

            {/* Character Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-800/60 border border-sky-400/30 rounded-2xl p-4">
                <div className="text-sm font-black text-sky-300 mb-2.5">左侧 · 1P 选手</div>
                <div className="grid grid-cols-5 gap-2">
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
                        exprIndex={p1CharId === c.id ? EXPR.COOL : EXPR.SMILE}
                        size={96}
                        className="w-11 h-11"
                      />
                      <span className="text-xs font-bold truncate max-w-full">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-800/60 border border-rose-400/30 rounded-2xl p-4">
                <div className="text-sm font-black text-rose-300 mb-2.5">
                  右侧 · {mode === '1p' ? 'AI 对手' : '2P 选手'}
                </div>
                <div className="grid grid-cols-5 gap-2">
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
                        exprIndex={p2CharId === c.id ? EXPR.LAUGH : EXPR.SMILE}
                        size={96}
                        className="w-11 h-11"
                      />
                      <span className="text-xs font-bold truncate max-w-full">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Weapons & Skills Preview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-800/50 border border-white/10 rounded-2xl p-3.5">
                <div className="text-xs font-black text-amber-300 mb-2">🎒 3 种校园投掷物（每回合自由切换）</div>
                <div className="grid grid-cols-3 gap-2">
                  {AMMO_LIST.map((a) => (
                    <div key={a.id} className="bg-slate-900/80 border border-white/10 rounded-xl p-2">
                      <div className="text-xl">{a.emoji} <span className="text-xs font-black text-white">{a.name}</span></div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{a.desc}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-slate-800/50 border border-white/10 rounded-2xl p-3.5">
                <div className="text-xs font-black text-purple-300 mb-2">⚡ 4 大经典技能（还原猫狗大战精髓）</div>
                <div className="grid grid-cols-2 gap-2">
                  {SKILL_IDS.map((id) => {
                    const s = SKILLS[id];
                    return (
                      <div key={id} className="bg-slate-900/80 border border-white/10 rounded-xl p-2">
                        <div className="text-xs font-black text-white">
                          {s.emoji} {s.name} <span className="text-slate-400">×{s.usesPerMatch}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">{s.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pause */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/20 rounded-3xl p-7 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <div className="text-4xl">⏸️</div>
              <h2 className="text-2xl font-black">中场停火</h2>
              <div className="flex flex-col gap-2.5 w-full">
                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
                >
                  继续互砸
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 font-bold cursor-pointer"
                >
                  重新开局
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

        {/* Game Over */}
        {screen === 'gameover' && result && assets && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-30 p-4">
            <div className="bg-gradient-to-b from-slate-800 to-slate-950 border border-amber-400/40 rounded-3xl p-7 max-w-md w-full flex flex-col items-center gap-5 shadow-2xl">
              <div className="flex flex-col items-center gap-2 text-center">
                <HeadPortrait
                  image={assets.heads.get(result.winner.id)}
                  exprIndex={EXPR.CELEBRATE}
                  size={160}
                  className="w-24 h-24 ring-4 ring-yellow-400 rounded-full"
                />
                <div className="inline-flex items-center gap-1.5 bg-yellow-400/20 border border-yellow-400/50 text-yellow-300 text-xs font-black px-3 py-1 rounded-full">
                  <Trophy className="w-3.5 h-3.5" />
                  抛物线神投手
                </div>
                <h2 className="text-3xl font-black text-white">
                  🏆 {result.winner.name} 获胜！
                </h2>
                <p className="text-sm text-slate-400 font-semibold">
                  激战 {result.turns} 回合，把 {result.loser.name} 砸得满头粉笔灰！
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 w-full text-center">
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">命中次数</div>
                  <div className="text-xl font-black text-sky-300">
                    {result.hits[0]} : {result.hits[1]}
                  </div>
                </div>
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">爆头暴击</div>
                  <div className="text-xl font-black text-amber-300">
                    {result.crits[0]} : {result.crits[1]}
                  </div>
                </div>
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">砸自己脸</div>
                  <div className="text-xl font-black text-rose-400">
                    {result.selfHits[0]} : {result.selfHits[1]}
                  </div>
                </div>
              </div>

              <div className="flex gap-3 w-full">
                <button
                  type="button"
                  onClick={startGame}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black cursor-pointer"
                >
                  <RotateCcw className="w-5 h-5" />
                  再来一局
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

      {/* Bottom Interactive Control Deck during gameplay */}
      {hud && activePlayer && (screen === 'playing' || screen === 'paused') && (
        <footer className="px-4 py-2.5 bg-slate-900/95 border-t border-white/10 shrink-0">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            {/* Ammo Selector */}
            <div className="flex items-center gap-1.5">
              {AMMO_LIST.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  disabled={!canHumanAct}
                  onClick={() => engineRef.current?.selectAmmo(a.id)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer disabled:opacity-45 ${
                    activePlayer.ammo === a.id
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-slate-800 border-white/10 text-slate-300 hover:bg-slate-700'
                  }`}
                  title={a.desc}
                >
                  <span className="text-base">{a.emoji}</span>
                  {a.name}
                </button>
              ))}
            </div>

            {/* Skills Bar */}
            <div className="flex items-center gap-1.5">
              {SKILL_IDS.map((id) => {
                const s = SKILLS[id];
                const left = activePlayer.skillUses[id];
                const isActive = activePlayer.activeSkill === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!canHumanAct || left <= 0}
                    onClick={() => engineRef.current?.activateSkill(id)}
                    className={`relative flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer disabled:opacity-35 ${
                      isActive
                        ? 'bg-purple-500/30 border-purple-400 text-white scale-105'
                        : 'bg-slate-800 border-white/10 text-slate-200 hover:bg-slate-700'
                    }`}
                    title={s.desc}
                  >
                    <span>{s.emoji}</span>
                    {s.name}
                    <span className="ml-0.5 text-[10px] bg-slate-950/80 px-1.5 py-0.5 rounded-full text-amber-300">
                      {left}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Angle + Power Charge Fire Button */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 bg-slate-800 border border-white/10 rounded-xl px-2.5 py-1">
                <Crosshair className="w-3.5 h-3.5 text-sky-400" />
                <span className="text-xs font-black text-slate-300 w-9">{activePlayer.angle}°</span>
                <input
                  type="range"
                  min={15}
                  max={82}
                  value={activePlayer.angle}
                  disabled={!canHumanAct}
                  onChange={(e) => engineRef.current?.setAngle(Number(e.target.value))}
                  className="w-20 accent-sky-400 cursor-pointer"
                />
              </div>

              <button
                type="button"
                disabled={!canHumanAct}
                onPointerDown={() => engineRef.current?.startCharge()}
                onPointerUp={() => engineRef.current?.releaseCharge()}
                onPointerLeave={() => {
                  if (hud.isCharging) engineRef.current?.releaseCharge();
                }}
                className={`relative overflow-hidden px-5 py-2 rounded-xl font-black text-sm transition cursor-pointer disabled:opacity-40 ${
                  hud.isCharging
                    ? 'bg-rose-500 text-white scale-95'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:from-amber-300 hover:to-orange-400'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/30 pointer-events-none transition-all duration-75"
                  style={{ width: `${activePlayer.power}%` }}
                />
                <span className="relative z-10">
                  {activePlayer.isAI
                    ? '🤖 AI 瞄准中...'
                    : hud.isCharging
                      ? `🔥 力度 ${activePlayer.power}% 松手发射!`
                      : '🎯 按住蓄力 / 空格发射'}
                </span>
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
