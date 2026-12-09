import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  Bomb,
  Coins,
  FastForward,
  Heart,
  Infinity as InfinityIcon,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadDefenseAssets, type DefenseAssets } from './engine/assets.ts';
import { defenseSfx } from './engine/audio.ts';
import {
  DefenseEngine,
  type DefenseHudSnapshot,
  type DefenseResult,
} from './engine/DefenseEngine.ts';
import { EXPR, TOWER_DEFS, type TowerKind } from './engine/config.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

const BEST_WAVE_KEY = 'bba_defense_best_wave_v1';

function loadBestWave(): number {
  try {
    return Number(localStorage.getItem(BEST_WAVE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBestWave(w: number) {
  try {
    localStorage.setItem(BEST_WAVE_KEY, String(w));
  } catch {
    // ignore
  }
}

export default function DefenseGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DefenseEngine | null>(null);

  const [assets, setAssets] = useState<DefenseAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [endlessMode, setEndlessMode] = useState(false);
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<DefenseHudSnapshot | null>(null);
  const [result, setResult] = useState<DefenseResult | null>(null);
  const [bestWave, setBestWave] = useState(loadBestWave);

  useEffect(() => {
    let active = true;
    loadDefenseAssets().then((loaded) => {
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
    const engine = new DefenseEngine(canvasRef.current, assets, {
      onHud: (snap) => setHud(snap),
      onGameOver: (res) => {
        if (res.waveReached > loadBestWave()) {
          saveBestWave(res.waveReached);
          setBestWave(res.waveReached);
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
      if (screen !== 'playing' && screen !== 'paused') return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        togglePause();
      } else if (screen === 'playing') {
        if (e.code === 'Digit1') engineRef.current?.setBuildKind('fire');
        else if (e.code === 'Digit2') engineRef.current?.setBuildKind('frost');
        else if (e.code === 'Digit3') engineRef.current?.setBuildKind('lightning');
        else if (e.code === 'Digit4') engineRef.current?.setBuildKind('rocket');
        else if (e.code === 'Space') {
          e.preventDefault();
          engineRef.current?.triggerNuke();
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
    setScreen('playing');
    engine.start(endlessMode);
    requestAnimationFrame(() => engine.resize());
  }, [endlessMode]);

  const handleContinueEndless = () => {
    if (!engineRef.current) return;
    setEndlessMode(true);
    setResult(null);
    setScreen('playing');
    engineRef.current.continueEndless();
  };

  const selectBuild = (kind: TowerKind) => {
    engineRef.current?.setBuildKind(kind);
  };

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#090d1f] text-slate-100 relative">
      {/* Top HUD Bar */}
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
            <>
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
                  engineRef.current?.toggleSpeed();
                }}
                className={`flex items-center gap-1 border rounded-xl px-3 py-1.5 text-sm font-black cursor-pointer transition ${
                  hud?.speedMult === 2
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-white/15'
                }`}
              >
                <FastForward className="w-4 h-4" />
                {hud?.speedMult || 1}x
              </button>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMuted(defenseSfx.toggleMute());
            }}
            className="p-2 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>

        {/* Center Status */}
        {hud && (screen === 'playing' || screen === 'paused') ? (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 bg-slate-900 border border-yellow-400/35 rounded-xl px-3.5 py-1 text-base font-black text-yellow-300">
              <Coins className="w-4 h-4" /> {hud.gold}G
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900 border border-rose-400/35 rounded-xl px-3.5 py-1 text-base font-black text-rose-400">
              <Heart className="w-4 h-4 fill-rose-500" /> {hud.lives}/{hud.maxLives}
            </div>
            <div className="bg-slate-900 border border-white/15 rounded-xl px-3.5 py-1 text-base font-black text-cyan-300">
              {hud.endless ? `♾️ 第 ${hud.wave} 波` : `波次 ${hud.wave} / ${hud.totalWaves}`}
            </div>
            {hud.wavePrepTimer > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.sendWaveEarly();
                }}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl px-3.5 py-1 text-sm font-black cursor-pointer transition animate-pulse"
              >
                提前发波 (+G) {Math.ceil(hud.wavePrepTimer)}s
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 font-black text-lg tracking-wider text-emerald-300">
            <span>🏰</span>
            <span>CRAZY DEFENSE · 校园塔防</span>
          </div>
        )}

        <div className="text-xs text-slate-400 font-bold hidden lg:block">
          快捷键 1~4 选塔 · 点击草地建造 · Space 清屏核弹
        </div>
      </header>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-0 relative">
        <canvas ref={canvasRef} className="w-full h-full block cursor-pointer" />

        {/* Loading */}
        {screen === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1f]/95 z-30">
            <div className="text-6xl animate-bounce">🏰</div>
            <div className="text-xl font-black text-emerald-300">正在修建校园防线...</div>
          </div>
        )}

        {/* Mode Select */}
        {screen === 'select' && assets && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5 z-30 overflow-y-auto">
            <div className="w-full max-w-4xl bg-gradient-to-br from-slate-900 to-slate-950 border border-white/15 rounded-3xl p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="text-xs font-black tracking-widest text-emerald-400">CRAZY DEFENSE</div>
                  <h2 className="text-3xl font-black text-white">校园塔防</h2>
                  <p className="text-sm text-slate-400 font-semibold mt-0.5">
                    在草地上部署同学防御塔，阻挡试卷怪、机器人与史莱姆王 Boss 冲进教室！
                  </p>
                </div>
                {bestWave > 0 && (
                  <div className="bg-slate-900 border border-yellow-400/30 rounded-2xl px-4 py-2 text-xs font-extrabold text-yellow-200">
                    🏅 历史最高防守：第 {bestWave} 波
                  </div>
                )}
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setEndlessMode(false)}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    !endlessMode
                      ? 'bg-gradient-to-br from-emerald-500/25 to-teal-600/25 border-emerald-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <Shield className="w-5 h-5 text-emerald-400" /> 标准 10 波守卫
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300">
                      推荐
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    第 5、10 波出现史莱姆王 Boss，通关后可无缝继续无尽防守！
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setEndlessMode(true)}
                  className={`rounded-2xl p-4 text-left border-2 cursor-pointer transition ${
                    endlessMode
                      ? 'bg-gradient-to-br from-purple-500/25 to-fuchsia-600/25 border-purple-400 shadow-lg'
                      : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-lg text-white flex items-center gap-1.5">
                      <InfinityIcon className="w-5 h-5 text-purple-400" /> 无尽防守
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-purple-400/20 text-purple-300">
                      无限波次
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 font-semibold">
                    怪物无限进化，每 5 波降临复数 Boss，考验终极布阵与经济！
                  </p>
                </button>
              </div>

              {/* 4 Towers Roster Preview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {TOWER_DEFS.map((t) => {
                  const ch = assets.roster[t.charSlot % assets.roster.length];
                  return (
                    <div
                      key={t.kind}
                      className="bg-slate-900/80 border border-white/10 rounded-2xl p-3.5 flex flex-col items-center text-center gap-1.5"
                    >
                      <HeadPortrait
                        image={ch ? assets.heads.get(ch.id) : undefined}
                        exprIndex={EXPR.COOL}
                        size={128}
                        className="w-16 h-16"
                      />
                      <div className="font-black text-base" style={{ color: t.color }}>
                        {t.name}
                      </div>
                      <div className="text-xs font-extrabold text-yellow-300">{t.cost}G</div>
                      <p className="text-[11px] text-slate-400 leading-snug">{t.desc}</p>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 text-xl font-black text-white shadow-xl shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Sparkles className="w-6 h-6" />
                开始守卫教室！
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <h3 className="text-3xl font-black text-emerald-300">防线暂停</h3>
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-lg cursor-pointer transition"
              >
                继续防守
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

        {/* Game Over / Victory Modal */}
        {screen === 'gameover' && result && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6 z-30">
            <div className="w-full max-w-lg bg-gradient-to-br from-slate-900 to-slate-950 border border-emerald-400/40 rounded-3xl p-7 shadow-2xl flex flex-col items-center gap-5">
              <div className="text-5xl">{result.victory ? '🏆' : '💥'}</div>
              <h2 className="text-3xl font-black text-yellow-300 flex items-center gap-2">
                {result.victory ? (
                  <>
                    <Trophy className="w-8 h-8 text-yellow-400" /> 完美守卫教室！
                  </>
                ) : (
                  <>教室失守！坚持到了第 {result.waveReached} 波</>
                )}
              </h2>

              <div className="w-full grid grid-cols-3 gap-3 text-center">
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">防守波次</div>
                  <div className="text-2xl font-black text-cyan-300">第 {result.waveReached} 波</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">总击杀</div>
                  <div className="text-2xl font-black text-emerald-400">{result.kills}</div>
                </div>
                <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3">
                  <div className="text-xs text-slate-400 font-bold">累计金币</div>
                  <div className="text-2xl font-black text-yellow-300">{result.goldEarned}G</div>
                </div>
              </div>

              <div className="w-full flex flex-wrap justify-center gap-3">
                {result.victory && !result.endless && (
                  <button
                    type="button"
                    onClick={handleContinueEndless}
                    className="flex items-center gap-2 bg-gradient-to-r from-purple-600 to-fuchsia-500 hover:brightness-110 text-white rounded-2xl px-7 py-3.5 text-lg font-black cursor-pointer transition"
                  >
                    <InfinityIcon className="w-5 h-5" /> 继续无尽防守
                  </button>
                )}
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-lg font-black text-white flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RotateCcw className="w-5 h-5" /> 再来一局
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('select')}
                  className="px-6 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-base font-extrabold text-slate-100 cursor-pointer transition"
                >
                  换模式
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Build & Upgrade Dock */}
      {(screen === 'playing' || screen === 'paused') && hud && assets && (
        <footer className="shrink-0 h-20 px-4 bg-slate-950/95 border-t border-white/10 flex items-center justify-between gap-3 z-20">
          {/* 4 Build Tower Buttons */}
          <div className="flex items-center gap-2.5 overflow-x-auto">
            {TOWER_DEFS.map((t, idx) => {
              const active = hud.selectedBuildKind === t.kind && !hud.selectedTower;
              const afford = hud.gold >= t.cost;
              const ch = assets.roster[t.charSlot % assets.roster.length];
              return (
                <button
                  key={t.kind}
                  type="button"
                  onClick={() => selectBuild(t.kind)}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-2xl border-2 cursor-pointer transition ${
                    active
                      ? 'bg-slate-800 border-yellow-400 shadow-lg shadow-yellow-400/15'
                      : 'bg-slate-900/90 border-white/10 hover:border-white/30'
                  } ${!afford ? 'opacity-55' : ''}`}
                >
                  <HeadPortrait
                    image={ch ? assets.heads.get(ch.id) : undefined}
                    exprIndex={active ? EXPR.LAUGH : EXPR.SMILE}
                    size={88}
                    className="w-11 h-11 shrink-0"
                  />
                  <div className="text-left leading-tight">
                    <div className="text-xs font-black flex items-center gap-1" style={{ color: t.color }}>
                      <span className="text-slate-400">[{idx + 1}]</span> {t.name}
                    </div>
                    <div className="text-xs font-extrabold text-yellow-300 mt-0.5">{t.cost}G</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Tower Upgrade / Sell OR Active Nuke Ultimate */}
          <div className="flex items-center gap-2.5 shrink-0">
            {hud.selectedTower && (
              <div className="flex items-center gap-2 bg-slate-900 border border-yellow-400/40 rounded-2xl px-3.5 py-1.5">
                <div className="text-xs leading-tight mr-1">
                  <div className="font-black text-white">
                    {hud.selectedTower.name} <span className="text-yellow-300">Lv.{hud.selectedTower.level}</span>
                  </div>
                  <div className="text-slate-400 font-bold">
                    伤害 {hud.selectedTower.damage} · 击杀 {hud.selectedTower.kills}
                  </div>
                </div>

                {hud.selectedTower.upgradeCost !== null ? (
                  <button
                    type="button"
                    disabled={hud.gold < hud.selectedTower.upgradeCost}
                    onClick={() => engineRef.current?.upgradeSelectedTower()}
                    className="flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 rounded-xl px-3 py-1.5 text-xs font-black cursor-pointer transition"
                  >
                    <ArrowUpCircle className="w-4 h-4" />
                    升级 {hud.selectedTower.upgradeCost}G
                  </button>
                ) : (
                  <span className="text-xs font-black text-yellow-300 px-2">MAX</span>
                )}

                <button
                  type="button"
                  onClick={() => engineRef.current?.sellSelectedTower()}
                  className="flex items-center gap-1 bg-rose-600/80 hover:bg-rose-500 text-white rounded-xl px-2.5 py-1.5 text-xs font-black cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  卖 +{hud.selectedTower.sellValue}G
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={hud.nukeReady < 1}
              onClick={() => engineRef.current?.triggerNuke()}
              className={`relative overflow-hidden flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-black border-2 cursor-pointer transition ${
                hud.nukeReady >= 1
                  ? 'bg-gradient-to-r from-orange-500 to-rose-600 border-yellow-300 text-white shadow-lg animate-pulse'
                  : 'bg-slate-900 border-white/15 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Bomb className="w-4 h-4" />
              {hud.nukeReady >= 1 ? '核弹清屏 [Space]' : `充能 ${Math.floor(hud.nukeReady * 100)}%`}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
