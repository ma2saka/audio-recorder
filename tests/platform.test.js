import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectBrowser, selectMimeType, extensionFor } from '../src/platform.js';

test('Android Chrome and Firefox have distinct browser names', () => {
  assert.deepEqual(detectBrowser('Mozilla/5.0 (Linux; Android 15) Chrome/135.0 Mobile Safari/537.36'), { name: 'Chrome', platform: 'android' });
  assert.deepEqual(detectBrowser('Mozilla/5.0 (Android 15; Mobile; rv:137.0) Gecko/137.0 Firefox/137.0'), { name: 'Firefox', platform: 'android' });
});
test('iPhone Safari and desktop-mode iPad use the iOS policy', () => {
  assert.deepEqual(detectBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) Version/18.4 Mobile Safari/604.1'), { name: 'Mobile Safari', platform: 'ios' });
  assert.equal(detectBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/18.4 Safari/605.1.15', 5).platform, 'ios');
  assert.equal(detectBrowser('Mozilla/5.0 (iPhone) CriOS/135.0 Mobile Safari/604.1').name, 'Chrome (iOS)');
});
test('Opus is required even on Safari that only supports AAC', () => {
  assert.equal(selectMimeType('ios', type => type === 'audio/mp4'), undefined);
  assert.equal(selectMimeType('ios', type => type === 'audio/webm;codecs=opus'), 'audio/webm;codecs=opus');
});
test('Android prefers WebM and can fall back to Ogg Opus', () => {
  assert.equal(selectMimeType('android', () => true), 'audio/webm;codecs=opus');
  assert.equal(selectMimeType('android', type => type.startsWith('audio/ogg')), 'audio/ogg;codecs=opus');
  assert.equal(extensionFor('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(extensionFor('audio/webm;codecs=opus'), 'webm');
});
