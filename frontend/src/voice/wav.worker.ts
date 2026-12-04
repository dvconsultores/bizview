/** 16 kHz mono 16-bit PCM WAV encoder (feature 069 fallback path).
 *
 * Receives Float32 chunks at the AudioContext rate, averages each output sample over the input
 * window (downsample) and writes the 44-byte RIFF header. No DOM, no dependency.
 */

interface EncodeRequest {
  chunks: Float32Array[];
  sampleRate: number;
}

const TARGET = 16_000;

self.onmessage = (event: MessageEvent<EncodeRequest>) => {
  const { chunks, sampleRate } = event.data;
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  if (total === 0 || sampleRate <= 0) {
    (self as unknown as Worker).postMessage(null);
    return;
  }
  const ratio = sampleRate / TARGET;
  const outputLength = Math.max(1, Math.floor(total / ratio));
  const sums = new Float64Array(outputLength);
  const counts = new Uint32Array(outputLength);
  let sourceIndex = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i += 1) {
      const target = Math.min(outputLength - 1, Math.floor(sourceIndex / ratio));
      sums[target] += Math.max(-1, Math.min(1, chunk[i]));
      counts[target] += 1;
      sourceIndex += 1;
    }
  }
  const samples = new Int16Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    // Average each output window rather than decimate: fewer aliases in a voice clip.
    samples[i] = counts[i] === 0 ? 0 : Math.round((sums[i] / counts[i]) * 32767);
  }
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET, true);
  view.setUint32(28, TARGET * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  new Int16Array(buffer, 44, samples.length).set(samples);
  (self as unknown as Worker).postMessage(buffer, [buffer]);
};
