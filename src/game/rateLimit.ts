export interface TapCheckResult {
  allowed: boolean;
  reason?: string;
  acceptedTaps: number;
  acceptedVotes: number;
}

export interface ChatCheckResult {
  allowed: boolean;
  retryAfterMs?: number;
  reason?: string;
}

interface TapWindowEntry {
  windowStartMs: number;
  rawTaps: number;
  votes: number;
}

interface ChatWindowEntry {
  lastMessageMs: number;
  timestamps: number[];
}

export class GameRateLimiter {
  private readonly tapWindows = new Map<string, TapWindowEntry>();
  private readonly chatWindows = new Map<string, ChatWindowEntry>();

  private readonly tapWindowMs: number;
  private readonly maxRawTapsPerWindow: number;
  private readonly maxVotesPerWindow: number;
  private readonly chatCooldownMs: number;
  private readonly maxChatsPer15s: number;

  constructor(options?: {
    tapWindowMs?: number;
    maxRawTapsPerWindow?: number;
    maxVotesPerWindow?: number;
    chatCooldownMs?: number;
    maxChatsPer15s?: number;
  }) {
    this.tapWindowMs = options?.tapWindowMs ?? 5000;
    this.maxRawTapsPerWindow = options?.maxRawTapsPerWindow ?? 110; // ~22 clicks/sec sustained
    this.maxVotesPerWindow = options?.maxVotesPerWindow ?? 550; // max 5x Turbo * 110 taps
    this.chatCooldownMs = options?.chatCooldownMs ?? 2000;
    this.maxChatsPer15s = options?.maxChatsPer15s ?? 4;
  }

  checkAndRecordTaps(
    key: string,
    rawTapsInput: number,
    deltaVotesInput: number,
    bestComboInput: number,
    nowMs = Date.now()
  ): TapCheckResult {
    const combo = Math.max(1, Math.min(5, Math.floor(bestComboInput || 1)));
    const rawTaps = Math.max(1, Math.floor(rawTapsInput || 1));
    // Server-authoritative cap: deltaVotes can never exceed rawTaps * combo
    const safeVotes = Math.max(1, Math.min(Math.floor(deltaVotesInput), rawTaps * combo));

    const entry = this.tapWindows.get(key);
    if (!entry || nowMs - entry.windowStartMs >= this.tapWindowMs) {
      const acceptedTaps = Math.min(rawTaps, this.maxRawTapsPerWindow);
      const acceptedVotes = Math.min(safeVotes, acceptedTaps * combo, this.maxVotesPerWindow);
      this.tapWindows.set(key, {
        windowStartMs: nowMs,
        rawTaps: acceptedTaps,
        votes: acceptedVotes,
      });
      return {
        allowed: true,
        acceptedTaps,
        acceptedVotes,
      };
    }

    const remainingTaps = this.maxRawTapsPerWindow - entry.rawTaps;
    const remainingVotes = this.maxVotesPerWindow - entry.votes;
    if (remainingTaps <= 0 || remainingVotes <= 0) {
      return {
        allowed: false,
        reason: 'Slow down! Too many taps too quickly.',
        acceptedTaps: 0,
        acceptedVotes: 0,
      };
    }

    const acceptedTaps = Math.min(rawTaps, remainingTaps);
    const acceptedVotes = Math.min(safeVotes, acceptedTaps * combo, remainingVotes);
    entry.rawTaps += acceptedTaps;
    entry.votes += acceptedVotes;

    return {
      allowed: true,
      acceptedTaps,
      acceptedVotes,
    };
  }

  checkAndRecordChat(key: string, nowMs = Date.now()): ChatCheckResult {
    const existing = this.chatWindows.get(key);
    if (!existing) {
      this.chatWindows.set(key, {
        lastMessageMs: nowMs,
        timestamps: [nowMs],
      });
      return { allowed: true };
    }

    const sinceLast = nowMs - existing.lastMessageMs;
    if (sinceLast < this.chatCooldownMs) {
      return {
        allowed: false,
        retryAfterMs: this.chatCooldownMs - sinceLast,
        reason: 'Please wait a couple of seconds before sending another message.',
      };
    }

    const recent = existing.timestamps.filter((t) => nowMs - t < 15000);
    if (recent.length >= this.maxChatsPer15s) {
      return {
        allowed: false,
        retryAfterMs: 15000 - (nowMs - recent[0]),
        reason: 'Chat rate limit reached. Please wait a moment.',
      };
    }

    recent.push(nowMs);
    existing.timestamps = recent;
    existing.lastMessageMs = nowMs;
    return { allowed: true };
  }
}
