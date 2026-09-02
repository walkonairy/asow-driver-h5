import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceThrottleTransientGate, createThrottleTransientGate, resolveRpmLayerMix, resolveThrottleTransientWindow } from '../lib/sample-engine.ts';

const twoLayers = [
  { url: '/low.wav', anchorRpm: 2000, trimDb: 2, playbackRate: [0.68, 1.7] },
  { url: '/high.wav', anchorRpm: 8000, trimDb: -3.3, playbackRate: [0.42, 1.25], crossfadeFromPreviousRpm: [3000, 3500] },
];

test('多转速声浪在交叉区前后只播放对应单层', () => {
  assert.deepEqual(resolveRpmLayerMix(2900, twoLayers).map((layer) => layer.weight), [1, 0]);
  assert.deepEqual(resolveRpmLayerMix(3600, twoLayers).map((layer) => layer.weight), [0, 1]);
});

test('交叉区采用等功率混音且最多两层同时发声', () => {
  const threeLayers = [
    ...twoLayers,
    { url: '/higher.wav', anchorRpm: 9000, crossfadeFromPreviousRpm: [8200, 8800] },
  ];
  const mix = resolveRpmLayerMix(3250, threeLayers);
  const power = mix.reduce((sum, layer) => sum + layer.weight ** 2, 0);

  assert.ok(Math.abs(power - 1) < 1e-12);
  assert.equal(mix.filter((layer) => layer.weight > 0).length, 2);
  assert.equal(mix[2].weight, 0);
});

test('播放速率遵守每层独立上下限', () => {
  const lowRpm = resolveRpmLayerMix(100, twoLayers);
  const highRpm = resolveRpmLayerMix(20000, twoLayers);

  assert.equal(lowRpm[0].playbackRate, 0.68);
  assert.equal(lowRpm[1].playbackRate, 0.42);
  assert.equal(highRpm[0].playbackRate, 1.7);
  assert.equal(highRpm[1].playbackRate, 1.25);
});

test('真实怠速层覆盖低速区，不再直接极端降速 2000 转录音', () => {
  const layers = [
    { url: '/idle.wav', anchorRpm: 600, playbackRate: [0.9, 2.3] },
    { url: '/2000.wav', anchorRpm: 2000, playbackRate: [0.68, 1.7], crossfadeFromPreviousRpm: [1250, 1450] },
    { url: '/8000.wav', anchorRpm: 8000, playbackRate: [0.42, 1.25], crossfadeFromPreviousRpm: [3000, 3500] },
  ];

  const idleMix = resolveRpmLayerMix(1000, layers);
  assert.deepEqual(idleMix.map((layer) => layer.weight), [1, 0, 0]);
  assert.ok(idleMix[0].playbackRate > 0.9);
  assert.equal(idleMix[1].playbackRate, 0.68);
});

test('怠速层与 2000 转层交叉时有效音高保持连续', () => {
  const layers = [
    { url: '/idle.wav', anchorRpm: 600, playbackRate: [0.9, 2.3] },
    { url: '/2000.wav', anchorRpm: 2000, playbackRate: [0.68, 1.7], crossfadeFromPreviousRpm: [1250, 1450] },
  ];
  const mix = resolveRpmLayerMix(1350, layers);
  const active = mix.map((layer, index) => ({ ...layer, effectiveRpm: layer.playbackRate * layers[index].anchorRpm }));
  const mismatch = Math.abs(active[0].effectiveRpm - active[1].effectiveRpm) / 1350;

  assert.ok(active.every((layer) => layer.weight > 0));
  assert.ok(mismatch < 0.02);
});

test('每层响度修正使用分贝换算且不改变等功率权重', () => {
  const mix = resolveRpmLayerMix(2000, [{ url: '/quiet.wav', anchorRpm: 2000, trimDb: 20 }]);

  assert.equal(mix[0].weight, 1);
  assert.ok(Math.abs(mix[0].gain - 10) < 1e-12);
});

test('没有转速层时返回空混音', () => {
  assert.deepEqual(resolveRpmLayerMix(3000, []), []);
});

test('油门瞬态首帧只同步负载，切换车型时不会误触发', () => {
  const result = advanceThrottleTransientGate(createThrottleTransientGate(), 0.8, 1);

  assert.equal(result.trigger, false);
  assert.equal(result.state.armed, false);
  assert.equal(result.state.previousLoad, 0.8);
});

test('油门负载越过阈值时只触发一次机械起音', () => {
  const initialized = advanceThrottleTransientGate(createThrottleTransientGate(), 0, 0).state;
  const triggered = advanceThrottleTransientGate(initialized, 0.22, 1);
  const sustained = advanceThrottleTransientGate(triggered.state, 0.75, 1.1);

  assert.equal(triggered.trigger, true);
  assert.ok(triggered.strength >= 0.55 && triggered.strength <= 1);
  assert.equal(sustained.trigger, false);
});

test('油门降到重置阈值后才允许下一次机械起音', () => {
  let state = advanceThrottleTransientGate(createThrottleTransientGate(), 0, 0).state;
  state = advanceThrottleTransientGate(state, 0.4, 1).state;
  const thresholdJitter = advanceThrottleTransientGate(state, 0.18, 1.2);
  const reset = advanceThrottleTransientGate(thresholdJitter.state, 0.1, 1.4);
  const secondPress = advanceThrottleTransientGate(reset.state, 0.5, 1.5);

  assert.equal(thresholdJitter.trigger, false);
  assert.equal(thresholdJitter.state.armed, false);
  assert.equal(reset.state.armed, true);
  assert.equal(secondPress.trigger, true);
});

test('油门瞬态冷却期间忽略快速重复踩踏', () => {
  let state = advanceThrottleTransientGate(createThrottleTransientGate(), 0, 0).state;
  state = advanceThrottleTransientGate(state, 0.4, 1).state;
  state = advanceThrottleTransientGate(state, 0, 1.1).state;
  const tooSoon = advanceThrottleTransientGate(state, 0.5, 1.2);
  state = advanceThrottleTransientGate(tooSoon.state, 0, 1.25).state;
  const afterCooldown = advanceThrottleTransientGate(state, 0.5, 1.4);

  assert.equal(tooSoon.trigger, false);
  assert.equal(afterCooldown.trigger, true);
});

test('油门瞬态可跳过素材弱起音且保留安全播放长度', () => {
  assert.deepEqual(resolveThrottleTransientWindow(0.72, 0.15), { startOffset: 0.15, duration: 0.57 });
  const clampedWindow = resolveThrottleTransientWindow(0.2, 10);
  assert.ok(Math.abs(clampedWindow.startOffset - 0.08) < 1e-12);
  assert.equal(clampedWindow.duration, 0.12);
  assert.deepEqual(resolveThrottleTransientWindow(0.72, -1), { startOffset: 0, duration: 0.72 });
});
