import { COUNTRIES, type CountrySeed } from '../data/countries.ts';
import type { ComboState, CountryState, FlightEvent } from './types.ts';

export const COMBO_WINDOW_MS = 1600;
export const TURBO_DURATION_MS = 6000;
export const TURBO_GAUGE_STEP = 5; // 20 taps to trigger 6s Turbo (x5)
export const CHAT_MAX_MESSAGES = 100;

export function computeTakeoverTarget(leaderVotes: number): number {
  const safeLeader = Math.max(0, Math.floor(leaderVotes));
  return Math.max(safeLeader + 1, Math.ceil(Number((safeLeader * 1.1).toFixed(6))));
}

export function isTakeoverTriggered(
  challengerVotes: number,
  leaderVotes: number,
  challengerCode: string,
  leaderCode: string
): boolean {
  if (!challengerCode || challengerCode === leaderCode) return false;
  return challengerVotes >= computeTakeoverTarget(leaderVotes);
}

export function computeTotalHoldSeconds(
  bankedSeconds: number,
  isLeader: boolean,
  leaderSinceMs: number,
  nowMs: number
): number {
  const base = Math.max(0, Math.floor(bankedSeconds));
  if (!isLeader) return base;
  const elapsed = Math.max(0, Math.floor((nowMs - leaderSinceMs) / 1000));
  return base + elapsed;
}

export function sortCountriesLeaderboard(
  countries: ReadonlyArray<CountryState>,
  leaderCode: string,
  leaderSinceMs: number,
  nowMs: number
): CountryState[] {
  return [...countries].sort((a, b) => {
    const aHold = computeTotalHoldSeconds(a.holdSeconds, a.code === leaderCode, leaderSinceMs, nowMs);
    const bHold = computeTotalHoldSeconds(b.holdSeconds, b.code === leaderCode, leaderSinceMs, nowMs);
    if (bHold !== aHold) return bHold - aHold;
    if (b.votes !== a.votes) return b.votes - a.votes;
    return a.name.localeCompare(b.name);
  });
}

export function createInitialComboState(): ComboState {
  return {
    streak: 0,
    multiplier: 1,
    gauge: 0,
    lastTapMs: 0,
    turboUntilMs: 0,
  };
}

export function getComboMultiplier(state: ComboState, nowMs: number): 1 | 2 | 3 | 5 {
  if (state.turboUntilMs > nowMs) {
    return 5;
  }
  if (state.lastTapMs === 0 || nowMs - state.lastTapMs > COMBO_WINDOW_MS) {
    return 1;
  }
  if (state.streak >= 14) return 3;
  if (state.streak >= 6) return 2;
  return 1;
}

export function advanceComboState(
  prev: ComboState,
  nowMs: number
): { next: ComboState; pointsAwarded: number; activatedTurbo: boolean } {
  const inCombo = prev.lastTapMs > 0 && nowMs - prev.lastTapMs <= COMBO_WINDOW_MS;
  const nextStreak = inCombo ? prev.streak + 1 : 1;
  const inTurbo = prev.turboUntilMs > nowMs;

  let nextGauge = inTurbo ? 0 : (inCombo ? prev.gauge : Math.max(0, prev.gauge - 15)) + TURBO_GAUGE_STEP;
  let turboUntilMs = prev.turboUntilMs;
  let activatedTurbo = false;

  if (!inTurbo && nextGauge >= 100) {
    turboUntilMs = nowMs + TURBO_DURATION_MS;
    nextGauge = 0;
    activatedTurbo = true;
  }

  let multiplier: 1 | 2 | 3 | 5 = 1;
  if (turboUntilMs > nowMs) {
    multiplier = 5;
  } else if (nextStreak >= 14) {
    multiplier = 3;
  } else if (nextStreak >= 6) {
    multiplier = 2;
  }

  const next: ComboState = {
    streak: nextStreak,
    multiplier,
    gauge: Math.min(100, nextGauge),
    lastTapMs: nowMs,
    turboUntilMs,
  };

  return {
    next,
    pointsAwarded: multiplier,
    activatedTurbo,
  };
}

export function formatHoldDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function validatePlayerName(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 1) {
    return { ok: false, error: 'Please enter a player name.' };
  }
  if (trimmed.length > 24) {
    return { ok: false, error: 'Name must be 24 characters or fewer.' };
  }
  return { ok: true, value: trimmed };
}

export function validateChatMessage(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 1) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (trimmed.length > 280) {
    return { ok: false, error: 'Message must be 280 characters or fewer.' };
  }
  return { ok: true, value: trimmed };
}

export function filterCountries(
  countries: ReadonlyArray<CountryState>,
  query: string
): CountryState[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...countries];
  return countries.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.region.toLowerCase().includes(q)
  );
}

export const MAP_LON_MIN = -180;
export const MAP_LON_MAX = 180;
export const MAP_LAT_MIN = -58;
export const MAP_LAT_MAX = 82;
const MAP_NATURAL_ASPECT = 2.15;

export function getMapDrawRect(
  width: number,
  height: number,
  padX = 24,
  padY = 24
): { left: number; top: number; drawW: number; drawH: number } {
  const availW = Math.max(1, width - padX * 2);
  const availH = Math.max(1, height - padY * 2);

  let drawW = availW;
  let drawH = availW / MAP_NATURAL_ASPECT;
  if (drawH > availH) {
    drawH = availH;
    drawW = availH * MAP_NATURAL_ASPECT;
  }

  // On very wide screens, allow gentle horizontal expansion up to 2.55:1
  if (availW / availH > MAP_NATURAL_ASPECT) {
    drawW = Math.min(availW, availH * 2.5);
    drawH = availH;
  }

  const left = (width - drawW) * 0.5;
  const top = (height - drawH) * 0.5;
  return { left, top, drawW, drawH };
}

export function projectLonLat(
  lon: number,
  lat: number,
  width: number,
  height: number,
  padX = 24,
  padY = 24
): { x: number; y: number } {
  const { left, top, drawW, drawH } = getMapDrawRect(width, height, padX, padY);
  const clampedLat = Math.max(MAP_LAT_MIN, Math.min(MAP_LAT_MAX, lat));
  const x = left + ((lon - MAP_LON_MIN) / (MAP_LON_MAX - MAP_LON_MIN)) * drawW;
  const y = top + ((MAP_LAT_MAX - clampedLat) / (MAP_LAT_MAX - MAP_LAT_MIN)) * drawH;
  return { x, y };
}

export function findNearestCountryAtPoint(
  px: number,
  py: number,
  countries: ReadonlyArray<CountrySeed>,
  width: number,
  height: number,
  maxRadiusPx = 16,
  padX = 24,
  padY = 24
): CountrySeed | null {
  let best: CountrySeed | null = null;
  let bestDistSq = maxRadiusPx * maxRadiusPx;
  for (const country of countries) {
    const pos = projectLonLat(country.lon, country.lat, width, height, padX, padY);
    const dx = pos.x - px;
    const dy = pos.y - py;
    const dSq = dx * dx + dy * dy;
    if (dSq <= bestDistSq) {
      bestDistSq = dSq;
      best = country;
    }
  }
  return best;
}

export function buildChatReport(params: {
  leader: CountryState;
  leaderHoldSeconds: number;
  totalFlights: number;
  top5: ReadonlyArray<{ country: CountryState; totalHoldSeconds: number }>;
  playerName: string;
  playerCountry: CountryState;
  playerTotalTaps: number;
  playerBestCombo: number;
  recentFlights: ReadonlyArray<FlightEvent>;
}): string {
  const {
    leader,
    leaderHoldSeconds,
    totalFlights,
    top5,
    playerName,
    playerCountry,
    playerTotalTaps,
    playerBestCombo,
    recentFlights,
  } = params;

  const lines: string[] = [
    `xClaus Live Report`,
    `Current Leader: ${leader.flag} ${leader.name} (${formatHoldDuration(leaderHoldSeconds)} held · ${leader.votes.toLocaleString('en-US')} votes)`,
    `Total Santa Flights: ${totalFlights.toLocaleString('en-US')}`,
    ``,
    `Top 5 Countries by Hold Time:`,
    ...top5.map(
      (entry, idx) =>
        `${idx + 1}. ${entry.country.flag} ${entry.country.name} — ${formatHoldDuration(entry.totalHoldSeconds)} (${entry.country.votes.toLocaleString('en-US')} votes)`
    ),
  ];

  if (recentFlights.length > 0) {
    const last = recentFlights[0];
    lines.push(
      ``,
      `Latest Flight: ${last.fromFlag} ${last.fromName} -> ${last.toFlag} ${last.toName} (called by ${last.triggeredByName})`
    );
  }

  lines.push(
    ``,
    `Player: ${playerName} (${playerCountry.flag} ${playerCountry.name}) · ${playerTotalTaps.toLocaleString('en-US')} taps · Best combo x${playerBestCombo}`
  );

  return lines.join('\n');
}

export function getCountryCount(): number {
  return COUNTRIES.length;
}

export function buildXShareIntentUrl(params: {
  leader: CountryState;
  leaderHoldSeconds: number;
  playerCountry: CountryState;
  playerTotalTaps: number;
  appUrl?: string;
}): string {
  const { leader, leaderHoldSeconds, playerCountry, playerTotalTaps, appUrl } = params;
  const text =
    playerTotalTaps > 0
      ? `I tapped ${playerTotalTaps.toLocaleString('en-US')} times for ${playerCountry.flag} ${playerCountry.name} on xClaus! ${leader.flag} ${leader.name} currently holds Santa (${formatHoldDuration(leaderHoldSeconds)}). Call Santa to your country! @BakhRustamov`
      : `Join me on xClaus! ${leader.flag} ${leader.name} currently holds Santa (${formatHoldDuration(leaderHoldSeconds)}). Tap to call Santa to your country! @BakhRustamov`;

  const search = new URLSearchParams({ text });
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    search.set('url', appUrl);
  }
  return `https://x.com/intent/tweet?${search.toString()}`;
}
