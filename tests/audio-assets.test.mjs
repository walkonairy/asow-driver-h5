import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { prepareLoop } from '../lib/sample-engine.ts';

const lfaFiles = ['lfa-v10-idle.wav', 'lfa-v10-2000.wav', 'lfa-v10-8000.wav'];

function readPcmWav(fileName) {
  const buffer = readFileSync(new URL(`../public/audio/${fileName}`, import.meta.url));
  let format;
  let audio;

  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ') format = buffer.subarray(start, start + size);
    if (id === 'data') audio = buffer.subarray(start, start + size);
    offset = start + size + (size & 1);
  }

  assert.ok(format && audio, `${fileName} 缺少 WAV 音频块`);
  const formatTag = format.readUInt16LE(0) === 0xfffe ? format.readUInt16LE(24) : format.readUInt16LE(0);
  const channels = format.readUInt16LE(2);
  const sampleRate = format.readUInt32LE(4);
  const blockAlign = format.readUInt16LE(12);
  const bitsPerSample = format.readUInt16LE(14);
  assert.equal(formatTag, 1);
  assert.equal(blockAlign, channels * bitsPerSample / 8);
  return { audio, blockAlign, sampleRate, channels, bitsPerSample };
}

function edgeRms(audio, offset, byteLength) {
  let sumOfSquares = 0;
  let sampleCount = 0;
  for (let index = offset; index < offset + byteLength; index += 3) {
    let sample = audio.readUIntLE(index, 3);
    if (sample & 0x800000) sample -= 0x1000000;
    const normalized = sample / 0x800000;
    sumOfSquares += normalized * normalized;
    sampleCount += 1;
  }
  return Math.sqrt(sumOfSquares / sampleCount);
}

test('LFA 循环音频保持无损规格且首尾响度连续', () => {
  for (const fileName of lfaFiles) {
    const { audio, blockAlign, sampleRate, bitsPerSample } = readPcmWav(`premium-demo/${fileName}`);
    assert.equal(sampleRate, 96000);
    assert.equal(bitsPerSample, 24);
    const windowBytes = Math.round(sampleRate * 0.02) * blockAlign;
    const startRms = edgeRms(audio, 0, windowBytes);
    const endRms = edgeRms(audio, audio.length - windowBytes, windowBytes);
    const edgeRatio = Math.max(startRms, endRms) / Math.min(startRms, endRms);

    assert.ok(audio.length / blockAlign / sampleRate > 1.5);
    assert.ok(edgeRatio < 1.15, `${fileName} 的循环首尾响度差异过大：${edgeRatio.toFixed(3)}`);
  }
});

function spliceRecording(fileName) {
  const { audio, blockAlign, sampleRate, channels, bitsPerSample } = readPcmWav(fileName);
  const bytes = bitsPerSample / 8;
  const length = audio.length / blockAlign;
  const pcm = Array.from({ length: channels }, (_, channel) =>
    Float32Array.from({ length }, (_, frame) => audio.readIntLE(frame * blockAlign + channel * bytes, bytes) / 2 ** (bitsPerSample - 1)));
  const end = Math.round(sampleRate * prepareLoop({
    length, sampleRate, duration: length / sampleRate, numberOfChannels: channels,
    getChannelData: (channel) => pcm[channel],
  }));
  // Interpolation on either side of the wrap should see consecutive original
  // samples, including the slope, at every playback rate and in both channels.
  assert.ok(end < length && end > length - sampleRate * 0.04);
  for (let c = 0; c < channels; c++) {
    for (let i = -4; i <= 4; i++) {
      const original = audio.readIntLE((end + i) * blockAlign + c * bytes, bytes) / 2 ** (bitsPerSample - 1);
      assert.equal(pcm[c][i < 0 ? end + i : i], original, fileName);
    }
  }
  return end;
}

test('英伦 V6 和美式 GT V8 回绕时波形连续', () => {
  spliceRecording('free-demo/sc-lynx-220.wav');
  spliceRecording('free-demo/sc-fmc-gt4.wav');
});

test('双转子的负载与滑行立体声循环保持相同周期', () => {
  const loadEnd = spliceRecording('unity-free/rotary-x8/med_on.wav');
  const coastEnd = spliceRecording('unity-free/rotary-x8/med_off.wav');
  assert.equal(loadEnd, coastEnd);
});
