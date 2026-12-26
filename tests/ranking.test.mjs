import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../wwwroot/ranking.js';

test('a slow, cheaper quote changes the ranking but preserves first-price time', () => {
  const rows = [
    { sequence: 1, provider: 'A', price: 10, elapsedMs: 100, status: 'quoted' },
    { sequence: 2, provider: 'B', price: null, elapsedMs: 200, status: 'failed' },
    { sequence: 3, provider: 'C', price: 6, elapsedMs: 300, status: 'quoted' },
    { provider: 'D', status: 'pending' }
  ];
  const snapshot = summarize(rows);
  assert.equal(snapshot.firstMs, 100);
  assert.equal(snapshot.lowest, 6);
  assert.equal(snapshot.available, 2);
  assert.equal(snapshot.finished, 3);
  assert.deepEqual(snapshot.ordered.map(r => r.provider), ['C', 'A', 'B', 'D']);
  assert.equal(rows[0].provider, 'A');
});

test('timeouts have no price, and zero is a valid price', () => {
  const timeout = { sequence: 1, provider: 'A', price: null, status: 'timeout', elapsedMs: 100 };
  assert.equal(summarize([timeout]).lowest, null);
  assert.equal(summarize([timeout]).firstMs, null);
  const zero = { sequence: 2, provider: 'B', price: 0, status: 'quoted', elapsedMs: 120 };
  assert.equal(summarize([timeout, zero]).lowest, 0);
  assert.equal(summarize([timeout, zero]).firstMs, 120);
});
