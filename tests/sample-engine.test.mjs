import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceThrottleTransientGate, createThrottleTransientGate, preloadEngineAudio, resolveInitialRpmLayerIndices, resolveMechanicalGain, resolveRpmLayerLoadGains, resolveRpmLayerMix, resolveSingleLoopRate, resolveThrottleTransientWindow, resolveTrafficRpmLayerMix } from '../lib/sample-engine.ts';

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

test('LFA 机械层在低转介入时连续跟随转速，拥堵模式保留高转声线', () => {
  const layers = [
    { url: '/idle.wav', anchorRpm: 800, playbackRate: [0.9, 2.3] },
    { url: '/2000.wav', anchorRpm: 2000, playbackRate: [0.68, 1.7], crossfadeFromPreviousRpm: [1250, 1450] },
    { url: '/8000.wav', anchorRpm: 8000, playbackRate: [1500 / 8000, 1.25], trafficMinimumRate: 0.42, crossfadeFromPreviousRpm: [1500, 2500] },
  ];
  const mix = resolveRpmLayerMix(2100, layers);

  assert.ok(mix[2].weight > mix[1].weight);
  assert.equal(mix[0].weight, 0);
  for (const rpm of [1500, 1900, 2100, 2500, 3000, 3400]) {
    const highLayer = resolveRpmLayerMix(rpm, layers)[2];
    assert.ok(Math.abs(highLayer.playbackRate * 8000 - rpm) < 1);
  }
  assert.equal(resolveTrafficRpmLayerMix(2100, 4, layers)[2].playbackRate, 0.42);
});

test('每层响度修正使用分贝换算且不改变等功率权重', () => {
  const mix = resolveRpmLayerMix(2000, [{ url: '/quiet.wav', anchorRpm: 2000, trimDb: 20 }]);

  assert.equal(mix[0].weight, 1);
  assert.ok(Math.abs(mix[0].gain - 10) < 1e-12);
});

test('没有转速层时返回空混音', () => {
  assert.deepEqual(resolveRpmLayerMix(3000, []), []);
});

test('拥堵模式停车只用怠速层，移动后直接使用最高机械层', () => {
  const layers = [
    { url: '/idle.wav', anchorRpm: 800, playbackRate: [0.9, 2.2] },
    { url: '/low.wav', anchorRpm: 2000, playbackRate: [0.68, 1.6] },
    { url: '/mid.wav', anchorRpm: 4000, playbackRate: [0.72, 1.4] },
    { url: '/high.wav', anchorRpm: 6500, playbackRate: [0.75, 1.28] },
  ];
  const stopped = resolveTrafficRpmLayerMix(800, 0, layers);
  const creeping = resolveTrafficRpmLayerMix(1600, 2, layers);
  const moving = resolveTrafficRpmLayerMix(2000, 5, layers);
  const city = resolveTrafficRpmLayerMix(3000, 30, layers);
  const arterial = resolveTrafficRpmLayerMix(4000, 80, layers);
  const lowerGearAtArterialSpeed = resolveTrafficRpmLayerMix(6000, 80, layers);
  const highway = resolveTrafficRpmLayerMix(5000, 160, layers);
  const shifting = resolveTrafficRpmLayerMix(4000, 80, layers, true);

  assert.deepEqual(stopped.map((layer) => layer.weight), [1, 0, 0, 0]);
  assert.equal(creeping[1].weight, 0);
  assert.equal(creeping[2].weight, 0);
  assert.ok(creeping[0].weight > 0 && creeping[3].weight > 0);
  assert.deepEqual(moving.map((layer) => Math.round(layer.weight)), [0, 0, 0, 1]);
  assert.ok(moving[3].playbackRate > 0.75);
  assert.ok(city[3].playbackRate < arterial[3].playbackRate);
  assert.ok(arterial[3].playbackRate < highway[3].playbackRate);
  assert.ok(lowerGearAtArterialSpeed[3].playbackRate > arterial[3].playbackRate);
  assert.ok(highway[3].playbackRate < 1.28);
  assert.ok(shifting[3].playbackRate < arterial[3].playbackRate);
});

test('普通模式换挡时发动机循环音高短暂回落', () => {
  const running = resolveRpmLayerMix(5000, twoLayers);
  const shifting = resolveRpmLayerMix(5000, twoLayers, 0.9);

  assert.ok(shifting[1].playbackRate < running[1].playbackRate);
});

test('单转速采样低转补油时音高连续上升，中高转回到录音倍率', () => {
  for (const carAudio of [false, true]) {
    const rate = (rpm) => resolveSingleLoopRate(rpm, 5000, carAudio, false);
    assert.ok(rate(780) < rate(1200));
    assert.ok(rate(1200) < rate(1550));
    assert.ok(rate(1550) < rate(2300));
    assert.equal(rate(5000), 1);
    assert.equal(rate(9000), carAudio ? 1.42 : 1.55);
    assert.ok(resolveSingleLoopRate(5000, 5000, carAudio, true) < rate(5000));
  }
});

test('负载与滑行录音按照油门做等功率交叉混音', () => {
  const idle = resolveRpmLayerLoadGains(0.8, 0, true, -6);
  const halfLoad = resolveRpmLayerLoadGains(0.8, 0.5, true, -6);
  const fullLoad = resolveRpmLayerLoadGains(0.8, 1, true, -6);

  assert.equal(idle.loadGain, 0);
  assert.ok(Math.abs(idle.coastGain - 0.8 * Math.pow(10, -6 / 20)) < 1e-12);
  assert.ok(Math.abs(halfLoad.loadGain - 0.8 / Math.sqrt(2)) < 1e-12);
  assert.ok(halfLoad.coastGain > 0);
  assert.equal(fullLoad.loadGain, 0.8);
  assert.equal(fullLoad.coastGain, 0);
  assert.deepEqual(resolveRpmLayerLoadGains(0.8, 0, false), { loadGain: 0.8, coastGain: 0 });
});

test('机械声在 10、80 和 120 公里分段平滑增强', () => {
  const tuning = { trimDb: 5, speedBoost: true };

  assert.equal(resolveMechanicalGain(0, undefined), 1);
  assert.ok(Math.abs(resolveMechanicalGain(10, tuning) - Math.pow(10, 5 / 20)) < 1e-12);
  assert.ok(resolveMechanicalGain(20, tuning) < resolveMechanicalGain(100, tuning));
  assert.ok(resolveMechanicalGain(100, tuning) < resolveMechanicalGain(140, tuning));
  assert.ok(Math.abs(resolveMechanicalGain(200, tuning) - Math.pow(10, 9 / 20)) < 1e-12);
});

test('首次加载只选择当前转速真正需要的循环层', () => {
  assert.deepEqual(resolveInitialRpmLayerIndices(2900, twoLayers), [0]);
  assert.deepEqual(resolveInitialRpmLayerIndices(3250, twoLayers), [0, 1]);
  assert.deepEqual(resolveInitialRpmLayerIndices(9000, twoLayers), [1]);
  assert.deepEqual(resolveInitialRpmLayerIndices(900, []), []);
  assert.deepEqual(resolveInitialRpmLayerIndices(900, [
    { url: '/idle.wav', anchorRpm: 800 },
    { url: '/middle.wav', anchorRpm: 3000 },
    { url: '/high.wav', anchorRpm: 6500 },
  ], 'idle-high'), [0, 2]);
});

test('预加载复用请求且不会提前下载当前转速不需要的高转层', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    if (typeof url !== 'string') {
      throw new TypeError('测试预期收到字符串 URL');
    }
    requestedUrls.push(url);
    return new Response(new ArrayBuffer(8), { status: 200 });
  };

  const options = {
    rpmLayers: [
      { url: '/cache-low.wav', coastUrl: '/cache-low-off.wav', anchorRpm: 2000 },
      { url: '/cache-high.wav', anchorRpm: 8000, crossfadeFromPreviousRpm: [3000, 3500] },
    ],
    throttleTransient: { url: '/cache-throttle.wav' },
    initialRpm: 1200,
  };
  try {
    await Promise.all([preloadEngineAudio(options), preloadEngineAudio(options)]);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(
    requestedUrls.sort((left, right) => left.localeCompare(right)),
    ['/cache-low-off.wav', '/cache-low.wav', '/cache-throttle.wav'],
  );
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

test('保持油门换挡不会重复触发起音，真实收油后仍可再次触发', () => {
  const idle = advanceThrottleTransientGate(createThrottleTransientGate(), 0, 0);
  const press = advanceThrottleTransientGate(idle.state, 0.55, 0.1);
  const cut = advanceThrottleTransientGate(press.state, 0.04, 1, true);
  const restored = advanceThrottleTransientGate(cut.state, 0.55, 1.16);
  const released = advanceThrottleTransientGate(restored.state, 0, 1.2);
  assert.equal(press.trigger, true);
  assert.equal(cut.trigger, false);
  assert.equal(restored.trigger, false);
  assert.equal(advanceThrottleTransientGate(released.state, 0.55, 1.3).trigger, true);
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
