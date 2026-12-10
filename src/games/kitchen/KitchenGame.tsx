import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Flame,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { loadSharedRoster } from '../../shared/roster.ts';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { GameComponentProps } from '../registry.ts';
import { kitchenSfx } from './engine/audio.ts';
import {
  CANVAS_H,
  CANVAS_W,
  EXPR,
  RECIPE_LIST,
  STAR_THRESHOLDS,
  type KitchenPlayersMode,
  type KitchenRuleMode,
} from './engine/config.ts';
import {
  KitchenEngine,
  type KitchenAssets,
  type KitchenHudSnapshot,
  type KitchenResult,
} from './engine/KitchenEngine.ts';

type Screen = 'loading' | 'select' | 'playing' | 'paused' | 'gameover';

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function KitchenGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<KitchenEngine | null>(null);

  const [assets, setAssets] = useState<KitchenAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [playersMode, setPlayersMode] = useState<KitchenPlayersMode>('1p');
  const [ruleMode, setRuleMode] = useState<KitchenRuleMode>('rush');
  const [p1CharId, setP1CharId] = useState('');
  const [p2CharId, setP2CharId] = useState('');
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<KitchenHudSnapshot | null>(null);
  const [result, setResult] = useState<KitchenResult | null>(null);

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
    const engine = new KitchenEngine(canvasRef.current, assets, {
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
      ruleMode,
      p1CharId,
      p2CharId,
    });
  };

  const toggleMute = () => {
    const next = !muted;
    kitchenSfx.muted = next;
    setMuted(next);
  };

  return (
    <div className="w-screen h-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-bold cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4" />
            大厅
          </button>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🍔</span>
            <div>
              <div className="text-base font-black leading-tight text-amber-300">疯狂食堂</div>
              <div className="text-[11px] font-bold text-slate-400">CRAZY KITCHEN</div>
            </div>
          </div>
        </div>

        {/* Live HUD when playing */}
        {hud && (screen === 'playing' || screen === 'paused') && (
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-slate-800/90 border border-amber-400/30 rounded-xl px-3.5 py-1.5">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span className="text-lg font-black text-amber-300">{hud.score}</span>
              <span className="text-xs text-slate-400 font-bold">分</span>
            </div>

            {hud.combo >= 2 && (
              <div className="flex items-center gap-1 bg-orange-500/20 border border-orange-400/50 rounded-xl px-3 py-1.5 text-orange-300 font-black text-sm animate-pulse">
                <Flame className="w-4 h-4" />
                {hud.combo} 连击
              </div>
            )}

            {hud.ruleMode === 'rush' ? (
              <div
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 border font-black text-lg ${
                  hud.isRushHour
                    ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                    : 'bg-slate-800/90 border-white/15 text-white'
                }`}
              >
                <Clock className="w-4 h-4" />
                {formatClock(hud.timeLeft)}
                {hud.isRushHour && <span className="text-xs text-yellow-300 ml-1">1.5x</span>}
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-slate-800/90 border border-rose-400/30 rounded-xl px-3.5 py-1.5">
                {Array.from({ length: hud.maxLives }).map((_, i) => (
                  <Heart
                    key={i}
                    className={`w-5 h-5 ${
                      i < hud.lives ? 'text-rose-500 fill-rose-500' : 'text-slate-600'
                    }`}
                  />
                ))}
                <span className="text-xs font-bold text-slate-400 ml-1">
                  已上 {hud.servedCount} 份
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 cursor-pointer"
            title={muted ? '开启声音' : '静音'}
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
        {/* Game Canvas (always mounted once assets loaded so ref is ready) */}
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
            className="max-w-full max-h-full aspect-[936/648] rounded-2xl border-2 border-amber-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.65)] bg-slate-900"
          />

          {/* Event Banner */}
          {hud?.banner && screen === 'playing' && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-gradient-to-r from-amber-500 to-rose-600 text-white font-black text-base px-5 py-2 rounded-full shadow-2xl border border-yellow-200/50 pointer-events-none">
              {hud.banner}
            </div>
          )}
        </div>

        {/* Loading */}
        {screen === 'loading' && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-6xl animate-bounce">🍔</div>
            <div className="text-xl font-black text-amber-300">食堂正在生火备菜...</div>
          </div>
        )}

        {/* Select Screen */}
        {screen === 'select' && assets && (
          <div className="w-full max-w-5xl max-h-full overflow-y-auto bg-slate-900/95 border border-white/15 rounded-3xl p-6 flex flex-col gap-5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-black bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 bg-clip-text text-transparent">
                  疯狂食堂 · 午休大作战
                </h1>
                <p className="text-sm text-slate-400 font-semibold mt-0.5">
                  全班同学排长队点餐！切菜、煎烤、摇奶茶、灭火救场，双人同屏还能冲刺撞飞队友！
                </p>
              </div>

              <button
                type="button"
                onClick={startGame}
                className="flex items-center gap-2 bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-xl px-7 py-3 rounded-2xl shadow-lg shadow-orange-500/30 cursor-pointer transition"
              >
                <UtensilsCrossed className="w-6 h-6" />
                开门营业！
              </button>
            </div>

            {/* Players & Rule Mode */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400" />
                  主厨人数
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
                    <div className="font-black text-base">1P 单人掌勺</div>
                    <div className="text-xs mt-0.5 opacity-80">WASD / 方向键全能操控</div>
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
                    <div className="text-xs mt-0.5 opacity-80">默契传菜 or 冲刺撞飞</div>
                  </button>
                </div>
              </div>

              <div className="bg-slate-800/70 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5">
                <div className="text-xs font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400" />
                  营业模式
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRuleMode('rush')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      ruleMode === 'rush'
                        ? 'bg-amber-500/20 border-amber-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">⏰ 午休高峰</div>
                    <div className="text-xs mt-0.5 opacity-80">3 分钟限时冲 S 级星评</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRuleMode('endless')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                      ruleMode === 'endless'
                        ? 'bg-purple-500/20 border-purple-400 text-white'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-black text-base">♾️ 无限加班</div>
                    <div className="text-xs mt-0.5 opacity-80">3 颗好评心，越往后越快</div>
                  </button>
                </div>
              </div>
            </div>

            {/* Character Selection */}
            <div className={`grid gap-4 ${playersMode === '2p' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
              {/* 1P */}
              <div className="bg-slate-800/60 border border-sky-400/30 rounded-2xl p-4">
                <div className="text-sm font-black text-sky-300 mb-2.5">
                  1P 主厨（WASD 移动 · 空格/F 拿放装盘 · E/Shift 切菜&amp;冲刺）
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-36 overflow-y-auto pr-1">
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
                        exprIndex={p1CharId === c.id ? EXPR.CELEBRATE : EXPR.SMILE}
                        size={96}
                        className="w-11 h-11"
                      />
                      <span className="text-xs font-bold truncate max-w-full">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2P */}
              {playersMode === '2p' && (
                <div className="bg-slate-800/60 border border-rose-400/30 rounded-2xl p-4">
                  <div className="text-sm font-black text-rose-300 mb-2.5">
                    2P 副厨（方向键 移动 · Enter/K 拿放装盘 · L/右Shift 切菜&amp;冲刺）
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-36 overflow-y-auto pr-1">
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
                          exprIndex={p2CharId === c.id ? EXPR.COOL : EXPR.SMILE}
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

            {/* Recipe Cheat Sheet */}
            <div className="bg-slate-800/50 border border-white/10 rounded-2xl p-4">
              <div className="text-xs font-black text-amber-300 mb-2.5">
                📖 今日食堂菜单速查（熟食不及时端走会着火，左上角有 🧯 灭火器！）
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {RECIPE_LIST.map((r) => (
                  <div
                    key={r.id}
                    className="bg-slate-900/80 border border-white/10 rounded-xl p-2.5 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-2xl">{r.emoji}</span>
                      <span className="text-xs font-black text-amber-300">+{r.score}分</span>
                    </div>
                    <div className="text-sm font-black text-white">{r.name}</div>
                    <div className="text-[11px] text-slate-400 leading-tight">{r.stepsHint}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center z-30">
            <div className="bg-slate-900 border border-white/20 rounded-3xl p-7 flex flex-col items-center gap-4 shadow-2xl min-w-[300px]">
              <div className="text-4xl">⏸️</div>
              <h2 className="text-2xl font-black">厨房暂停中</h2>
              <div className="flex flex-col gap-2.5 w-full">
                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black cursor-pointer"
                >
                  继续营业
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

        {/* Game Over Overlay */}
        {screen === 'gameover' && result && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-30 p-4">
            <div className="bg-gradient-to-b from-slate-800 to-slate-950 border border-amber-400/40 rounded-3xl p-7 max-w-md w-full flex flex-col items-center gap-5 shadow-2xl">
              <div className="text-center">
                <div className="text-sm font-black text-amber-300 tracking-widest">
                  {result.ruleMode === 'rush' ? '午休营业结束！' : '食堂打烊结算'}
                </div>
                <h2 className="text-3xl font-black text-white mt-1">
                  {result.stars === 4
                    ? '🏆 S 级金牌食堂！'
                    : result.stars === 3
                      ? '🌟 三星人气大厨！'
                      : result.stars === 2
                        ? '👍 二星合格食堂'
                        : result.stars === 1
                          ? '😅 一星手忙脚乱'
                          : '💥 黑暗料理预警'}
                </h2>
              </div>

              {/* Stars */}
              <div className="flex items-center gap-2">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-11 h-11 transition ${
                      result.stars >= s
                        ? 'text-yellow-400 fill-yellow-400 drop-shadow-[0_0_10px_rgba(250,204,21,0.7)]'
                        : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-3 w-full">
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 text-center">
                  <div className="text-xs text-slate-400 font-bold">总营业额</div>
                  <div className="text-2xl font-black text-amber-300">{result.score}</div>
                </div>
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 text-center">
                  <div className="text-xs text-slate-400 font-bold">成功上菜</div>
                  <div className="text-2xl font-black text-emerald-400">{result.servedCount} 份</div>
                </div>
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 text-center">
                  <div className="text-xs text-slate-400 font-bold">最高连击</div>
                  <div className="text-2xl font-black text-orange-400">{result.maxCombo} 连</div>
                </div>
                <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 text-center">
                  <div className="text-xs text-slate-400 font-bold">灭火救场 / 掀桌</div>
                  <div className="text-xl font-black text-sky-300">
                    🧯{result.firesExtinguished} / 💢{result.failedCount}
                  </div>
                </div>
              </div>

              {result.ruleMode === 'rush' && (
                <div className="text-xs text-slate-400 font-semibold">
                  星级标准：1★ {STAR_THRESHOLDS[1]} · 2★ {STAR_THRESHOLDS[2]} · 3★{' '}
                  {STAR_THRESHOLDS[3]} · S级 {STAR_THRESHOLDS.S}
                </div>
              )}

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

      {/* Compact Bottom Controls & Recipe Hint during gameplay */}
      {(screen === 'playing' || screen === 'paused') && (
        <footer className="px-4 py-1.5 bg-slate-900/90 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 shrink-0">
          <div className="flex items-center gap-3 font-bold">
            <span className="text-sky-300">
              1P: WASD移动 · 空格/F 拿放装盘 · E/Shift 切菜&amp;冲刺
            </span>
            {playersMode === '2p' && (
              <span className="text-rose-300">
                2P: 方向键移动 · Enter/K 拿放装盘 · L/右Shift 切菜&amp;冲刺
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5 text-slate-400 font-semibold">
            <span>🌭生烤肠→煎→盘</span>
            <span>🧋奶茶机直泡</span>
            <span>🥗🍞+切🥬</span>
            <span>🍔🍞+煎🥩</span>
            <span>👑🍞+煎🥩+切🥬</span>
          </div>
        </footer>
      )}
    </div>
  );
}
