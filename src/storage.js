/**
 * @typedef {object} Recording
 * @property {string} id
 * @property {number} schemaVersion
 * @property {string} name
 * @property {number} createdAt
 * @property {number} durationMs
 * @property {string} mimeType
 * @property {Blob} blob
 */

/** @returns {Promise<IDBDatabase>} */
export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('audio-recorder', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('recordings', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('別のタブを閉じてから開き直してください。'));
  });
}

/** @param {IDBDatabase} db @param {Recording} recording @returns {Promise<void>} */
export function saveRecording(db, recording) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('recordings', 'readwrite');
    const request = transaction.objectStore('recordings').put(recording);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('保存できませんでした。'));
  });
}

/** @param {IDBDatabase} db @returns {Promise<Recording[]>} */
export function listRecordings(db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('recordings', 'readonly');
    const request = transaction.objectStore('recordings').getAll();
    transaction.oncomplete = () => resolve(request.result.sort(
      (/** @type {Recording} */ a, /** @type {Recording} */ b) => b.createdAt - a.createdAt,
    ));
    transaction.onabort = () => reject(transaction.error);
    request.onerror = () => reject(request.error);
  });
}
