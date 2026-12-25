import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { COUNTRIES, COUNTRY_MAP } from '../data/countries.ts';
import {
  CHAT_MAX_MESSAGES,
  isTakeoverTriggered,
  validateChatMessage,
  validatePlayerName,
} from '../game/rules.ts';
import type {
  ChatMessage,
  CountryState,
  FlightEvent,
  PlayerProfile,
  TopPlayerEntry,
  WorldSnapshot,
} from '../game/types.ts';

export class SantaDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS game_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        leader_code TEXT NOT NULL,
        leader_since_ms INTEGER NOT NULL,
        total_flights INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS countries (
        code TEXT PRIMARY KEY,
        votes INTEGER NOT NULL DEFAULT 0,
        hold_seconds INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        country_code TEXT NOT NULL,
        total_taps INTEGER NOT NULL DEFAULT 0,
        best_combo INTEGER NOT NULL DEFAULT 1,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS flight_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        from_code TEXT NOT NULL,
        to_code TEXT NOT NULL,
        triggered_by_name TEXT NOT NULL,
        votes_at_takeover INTEGER NOT NULL,
        timestamp_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        country_code TEXT NOT NULL,
        player_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_chat_country_id
        ON chat_messages (country_code, id DESC);

      CREATE INDEX IF NOT EXISTS idx_players_top_taps
        ON players (total_taps DESC, best_combo DESC, updated_at_ms ASC);
    `);

    const insertCountry = this.db.prepare(
      'INSERT OR IGNORE INTO countries (code, votes, hold_seconds) VALUES (?, 0, 0)'
    );
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const country of COUNTRIES) {
        insertCountry.run(country.code);
      }
      const existingState = this.db
        .prepare('SELECT id FROM game_state WHERE id = 1')
        .get() as { id: number } | undefined;
      if (!existingState) {
        const now = Date.now();
        this.db
          .prepare(
            'INSERT INTO game_state (id, leader_code, leader_since_ms, total_flights) VALUES (1, ?, ?, 0)'
          )
          .run('FI', now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }

  getWorldSnapshot(onlinePlayers = 0, nowMs = Date.now()): WorldSnapshot {
    const stateRow = this.db
      .prepare('SELECT leader_code, leader_since_ms, total_flights FROM game_state WHERE id = 1')
      .get() as { leader_code: string; leader_since_ms: number; total_flights: number };

    const countryRows = this.db
      .prepare('SELECT code, votes, hold_seconds FROM countries')
      .all() as Array<{ code: string; votes: number; hold_seconds: number }>;

    const statsByCode = new Map(countryRows.map((r) => [r.code, r]));
    const countries: CountryState[] = COUNTRIES.map((seed) => {
      const stats = statsByCode.get(seed.code);
      return {
        ...seed,
        votes: stats ? stats.votes : 0,
        holdSeconds: stats ? stats.hold_seconds : 0,
      };
    });

    const flightRows = this.db
      .prepare(
        'SELECT id, from_code, to_code, triggered_by_name, votes_at_takeover, timestamp_ms FROM flight_history ORDER BY id DESC LIMIT 20'
      )
      .all() as Array<{
      id: number;
      from_code: string;
      to_code: string;
      triggered_by_name: string;
      votes_at_takeover: number;
      timestamp_ms: number;
    }>;

    const recentFlights: FlightEvent[] = flightRows.map((row) => {
      const fromSeed = COUNTRY_MAP.get(row.from_code);
      const toSeed = COUNTRY_MAP.get(row.to_code);
      return {
        id: row.id,
        fromCode: row.from_code,
        fromName: fromSeed?.name ?? row.from_code,
        fromFlag: fromSeed?.flag ?? '',
        toCode: row.to_code,
        toName: toSeed?.name ?? row.to_code,
        toFlag: toSeed?.flag ?? '',
        triggeredByName: row.triggered_by_name,
        votesAtTakeover: row.votes_at_takeover,
        timestampMs: row.timestamp_ms,
      };
    });

    const playerCountRow = this.db
      .prepare('SELECT COUNT(*) as total FROM players')
      .get() as { total: number };

    const topPlayerRows = this.db
      .prepare(
        `SELECT id, name, country_code, total_taps, best_combo
         FROM players
         ORDER BY total_taps DESC, best_combo DESC, updated_at_ms ASC
         LIMIT 25`
      )
      .all() as Array<{
      id: string;
      name: string;
      country_code: string;
      total_taps: number;
      best_combo: number;
    }>;

    const topPlayers: TopPlayerEntry[] = topPlayerRows.map((row) => {
      const seed = COUNTRY_MAP.get(row.country_code);
      return {
        id: row.id,
        name: row.name,
        countryCode: row.country_code,
        countryFlag: seed?.flag ?? '',
        countryName: seed?.name ?? row.country_code,
        totalTaps: row.total_taps,
        bestCombo: row.best_combo,
      };
    });

    return {
      leaderCode: stateRow.leader_code,
      leaderSinceMs: stateRow.leader_since_ms,
      totalFlights: stateRow.total_flights,
      serverTimeMs: nowMs,
      onlinePlayers,
      totalPlayers: playerCountRow.total,
      countries,
      recentFlights,
      topPlayers,
    };
  }

  getPlayer(playerId: string): PlayerProfile | null {
    const row = this.db
      .prepare(
        'SELECT id, name, country_code, total_taps, best_combo, created_at_ms, updated_at_ms FROM players WHERE id = ?'
      )
      .get(playerId) as
      | {
          id: string;
          name: string;
          country_code: string;
          total_taps: number;
          best_combo: number;
          created_at_ms: number;
          updated_at_ms: number;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      countryCode: row.country_code,
      totalTaps: row.total_taps,
      bestCombo: row.best_combo,
      createdAtMs: row.created_at_ms,
      updatedAtMs: row.updated_at_ms,
    };
  }

  upsertPlayer(input: {
    id?: string;
    name: string;
    countryCode: string;
  }): PlayerProfile {
    const nameCheck = validatePlayerName(input.name);
    if (!nameCheck.ok) {
      throw new Error(nameCheck.error);
    }
    const upperCode = input.countryCode.toUpperCase();
    if (!COUNTRY_MAP.has(upperCode)) {
      throw new Error('Invalid country code.');
    }

    const now = Date.now();
    const existing = input.id ? this.getPlayer(input.id) : null;

    if (existing) {
      this.db
        .prepare(
          'UPDATE players SET name = ?, country_code = ?, updated_at_ms = ? WHERE id = ?'
        )
        .run(nameCheck.value, upperCode, now, existing.id);
      return this.getPlayer(existing.id)!;
    }

    const id = input.id && input.id.trim().length >= 8 ? input.id.trim() : randomUUID();
    this.db
      .prepare(
        'INSERT INTO players (id, name, country_code, total_taps, best_combo, created_at_ms, updated_at_ms) VALUES (?, ?, ?, 0, 1, ?, ?)'
      )
      .run(id, nameCheck.value, upperCode, now, now);

    return this.getPlayer(id)!;
  }

  updatePlayer(
    playerId: string,
    patch: { name?: string; countryCode?: string }
  ): PlayerProfile {
    const existing = this.getPlayer(playerId);
    if (!existing) {
      throw new Error('Player profile not found.');
    }

    let nextName = existing.name;
    if (patch.name !== undefined) {
      const nameCheck = validatePlayerName(patch.name);
      if (!nameCheck.ok) {
        throw new Error(nameCheck.error);
      }
      nextName = nameCheck.value;
    }

    let nextCountry = existing.countryCode;
    if (patch.countryCode !== undefined) {
      const upper = patch.countryCode.toUpperCase();
      if (!COUNTRY_MAP.has(upper)) {
        throw new Error('Invalid country code.');
      }
      nextCountry = upper;
    }

    const now = Date.now();
    this.db
      .prepare(
        'UPDATE players SET name = ?, country_code = ?, updated_at_ms = ? WHERE id = ?'
      )
      .run(nextName, nextCountry, now, playerId);

    // Keep player's display name fresh on recent chat messages? Keep historical sender names as sent, only profile updates.
    return this.getPlayer(playerId)!;
  }

  recordTapBatch(input: {
    playerId: string;
    countryCode: string;
    deltaVotes: number;
    bestCombo?: number;
    onlinePlayers?: number;
    nowMs?: number;
  }): {
    snapshot: WorldSnapshot;
    player: PlayerProfile;
    flight: FlightEvent | null;
  } {
    const upperCode = input.countryCode.toUpperCase();
    if (!COUNTRY_MAP.has(upperCode)) {
      throw new Error('Invalid country code.');
    }

    const delta = Math.max(1, Math.min(500, Math.floor(input.deltaVotes)));
    const combo = Math.max(1, Math.min(5, Math.floor(input.bestCombo ?? 1)));
    const now = input.nowMs ?? Date.now();

    let flight: FlightEvent | null = null;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const playerRow = this.db
        .prepare('SELECT id, name, total_taps, best_combo FROM players WHERE id = ?')
        .get(input.playerId) as
        | { id: string; name: string; total_taps: number; best_combo: number }
        | undefined;

      if (!playerRow) {
        throw new Error('Player profile not found.');
      }

      this.db
        .prepare('UPDATE countries SET votes = votes + ? WHERE code = ?')
        .run(delta, upperCode);

      this.db
        .prepare(
          'UPDATE players SET total_taps = total_taps + ?, best_combo = MAX(best_combo, ?), country_code = ?, updated_at_ms = ? WHERE id = ?'
        )
        .run(delta, combo, upperCode, now, input.playerId);

      const gameState = this.db
        .prepare('SELECT leader_code, leader_since_ms, total_flights FROM game_state WHERE id = 1')
        .get() as { leader_code: string; leader_since_ms: number; total_flights: number };

      const leaderRow = this.db
        .prepare('SELECT votes FROM countries WHERE code = ?')
        .get(gameState.leader_code) as { votes: number };

      const challengerRow = this.db
        .prepare('SELECT votes FROM countries WHERE code = ?')
        .get(upperCode) as { votes: number };

      if (
        isTakeoverTriggered(
          challengerRow.votes,
          leaderRow.votes,
          upperCode,
          gameState.leader_code
        )
      ) {
        const elapsedSeconds = Math.max(
          0,
          Math.floor((now - gameState.leader_since_ms) / 1000)
        );
        if (elapsedSeconds > 0) {
          this.db
            .prepare('UPDATE countries SET hold_seconds = hold_seconds + ? WHERE code = ?')
            .run(elapsedSeconds, gameState.leader_code);
        }

        this.db
          .prepare(
            'UPDATE game_state SET leader_code = ?, leader_since_ms = ?, total_flights = total_flights + 1 WHERE id = 1'
          )
          .run(upperCode, now);

        const insertRes = this.db
          .prepare(
            'INSERT INTO flight_history (from_code, to_code, triggered_by_name, votes_at_takeover, timestamp_ms) VALUES (?, ?, ?, ?, ?)'
          )
          .run(gameState.leader_code, upperCode, playerRow.name, challengerRow.votes, now);

        const fromSeed = COUNTRY_MAP.get(gameState.leader_code);
        const toSeed = COUNTRY_MAP.get(upperCode);
        flight = {
          id: Number(insertRes.lastInsertRowid),
          fromCode: gameState.leader_code,
          fromName: fromSeed?.name ?? gameState.leader_code,
          fromFlag: fromSeed?.flag ?? '',
          toCode: upperCode,
          toName: toSeed?.name ?? upperCode,
          toFlag: toSeed?.flag ?? '',
          triggeredByName: playerRow.name,
          votesAtTakeover: challengerRow.votes,
          timestampMs: now,
        };
      }

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }

    return {
      snapshot: this.getWorldSnapshot(input.onlinePlayers ?? 0, now),
      player: this.getPlayer(input.playerId)!,
      flight,
    };
  }

  getCountryChat(countryCode: string): {
    countryCode: string;
    count: number;
    messages: ChatMessage[];
  } {
    const upper = countryCode.toUpperCase();
    if (!COUNTRY_MAP.has(upper)) {
      throw new Error('Invalid country code.');
    }

    const rows = this.db
      .prepare(
        `SELECT id, country_code, player_id, player_name, message, created_at_ms
         FROM chat_messages
         WHERE country_code = ?
         ORDER BY id DESC
         LIMIT ?`
      )
      .all(upper, CHAT_MAX_MESSAGES) as Array<{
      id: number;
      country_code: string;
      player_id: string;
      player_name: string;
      message: string;
      created_at_ms: number;
    }>;

    const messages: ChatMessage[] = rows.reverse().map((r) => ({
      id: r.id,
      countryCode: r.country_code,
      playerId: r.player_id,
      playerName: r.player_name,
      message: r.message,
      createdAtMs: r.created_at_ms,
    }));

    return {
      countryCode: upper,
      count: messages.length,
      messages,
    };
  }

  postChatMessage(input: {
    countryCode: string;
    playerId: string;
    message: string;
    nowMs?: number;
  }): {
    countryCode: string;
    count: number;
    messages: ChatMessage[];
    created: ChatMessage;
  } {
    const upper = input.countryCode.toUpperCase();
    if (!COUNTRY_MAP.has(upper)) {
      throw new Error('Invalid country code.');
    }
    const msgCheck = validateChatMessage(input.message);
    if (!msgCheck.ok) {
      throw new Error(msgCheck.error);
    }

    const now = input.nowMs ?? Date.now();
    let createdId = 0;
    let senderName = '';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const player = this.db
        .prepare('SELECT id, name FROM players WHERE id = ?')
        .get(input.playerId) as { id: string; name: string } | undefined;

      if (!player) {
        throw new Error('Player profile not found.');
      }
      senderName = player.name;

      const insertRes = this.db
        .prepare(
          'INSERT INTO chat_messages (country_code, player_id, player_name, message, created_at_ms) VALUES (?, ?, ?, ?, ?)'
        )
        .run(upper, player.id, player.name, msgCheck.value, now);

      createdId = Number(insertRes.lastInsertRowid);

      // Physically delete any messages beyond the newest 100 for this country
      this.db
        .prepare(
          `DELETE FROM chat_messages
           WHERE country_code = ?
             AND id NOT IN (
               SELECT id FROM chat_messages
               WHERE country_code = ?
               ORDER BY id DESC
               LIMIT ?
             )`
        )
        .run(upper, upper, CHAT_MAX_MESSAGES);

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }

    const chat = this.getCountryChat(upper);
    const created =
      chat.messages.find((m) => m.id === createdId) ?? {
        id: createdId,
        countryCode: upper,
        playerId: input.playerId,
        playerName: senderName,
        message: msgCheck.value,
        createdAtMs: now,
      };

    return {
      ...chat,
      created,
    };
  }

  getRawChatRowCount(countryCode: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as total FROM chat_messages WHERE country_code = ?')
      .get(countryCode.toUpperCase()) as { total: number };
    return row.total;
  }
}
