import { Users } from 'lucide-react';
import { formatHoldDuration } from '../game/rules.ts';
import type { CountryState } from '../game/types.ts';

interface LandingOverlayProps {
  leader: CountryState;
  leaderHoldSeconds: number;
  totalFlights: number;
  onlinePlayers: number;
  totalPlayers: number;
  onEnterGame: () => void;
}

export function LandingOverlay({
  leader,
  leaderHoldSeconds,
  totalFlights,
  onlinePlayers,
  totalPlayers,
  onEnterGame,
}: LandingOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-10">
      {/* Subtle perimeter vignette so foreground typography stays crisp over animated map */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#040917]/80 via-[#040917]/25 to-[#040917]/85"
      />

      {/* Top row: cartoon ornament emblem + live global counters in top-right corner */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <svg
            width="42"
            height="42"
            viewBox="0 0 42 42"
            fill="none"
            aria-hidden="true"
            className="shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
          >
            <rect x="17" y="2" width="8" height="5" rx="2" fill="#FDE047" stroke="#A16207" strokeWidth="1.5" />
            <circle cx="21" cy="23" r="15" fill="#E11D48" stroke="#FDE047" strokeWidth="2.5" />
            <ellipse cx="16" cy="17" rx="4.5" ry="2.8" transform="rotate(-28 16 17)" fill="#FFFFFF" fillOpacity="0.45" />
            <path
              d="M21 13.5L23.2 19.6L29.5 21.5L23.2 23.4L21 29.5L18.8 23.4L12.5 21.5L18.8 19.6L21 13.5Z"
              fill="#FEF08A"
            />
          </svg>
          <span className="font-display text-2xl font-bold tracking-wider text-amber-100 drop-shadow-[0_3px_0_rgba(4,9,23,0.9)]">
            xClaus
          </span>
        </div>

        <div
          data-testid="landing-users-counter"
          className="flex items-center gap-2.5 rounded-2xl border-2 border-amber-300/30 bg-[#0b1834]/95 px-3.5 py-1.5 text-xs font-semibold text-amber-100 font-mono-tabular shadow-[0_3px_0_#040917]"
        >
          <Users className="h-3.5 w-3.5 text-[#5eead4]" aria-hidden="true" />
          <span>{totalPlayers.toLocaleString('en-US')} users</span>
          <span aria-hidden="true" className="text-amber-300/40">·</span>
          <span>{onlinePlayers.toLocaleString('en-US')} online</span>
          <span aria-hidden="true" className="text-amber-300/40 hidden sm:inline">·</span>
          <span className="hidden sm:inline">{totalFlights.toLocaleString('en-US')} flights</span>
        </div>
      </div>

      {/* Center focal lockup */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center text-center">
        <h1 className="font-display text-balance text-4xl font-bold tracking-tight text-white drop-shadow-[0_5px_0_#040917] sm:text-6xl">
          Call Santa Across 199 Nations
        </h1>

        <p className="mt-4 max-w-xl text-base leading-relaxed text-amber-50/95 drop-shadow-[0_2px_8px_rgba(4,9,23,0.95)] sm:text-lg">
          Tap together in real time to rally your country, overtake the current leader by 10%, and guide Santa&apos;s sleigh across the midnight map.
        </p>

        {/* Current leader live storybook plaque */}
        <div
          data-testid="landing-leader-card"
          className="card-cartoon mt-7 rounded-3xl bg-[#0c1a38]/95 px-7 py-4.5"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Currently Holding Santa
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3">
            <span className="text-3xl drop-shadow-sm" aria-hidden="true">
              {leader.flag}
            </span>
            <span className="font-display text-2xl font-bold text-white sm:text-3xl">
              {leader.name}
            </span>
            <span aria-hidden="true" className="text-amber-300/40">·</span>
            <span className="font-mono-tabular text-xl font-bold text-[#fde047] sm:text-2xl">
              {formatHoldDuration(leaderHoldSeconds)}
            </span>
          </div>
          <div className="mt-1 text-xs font-medium text-slate-200 font-mono-tabular">
            {leader.votes.toLocaleString('en-US')} votes · {leader.code}
          </div>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={onEnterGame}
          className="btn-3d-red pointer-events-auto mt-7 inline-flex min-h-[54px] items-center justify-center rounded-2xl px-9 py-3.5 font-display text-lg font-bold tracking-wide text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5c451]"
        >
          Enter Game
        </button>
      </div>

      {/* Bottom bar: control hint + creator X account */}
      <div className="relative z-10 flex flex-col items-center justify-between gap-2 text-xs font-medium tracking-wide text-amber-100/85 sm:flex-row">
        <span className="text-center drop-shadow-[0_2px_4px_rgba(4,9,23,0.9)] sm:text-left">
          Press Enter or Space to start · No sign-up, email, or password required
        </span>
        <a
          href="https://x.com/BakhRustamov"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="X account @BakhRustamov"
          className="btn-3d-slate pointer-events-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-amber-100 hover:text-[#fde047]"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          <span>@BakhRustamov</span>
        </a>
      </div>
    </div>
  );
}
