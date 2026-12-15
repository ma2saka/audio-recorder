import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSize, quotaLabel } from '../src/capacity.js';

test('recording sizes use decimal units consistently', () => {
  assert.equal(formatSize(0), '0 B');
  assert.equal(formatSize(540000), '540 KB');
  assert.equal(formatSize(1530000), '1.53 MB');
});

test('unknown and unavailable estimates are distinct from zero usage', async () => {
  assert.equal(await quotaLabel(undefined), '取得できません');
  assert.equal(await quotaLabel(async () => { throw new Error(); }), '取得できません');
  assert.equal(await quotaLabel(async () => ({ quota: 2000000000 })), '不明 / 2 GB');
  assert.equal(await quotaLabel(async () => ({ usage: 0, quota: 2000000000 })), '0 B / 2 GB');
});
