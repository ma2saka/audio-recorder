// Safari 18では専用Workerの同期APIを使ってOPFSに保存する。
/** @param {MessageEvent<{folder:string, name?:string, bytes?:ArrayBuffer}>} event */
self.onmessage = async ({ data: { folder, name, bytes } }) => {
  let step = '対応確認';
  try {
    if (!name || !bytes) {
      if (typeof FileSystemFileHandle.prototype.createSyncAccessHandle !== 'function') {
        throw new Error('同期書き込みに対応していません。');
      }
      postMessage(true);
      return;
    }
    step = 'ファイル作成';
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(folder);
    const file = await directory.getFileHandle(name, { create: true });
    step = '書き込み用に開く';
    const handle = await file.createSyncAccessHandle();
    try {
      step = '音声の書き込み';
      await handle.truncate(0);
      const count = handle.write(bytes, { at: 0 });
      if (count !== bytes.byteLength) throw new Error(`${bytes.byteLength} バイトのうち ${count} バイトしか保存できませんでした。`);
      step = '保存の確定';
      await handle.flush();
      step = 'ファイルを閉じる';
    } finally {
      await handle.close();
    }
    postMessage(true);
  } catch (error) {
    const detail = error instanceof Error ? `${error.name} — ${error.message}` : String(error);
    postMessage(`${step} · ${detail}`);
  }
};
