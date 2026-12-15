import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileName, listFiles } from '../src/opfs.js';

test('OPFS restores metadata and ignores partial writes and unrelated files', async () => {
  const id = crypto.randomUUID();
  const recording = { id, createdAt: 1740000000000, durationMs: 4231,
    blob: new Blob(['voice']), mimeType: 'audio/webm;codecs=opus' };
  const name = fileName(recording);
  const directory = { async *values() {
    for (const file of [new File(['voice'], name), new File(['x'], name), new File(['x'], 'other')]) {
      yield { kind: 'file', name: file.name, getFile: async () => file };
    }
  }};
  const files = await listFiles(directory);
  assert.equal(files.length, 1);
  assert.equal(files[0].id, id);
  assert.equal(files[0].createdAt, recording.createdAt);
  assert.equal(files[0].durationMs, 4231);
  assert.equal(files[0].blob.type, 'audio/webm');
  assert.equal(await files[0].blob.text(), 'voice');
});

test('worker reports the failing step and browser error, closing the handle', async () => {
  const { readFile } = await import('node:fs/promises');
  const { runInNewContext } = await import('node:vm');
  const source = await readFile(new URL('../src/writer.js', import.meta.url), 'utf8');
  let closed = false;
  let result;
  const handle = {
    truncate() {},
    write() { throw new DOMException('Disk full', 'QuotaExceededError'); },
    close() { closed = true; },
  };
  const file = { createSyncAccessHandle: () => handle };
  const root = { getDirectoryHandle: () => ({ getFileHandle: () => file }) };
  const self = {};
  runInNewContext(source, { self, Error, navigator: { storage: { getDirectory: () => root } },
    postMessage(value) { result = value; } });
  await self.onmessage({ data: { folder: 'test', name: 'test.webm', bytes: new ArrayBuffer(4) } });
  assert.match(result, /音声の書き込み.*QuotaExceededError.*Disk full/);
  assert.equal(closed, true);
});
