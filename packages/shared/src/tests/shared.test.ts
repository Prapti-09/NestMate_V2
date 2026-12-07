import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doIntervalsOverlap,
  fromPaiseToDecimalString,
  isWithinMmrBounds,
  splitPaiseEqually,
  toPaise,
} from '../index';

test('date intervals follow [start, end) overlap semantics', () => {
  assert.equal(doIntervalsOverlap('2026-06-01', '2026-07-01', '2026-07-01', '2026-08-01'), false);
  assert.equal(doIntervalsOverlap('2026-06-01', '2026-07-02', '2026-07-01', '2026-08-01'), true);
  assert.equal(doIntervalsOverlap('2026-06-10', '2026-06-20', '2026-06-01', '2026-07-01'), true);
});

test('money helpers split paise deterministically without drift', () => {
  const total = toPaise('1000.00');
  const shares = splitPaiseEqually(total, 3);
  assert.deepEqual(shares, [33334, 33333, 33333]);
  assert.equal(
    fromPaiseToDecimalString(shares.reduce((a, b) => a + b, 0)),
    '1000.00',
  );
});

test('MMR bounds check accepts Mumbai and rejects distant coordinates', () => {
  assert.equal(isWithinMmrBounds(19.1176, 72.906), true); // Powai
  assert.equal(isWithinMmrBounds(28.6139, 77.209), false); // Delhi
});
