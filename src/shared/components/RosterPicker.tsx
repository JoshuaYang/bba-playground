import { Check } from 'lucide-react';
import type { CharacterConfig } from '../../types.ts';
import { HeadPortrait } from './HeadPortrait.tsx';

export type PickerAccent =
  | 'sky'
  | 'rose'
  | 'amber'
  | 'emerald'
  | 'cyan'
  | 'purple'
  | 'orange';

const ACCENT_STYLES: Record<
  PickerAccent,
  { activeCard: string; checkBg: string; numberText: string }
> = {
  sky: {
    activeCard:
      'bg-sky-500/20 border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.32)]',
    checkBg: 'bg-sky-400 text-slate-950',
    numberText: 'text-sky-300',
  },
  rose: {
    activeCard:
      'bg-rose-500/20 border-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.32)]',
    checkBg: 'bg-rose-400 text-slate-950',
    numberText: 'text-rose-300',
  },
  amber: {
    activeCard:
      'bg-amber-500/20 border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.32)]',
    checkBg: 'bg-amber-400 text-slate-950',
    numberText: 'text-amber-300',
  },
  emerald: {
    activeCard:
      'bg-emerald-500/20 border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.32)]',
    checkBg: 'bg-emerald-400 text-slate-950',
    numberText: 'text-emerald-300',
  },
  cyan: {
    activeCard:
      'bg-cyan-500/20 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.32)]',
    checkBg: 'bg-cyan-400 text-slate-950',
    numberText: 'text-cyan-300',
  },
  purple: {
    activeCard:
      'bg-purple-500/20 border-purple-400 shadow-[0_0_24px_rgba(192,132,252,0.32)]',
    checkBg: 'bg-purple-400 text-slate-950',
    numberText: 'text-purple-300',
  },
  orange: {
    activeCard:
      'bg-orange-500/20 border-orange-400 shadow-[0_0_24px_rgba(251,146,60,0.32)]',
    checkBg: 'bg-orange-400 text-slate-950',
    numberText: 'text-orange-300',
  },
};

interface RosterPickerProps {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  selectedId: string;
  onSelect: (id: string) => void;
  accent?: PickerAccent;
  selectedExpr?: number;
  idleExpr?: number;
  compact?: boolean;
  showNickname?: boolean;
}

export function RosterPicker({
  roster,
  heads,
  selectedId,
  onSelect,
  accent = 'sky',
  selectedExpr = 9,
  idleExpr = 0,
  compact = false,
  showNickname = true,
}: RosterPickerProps) {
  const style = ACCENT_STYLES[accent];

  return (
    <div
      className={
        compact
          ? 'grid grid-cols-3 sm:grid-cols-5 gap-3'
          : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4'
      }
    >
      {roster.map((c) => {
        const sel = selectedId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c.id)}
            className={`group relative rounded-2xl border-2 flex flex-col items-center cursor-pointer transition-all duration-150 ${
              compact ? 'p-2.5 gap-1.5' : 'p-4 gap-2'
            } ${
              sel
                ? `${style.activeCard} -translate-y-0.5`
                : 'bg-slate-900/75 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
            }`}
          >
            {/* Jersey number tag */}
            <span
              className={`absolute top-2 left-2.5 text-[11px] font-black ${
                sel ? style.numberText : 'text-slate-500'
              }`}
            >
              #{c.number}
            </span>

            {/* Selected check badge */}
            {sel && (
              <span
                className={`absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center ${style.checkBg}`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            )}

            <HeadPortrait
              image={heads.get(c.id)}
              exprIndex={sel ? selectedExpr : idleExpr}
              size={240}
              className={
                compact
                  ? 'w-16 h-16 sm:w-20 sm:h-20 transition-transform group-hover:scale-105'
                  : 'w-24 h-24 sm:w-28 sm:h-28 transition-transform group-hover:scale-105'
              }
            />

            <div className="text-center leading-tight">
              <div
                className={`font-black text-white truncate max-w-full ${
                  compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                }`}
              >
                {c.name}
              </div>
              {showNickname && (
                <div className="text-xs font-semibold text-slate-400 mt-0.5 truncate max-w-full">
                  {c.nickname}
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
