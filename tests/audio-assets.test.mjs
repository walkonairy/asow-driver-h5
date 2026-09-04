import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const lfaFiles = ['lfa-v10-idle.wav', 'lfa-v10-2000.wav', 'lfa-v10-8000.wav'];

function readPcm24Wav(fileName) {
  const buffer = readFileSync(new URL(`../public/audio/premium-demo/${fileName}`, import.meta.url));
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
  assert.equal(sampleRate, 96000);
  assert.equal(bitsPerSample, 24);
  assert.equal(blockAlign, channels * 3);
  return { audio, blockAlign, sampleRate };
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
    const { audio, blockAlign, sampleRate } = readPcm24Wav(fileName);
    const windowBytes = Math.round(sampleRate * 0.02) * blockAlign;
    const startRms = edgeRms(audio, 0, windowBytes);
    const endRms = edgeRms(audio, audio.length - windowBytes, windowBytes);
    const edgeRatio = Math.max(startRms, endRms) / Math.min(startRms, endRms);

    assert.ok(audio.length / blockAlign / sampleRate > 1.5);
    assert.ok(edgeRatio < 1.15, `${fileName} 的循环首尾响度差异过大：${edgeRatio.toFixed(3)}`);
  }
});
