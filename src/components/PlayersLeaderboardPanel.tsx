import { Flame, Trophy } from 'lucide-react';
import type { TopPlayerEntry } from '../game/types.ts';

interface PlayersLeaderboardPanelProps {
  topPlayers: TopPlayerEntry[];
  currentPlayerId: string;
  onSelectCountry: (code: string) => void;
}

export function PlayersLeaderboardPanel({
  topPlayers,
  currentPlayerId,
  onSelectCountry,
}: PlayersLeaderboardPanelProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-300/15 px-3.5 py-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#fde047]" aria-hidden="true" />
          <span className="font-display text-base font-bold text-white">
            Top Players (MVP)
          </span>
        </div>
        <span className="font-mono-tabular text-xs font-semibold text-slate-300">
          Top {topPlayers.length}
        </span>
      </div>

      <div className="santa-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-2">
        {topPlayers.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-300">
            Tap Call Santa to claim the #1 MVP spot!
          </div>
        ) : (
          <ul className="space-y-1.5" aria-label="Top players leaderboard">
            {topPlayers.map((entry, idx) => {
              const isSelf = entry.id === currentPlayerId;
              const isTop3 = idx < 3;
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => onSelectCountry(entry.countryCode)}
                    className={`flex min-h-[50px] w-full items-center justify-between gap-2.5 rounded-2xl border-2 border-b-[4px] px-3 py-2 text-left transition-transform active:translate-y-[1px] ${
                      isSelf
                        ? 'border-[#2dd4bf] border-b-[#0f766e] bg-[#144342] text-white'
                        : idx === 0
                        ? 'border-[#facc15]/85 border-b-[#a16207] bg-[#1e315c] text-white'
                        : 'border-slate-700/70 border-b-[#040917] bg-[#112246] text-slate-100 hover:border-amber-300/50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`w-6 shrink-0 font-mono-tabular text-xs font-bold ${
                          isTop3 ? 'text-[#fde047]' : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-xl leading-none">
                        {entry.countryFlag}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white">
                            {entry.name}
                          </span>
                          {isSelf && (
                            <span className="shrink-0 rounded-md bg-teal-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#5eead4]">
                              You
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-slate-300">
                          {entry.countryName} ({entry.countryCode})
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono-tabular">
                      <div className="text-xs font-bold text-[#fde047]">
                        {entry.totalTaps.toLocaleString('en-US')} taps
                      </div>
                      <div className="inline-flex items-center justify-end gap-0.5 text-[11px] text-slate-300">
                        <Flame className="h-3 w-3 text-amber-400" aria-hidden="true" />
                        <span>Best x{entry.bestCombo}</span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
