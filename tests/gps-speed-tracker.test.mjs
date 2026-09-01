import assert from 'node:assert/strict';
import test from 'node:test';
import { GpsSpeedTracker } from '../lib/gps-speed-tracker.ts';

function sensorFix(speedKmh, timestampMs, overrides = {}) {
  return {
    latitude: 31.2304,
    longitude: 121.4737,
    sensorSpeedMs: speedKmh / 3.6,
    receivedAtMs: timestampMs,
    ...overrides,
  };
}

function advance(tracker, fromMs, durationMs) {
  let state;
  for (let elapsed = 40; elapsed <= durationMs; elapsed += 40) {
    state = tracker.tick(0.04, fromMs + elapsed);
  }
  return state;
}

test('仪表速度直接采用车机提供的原始速度', () => {
  const tracker = new GpsSpeedTracker();
  const measurement = tracker.acceptFix(sensorFix(100, 1000));

  assert.equal(measurement.displaySpeedKmh, 100);
  assert.equal(measurement.fixGapMs, null);
  assert.equal(measurement.source, 'sensor');
});

test('记录连续车速更新的实际时间间隔', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(60, 1000));
  const measurement = tracker.acceptFix(sensorFix(62, 1267));

  assert.equal(measurement.fixGapMs, 267);
});

test('车机明确报告零速时不会被坐标漂移覆盖', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(50, 1000));
  const measurement = tracker.acceptFix(sensorFix(0, 2000, { longitude: 121.4747 }));

  assert.equal(measurement.displaySpeedKmh, 0);
  assert.equal(measurement.source, 'sensor');
});

test('缺少车机速度时根据连续坐标计算速度', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(0, 1000, { latitude: 0, longitude: 0, sensorSpeedMs: null }));
  const measurement = tracker.acceptFix(sensorFix(0, 2000, { latitude: 0, longitude: 0.00025, sensorSpeedMs: null }));

  assert.equal(measurement.source, 'coordinates');
  assert.ok(measurement.displaySpeedKmh > 95 && measurement.displaySpeedKmh < 105);
});

test('快速加速时显示立即同步，声浪速度在两次定位之间继续追赶', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(0, 0));
  advance(tracker, 0, 1000);

  const measurement = tracker.acceptFix(sensorFix(100, 1000));
  const dynamics = advance(tracker, 1000, 200);

  assert.equal(measurement.displaySpeedKmh, 100);
  assert.ok(dynamics.audioSpeedKmh > 90);
  assert.ok(dynamics.accelerationMs2 > 0);
});

test('快速减速时声浪负载能在一个定位周期内转为减速', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(100, 0));
  advance(tracker, 0, 1000);
  tracker.acceptFix(sensorFix(35, 1000));

  const dynamics = advance(tracker, 1000, 200);

  assert.ok(dynamics.audioSpeedKmh < 45);
  assert.ok(dynamics.accelerationMs2 < 0);
});

test('长时间没有新定位时标记信号陈旧', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(60, 1000));

  const dynamics = tracker.tick(0.04, 4000);

  assert.equal(dynamics.isStale, true);
});
