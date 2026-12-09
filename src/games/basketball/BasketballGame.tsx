import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EXPR, SPECIAL_LABELS } from './engine/config.js';
import { loadRosterAndHeads } from './engine/assets.js';
import { GameEngine } from './engine/game.js';
import { sfx } from './engine/audio.js';
import { HeadPortrait } from '../../shared/components/HeadPortrait.tsx';
import type { CharacterConfig, Difficulty, GameMode, MatchResult } from '../../types.ts';
import type { GameComponentProps } from '../registry.ts';

type ScreenState = 'select' | 'playing' | 'paused' | 'result';

export default function BasketballGame({ onExit }: GameComponentProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [roster, setRoster] = useState<CharacterConfig[]>([]);
  const [images, setImages] = useState<Map<string, any>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);

  const [screen, setScreen] = useState<ScreenState>('select');
  const [mode, setMode] = useState<GameMode>('1p');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [duration, setDuration] = useState<number>(90);
  const [itemsEnabled, setItemsEnabled] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  const [p1Id, setP1Id] = useState<string>('');
  const [p2Id, setP2Id] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);

  // Load roster, head sheets, items sheet, and pixel FX
  useEffect(() => {
    let active = true;
    loadRosterAndHeads()
      .then(({ roster: loadedRoster, images: loadedImages }) => {
        if (!active) return;
        setRoster(loadedRoster);
        setImages(loadedImages);
        if (loadedRoster.length > 0) {
          setP1Id(loadedRoster[0].id);
          setP2Id(loadedRoster[Math.min(1, loadedRoster.length - 1)].id);
        }
      })
      .catch((err) => {
        if (active) setLoadError(err?.message || '素材加载失败');
      });
    return () => {
      active = false;
    };
  }, []);

  // Mount pure-JS Canvas GameEngine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GameEngine(canvas, (result: MatchResult) => {
      setMatchResult(result);
      setScreen('result');
    });
    engineRef.current = engine;

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(canvas);

    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // ESC to toggle pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && engineRef.current && (screen === 'playing' || screen === 'paused')) {
        const isPaused = engineRef.current.togglePause();
        setScreen(isPaused ? 'paused' : 'playing');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.number.includes(q) ||
        c.specialName.toLowerCase().includes(q)
    );
  }, [roster, searchQuery]);

  const p1Char = useMemo(() => roster.find((c) => c.id === p1Id) || roster[0], [roster, p1Id]);
  const p2Char = useMemo(
    () => roster.find((c) => c.id === p2Id) || roster[Math.min(1, roster.length - 1)],
    [roster, p2Id]
  );

  const startMatch = useCallback(() => {
    if (!engineRef.current || !p1Char || !p2Char) return;
    setMatchResult(null);
    setScreen('playing');
    engineRef.current.startMatch({
      p1Char,
      p2Char,
      images,
      isTwoPlayer: mode === '2p',
      difficulty,
      duration,
      itemsEnabled,
    });
  }, [p1Char, p2Char, images, mode, difficulty, duration, itemsEnabled]);

  const handleRandomPick = () => {
    if (roster.length < 2) return;
    const i1 = Math.floor(Math.random() * roster.length);
    let i2 = Math.floor(Math.random() * roster.length);
    if (i2 === i1) i2 = (i1 + 1) % roster.length;
    setP1Id(roster[i1].id);
    setP2Id(roster[i2].id);
    sfx.countdownTick();
  };

  const handleTogglePause = () => {
    if (!engineRef.current || (screen !== 'playing' && screen !== 'paused')) return;
    const isPaused = engineRef.current.togglePause();
    setScreen(isPaused ? 'paused' : 'playing');
  };

  const handleBackToSelect = () => {
    engineRef.current?.stopToMenu();
    setScreen('select');
  };

  const handleToggleMute = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setMuted(sfx.toggleMute());
  };

  return (
    <div className="w-screen h-screen p-2.5 px-4 flex flex-col gap-2">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-1 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              engineRef.current?.stopToMenu();
              onExit();
            }}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-3.5 py-1.5 text-base font-extrabold cursor-pointer transition"
          >
            <ArrowLeft className="w-4 h-4 text-yellow-300" />
            返回大厅
          </button>
          <span className="text-3xl leading-none">🏀</span>
          <span
            className="text-3xl font-black tracking-wider bg-gradient-to-r from-yellow-300 via-orange-400 to-rose-500 bg-clip-text text-transparent"
            style={{ fontFamily: '"Impact", "Arial Black", sans-serif' }}
          >
            CRAZY BALL
          </span>
          <span className="text-base font-bold text-slate-300">校园热血篮球</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleMute}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-4 py-2 text-base font-bold cursor-pointer transition"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {muted ? '静音' : '音效'}
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            className="flex items-center gap-1.5 bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/20 rounded-xl px-4 py-2 text-base font-bold cursor-pointer transition"
          >
            {screen === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {screen === 'paused' ? '继续' : '暂停'}
          </button>
        </div>
      </header>

      {/* Main Fullscreen Stage */}
      <main className="relative flex-1 w-full min-h-0 bg-slate-900 rounded-2xl overflow-hidden shadow-[0_22px_60px_rgba(0,0,0,0.65)] ring-2 ring-white/15">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Character Select Overlay */}
        {screen === 'select' && (
          <section className="absolute inset-0 bg-[#090d1f]/80 backdrop-blur-md p-4 flex items-center justify-center z-10">
            <div className="w-full h-full bg-gradient-to-br from-slate-800/95 to-slate-950/98 border border-white/15 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-2xl">
              {/* Settings Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <PillGroup label="模式">
                  <Pill active={mode === '1p'} onClick={() => setMode('1p')}>
                    1P vs 电脑
                  </Pill>
                  <Pill active={mode === '2p'} onClick={() => setMode('2p')}>
                    2P 同屏对战
                  </Pill>
                </PillGroup>

                {mode === '1p' && (
                  <PillGroup label="AI 难度">
                    {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                      <Pill key={d} active={difficulty === d} onClick={() => setDifficulty(d)}>
                        {d === 'easy' ? '简单' : d === 'normal' ? '普通' : '热血'}
                      </Pill>
                    ))}
                  </PillGroup>
                )}

                <PillGroup label="时长">
                  {[60, 90, 120].map((sec) => (
                    <Pill key={sec} active={duration === sec} onClick={() => setDuration(sec)}>
                      {sec}秒
                    </Pill>
                  ))}
                </PillGroup>

                <PillGroup label="道具混战">
                  <Pill active={itemsEnabled} onClick={() => setItemsEnabled(true)}>
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-4 h-4" /> 开启
                    </span>
                  </Pill>
                  <Pill active={!itemsEnabled} onClick={() => setItemsEnabled(false)}>
                    关闭
                  </Pill>
                </PillGroup>

                {roster.length > 4 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜姓名 / 背号..."
                      className="bg-slate-900/90 border border-white/15 rounded-full pl-9 pr-4 py-1.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-orange-400"
                    />
                  </div>
                )}
              </div>

              {/* Roster Columns */}
              {loadError ? (
                <div className="flex-1 flex items-center justify-center text-rose-300 text-lg font-bold">
                  加载角色失败：{loadError}
                </div>
              ) : (
                <div className="flex-1 min-h-0 grid grid-cols-[1fr_68px_1fr] gap-3">
                  <RosterColumn
                    title="1P 玩家（左侧）"
                    titleClass="text-blue-400"
                    roster={filteredRoster}
                    selectedId={p1Id}
                    selectedChar={p1Char}
                    images={images}
                    onSelect={(id) => {
                      setP1Id(id);
                      sfx.countdownTick();
                    }}
                  />

                  <div className="flex flex-col items-center justify-center gap-3">
                    <div
                      className="text-5xl font-black text-yellow-300 drop-shadow-[0_4px_18px_rgba(250,204,21,0.45)]"
                      style={{ fontFamily: '"Impact", "Arial Black", sans-serif' }}
                    >
                      VS
                    </div>
                    <button
                      type="button"
                      onClick={handleRandomPick}
                      title="随机抽签对决"
                      className="flex flex-col items-center gap-1 bg-slate-800/90 hover:bg-slate-700 border border-white/15 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-200 cursor-pointer transition"
                    >
                      <Shuffle className="w-4 h-4 text-yellow-300" />
                      抽签
                    </button>
                  </div>

                  <RosterColumn
                    title={mode === '2p' ? '2P 玩家（右侧）' : '电脑对手 (AI)'}
                    titleClass="text-rose-400"
                    roster={filteredRoster}
                    selectedId={p2Id}
                    selectedChar={p2Char}
                    images={images}
                    onSelect={(id) => {
                      setP2Id(id);
                      sfx.countdownTick();
                    }}
                  />
                </div>
              )}

              {/* Start CTA */}
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={startMatch}
                  disabled={!p1Char || !p2Char}
                  className="bg-gradient-to-r from-orange-500 to-rose-500 hover:brightness-110 active:scale-98 disabled:opacity-50 text-white rounded-2xl px-14 py-3.5 text-2xl font-black tracking-wider shadow-[0_10px_28px_rgba(239,68,68,0.48)] cursor-pointer transition flex items-center gap-2.5"
                >
                  <Flame className="w-6 h-6" />
                  开始比赛！
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Pause Overlay */}
        {screen === 'paused' && (
          <section className="absolute inset-0 bg-[#090d1f]/75 backdrop-blur-md flex items-center justify-center z-20">
            <div className="bg-gradient-to-br from-slate-800 to-slate-950 border border-white/15 rounded-3xl px-12 py-9 text-center flex flex-col items-center gap-5 min-w-[440px] shadow-2xl">
              <h2 className="text-3xl font-black">比赛暂停</h2>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="bg-gradient-to-r from-orange-500 to-rose-500 text-white rounded-xl px-7 py-3 text-lg font-black cursor-pointer"
                >
                  继续比赛
                </button>
                <button
                  type="button"
                  onClick={startMatch}
                  className="bg-slate-700 hover:bg-slate-600 text-white border border-white/15 rounded-xl px-6 py-3 text-lg font-bold cursor-pointer"
                >
                  重新开局
                </button>
                <button
                  type="button"
                  onClick={handleBackToSelect}
                  className="bg-slate-700 hover:bg-slate-600 text-white border border-white/15 rounded-xl px-6 py-3 text-lg font-bold cursor-pointer"
                >
                  返回选人
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Result & MVP Overlay */}
        {screen === 'result' && matchResult && (
          <section className="absolute inset-0 bg-[#090d1f]/80 backdrop-blur-md flex items-center justify-center z-20">
            <div className="bg-gradient-to-br from-slate-800 to-slate-950 border border-white/20 rounded-3xl px-12 py-8 text-center flex flex-col items-center gap-4 min-w-[520px] shadow-2xl">
              <div className="w-52 h-52 rounded-full bg-radial from-yellow-400/35 to-slate-950/90 border-4 border-yellow-400 flex items-center justify-center overflow-hidden shadow-[0_0_32px_rgba(250,204,21,0.35)]">
                <HeadPortrait
                  image={images.get(matchResult.winner.char.id)}
                  exprIndex={EXPR.CELEBRATE}
                  size={360}
                  className="w-48 h-48"
                />
              </div>

              <h2 className="text-3xl font-black flex items-center gap-2">
                <Trophy className="w-8 h-8 text-yellow-400" />
                {matchResult.winner.slot === 0 ? '1P' : mode === '2p' ? '2P' : 'AI'}{' '}
                {matchResult.winner.char.name} 获胜！
                {matchResult.isOvertime && <span className="text-orange-400 text-xl">（绝杀加时）</span>}
              </h2>

              <div
                className="text-6xl font-black text-yellow-300 tracking-widest"
                style={{ fontFamily: '"Impact", "Arial Black", sans-serif' }}
              >
                {matchResult.p1.score} : {matchResult.p2.score}
              </div>

              <div className="grid grid-cols-2 gap-4 w-full">
                {[
                  { label: '1P', data: matchResult.p1, accent: 'text-blue-400' },
                  { label: mode === '2p' ? '2P' : 'AI', data: matchResult.p2, accent: 'text-rose-400' },
                ].map(({ label, data, accent }) => (
                  <div key={label} className="bg-slate-900/75 rounded-2xl p-4 text-base text-slate-200 leading-relaxed">
                    <h4 className={`text-lg font-black mb-1 ${accent}`}>
                      {label} #{data.char.number} {data.char.name}
                    </h4>
                    <p>
                      得分：<b className="text-yellow-300">{data.score}</b>
                    </p>
                    <p>
                      暴扣：{data.stats.dunks} · 三分：{data.stats.threes}
                    </p>
                    <p>
                      盖帽：{data.stats.blocks} · 抢断：{data.stats.steals}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex gap-4 mt-2">
                <button
                  type="button"
                  onClick={startMatch}
                  className="flex items-center gap-2 bg-gradient-to-r from-orange-500 to-rose-500 text-white rounded-xl px-9 py-3.5 text-xl font-black cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-5 h-5" /> 再来一局
                </button>
                <button
                  type="button"
                  onClick={handleBackToSelect}
                  className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white border border-white/20 rounded-xl px-7 py-3.5 text-xl font-bold cursor-pointer"
                >
                  <Users className="w-5 h-5" /> 更换角色
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Bottom Controls Hint Bar */}
      <footer className="text-center text-base text-slate-300 py-0.5 shrink-0 flex flex-wrap justify-center gap-3">
        {mode === '1p' ? (
          <span>
            <b className="text-blue-400">1P 操作：</b>
            <Kbd>A/D</Kbd> 或 <Kbd>←/→</Kbd> 移动（双击闪身）· <Kbd>W/↑</Kbd> 二段跳 ·{' '}
            <Kbd>J/空格</Kbd> 投篮/暴扣/抢断 · <Kbd>E/U</Kbd> <b className="text-yellow-300">用道具</b> ·{' '}
            <Kbd>K</Kbd> 必杀 · <Kbd>L/Shift</Kbd> 冲刺
          </span>
        ) : (
          <>
            <span>
              <b className="text-blue-400">1P：</b>
              <Kbd>WASD</Kbd> 移动/跳 · <Kbd>J</Kbd> 投/抢 · <Kbd>E</Kbd> 道具 · <Kbd>K</Kbd> 必杀 ·{' '}
              <Kbd>L</Kbd> 冲刺
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <b className="text-rose-400">2P：</b>
              <Kbd>方向键</Kbd> 移动/跳 · <Kbd>1/N</Kbd> 投/抢 · <Kbd>0/P</Kbd> 道具 · <Kbd>2/M</Kbd> 必杀 ·{' '}
              <Kbd>3/,</Kbd> 冲刺
            </span>
          </>
        )}
      </footer>
    </div>
  );
}

function PillGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-base font-extrabold text-slate-300 mr-1">{label}</span>
      {children}
    </div>
  );
}

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 text-base font-extrabold cursor-pointer transition ${
        active
          ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-md'
          : 'bg-slate-900/75 text-slate-200 border border-white/15 hover:bg-slate-800'
      }`}
    >
      {children}
    </button>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <code className="bg-slate-800 border border-white/20 rounded-md px-1.5 py-0.5 text-yellow-300 text-sm font-extrabold">
      {children}
    </code>
  );
}

function RosterColumn({
  title,
  titleClass,
  roster,
  selectedId,
  selectedChar,
  images,
  onSelect,
}: {
  title: string;
  titleClass: string;
  roster: CharacterConfig[];
  selectedId: string;
  selectedChar?: CharacterConfig;
  images: Map<string, any>;
  onSelect: (id: string) => void;
}) {
  const sp = selectedChar
    ? SPECIAL_LABELS[selectedChar.special] || { icon: '⚡', color: '#facc15' }
    : null;

  return (
    <div className="bg-slate-950/55 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 min-h-0">
      <h2 className={`text-xl font-black ${titleClass}`}>{title}</h2>

      <div className="flex-1 min-h-0 grid grid-cols-2 gap-3 overflow-y-auto content-start pr-1">
        {roster.map((char) => {
          const selected = char.id === selectedId;
          const csp = SPECIAL_LABELS[char.special] || { icon: '⚡', name: char.specialName };
          return (
            <button
              key={char.id}
              type="button"
              onClick={() => onSelect(char.id)}
              style={selected ? { borderColor: char.jerseyColor } : undefined}
              className={`flex items-center gap-3 rounded-2xl p-2.5 text-left cursor-pointer border-3 transition ${
                selected
                  ? 'bg-slate-700/95 shadow-[0_0_20px_rgba(250,204,21,0.25)]'
                  : 'bg-slate-800/75 border-transparent hover:bg-slate-700/80'
              }`}
            >
              <HeadPortrait
                image={images.get(char.id)}
                exprIndex={selected ? EXPR.HAPPY : EXPR.NEUTRAL}
                size={180}
                className="w-20 h-20 rounded-xl bg-slate-950/60 shrink-0"
              />
              <div className="min-w-0 flex flex-col gap-1">
                <div className="text-xl font-black truncate">
                  <span className="text-yellow-400">#{char.number}</span> {char.name}
                </div>
                <div className="text-sm font-semibold text-slate-200 truncate">
                  {csp.icon} {char.specialName}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {selectedChar && sp && (
        <div className="bg-slate-950/75 rounded-2xl p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-lg font-black">
            <span>
              #{selectedChar.number} {selectedChar.name}
            </span>
            <span
              className="text-sm font-extrabold px-3 py-0.5 rounded-full text-white"
              style={{ backgroundColor: sp.color }}
            >
              {sp.icon} {selectedChar.specialName}
            </span>
          </div>
          <p className="text-sm text-slate-300 leading-snug">{selectedChar.specialDesc}</p>
          <div className="grid grid-cols-2 gap-x-5 gap-y-1.5">
            <StatBar label="速度" val={selectedChar.stats.speed} />
            <StatBar label="弹跳" val={selectedChar.stats.jump} />
            <StatBar label="投篮" val={selectedChar.stats.shoot} />
            <StatBar label="防守" val={selectedChar.stats.defense} />
          </div>
        </div>
      )}
    </div>
  );
}

function StatBar({ label, val }: { label: string; val: number }) {
  return (
    <div className="flex items-center gap-2 text-sm font-bold text-slate-200">
      <span className="w-8">{label}</span>
      <div className="flex-1 h-2.5 bg-white/15 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full"
          style={{ width: `${val * 10}%` }}
        />
      </div>
    </div>
  );
}
