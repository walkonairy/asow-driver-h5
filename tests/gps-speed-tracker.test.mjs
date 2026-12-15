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

test('加速中丢失定位时声浪回到最后一次实测车速，恢复时丢弃旧加速度', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(40, 0));
  tracker.acceptFix(sensorFix(60, 1000));
  let dynamics;
  for (let time = 1020; time <= 7000; time += 20) {
    dynamics = tracker.tick(0.02, time);
    assert.ok(dynamics.audioSpeedKmh <= 65.01);
  }
  assert.ok(Math.abs(dynamics.audioSpeedKmh - 60) < 0.1);
  assert.equal(dynamics.accelerationMs2, 0);
  assert.equal(dynamics.isStale, true);
  const measurement = tracker.acceptFix(sensorFix(35, 7040));
  assert.equal(measurement.displaySpeedKmh, 35);
  const recovered = advance(tracker, 7040, 800);
  assert.ok(Math.abs(recovered.audioSpeedKmh - 35) < 0.1);
  assert.equal(recovered.accelerationMs2, 0);
  assert.equal(recovered.isStale, false);
});

test('一秒一报的匀加速不会被声浪追赶过程放大', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(30, 0));
  for (let i = 1; i <= 5; i++) {
    tracker.acceptFix(sensorFix(30 + 4 * i, i * 1000));
    for (let elapsed = 20; elapsed <= 1000; elapsed += 20) {
      const dynamics = tracker.tick(0.02, i * 1000 + elapsed);
      assert.ok(dynamics.accelerationMs2 > 0 && dynamics.accelerationMs2 <= 4 / 3.6 + 0.01);
    }
  }
});

test('定位回报静止时清除上次加速趋势', () => {
  const tracker = new GpsSpeedTracker();
  tracker.acceptFix(sensorFix(0, 0));
  tracker.acceptFix(sensorFix(15, 1000));
  advance(tracker, 1000, 1000);
  tracker.acceptFix(sensorFix(0, 2000));
  const stopped = advance(tracker, 2000, 1000);
  assert.ok(stopped.audioSpeedKmh < 0.01);
  assert.equal(stopped.accelerationMs2, 0);
});
