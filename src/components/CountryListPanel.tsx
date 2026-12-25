import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeTotalHoldSeconds,
  filterCountries,
  formatHoldDuration,
  sortCountriesLeaderboard,
} from '../game/rules.ts';
import type { CountryState, FlightEvent } from '../game/types.ts';

interface CountryListPanelProps {
  countries: CountryState[];
  leaderCode: string;
  leaderSinceMs: number;
  selectedCode: string;
  nowMs: number;
  recentFlights: FlightEvent[];
  onSelectCountry: (code: string) => void;
}

export function CountryListPanel({
  countries,
  leaderCode,
  leaderSinceMs,
  selectedCode,
  nowMs,
  recentFlights,
  onSelectCountry,
}: CountryListPanelProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'hold' | 'votes'>('hold');

  const sortedAndFiltered = useMemo(() => {
    const filtered = filterCountries(countries, query);
    if (sortBy === 'votes') {
      return [...filtered].sort((a, b) => {
        if (b.votes !== a.votes) return b.votes - a.votes;
        const aHold = computeTotalHoldSeconds(
          a.holdSeconds,
          a.code === leaderCode,
          leaderSinceMs,
          nowMs
        );
        const bHold = computeTotalHoldSeconds(
          b.holdSeconds,
          b.code === leaderCode,
          leaderSinceMs,
          nowMs
        );
        if (bHold !== aHold) return bHold - aHold;
        return a.name.localeCompare(b.name);
      });
    }
    return sortCountriesLeaderboard(filtered, leaderCode, leaderSinceMs, nowMs);
  }, [countries, query, sortBy, leaderCode, leaderSinceMs, nowMs]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Search & Sort Controls */}
      <div className="shrink-0 space-y-2.5 border-b border-amber-300/15 p-3.5">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            aria-label="Search 199 countries"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search country or ISO code..."
            className="w-full rounded-2xl border-2 border-slate-600/80 bg-[#071128] py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-slate-400 focus:border-[#fde047] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear country search"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setSortBy('hold')}
              className={`min-h-[38px] rounded-xl px-2.5 text-xs font-bold whitespace-nowrap ${
                sortBy === 'hold'
                  ? 'btn-3d-active-gold text-[#fde047]'
                  : 'btn-3d-slate text-slate-300 hover:text-white'
              }`}
            >
              Hold Time
            </button>
            <button
              type="button"
              onClick={() => setSortBy('votes')}
              className={`min-h-[38px] rounded-xl px-2.5 text-xs font-bold whitespace-nowrap ${
                sortBy === 'votes'
                  ? 'btn-3d-active-gold text-[#fde047]'
                  : 'btn-3d-slate text-slate-300 hover:text-white'
              }`}
            >
              Total Votes
            </button>
          </div>
          <span className="shrink-0 font-mono-tabular text-xs font-semibold text-slate-300">
            {sortedAndFiltered.length} / {countries.length}
          </span>
        </div>
      </div>

      {/* Country Rows */}
      <div className="santa-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-2">
        {sortedAndFiltered.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No countries match &ldquo;{query}&rdquo;
          </div>
        ) : (
          <ul className="space-y-1.5" aria-label="Countries leaderboard">
            {sortedAndFiltered.map((country, idx) => {
              const isLeader = country.code === leaderCode;
              const isSelected = country.code === selectedCode;
              const totalHold = computeTotalHoldSeconds(
                country.holdSeconds,
                isLeader,
                leaderSinceMs,
                nowMs
              );

              return (
                <li key={country.code}>
                  <button
                    type="button"
                    onClick={() => onSelectCountry(country.code)}
                    className={`flex min-h-[50px] w-full items-center justify-between gap-2.5 rounded-2xl border-2 border-b-[4px] px-3 py-2 text-left transition-transform active:translate-y-[1px] ${
                      isSelected
                        ? 'border-[#2dd4bf] border-b-[#0f766e] bg-[#144342] text-white'
                        : isLeader
                        ? 'border-[#facc15]/80 border-b-[#a16207] bg-[#1e315c] text-white'
                        : 'border-slate-700/70 border-b-[#040917] bg-[#112246] text-slate-100 hover:border-amber-300/50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`w-6 shrink-0 font-mono-tabular text-xs font-bold ${
                          isLeader ? 'text-[#fde047]' : 'text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-xl leading-none">
                        {country.flag}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white">
                            {country.name}
                          </span>
                          {isLeader && (
                            <span className="shrink-0 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#fde047]">
                              Leader
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300 font-mono-tabular">
                          {country.code} · {country.region}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono-tabular">
                      <div
                        className={`text-xs font-bold ${
                          isLeader ? 'text-[#fde047]' : 'text-slate-100'
                        }`}
                      >
                        {formatHoldDuration(totalHold)}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {country.votes.toLocaleString('en-US')} votes
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Recent Flight Log */}
      {recentFlights.length > 0 && (
        <div className="shrink-0 border-t border-amber-300/15 bg-[#081227] px-3.5 py-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200/85">
            Recent Santa Flights
          </div>
          <ul className="mt-1.5 max-h-24 space-y-1 overflow-y-auto santa-scroll">
            {recentFlights.slice(0, 4).map((flight) => (
              <li
                key={flight.id}
                className="flex items-center justify-between gap-2 text-xs text-slate-200"
              >
                <span className="truncate">
                  {flight.fromFlag} {flight.fromCode} → {flight.toFlag} {flight.toName}
                </span>
                <span className="shrink-0 text-[11px] text-amber-200/75">
                  by {flight.triggeredByName}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
