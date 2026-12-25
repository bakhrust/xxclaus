import type { WorldRegion } from '../data/countries.ts';

export interface CountryState {
  code: string;
  name: string;
  flag: string;
  lat: number;
  lon: number;
  region: WorldRegion;
  votes: number;
  holdSeconds: number;
}

export interface FlightEvent {
  id: number;
  fromCode: string;
  fromName: string;
  fromFlag: string;
  toCode: string;
  toName: string;
  toFlag: string;
  triggeredByName: string;
  votesAtTakeover: number;
  timestampMs: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  countryCode: string;
  totalTaps: number;
  bestCombo: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: number;
  countryCode: string;
  playerId: string;
  playerName: string;
  message: string;
  createdAtMs: number;
}

export interface TopPlayerEntry {
  id: string;
  name: string;
  countryCode: string;
  countryFlag: string;
  countryName: string;
  totalTaps: number;
  bestCombo: number;
}

export interface WorldSnapshot {
  leaderCode: string;
  leaderSinceMs: number;
  totalFlights: number;
  serverTimeMs: number;
  onlinePlayers: number;
  totalPlayers: number;
  countries: CountryState[];
  recentFlights: FlightEvent[];
  topPlayers: TopPlayerEntry[];
}

export interface ComboState {
  streak: number;
  multiplier: 1 | 2 | 3 | 5;
  gauge: number; // 0..100
  lastTapMs: number;
  turboUntilMs: number;
}
