import test from 'node:test';
import assert from 'node:assert/strict';
import { SantaDatabase } from './db.ts';

test('player creation, restoration, and renaming preserve taps and best combo', () => {
  const db = new SantaDatabase(':memory:');
  try {
    const created = db.upsertPlayer({ name: 'Elena', countryCode: 'JP' });
    assert.equal(created.name, 'Elena');
    assert.equal(created.countryCode, 'JP');
    assert.equal(created.totalTaps, 0);

    db.recordTapBatch({
      playerId: created.id,
      countryCode: 'JP',
      deltaVotes: 15,
      bestCombo: 5,
    });

    const renamed = db.updatePlayer(created.id, { name: 'Captain Elena' });
    assert.equal(renamed.name, 'Captain Elena');
    assert.equal(renamed.totalTaps, 15);
    assert.equal(renamed.bestCombo, 5);

    const restored = db.getPlayer(created.id);
    assert.equal(restored?.name, 'Captain Elena');
    assert.equal(restored?.totalTaps, 15);
    const snap = db.getWorldSnapshot(1);
    assert.equal(snap.totalPlayers, 1);
    assert.equal(snap.topPlayers.length, 1);
    assert.equal(snap.topPlayers[0].name, 'Captain Elena');
    assert.equal(snap.topPlayers[0].totalTaps, 15);
  } finally {
    db.close();
  }
});

test('+10% takeover transfers Santa, banks old leader hold seconds, and logs flight history', () => {
  const db = new SantaDatabase(':memory:');
  try {
    const p1 = db.upsertPlayer({ name: 'Aino', countryCode: 'FI' });
    const p2 = db.upsertPlayer({ name: 'Kenji', countryCode: 'JP' });

    const t0 = Date.now();
    // Finland starts as leader; give Finland 100 votes
    db.recordTapBatch({
      playerId: p1.id,
      countryCode: 'FI',
      deltaVotes: 100,
      nowMs: t0 + 10000,
    });

    // Japan taps 109 votes -> NOT enough (needs ceil(100*1.1)=110)
    const before = db.recordTapBatch({
      playerId: p2.id,
      countryCode: 'JP',
      deltaVotes: 109,
      nowMs: t0 + 35000,
    });
    assert.equal(before.flight, null);
    assert.equal(before.snapshot.leaderCode, 'FI');

    // Japan taps 1 more vote -> 110 votes -> triggers takeover!
    const takeover = db.recordTapBatch({
      playerId: p2.id,
      countryCode: 'JP',
      deltaVotes: 1,
      nowMs: t0 + 55000,
    });
    assert.ok(takeover.flight);
    assert.equal(takeover.flight.fromCode, 'FI');
    assert.equal(takeover.flight.toCode, 'JP');
    assert.equal(takeover.snapshot.leaderCode, 'JP');
    assert.equal(takeover.snapshot.totalFlights, 1);

    const fi = takeover.snapshot.countries.find((c) => c.code === 'FI');
    assert.ok(fi);
    assert.ok(fi.holdSeconds > 0);
  } finally {
    db.close();
  }
});

test('country chat physically deletes messages beyond 100 newest rows in SQLite', () => {
  const db = new SantaDatabase(':memory:');
  try {
    const player = db.upsertPlayer({ name: 'Mika', countryCode: 'VA' });

    for (let i = 1; i <= 105; i++) {
      db.postChatMessage({
        countryCode: 'VA',
        playerId: player.id,
        message: `Holiday greeting #${i}`,
        nowMs: 1000 + i,
      });
    }

    assert.equal(db.getRawChatRowCount('VA'), 100);
    const chat = db.getCountryChat('VA');
    assert.equal(chat.count, 100);
    assert.equal(chat.messages[0].message, 'Holiday greeting #6');
    assert.equal(chat.messages[99].message, 'Holiday greeting #105');
  } finally {
    db.close();
  }
});
