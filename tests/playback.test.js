import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWav, playbackCopy } from '../src/playback.js';

test('rebuild the playback blob without changing stored Opus bytes or type', async () => {
  const original = new Blob(['webm data'], { type: 'audio/webm;codecs=opus' });
  const copy = await playbackCopy(original);
  assert.equal(copy.type, 'audio/webm');
  assert.equal(original.type, 'audio/webm;codecs=opus');
  assert.deepEqual(await copy.arrayBuffer(), await original.arrayBuffer());
});

test('WAV fallback preserves rate and interleaves clipped stereo samples', async () => {
  const channels = [[-1.1, 0], [1.1, 0.5]];
  const wav = toWav({ numberOfChannels: 2, length: 2, sampleRate: 24000,
    getChannelData: i => Float32Array.from(channels[i]) });
  const data = new DataView(await wav.arrayBuffer());
  assert.equal(wav.type, 'audio/wav');
  assert.equal(data.getUint32(24, true), 24000);
  assert.equal(data.getUint32(40, true), 8);
  assert.deepEqual([44,46,48,50].map(i => data.getInt16(i,true)), [-32768,32767,0,16384]);
});
