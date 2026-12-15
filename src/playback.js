/** @param {Blob} blob */
export async function playbackCopy(blob) {
  return new Blob([await blob.arrayBuffer()], { type: blob.type.split(';')[0] });
}

/** @param {AudioBuffer} buffer */
export function toWav(buffer) {
  const { numberOfChannels, sampleRate, length } = buffer;
  const frameBytes = numberOfChannels * 2;
  const size = length * frameBytes;
  const data = new DataView(new ArrayBuffer(44 + size));
  data.setUint32(0, 0x52494646); // RIFF
  data.setUint32(4, 36 + size, true);
  data.setUint32(8, 0x57415645); // WAVE
  data.setUint32(12, 0x666d7420); // fmt
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, numberOfChannels, true);
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * frameBytes, true);
  data.setUint16(32, frameBytes, true);
  data.setUint16(34, 16, true);
  data.setUint32(36, 0x64617461); // data
  data.setUint32(40, size, true);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const samples = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const pcm = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768)));
      data.setInt16(44 + i * frameBytes + ch * 2, pcm, true);
    }
  }
  return new Blob([data], { type: 'audio/wav' });
}

/** @param {HTMLAudioElement} audio @param {Blob} blob @param {HTMLElement} message */
export function attachPlayback(audio, blob, message) {
  let url = URL.createObjectURL(blob);
  let attempt = 0;
  let disposed = false;
  audio.onerror = async () => {
    if (disposed || !audio.error) return;
    const code = audio.error.code;
    if (attempt >= 2) {
      message.textContent = `再生できません（エラー ${code}）。通話を終了してから再度お試しください。`;
      return;
    }
    attempt++;
    message.textContent = '再生用の音声を準備しています…';
    try {
      const copy = attempt === 1
        ? await playbackCopy(blob)
        : toWav(await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await blob.arrayBuffer()));
      if (disposed) return;
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(copy);
      audio.src = url;
      message.textContent = '再生方法を変更しました。もう一度再生を押してください。';
    } catch {
      message.textContent = `保存した音声を読み込めません（エラー ${code}、${blob.size} バイト）。`;
    }
  };
  audio.onplaying = () => { message.textContent = ''; };
  audio.src = url;
  return () => {
    disposed = true;
    audio.onerror = null;
    audio.pause();
    URL.revokeObjectURL(url);
  };
}
