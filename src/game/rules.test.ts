import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../data/countries.ts';
import {
  advanceComboState,
  buildChatReport,
  buildXShareIntentUrl,
  computeTakeoverTarget,
  computeTotalHoldSeconds,
  createInitialComboState,
  filterCountries,
  findNearestCountryAtPoint,
  formatHoldDuration,
  isTakeoverTriggered,
  projectLonLat,
  sortCountriesLeaderboard,
  validateChatMessage,
  validatePlayerName,
} from './rules.ts';
import type { CountryState } from './types.ts';

test('dataset includes 199 unique countries including key territories', () => {
  assert.equal(COUNTRIES.length, 199);
  const codes = new Set(COUNTRIES.map((c) => c.code));
  assert.equal(codes.size, 199);
  for (const required of ['VA', 'PS', 'TW', 'HK', 'MO', 'XK', 'US', 'JP', 'GB', 'NO']) {
    assert.equal(codes.has(required), true, `Missing ${required}`);
  }
});

test('+10% takeover math uses Math.ceil(leaderVotes * 1.1) and at least leaderVotes + 1', () => {
  assert.equal(computeTakeoverTarget(0), 1);
  assert.equal(computeTakeoverTarget(1), 2);
  assert.equal(computeTakeoverTarget(10), 11);
  assert.equal(computeTakeoverTarget(11), 13);
  assert.equal(computeTakeoverTarget(100), 110);
  assert.equal(computeTakeoverTarget(101), 112);

  assert.equal(isTakeoverTriggered(109, 100, 'JP', 'NO'), false);
  assert.equal(isTakeoverTriggered(110, 100, 'JP', 'NO'), true);
  assert.equal(isTakeoverTriggered(200, 100, 'NO', 'NO'), false);
});

test('combo progression hits x2, x3, and triggers x5 Turbo for 6 seconds', () => {
  let state = createInitialComboState();
  let t = 1000;
  let turboActivatedCount = 0;

  for (let i = 0; i < 20; i++) {
    t += 120;
    const res = advanceComboState(state, t);
    state = res.next;
    if (res.activatedTurbo) turboActivatedCount++;
    if (i < 5) assert.equal(state.multiplier, 1);
    if (i >= 5 && i < 13) assert.equal(state.multiplier, 2);
    if (i >= 13 && i < 19) assert.equal(state.multiplier, 3);
  }

  assert.equal(turboActivatedCount, 1);
  assert.equal(state.multiplier, 5);
  assert.equal(state.turboUntilMs, t + 6000);
});

test('leaderboard sorts by live total hold seconds then votes', () => {
  const countries: CountryState[] = [
    { code: 'JP', name: 'Japan', flag: '🇯🇵', lat: 36.2, lon: 138.25, region: 'Asia', votes: 150, holdSeconds: 40 },
    { code: 'NO', name: 'Norway', flag: '🇳🇴', lat: 60.47, lon: 8.47, region: 'Europe', votes: 100, holdSeconds: 20 },
    { code: 'FI', name: 'Finland', flag: '🇫🇮', lat: 61.92, lon: 25.75, region: 'Europe', votes: 90, holdSeconds: 40 },
  ];

  // Norway is current leader for 30s -> total 50s, overtaking Japan (40s)
  const sorted = sortCountriesLeaderboard(countries, 'NO', 10000, 40000);
  assert.deepEqual(
    sorted.map((c) => c.code),
    ['NO', 'JP', 'FI']
  );
  assert.equal(computeTotalHoldSeconds(20, true, 10000, 40000), 50);
});

test('projection and nearest country hit testing work accurately', () => {
  const pt = projectLonLat(138.25, 36.2, 1000, 500);
  const hit = findNearestCountryAtPoint(pt.x + 2, pt.y - 2, COUNTRIES, 1000, 500, 16);
  assert.equal(hit?.code, 'JP');
});

test('validation, filtering, duration formatting, and chat report formatting', () => {
  assert.equal(formatHoldDuration(65), '01:05');
  assert.equal(formatHoldDuration(3665), '1:01:05');

  assert.equal(validatePlayerName('   ').ok, false);
  assert.equal(validatePlayerName('A'.repeat(25)).ok, false);
  assert.equal(validatePlayerName('  Santa   Helper ').ok, true);
  assert.equal(validateChatMessage('').ok, false);

  const vatican = filterCountries(
    COUNTRIES.map((c) => ({ ...c, votes: 0, holdSeconds: 0 })),
    'VA'
  );
  assert.equal(vatican.some((c) => c.code === 'VA'), true);

  const jp: CountryState = {
    code: 'JP',
    name: 'Japan',
    flag: '🇯🇵',
    lat: 36.2,
    lon: 138.25,
    region: 'Asia',
    votes: 120,
    holdSeconds: 95,
  };
  const report = buildChatReport({
    leader: jp,
    leaderHoldSeconds: 95,
    totalFlights: 3,
    top5: [{ country: jp, totalHoldSeconds: 95 }],
    playerName: 'Elena',
    playerCountry: jp,
    playerTotalTaps: 42,
    playerBestCombo: 5,
    recentFlights: [],
  });
  assert.match(report, /xClaus Live Report/);
  assert.match(report, /Japan/);
  assert.match(report, /Elena/);

  const shareUrl = buildXShareIntentUrl({
    leader: jp,
    leaderHoldSeconds: 95,
    playerCountry: jp,
    playerTotalTaps: 42,
    appUrl: 'https://xclaus.com',
  });
  assert.ok(shareUrl.startsWith('https://x.com/intent/tweet?'));
  assert.match(shareUrl, /xClaus/);
  assert.match(shareUrl, /BakhRustamov/);
});
