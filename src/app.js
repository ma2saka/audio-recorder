import { detectBrowser, selectMimeType, extensionFor } from './platform.js';
import { openDatabase, saveRecording, listRecordings } from './storage.js';
import { formatSize, quotaLabel } from './capacity.js';
import { attachPlayback } from './playback.js';

import { listFiles, openDirectory, runWriter } from './opfs.js';

const destination = document.querySelector('#destination');
const idb = document.querySelector('#idb');
const opfs = document.querySelector('#opfs');
const availability = document.querySelector('#availability');
if (!(destination instanceof HTMLFieldSetElement) || !(idb instanceof HTMLInputElement) ||
    !(opfs instanceof HTMLInputElement) || !availability) throw new Error('保存先を選択できません。');
const picker = { destination, idb, opfs, availability };
const preference = 'audio-recorder.destination';
destination.onchange = () => {
  try { localStorage.setItem(preference, picker.opfs.checked ? 'OPFS' : 'IndexedDB'); }
  catch { picker.availability.textContent = '保存先の選択はこのページを閉じるまで有効です。'; }
};

/** @param {unknown} error */
function detail(error) {
  if (error instanceof Error) return error.name === 'Error' ? error.message : `${error.name} — ${error.message}`;
  return String(error);
}

/** @type {FileSystemDirectoryHandle | undefined} */
let directory;
const MAX_DURATION_MS = 180_000;
const AUDIO_BITS_PER_SECOND = 24_000;
const button = document.querySelector('#record');
const retry = document.querySelector('#retry');
const status = document.querySelector('#status');
const remaining = document.querySelector('#remaining');
const list = document.querySelector('#recordings');
const empty = document.querySelector('#empty');
const count = document.querySelector('#count');
const total = document.querySelector('#total');
const quota = document.querySelector('#quota');
const host = document.querySelector('#host');
if (!total || !quota || !host) throw new Error('保存先の表示欄がありません。');
host.textContent = location.host;
const browserLabel = document.querySelector('#browser');
if (!(button instanceof HTMLButtonElement) || !(retry instanceof HTMLButtonElement) ||
    !status || !remaining || !list || !(empty instanceof HTMLElement) || !count || !browserLabel) {
  throw new Error('画面の要素がありません。');
}
const ui = { button, retry, status, remaining, list, empty, count, browserLabel, total, quota };
const browser = detectBrowser(navigator.userAgent, navigator.maxTouchPoints);
const platformName = { android: 'Android', ios: 'iOS / iPadOS', other: 'PC / その他' };
ui.browserLabel.textContent = `${browser.name} · ${platformName[browser.platform]}`;

/** @type {IDBDatabase | undefined} */
let database;
/** @type {MediaRecorder | undefined} */
let recorder;
/** @type {import('./storage.js').Recording | undefined} */
let pending;
/** @type {'idle' | 'starting' | 'recording' | 'saving' | 'unsaved'} */
let state = 'idle';
/** @type {Array<() => void>} */
const releasePlayers = [];
let startedAt = 0;
let elapsedMs = 0;
let timeout = 0;
let interval = 0;
let stopReason = '';
let hiddenDuringStart = false;

/** @param {number} ms */
function clock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** @param {string} message */
function setStatus(message) { ui.status.textContent = message; }

async function renderList() {
  const [indexed, files] = await Promise.allSettled([
    database ? listRecordings(database) : [],
    directory ? listFiles(directory) : [],
  ]);
  const recordings = [
    ...(indexed.status === 'fulfilled' ? indexed.value : []).map(item => ({ ...item, store: 'IndexedDB' })),
    ...(files.status === 'fulfilled' ? files.value : []).map(item => ({ ...item, store: 'OPFS' })),
  ].sort((a, b) => b.createdAt - a.createdAt);
  const issues = [];
  if (indexed.status === 'rejected') issues.push('IndexedDB · ' + detail(indexed.reason));
  if (files.status === 'rejected') issues.push('OPFS · ' + detail(files.reason));
  ui.empty.textContent = issues.length ? '一覧の一部を取得できません。' + issues.join(' / ') : 'まだ録音はありません。';
  for (const release of releasePlayers) release();
  releasePlayers.length = 0;
  ui.list.replaceChildren();
  ui.empty.hidden = recordings.length > 0 && !issues.length;
  ui.count.textContent = `${recordings.length}件`;
  ui.total.textContent = formatSize(recordings.reduce((sum, item) => sum + item.blob.size, 0));
  void quotaLabel(() => navigator.storage.estimate()).then(label => {
    ui.quota.textContent = label;
  });
  for (const recording of recordings) {
    const item = document.createElement('li');
    const name = document.createElement('p');
    name.className = 'filename';
    name.textContent = recording.name;
    const metadata = document.createElement('p');
    metadata.className = 'metadata';
    metadata.textContent = `${new Date(recording.createdAt).toLocaleString('ja-JP')} · 経過 ${clock(recording.durationMs)} · ${formatSize(recording.blob.size)} · Opus · ${recording.store}`;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.setAttribute('aria-label', recording.name);
    const message = document.createElement('div');
    message.setAttribute('role', 'status');
    releasePlayers.push(attachPlayback(audio, recording.blob, message));
    item.append(name, metadata, audio, message);
    ui.list.append(item);
  }
}

async function persist() {
  if (!pending) return;
  const target = picker.opfs.checked ? 'OPFS' : 'IndexedDB';
  picker.destination.disabled = true;
  state = 'saving';
  ui.retry.disabled = true;
  setStatus('保存しています…');
  try {
    if (target === 'OPFS') await runWriter(pending);
    else if (database) await saveRecording(database, pending);
    else throw new Error('データベースに接続できません。');
  } catch (error) {
    picker.destination.disabled = false;
    state = 'unsaved';
    ui.retry.hidden = false;
    ui.retry.disabled = false;
    ui.button.textContent = '未保存';
    setStatus(`${target}への保存に失敗しました。
${detail(error)}
ページを閉じずに再試行してください。保存先も変更できます。`);
    return;
  }
  pending = undefined;
  state = 'idle';
  ui.retry.hidden = true;
  ui.button.disabled = false;
  ui.button.textContent = '録音する';
  picker.destination.disabled = false;
  setStatus(`${stopReason}${target}に保存しました。`);
  try { await renderList(); }
  catch (error) { setStatus('保存後の一覧更新に失敗しました。' + detail(error)); }
}

/** @param {string} [reason] */
function stop(reason = '') {
  if (state !== 'recording' || !recorder) return;
  elapsedMs = Date.now() - startedAt;
  stopReason = reason;
  state = 'saving';
  window.clearTimeout(timeout);
  window.clearInterval(interval);
  ui.remaining.textContent = clock(MAX_DURATION_MS - elapsedMs);
  ui.button.disabled = true;
  ui.button.textContent = '保存中…';
  ui.button.dataset.recording = 'false';
  setStatus('録音を停止しています…');
  if (recorder.state !== 'inactive') recorder.stop();
}

async function start() {
  picker.destination.disabled = true;
  state = 'starting';
  hiddenDuringStart = false;
  ui.button.disabled = true;
  ui.remaining.textContent = '3:00';
  setStatus('マイクの使用を許可してください。');
  /** @type {MediaStream | undefined} */
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    if (document.hidden || hiddenDuringStart) {
      throw new Error('ページを表示したまま、もう一度録音してください。');
    }
    const mimeType = selectMimeType(browser.platform, mime => MediaRecorder.isTypeSupported(mime));
    if (!mimeType) throw new Error('このブラウザはOpus録音に対応していません。');
    const currentStream = stream;
    const current = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
    recorder = current;
    /** @type {Blob[]} */
    const chunks = [];
    const createdAt = Date.now();
    current.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
    current.onerror = () => stop('録音が中断されました。取得できた音声を');
    current.onstop = async () => {
      if (state === 'recording') stop('マイクが停止しました。');
      for (const track of currentStream.getTracks()) track.stop();
      recorder = undefined;
      const actualMime = chunks[0]?.type || current.mimeType || mimeType;
      const blob = new Blob(chunks, { type: actualMime });
      if (!blob.size) {
        picker.destination.disabled = false;
        state = 'idle';
        ui.button.disabled = false;
        ui.button.textContent = '録音する';
        setStatus('音声を取得できませんでした。もう一度録音してください。');
        return;
      }
      const id = crypto.randomUUID();
      pending = {
        id, schemaVersion: 1, createdAt, durationMs: elapsedMs, mimeType: actualMime, blob,
        name: `recording-${new Date(createdAt).toISOString().replaceAll(':', '-')}-${id.slice(0, 8)}.${extensionFor(actualMime)}`,
      };
      await persist();
    };
    for (const track of stream.getAudioTracks()) {
      track.onended = () => stop('マイクが停止しました。');
    }
    current.start(1000);
    startedAt = Date.now();
    state = 'recording';
    stopReason = '';
    ui.button.disabled = false;
    ui.button.textContent = '停止して保存';
    ui.button.dataset.recording = 'true';
    setStatus('録音中 · Opus / モノラル / 24 kbps指定');
    timeout = window.setTimeout(() => stop('3分になりました。'), MAX_DURATION_MS);
    interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      ui.remaining.textContent = clock(MAX_DURATION_MS - elapsed);
      if (elapsed >= MAX_DURATION_MS) stop('3分になりました。');
    }, 250);
  } catch (error) {
    if (stream) for (const track of stream.getTracks()) track.stop();
    picker.destination.disabled = false;
    state = 'idle';
    ui.button.disabled = false;
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError') setStatus('マイクの使用が許可されていません。ブラウザの設定で許可してください。');
    else if (name === 'NotFoundError') setStatus('マイクが見つかりません。');
    else if (name === 'NotReadableError') setStatus('マイクを使用できません。他のアプリで使用していないか確認してください。');
    else setStatus(error instanceof Error ? error.message : '録音を開始できませんでした。');
  }
}

ui.button.addEventListener('click', () => {
  if (state === 'recording') stop();
  else if (state === 'idle') void start();
});
ui.retry.addEventListener('click', () => { void persist(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenDuringStart = true;
  } else if (state === 'recording' && Date.now() - startedAt >= MAX_DURATION_MS) {
    stop('3分を経過したため停止しました。');
  }
});
window.addEventListener('beforeunload', event => {
  if (state !== 'idle') { event.preventDefault(); event.returnValue = ''; }
});

async function initialize() {
  try {
    const [db, folder, writer] = await Promise.allSettled([openDatabase(), openDirectory(), runWriter()]);
    const problems = [];
    if (db.status === 'fulfilled') database = db.value;
    else problems.push('IndexedDBを開けません。' + detail(db.reason));
    if (folder.status === 'fulfilled') directory = folder.value;
    else problems.push('OPFSを開けません。' + detail(folder.reason));
    if (directory && writer.status === 'rejected') problems.push('OPFSに保存できません。' + detail(writer.reason));
    picker.availability.textContent = problems.join(' / ');
    picker.idb.disabled = !database;
    picker.opfs.disabled = !directory || writer.status === 'rejected';
    let preferFiles = false;
    try { preferFiles = localStorage.getItem(preference) === 'OPFS'; }
    catch { /* 保存先の設定が利用できない場合は初期値を使う。 */ }
    if (!picker.opfs.disabled && (preferFiles || !database)) picker.opfs.checked = true;
    else picker.idb.checked = true;
    await renderList();
    if (!database && picker.opfs.disabled) throw new Error('利用できる保存先がありません。');
    picker.destination.disabled = false;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('録音にはHTTPSでのアクセスが必要です（開発時はlocalhostも利用できます）。');
    }
    if (typeof MediaRecorder === 'undefined' || !selectMimeType(browser.platform, mime => MediaRecorder.isTypeSupported(mime))) {
      throw new Error('このブラウザはOpus録音に対応していません。iPhone / iPadはSafari 18.4以降をご利用ください。');
    }
    ui.button.disabled = false;
    setStatus('録音できます。');
  } catch (error) {
    setStatus(error instanceof Error ? error.message : '端末内の保存先を利用できません。ブラウザの設定を確認してください。');
  }
}
void initialize();
