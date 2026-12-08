import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadSurvivorAssets, type SurvivorAssets } from './engine/assets.ts';
import {
  PASSIVE_BY_ID,
  SurvivorEngine,
  WEAPON_BY_ID,
  type HudSnapshot,
  type SurvivorResult,
  type UpgradeChoice,
} from './engine/SurvivorEngine.ts';
import { SHEETS, WEAPON_DEFS } from './engine/config.ts';
import { survivorSfx } from './engine/audio.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'levelup' | 'gameover';

const STARTER_WEAPONS = ['fire_bball', 'laser_gun', 'katana', 'magic_book'];

function SheetIcon({
  sheet,
  cols,
  cell,
  idx,
  className = 'w-12 h-12',
}: {
  sheet: HTMLImageElement | null;
  cols: number;
  cell: number;
  idx: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !sheet || !sheet.complete) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet, col * cell, row * cell, cell, cell, 0, 0, c.width, c.height);
  }, [sheet, cols, cell, idx]);

  return <canvas ref={ref} width={160} height={160} className={className} />;
}

export default function SurvivorGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SurvivorEngine | null>(null);

  const [assets, setAssets] = useState<SurvivorAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [starterWeapon, setStarterWeapon] = useState<string>('fire_bball');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [choices, setChoices] = useState<UpgradeChoice[]>([]);
  const [result, setResult] = useState<SurvivorResult | null>(null);

  useEffect(() => {
    let active = true;
    loadSurvivorAssets().then((loaded) => {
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
    const engine = new SurvivorEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onLevelUp: (opts) => {
        setChoices(opts);
        setScreen('levelup');
      },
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

  const pickUpgrade = useCallback((choice: UpgradeChoice) => {
    engineRef.current?.applyUpgrade(choice);
    setChoices([]);
    setScreen('playing');
  }, []);

  // Keyboard shortcuts: ESC pause, 1/2/3 quick-pick upgrade
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && (screen === 'playing' || screen === 'paused')) {
        const paused = engineRef.current?.togglePause();
        setScreen(paused ? 'paused' : 'playing');
      } else if (screen === 'levelup') {
        if (e.code === 'Digit1' && choices[0]) pickUpgrade(choices[0]);
        if (e.code === 'Digit2' && choices[1]) pickUpgrade(choices[1]);
        if (e.code === 'Digit3' && choices[2]) pickUpgrade(choices[2]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, choices, pickUpgrade]);

  const startRun = () => {
    if (!assets || !engineRef.current) return;
    const char = assets.roster.find((c) => c.id === selectedCharId) || assets.roster[0];
    if (!char) return;
    setResult(null);
    setScreen('playing');
    engineRef.current.start(char, starterWeapon);
  };

  const formatTime = (sec: number) => {
    const s = Math.floor(sec);
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="w-screen h-screen p-2.5 px-4 flex flex-col gap-2">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-1 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              engineRef.current?.destroy();
              onExit();
            }}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-3.5 py-1.5 text-base font-extrabold cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4 text-yellow-300" />
            返回大厅
          </button>
          <span className="text-3xl leading-none">⚔️</span>
          <span
            className="text-3xl font-black tracking-wider bg-gradient-to-r from-emerald-300 via-cyan-400 to-purple-400 bg-clip-text text-transparent"
            style={{ fontFamily: '"Impact", "Arial Black", sans-serif' }}
          >
            CRAZY SURVIVOR
          </span>
          <span className="text-base font-bold text-slate-300">校园大头幸存者</span>
        </div>

        <div className="flex items-center gap-2.5">
          {screen === 'playing' && hud && (
            <button
              type="button"
              onClick={() => engineRef.current?.toggleAutoAim()}
              className={`flex items-center gap-1.5 border rounded-xl px-4 py-1.5 text-base font-extrabold cursor-pointer transition ${
                hud.autoAim
                  ? 'bg-emerald-600/90 border-emerald-400 text-white'
                  : 'bg-sky-600/90 border-sky-400 text-white'
              }`}
            >
              <Crosshair className="w-4 h-4" />
              {hud.autoAim ? '自动瞄准' : '鼠标瞄准'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted(survivorSfx.toggleMute())}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-4 py-1.5 text-base font-bold cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {muted ? '静音' : '音效'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (screen !== 'playing' && screen !== 'paused') return;
              const p = engineRef.current?.togglePause();
              setScreen(p ? 'paused' : 'playing');
            }}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-4 py-1.5 text-base font-bold cursor-pointer transition"
          >
            {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {screen === 'paused' ? '继续' : '暂停'}
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="relative flex-1 w-full min-h-0 bg-[#142c1c] rounded-2xl overflow-hidden shadow-2xl ring-2 ring-white/15">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* In-game Floating HUD */}
        {(screen === 'playing' || screen === 'paused' || screen === 'levelup') && hud && assets && (
          <div className="pointer-events-none absolute inset-x-0 top-0 p-3 flex flex-col gap-2 z-10">
            {/* Full-width XP Bar */}
            <div className="w-full h-5 bg-slate-950/85 rounded-full overflow-hidden border border-white/20 relative">
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 transition-all duration-150"
                style={{ width: `${Math.min(100, (hud.xp / Math.max(1, hud.xpNeed)) * 100)}%` }}
              />
              <span className="absolute inset-0 flex items-center justify-center text-xs font-black text-white drop-shadow">
                LV.{hud.level} · EXP {hud.xp} / {hud.xpNeed}
              </span>
            </div>

            {/* Stats Row */}
            <div className="flex items-start justify-between gap-4">
              {/* Left: Weapons & Passives */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5 bg-slate-950/75 backdrop-blur-sm border border-white/15 rounded-xl px-2.5 py-1.5">
                  {hud.weapons.map((w) => {
                    const def = WEAPON_BY_ID[w.id];
                    if (!def) return null;
                    return (
                      <div
                        key={w.id}
                        className="relative w-11 h-11 rounded-lg bg-slate-800/90 border border-white/20 flex items-center justify-center"
                      >
                        <SheetIcon
                          sheet={assets.weapons}
                          cols={SHEETS.weapons.cols}
                          cell={SHEETS.weapons.cell}
                          idx={def.iconIdx}
                          className="w-9 h-9"
                        />
                        <span className="absolute -bottom-1 -right-1 bg-yellow-400 text-slate-950 text-[11px] font-black px-1 rounded">
                          {w.level}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {hud.passives.length > 0 && (
                  <div className="flex items-center gap-1.5 bg-slate-950/65 rounded-xl px-2 py-1">
                    {hud.passives.map((p) => {
                      const def = PASSIVE_BY_ID[p.id];
                      if (!def) return null;
                      return (
                        <div
                          key={p.id}
                          className="relative w-9 h-9 rounded-lg bg-slate-800/80 border border-white/15 flex items-center justify-center"
                        >
                          <SheetIcon
                            sheet={assets.rpgIcons}
                            cols={SHEETS.rpgIcons.cols}
                            cell={SHEETS.rpgIcons.cell}
                            idx={def.iconIdx}
                            className="w-7 h-7"
                          />
                          <span className="absolute -bottom-1 -right-1 bg-sky-400 text-slate-950 text-[10px] font-black px-1 rounded">
                            {p.level}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Center: Clock + Boss HP */}
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className="bg-slate-950/80 border border-white/20 rounded-2xl px-6 py-1 text-3xl font-black text-white tracking-wider shadow-lg"
                  style={{ fontFamily: '"Impact", monospace' }}
                >
                  {formatTime(hud.elapsed)}
                </div>
                {hud.boss && (
                  <div className="w-96 bg-slate-950/90 border-2 border-rose-500 rounded-xl p-1.5 shadow-xl">
                    <div className="flex justify-between text-xs font-black text-rose-300 px-1 mb-0.5">
                      <span>{hud.boss.name}</span>
                      <span>
                        {hud.boss.hp} / {hud.boss.maxHp}
                      </span>
                    </div>
                    <div className="w-full h-3.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-rose-600 to-amber-400 transition-all"
                        style={{ width: `${(hud.boss.hp / hud.boss.maxHp) * 100}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Kills + HP + Dash */}
              <div className="flex flex-col items-end gap-1.5 bg-slate-950/75 backdrop-blur-sm border border-white/15 rounded-xl px-4 py-2 text-base font-black">
                <div className="flex items-center gap-3">
                  <span className="text-rose-400">❤️ {hud.hp}/{hud.maxHp}</span>
                  {hud.shield > 0 && <span className="text-sky-400">🛡️ {hud.shield}</span>}
                  <span className="text-yellow-300 flex items-center gap-1">
                    <Skull className="w-4 h-4" /> {hud.kills}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span>冲刺 [Space]</span>
                  <div className="w-24 h-2.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-400"
                      style={{ width: `${hud.dashReady * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Loading */}
        {screen === 'loading' && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center gap-3 z-20">
            <Swords className="w-14 h-14 text-emerald-400 animate-pulse" />
            <div className="text-2xl font-black">正在加载割草战场...</div>
          </div>
        )}

        {/* Character & Starter Weapon Select */}
        {screen === 'select' && assets && (
          <section className="absolute inset-0 bg-[#090d1f]/82 backdrop-blur-md p-5 flex items-center justify-center z-20">
            <div className="w-full h-full bg-gradient-to-br from-slate-800/95 to-slate-950/98 border border-white/15 rounded-3xl p-6 flex flex-col justify-between gap-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-3xl font-black text-white">选择出战同学 & 初始武器</h2>
                  <p className="text-base text-slate-300 mt-0.5">
                    坚持到 4:00 击败 👑 史莱姆王 Boss 通关！打碎森林木箱可掉红心、全屏磁铁与清屏核弹
                  </p>
                </div>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-2 gap-6">
                {/* Left: Pick Student */}
                <div className="bg-slate-950/55 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 min-h-0">
                  <h3 className="text-xl font-black text-emerald-400">1. 选择你的大头角色</h3>
                  <div className="grid grid-cols-2 gap-3 overflow-y-auto content-start pr-1">
                    {assets.roster.map((c) => {
                      const active = c.id === selectedCharId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCharId(c.id)}
                          className={`flex items-center gap-3 rounded-2xl p-3 text-left border-3 cursor-pointer transition ${
                            active
                              ? 'bg-slate-700/95 border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.28)]'
                              : 'bg-slate-800/75 border-transparent hover:bg-slate-700/80'
                          }`}
                        >
                          <HeadPortrait
                            image={assets.heads.get(c.id)}
                            exprIndex={active ? 1 : 0}
                            size={180}
                            className="w-20 h-20 rounded-xl bg-slate-950/60 shrink-0"
                          />
                          <div>
                            <div className="text-xl font-black">
                              <span className="text-yellow-400">#{c.number}</span> {c.name}
                            </div>
                            <div className="text-sm text-slate-300 font-semibold">{c.nickname}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Pick Starter Weapon */}
                <div className="bg-slate-950/55 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 min-h-0">
                  <h3 className="text-xl font-black text-orange-400">2. 选择初始武器（局内可再凑满 6 把）</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {STARTER_WEAPONS.map((wid) => {
                      const w = WEAPON_DEFS.find((x) => x.id === wid)!;
                      const active = starterWeapon === wid;
                      return (
                        <button
                          key={wid}
                          type="button"
                          onClick={() => setStarterWeapon(wid)}
                          className={`flex flex-col gap-2 rounded-2xl p-4 text-left border-3 cursor-pointer transition ${
                            active
                              ? 'bg-slate-700/95 border-orange-400 shadow-[0_0_20px_rgba(251,146,60,0.3)]'
                              : 'bg-slate-800/75 border-transparent hover:bg-slate-700/80'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <SheetIcon
                              sheet={assets.weapons}
                              cols={SHEETS.weapons.cols}
                              cell={SHEETS.weapons.cell}
                              idx={w.iconIdx}
                              className="w-16 h-16 shrink-0"
                            />
                            <div className="text-xl font-black text-white">{w.name}</div>
                          </div>
                          <p className="text-sm text-slate-300 leading-snug">{w.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={startRun}
                  className="bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-white rounded-2xl px-16 py-4 text-2xl font-black tracking-wider shadow-[0_12px_30px_rgba(16,185,129,0.45)] cursor-pointer transition flex items-center gap-2.5"
                >
                  <Flame className="w-7 h-7" />
                  进入战场割草！
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Level-Up 3-Choice Roguelike Cards */}
        {screen === 'levelup' && assets && (
          <section className="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-5xl flex flex-col items-center gap-6">
              <div className="text-center">
                <div className="inline-flex items-center gap-2 bg-yellow-400 text-slate-950 px-5 py-1 rounded-full text-base font-black mb-2">
                  <Sparkles className="w-5 h-5" /> LEVEL UP! LV.{hud?.level}
                </div>
                <h2 className="text-4xl font-black text-white">选择一项强化（快捷键 1 / 2 / 3）</h2>
              </div>

              <div className="grid grid-cols-3 gap-5 w-full">
                {choices.map((ch, idx) => (
                  <button
                    key={`${ch.id}-${idx}`}
                    type="button"
                    onClick={() => pickUpgrade(ch)}
                    style={{ borderColor: ch.color }}
                    className="group bg-gradient-to-b from-slate-800 to-slate-950 border-3 rounded-3xl p-6 text-left flex flex-col items-center text-center gap-4 hover:-translate-y-2 hover:shadow-[0_18px_40px_rgba(250,204,21,0.28)] cursor-pointer transition"
                  >
                    <div className="w-full flex items-center justify-between">
                      <span className="bg-slate-900 border border-white/20 text-yellow-300 font-black text-sm px-2.5 py-0.5 rounded-lg">
                        按 {idx + 1}
                      </span>
                      <span
                        className="text-xs font-black px-3 py-1 rounded-full text-white"
                        style={{ backgroundColor: ch.color }}
                      >
                        {ch.kind === 'heal'
                          ? '回复'
                          : ch.isNew
                          ? '✨ 新获得'
                          : `升级 Lv.${ch.nextLevel}`}
                      </span>
                    </div>

                    <div className="w-28 h-28 rounded-2xl bg-slate-900/90 border border-white/15 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <SheetIcon
                        sheet={ch.iconSheet === 'weapons' ? assets.weapons : assets.rpgIcons}
                        cols={ch.iconSheet === 'weapons' ? SHEETS.weapons.cols : SHEETS.rpgIcons.cols}
                        cell={ch.iconSheet === 'weapons' ? SHEETS.weapons.cell : SHEETS.rpgIcons.cell}
                        idx={ch.iconIdx}
                        className="w-24 h-24"
                      />
                    </div>

                    <h3 className="text-2xl font-black text-white">{ch.name}</h3>
                    <p className="text-base text-slate-300 leading-relaxed">{ch.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Pause Modal */}
        {screen === 'paused' && (
          <section className="absolute inset-0 bg-slate-950/75 backdrop-blur-md flex items-center justify-center z-30">
            <div className="bg-gradient-to-br from-slate-800 to-slate-950 border border-white/20 rounded-3xl px-12 py-9 text-center flex flex-col items-center gap-5 min-w-[420px]">
              <h2 className="text-3xl font-black">战斗暂停</h2>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.togglePause();
                    setScreen('playing');
                  }}
                  className="bg-gradient-to-r from-emerald-500 to-cyan-500 text-white rounded-xl px-7 py-3 text-lg font-black cursor-pointer"
                >
                  继续割草
                </button>
                <button
                  type="button"
                  onClick={startRun}
                  className="bg-slate-700 hover:bg-slate-600 text-white rounded-xl px-6 py-3 text-lg font-bold cursor-pointer"
                >
                  重新开始
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="bg-slate-700 hover:bg-slate-600 text-white rounded-xl px-6 py-3 text-lg font-bold cursor-pointer"
                >
                  换角色
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Victory / Game Over Modal */}
        {screen === 'gameover' && result && assets && (
          <section className="absolute inset-0 bg-slate-950/82 backdrop-blur-md flex items-center justify-center z-30">
            <div className="bg-gradient-to-br from-slate-800 to-slate-950 border border-white/20 rounded-3xl px-12 py-8 text-center flex flex-col items-center gap-5 min-w-[480px] shadow-2xl">
              <div className="w-44 h-44 rounded-full bg-slate-900 border-4 border-yellow-400 flex items-center justify-center overflow-hidden">
                <HeadPortrait
                  image={assets.heads.get(result.char.id)}
                  exprIndex={result.victory ? 9 : 8}
                  size={320}
                  className="w-40 h-40"
                />
              </div>

              <h2 className="text-4xl font-black flex items-center gap-2">
                {result.victory ? (
                  <>
                    <Trophy className="w-9 h-9 text-yellow-400" /> 通关胜利！击败史莱姆王！
                  </>
                ) : (
                  <>💀 阵亡！下次把试卷全割光！</>
                )}
              </h2>

              <div className="grid grid-cols-3 gap-4 w-full">
                <div className="bg-slate-900/80 rounded-2xl p-3">
                  <div className="text-sm text-slate-400 font-bold">生存时间</div>
                  <div className="text-2xl font-black text-cyan-300">{formatTime(result.elapsed)}</div>
                </div>
                <div className="bg-slate-900/80 rounded-2xl p-3">
                  <div className="text-sm text-slate-400 font-bold">总击杀</div>
                  <div className="text-2xl font-black text-yellow-300">{result.kills}</div>
                </div>
                <div className="bg-slate-900/80 rounded-2xl p-3">
                  <div className="text-sm text-slate-400 font-bold">最终等级</div>
                  <div className="text-2xl font-black text-emerald-400">LV.{result.level}</div>
                </div>
              </div>

              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={startRun}
                  className="flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-cyan-500 text-white rounded-xl px-9 py-3.5 text-xl font-black cursor-pointer"
                >
                  <RotateCcw className="w-5 h-5" /> 再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl px-7 py-3.5 text-xl font-bold cursor-pointer"
                >
                  <Users className="w-5 h-5" /> 换角色/武器
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Bottom Controls Hint */}
      <footer className="text-center text-base text-slate-300 py-0.5 shrink-0">
        <b>操作：</b>
        <code className="bg-slate-800 border border-white/20 rounded px-1.5 py-0.5 text-yellow-300 text-sm font-extrabold">
          WASD / 方向键
        </code>{' '}
        360°走位 ·{' '}
        <code className="bg-slate-800 border border-white/20 rounded px-1.5 py-0.5 text-yellow-300 text-sm font-extrabold">
          Space / Shift
        </code>{' '}
        无敌冲刺 · 升级时按{' '}
        <code className="bg-slate-800 border border-white/20 rounded px-1.5 py-0.5 text-yellow-300 text-sm font-extrabold">
          1 / 2 / 3
        </code>{' '}
        秒选技能 · 右上角可切换自动/鼠标瞄准
      </footer>
    </div>
  );
}
