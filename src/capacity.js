const units = ['B', 'KB', 'MB', 'GB', 'TB'];

/** @param {number | undefined} bytes */
export function formatSize(bytes) {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '不明';
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${Number(bytes.toFixed(2))} ${units[unit]}`;
}

/** @param {(() => Promise<StorageEstimate>) | undefined} estimate */
export async function quotaLabel(estimate) {
  try {
    const result = await estimate?.();
    if (result && (result.usage !== undefined || result.quota !== undefined)) {
      return `${formatSize(result.usage)} / ${formatSize(result.quota)}`;
    }
  } catch {
    // サイトデータの見積もりを許可しないブラウザでも録音は利用できる。
  }
  return '取得できません';
}
