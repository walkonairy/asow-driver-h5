import assert from 'node:assert/strict';
import test from 'node:test';
import { applySimulationBrake, drivetrainRpm, isCarBrowser, selectAutomaticGear, shouldRestartGpsTracking, updatePowerDemand } from '../lib/driving-model.ts';

const profile = { idle: 850, redline: 9000, topSpeed: 315 };

test('识别特斯拉和 Qt 车机浏览器', () => {
  assert.equal(isCarBrowser('Mozilla/5.0 (X11; Linux) Tesla/2026.20'), true);
  assert.equal(isCarBrowser('Mozilla/5.0 QtCarBrowser'), true);
  assert.equal(isCarBrowser('Mozilla/5.0 Chrome/140 Mobile Safari'), false);
});

test('快速加速跨越多个挡位时直接选择合适挡位', () => {
  assert.equal(selectAutomaticGear(200, 1, 100, profile), 5);
  assert.ok(drivetrainRpm(200, 5, 100, profile) < profile.redline * 0.88);
});

test('快速减速后直接回到合适低挡', () => {
  assert.equal(selectAutomaticGear(50, 7, 0, profile), 2);
});

test('高负载时采用更积极的低挡', () => {
  const cruisingGear = selectAutomaticGear(50, 5, 10, profile);
  const accelerationGear = selectAutomaticGear(50, 5, 90, profile);

  assert.ok(accelerationGear < cruisingGear);
});

test('稳定速度处于合理转速区间时保持当前挡位', () => {
  assert.equal(selectAutomaticGear(110, 3, 35, profile), 3);
});

test('快速加速会短暂提高动力需求和目标转速', () => {
  const demand = updatePowerDemand(0, 7, 0.1);
  const steadyRpm = drivetrainRpm(50, 3, 100, profile);
  const accelerationRpm = drivetrainRpm(50, 3, 100, profile, 1);

  assert.ok(demand > 0.6);
  assert.ok(accelerationRpm > steadyRpm + profile.redline * 0.2);
});

test('轻微速度波动不会触发动力增强', () => {
  assert.equal(updatePowerDemand(0, 0.5, 1), 0);
});

test('正常松油缓慢释放动力需求而明显减速快速释放', () => {
  const coastingDemand = updatePowerDemand(1, 0, 0.1);
  const brakingDemand = updatePowerDemand(1, -3, 0.1);

  assert.ok(coastingDemand > 0.8);
  assert.ok(brakingDemand < 0.5);
});

test('GPS 只有连续二十秒没有新定位才重建监听', () => {
  assert.equal(shouldRestartGpsTracking(19999, 0, 0), false);
  assert.equal(shouldRestartGpsTracking(20000, 0, 0), true);
  assert.equal(shouldRestartGpsTracking(25000, 0, 10000), false);
  assert.equal(shouldRestartGpsTracking(30000, 0, 10000), true);
});

test('模拟刹车快速减速且不会产生负速度', () => {
  assert.equal(applySimulationBrake(100), 98.7);
  assert.equal(applySimulationBrake(300), 298.2);
  assert.equal(applySimulationBrake(0.5), 0);
});
