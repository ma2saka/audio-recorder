/** @typedef {'android' | 'ios' | 'other'} Platform */

/** @param {string} ua @param {number} [touchPoints] */
export function detectBrowser(ua, touchPoints = 0) {
  /** @type {Platform} */
  const platform = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1) ? 'ios' : 'other';
  let name = '不明なブラウザ';
  if (/SamsungBrowser\//.test(ua)) name = 'Samsung Internet';
  else if (/Edg(?:A|iOS)?\//.test(ua)) name = 'Edge';
  else if (/OPR\//.test(ua)) name = 'Opera';
  else if (/FxiOS\//.test(ua)) name = 'Firefox (iOS)';
  else if (/CriOS\//.test(ua)) name = 'Chrome (iOS)';
  else if (/Firefox\//.test(ua)) name = 'Firefox';
  else if (/Chrome\//.test(ua)) name = 'Chrome';
  else if (/Safari\//.test(ua)) name = platform === 'ios' ? 'Mobile Safari' : 'Safari';
  return { name, platform };
}

/** @param {Platform} platform @param {(mime: string) => boolean} supports */
export function selectMimeType(platform, supports) {
  const candidates = platform === 'ios'
    ? ['audio/webm;codecs=opus']
    : ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];
  return candidates.find(supports);
}

/** @param {string} mime */
export function extensionFor(mime) {
  return mime.startsWith('audio/ogg') ? 'ogg' : 'webm';
}
