import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceFreeRevRpm, advanceRpm, approachSimulationSpeed, compensateAudioSpeed, drivetrainRpm, frameDeltaSeconds, isCarBrowser, resolveEngineLoad, selectAutomaticGear, shouldRestartGpsTracking, updatePowerDemand } from '../lib/driving-model.ts';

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

test('自适应模式巡航时主动升挡降低转速', () => {
  assert.equal(selectAutomaticGear(110, 3, 35, profile), 4);
});

test('快速加速会短暂提高动力需求和目标转速', () => {
  const demand = updatePowerDemand(0, 7, 0.1);
  const steadyRpm = drivetrainRpm(50, 3, 100, profile);
  const accelerationRpm = drivetrainRpm(50, 3, 100, profile, 1);

  assert.ok(demand > 0.6);
  assert.ok(accelerationRpm > steadyRpm + profile.redline * 0.07);
  assert.ok(accelerationRpm < steadyRpm + profile.redline * 0.09);
});

test('加速度刚开始上升时提前建立动力需求', () => {
  const steadyAcceleration = updatePowerDemand(0, 0.9, 0.04, 0.9);
  const risingAcceleration = updatePowerDemand(0, 0.9, 0.04, 0);

  assert.ok(risingAcceleration > 0.2);
  assert.ok(risingAcceleration > steadyAcceleration);
});

test('LFA 高速巡航保持道路负载且减速时释放负载', () => {
  const cruisingLoad = resolveEngineLoad(10, 0, 100, 'adaptive', false, 0);
  const highSpeedLoad = resolveEngineLoad(10, 0, 120, 'adaptive', false, 0);
  const coastingLoad = resolveEngineLoad(0, 0, 100, 'adaptive', false, -1);

  assert.ok(cruisingLoad > 0.23 && cruisingLoad < 0.3);
  assert.ok(highSpeedLoad > cruisingLoad);
  assert.equal(coastingLoad, 0);
});

test('LFA 低速大油门保持在受控的机械声介入区', () => {
  const lfaProfile = { idle: 1000, redline: 9000, topSpeed: 325 };

  assert.ok(drivetrainRpm(10, 1, 100, lfaProfile, 1) > 1500);
  assert.ok(drivetrainRpm(15, 1, 100, lfaProfile, 1) < 2800);
  assert.ok(drivetrainRpm(20, 1, 100, lfaProfile, 1) < 3400);
});

test('所有声浪使用统一的自适应转速响应', () => {
  const rx8IncreaseRatio = (advanceRpm(900, 7000, 9000, 7, 0.04, 'adaptive') - 900) / 9000;
  const bmwIncreaseRatio = (advanceRpm(800, 6000, 6500, 7, 0.04, 'adaptive') - 800) / 6500;

  assert.ok(Math.abs(rx8IncreaseRatio - bmwIncreaseRatio) < 1e-12);
  assert.ok(rx8IncreaseRatio < 0.04);
});

test('转速响应使用真实经过时间且限制车机卡顿后的单次跳变', () => {
  const oneFrame = advanceRpm(1000, 7000, 9000, 3, 0.04, 'adaptive');
  const twoFrames = advanceRpm(oneFrame, 7000, 9000, 3, 0.04, 'adaptive');
  const combinedFrame = advanceRpm(1000, 7000, 9000, 3, 0.08, 'adaptive');

  assert.equal(twoFrames, combinedFrame);
  assert.equal(frameDeltaSeconds(1000, 1080), 0.08);
  assert.equal(frameDeltaSeconds(1000, 2000), 0.12);
});

test('平顺、自适应和激进模式依次提高转速追赶速度', () => {
  const smooth = advanceRpm(1000, 7000, 9000, 7, 0.04, 'smooth');
  const adaptive = advanceRpm(1000, 7000, 9000, 7, 0.04, 'adaptive');
  const aggressive = advanceRpm(1000, 7000, 9000, 7, 0.04, 'aggressive');

  assert.ok(smooth < adaptive);
  assert.ok(adaptive < aggressive);
});

test('原地补油在不同帧率下达到相同转速，松开后自然回落', () => {
  const rev = (rpm, held, seconds) => advanceFreeRevRpm(rpm, profile, held, seconds, 'adaptive');
  let rpm = profile.idle;
  for (let i = 0; i < 8; i++) rpm = rev(rpm, true, 0.02);
  const slowerFrames = rev(rev(profile.idle, true, 0.08), true, 0.08);
  assert.ok(rpm > profile.idle + 1000);
  assert.ok(Math.abs(rpm - slowerFrames) < 1);
  const falling = rev(rpm, false, 0.08);
  const lower = rev(falling, false, 0.08);
  assert.ok(rpm - falling > falling - lower);
  assert.ok(rev(lower, true, 0.02) > lower);
  for (let i = 0; i < 50; i++) rpm = rev(rpm, false, 0.04);
  assert.equal(rpm, profile.idle);
});

test('持续轰油逐渐靠近上限，再次按下从当前转速接续', () => {
  for (const mode of ['traffic', 'smooth', 'adaptive', 'aggressive']) {
    let rpm = profile.idle;
    for (let i = 0; i < 100; i++) {
      const next = advanceFreeRevRpm(rpm, profile, true, 0.02, mode);
      assert.ok(next >= rpm && next <= profile.redline * 0.96);
      rpm = next;
    }
    assert.equal(rpm, profile.redline * 0.96);
    const released = advanceFreeRevRpm(rpm, profile, false, 0.1, mode);
    const pressed = advanceFreeRevRpm(released, profile, true, 0.02, mode);
    assert.ok(released < pressed && pressed < rpm);
  }
});

test('三种道路模式采用不同的升挡和保挡策略', () => {
  assert.equal(selectAutomaticGear(50, 1, 10, profile, 'smooth'), 2);
  assert.equal(selectAutomaticGear(50, 1, 10, profile, 'adaptive'), 2);
  assert.equal(selectAutomaticGear(50, 1, 10, profile, 'aggressive'), 1);
  assert.equal(selectAutomaticGear(50, 1, 90, profile, 'smooth'), 2);
  assert.equal(selectAutomaticGear(50, 1, 90, profile, 'adaptive'), 1);
});

test('同一速度和加速度下三种道路模式产生递增的目标转速', () => {
  const smooth = drivetrainRpm(50, 2, 100, profile, 1, 'smooth');
  const adaptive = drivetrainRpm(50, 2, 100, profile, 1, 'adaptive');
  const aggressive = drivetrainRpm(50, 2, 100, profile, 1, 'aggressive');

  assert.ok(smooth < adaptive);
  assert.ok(adaptive < aggressive);
});

test('拥堵模式低速保持机械声和一挡', () => {
  const trafficRpm = drivetrainRpm(5, 1, 10, profile, 0, 'traffic');

  assert.ok(trafficRpm > profile.idle + 500);
  assert.ok(resolveEngineLoad(10, 0, 5, 'traffic') >= 0.29);
  assert.equal(selectAutomaticGear(25, 4, 90, profile, 'traffic'), 1);
});

test('播放方式只预测声浪速度且蓝牙补偿最多', () => {
  const direct = compensateAudioSpeed(50, 5, 'car');
  const headphones = compensateAudioSpeed(50, 5, 'headphones');
  const bluetooth = compensateAudioSpeed(50, 5, 'bluetooth');

  assert.equal(direct, 50);
  assert.ok(headphones > direct);
  assert.ok(bluetooth > headphones);
  assert.equal(compensateAudioSpeed(2, -12, 'bluetooth', 250), 0);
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

test('模拟速度平滑接近滑块目标且不会越过目标', () => {
  let speed = 0;
  for (let index = 0; index < 1000; index += 1) {
    speed = approachSimulationSpeed(speed, 100, 0.04);
    assert.ok(speed <= 100);
  }
  assert.equal(speed, 100);
  assert.equal(approachSimulationSpeed(100, 100, 0.04), 100);

  const slowing = approachSimulationSpeed(100, 60, 0.04);
  assert.ok(slowing < 100 && slowing >= 60);
});
