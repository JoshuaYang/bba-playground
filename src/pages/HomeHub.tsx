import { useEffect, useState } from 'react';
import { Gamepad2, Lock, Maximize2, Minimize2, Play, Sparkles, Users, X } from 'lucide-react';
import { GAME_REGISTRY, type GameMeta } from '../games/registry.ts';
import { loadSharedRoster } from '../shared/roster.ts';
import { HeadPortrait } from '../shared/components/HeadPortrait.tsx';
import type { CharacterConfig } from '../types.ts';

interface HomeHubProps {
  onSelectGame: (gameId: string) => void;
}

const EXPR_NAMES = ['微笑', '大笑', '呐喊', '眨眼', '耍酷', '惊讶', '紧张', '愤怒', '沮丧', '庆祝'];

export function HomeHub({ onSelectGame }: HomeHubProps) {
  const [roster, setRoster] = useState<CharacterConfig[]>([]);
  const [heads, setHeads] = useState<Map<string, HTMLImageElement>>(new Map());
  const [showRosterModal, setShowRosterModal] = useState(false);
  const [previewExpr, setPreviewExpr] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    loadSharedRoster()
      .then(({ roster: r, heads: h }) => {
        setRoster(r);
        setHeads(h);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCardClick = (game: GameMeta) => {
    if (game.status === 'ready') {
      onSelectGame(game.id);
    } else {
      setToast(`「${game.title}」正在筹备中，敬请期待！`);
      setTimeout(() => setToast(null), 2000);
    }
  };

  return (
    <div className="w-screen h-screen p-4 px-6 flex flex-col gap-4 overflow-hidden">
      {/* Top Header */}
      <header className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-lg shadow-orange-500/30">
            <Gamepad2 className="w-7 h-7 text-white" />
          </div>
          <div>
            <div className="flex items-baseline gap-3">
              <h1
                className="text-4xl font-black tracking-wider bg-gradient-to-r from-yellow-300 via-orange-400 to-rose-500 bg-clip-text text-transparent"
                style={{ fontFamily: '"Impact", "Arial Black", sans-serif' }}
              >
                CRAZY ARCADE
              </h1>
              <span className="text-lg font-extrabold text-slate-200">校园热血街机厅</span>
            </div>
            <p className="text-sm text-slate-400 font-semibold">
              一套班级角色，畅玩全部校园同屏小游戏
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowRosterModal(true)}
            className="flex items-center gap-2 bg-slate-800/90 hover:bg-slate-700 border border-white/20 rounded-xl px-5 py-2.5 text-base font-extrabold text-slate-100 cursor-pointer transition"
          >
            <Users className="w-5 h-5 text-yellow-300" />
            班级角色库（{roster.length}人）
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-2 bg-slate-800/90 hover:bg-slate-700 border border-white/20 rounded-xl px-4 py-2.5 text-base font-bold text-slate-100 cursor-pointer transition"
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            {isFullscreen ? '退出全屏' : '全屏'}
          </button>
        </div>
      </header>

      {/* Main Game Grid */}
      <main className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 auto-rows-[minmax(230px,1fr)] gap-5 py-1 overflow-y-auto pr-1">
        {GAME_REGISTRY.map((game) => {
          const isReady = game.status === 'ready';
          return (
            <button
              key={game.id}
              type="button"
              onClick={() => handleCardClick(game)}
              className={`group relative rounded-3xl p-6 text-left overflow-hidden flex flex-col justify-between border-2 transition-all duration-200 cursor-pointer ${
                isReady
                  ? 'border-orange-400/70 hover:border-yellow-300 hover:-translate-y-1 shadow-[0_18px_50px_rgba(249,115,22,0.28)]'
                  : 'border-white/10 opacity-75 hover:opacity-90'
              }`}
            >
              {/* Gradient Background */}
              <div
                className={`absolute inset-0 bg-gradient-to-br ${game.gradient} ${
                  isReady ? 'opacity-90 group-hover:opacity-100' : 'opacity-45 grayscale-[35%]'
                } transition-opacity`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />

              {/* Decorative giant emoji */}
              <div className="absolute -right-4 -top-4 text-[140px] leading-none opacity-20 group-hover:scale-110 group-hover:rotate-6 transition-transform duration-300 pointer-events-none">
                {game.emoji}
              </div>

              {/* Top Row: Status + Players */}
              <div className="relative z-10 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 bg-slate-950/65 backdrop-blur-sm border border-white/15 rounded-full px-3.5 py-1 text-sm font-extrabold text-slate-100">
                  {game.players}
                </span>

                {isReady ? (
                  <span className="inline-flex items-center gap-1.5 bg-yellow-400 text-slate-950 rounded-full px-3.5 py-1 text-sm font-black shadow-md">
                    <Sparkles className="w-4 h-4" /> 已上线
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-slate-900/80 text-slate-300 border border-white/15 rounded-full px-3.5 py-1 text-sm font-bold">
                    <Lock className="w-3.5 h-3.5" /> 开发中
                  </span>
                )}
              </div>

              {/* Bottom Info */}
              <div className="relative z-10 flex items-end justify-between gap-4">
                <div className="flex flex-col gap-2 max-w-[74%]">
                  <div className="flex items-center gap-2.5">
                    <span className="text-4xl">{game.emoji}</span>
                    <div>
                      <div className="text-xs font-black tracking-widest text-yellow-300/90">
                        {game.subtitle}
                      </div>
                      <h2 className="text-3xl font-black text-white leading-tight">{game.title}</h2>
                    </div>
                  </div>

                  <p className="text-base text-slate-200/95 leading-snug line-clamp-2">
                    {game.description}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {game.tags.map((tag) => (
                      <span
                        key={tag}
                        className="bg-white/15 backdrop-blur-sm text-white text-xs font-extrabold px-3 py-1 rounded-full"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Right Action / Mini Roster Avatars */}
                <div className="flex flex-col items-end gap-3 shrink-0">
                  {isReady && roster.length > 0 && (
                    <div className="flex -space-x-3">
                      {roster.slice(0, 4).map((c) => (
                        <div
                          key={c.id}
                          className="w-12 h-12 rounded-full bg-slate-900/90 border-2 border-yellow-300 overflow-hidden shadow-md"
                        >
                          <HeadPortrait
                            image={heads.get(c.id)}
                            exprIndex={1}
                            size={96}
                            className="w-full h-full"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {isReady ? (
                    <div className="flex items-center gap-2 bg-white text-slate-950 group-hover:bg-yellow-300 rounded-2xl px-6 py-3 text-lg font-black shadow-xl transition">
                      <Play className="w-5 h-5 fill-current" />
                      进入游戏
                    </div>
                  ) : (
                    <div className="bg-slate-900/70 text-slate-400 border border-white/15 rounded-2xl px-5 py-2.5 text-base font-bold">
                      敬请期待
                    </div>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </main>

      {/* Footer */}
      <footer className="text-center text-sm text-slate-400 font-semibold shrink-0">
        点击任意已上线游戏卡片立即开玩 · 新增学生只需放图到 <code className="text-yellow-300">images/head/</code> 并运行预处理脚本，全平台游戏自动共享
      </footer>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-yellow-400/50 text-yellow-200 px-6 py-3 rounded-2xl text-base font-extrabold shadow-2xl z-40">
          {toast}
        </div>
      )}

      {/* Shared Class Roster Preview Modal */}
      {showRosterModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-6 z-50">
          <div className="w-full max-w-4xl bg-gradient-to-br from-slate-800 to-slate-950 border border-white/20 rounded-3xl p-6 flex flex-col gap-5 shadow-2xl max-h-[88vh]">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-black text-white">班级共享角色库（{roster.length}人）</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  点击下方表情按钮可实时预览全班同学的 10 种表情，所有游戏直接共用
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRosterModal(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {EXPR_NAMES.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setPreviewExpr(idx)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-extrabold cursor-pointer transition ${
                    previewExpr === idx
                      ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white'
                      : 'bg-slate-900 text-slate-300 border border-white/15 hover:bg-slate-800'
                  }`}
                >
                  {idx}. {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 overflow-y-auto pr-1">
              {roster.map((c) => (
                <div
                  key={c.id}
                  className="bg-slate-900/80 border border-white/15 rounded-2xl p-4 flex flex-col items-center gap-2"
                >
                  <HeadPortrait
                    image={heads.get(c.id)}
                    exprIndex={previewExpr}
                    size={200}
                    className="w-28 h-28"
                  />
                  <div className="text-lg font-black text-white">
                    <span className="text-yellow-400">#{c.number}</span> {c.name}
                  </div>
                  <div className="text-xs font-bold text-slate-400">{c.nickname}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
