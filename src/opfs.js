import { extensionFor } from './platform.js';

/** @typedef {import('./storage.js').Recording} Recording */
const folder = 'audio-recorder-v1';

/** @param {Recording} recording */
export function fileName({ createdAt, durationMs, blob, id, mimeType }) {
  return `${createdAt}_${durationMs}_${blob.size}_${id}.${extensionFor(mimeType)}`;
}

/** @param {FileSystemDirectoryHandle} directory @returns {Promise<Recording[]>} */
export async function listFiles(directory) {
  /** @type {Recording[]} */
  const files = [];
  for await (const entry of directory.values()) {
    if (entry.kind !== 'file') continue;
    const match = /^(\d{13})_(\d+)_(\d+)_([a-f0-9-]{36})\.(webm|ogg)$/.exec(entry.name);
    if (!match) continue;
    const [, timestamp, duration, size, id, ext] = match;
    const file = await entry.getFile();
    if (!file.size || file.size !== Number(size)) continue;
    const mimeType = 'audio/' + ext;
    files.push({ id, schemaVersion: 1, name: entry.name, createdAt: Number(timestamp),
      durationMs: Number(duration), mimeType, blob: file.slice(0, file.size, mimeType) });
  }
  return files;
}

/** @param {Recording} [recording] @returns {Promise<void>} */
export async function runWriter(recording) {
  const bytes = await recording?.blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./writer.js', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => finish('Workerの応答がタイムアウトしました。'), recording ? 30000 : 5000);
    /** @param {true | string} result */
    function finish(result) {
      clearTimeout(timer);
      worker.terminate();
      if (result === true) resolve();
      else reject(new Error(result));
    }
    worker.onmessage = event => finish(event.data);
    worker.onerror = event => finish(event.message || 'Workerを起動できませんでした。');
    worker.postMessage({ folder, name: recording && fileName(recording), bytes }, bytes ? [bytes] : []);
  });
}

export async function openDirectory() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(folder, { create: true });
}
