import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRateLimiter } from './rateLimit.ts';

test('tap rate limiter caps forged multiplier points and blocks auto-clicker bursts', () => {
  const limiter = new GameRateLimiter({
    tapWindowMs: 5000,
    maxRawTapsPerWindow: 20,
    maxVotesPerWindow: 100,
  });

  // 1 tap cannot award 500 votes even if client sends deltaVotes=500 with combo=1
  const clamped = limiter.checkAndRecordTaps('p1', 1, 500, 1, 1000);
  assert.equal(clamped.allowed, true);
  assert.equal(clamped.acceptedVotes, 1);

  // Consume remaining 19 taps at x5 turbo -> 95 votes
  const burst = limiter.checkAndRecordTaps('p1', 19, 95, 5, 1500);
  assert.equal(burst.allowed, true);
  assert.equal(burst.acceptedVotes, 95);

  // Next tap inside same 5s window is rejected
  const blocked = limiter.checkAndRecordTaps('p1', 1, 1, 1, 2000);
  assert.equal(blocked.allowed, false);

  // After window resets, taps work again
  const reset = limiter.checkAndRecordTaps('p1', 2, 2, 1, 6100);
  assert.equal(reset.allowed, true);
  assert.equal(reset.acceptedVotes, 2);
});

test('chat rate limiter enforces cooldown and burst limit', () => {
  const limiter = new GameRateLimiter({
    chatCooldownMs: 2000,
    maxChatsPer15s: 2,
  });

  assert.equal(limiter.checkAndRecordChat('p1', 1000).allowed, true);
  assert.equal(limiter.checkAndRecordChat('p1', 1500).allowed, false);
  assert.equal(limiter.checkAndRecordChat('p1', 3500).allowed, true);
  assert.equal(limiter.checkAndRecordChat('p1', 6000).allowed, false); // 3rd in 15s
  assert.equal(limiter.checkAndRecordChat('p1', 16500).allowed, true);
});
