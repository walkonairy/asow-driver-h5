export type DrivingMode = 'traffic' | 'smooth' | 'adaptive' | 'aggressive';
export type AudioOutputMode = 'car' | 'headphones' | 'bluetooth';

export type DrivetrainProfile = {
  idle: number;
  redline: number;
  topSpeed: number;
};

type DrivingModeTuning = {
  launchSlipFactor: number;
  accelerationBoostFactor: number;
  risingRate: number;
  risingAccelerationRate: number;
  fallingRate: number;
  upshiftRatio: number;
  upshiftLoadBonus: number;
  downshiftRatio: number;
  kickdownRatio: number;
  kickdownThrottle: number;
};

const GEAR_SPEED_FRACTIONS = [0.22, 0.34, 0.47, 0.62, 0.78, 0.92, 1];
const GPS_RESTART_AFTER_MS = 20000;
const drivingModeTuning: Record<DrivingMode, DrivingModeTuning> = {
  traffic: { launchSlipFactor: 0.07, accelerationBoostFactor: 0.06, risingRate: 0.52, risingAccelerationRate: 0.1, fallingRate: 0.62, upshiftRatio: 0.88, upshiftLoadBonus: 0, downshiftRatio: 0.36, kickdownRatio: 0.55, kickdownThrottle: 70 },
  smooth: { launchSlipFactor: 0.04, accelerationBoostFactor: 0.035, risingRate: 0.48, risingAccelerationRate: 0.08, fallingRate: 0.58, upshiftRatio: 0.6, upshiftLoadBonus: 0.08, downshiftRatio: 0.26, kickdownRatio: 0.4, kickdownThrottle: 85 },
  adaptive: { launchSlipFactor: 0.07, accelerationBoostFactor: 0.075, risingRate: 0.58, risingAccelerationRate: 0.16, fallingRate: 0.7, upshiftRatio: 0.68, upshiftLoadBonus: 0.14, downshiftRatio: 0.34, kickdownRatio: 0.52, kickdownThrottle: 65 },
  aggressive: { launchSlipFactor: 0.1, accelerationBoostFactor: 0.12, risingRate: 0.68, risingAccelerationRate: 0.2, fallingRate: 0.8, upshiftRatio: 0.82, upshiftLoadBonus: 0.08, downshiftRatio: 0.44, kickdownRatio: 0.64, kickdownThrottle: 40 },
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function moveTowards(current: number, target: number, maximumDelta: number) {
  if (Math.abs(target - current) <= maximumDelta) return target;
  return current + Math.sign(target - current) * maximumDelta;
}

function rawDrivetrainRpm(speed: number, gear: number, throttle: number, profile: DrivetrainProfile, mode: DrivingMode) {
  const gearRedlineSpeed = profile.topSpeed * GEAR_SPEED_FRACTIONS[gear - 1];
  const coupledRpm = (speed / gearRedlineSpeed) * profile.redline;
  const launchSlip = Math.max(0, 1 - speed / 12) * (throttle / 100) * profile.redline * drivingModeTuning[mode].launchSlipFactor;
  return coupledRpm + launchSlip;
}

function trafficRpmFloor(speed: number, throttle: number, profile: DrivetrainProfile, powerDemand: number) {
  if (speed < 0.8) return profile.idle;
  const movingProgress = Math.sqrt(clamp(speed / 25, 0, 1));
  const load = Math.max(clamp(throttle / 100, 0, 1), clamp(powerDemand, 0, 1));
  return profile.idle + (profile.redline - profile.idle) * (movingProgress * 0.2 + load * 0.06);
}

export function frameDeltaSeconds(previousMs: number, currentMs: number) {
  return clamp((currentMs - previousMs) / 1000, 0.008, 0.12);
}

export function updatePowerDemand(currentDemand: number, accelerationMs2: number, deltaSeconds: number, previousAccelerationMs2 = accelerationMs2) {
  const sustainedDemand = clamp((accelerationMs2 - 0.8) / 6.2, 0, 1);
  const accelerationRiseMs3 = Math.max(0, accelerationMs2 - previousAccelerationMs2) / Math.max(0.02, deltaSeconds);
  const onsetDemand = clamp((accelerationRiseMs3 - 1.5) / 18, 0, 1) * 0.55;
  const targetDemand = Math.max(sustainedDemand, onsetDemand);
  const timeConstant = targetDemand > currentDemand
    ? onsetDemand > sustainedDemand ? 0.07 : 0.1
    : accelerationMs2 < -0.8 ? 0.12 : 0.75;
  const response = 1 - Math.exp(-Math.max(0, deltaSeconds) / timeConstant);
  return currentDemand + (targetDemand - currentDemand) * response;
}

export function drivetrainRpm(
  speed: number,
  gear: number,
  throttle: number,
  profile: DrivetrainProfile,
  powerDemand = 0,
  mode: DrivingMode = 'adaptive',
) {
  const demand = clamp(powerDemand, 0, 1);
  const throttleRatio = clamp(throttle / 100, 0, 1);
  const accelerationBoost = profile.redline * drivingModeTuning[mode].accelerationBoostFactor * demand * (0.5 + throttleRatio * 0.5);
  const roadRpm = rawDrivetrainRpm(speed, gear, throttle, profile, mode) + accelerationBoost;
  const targetRpm = mode === 'traffic'
    ? Math.max(roadRpm, trafficRpmFloor(speed, throttle, profile, demand))
    : roadRpm;
  return clamp(targetRpm, profile.idle, profile.redline);
}

export function advanceRpm(
  currentRpm: number,
  targetRpm: number,
  redline: number,
  accelerationMs2: number,
  deltaSeconds: number,
  mode: DrivingMode,
  shifting = false,
) {
  const rising = targetRpm > currentRpm;
  const accelerationIntensity = clamp((accelerationMs2 - 0.5) / 5.5, 0, 1);
  const tuning = drivingModeTuning[mode];
  const rateFactor = shifting
    ? rising ? 0.75 : 1.1
    : rising
      ? tuning.risingRate + tuning.risingAccelerationRate * accelerationIntensity
      : tuning.fallingRate + clamp(-accelerationMs2 / 8, 0, 1) * 0.12;
  return moveTowards(currentRpm, targetRpm, redline * rateFactor * clamp(deltaSeconds, 0, 0.12));
}

// A free engine spins up fastest near idle and loses speed fastest near redline.
// Derive the phase from RPM so releasing or pressing again continues from the
// current speed, even if the browser delivered a late frame.
export function advanceFreeRevRpm(
  currentRpm: number,
  profile: DrivetrainProfile,
  pressed: boolean,
  deltaSeconds: number,
  mode: DrivingMode,
) {
  const range = profile.redline * 0.96 - profile.idle;
  if (range <= 0) return profile.idle;
  const progress = clamp((currentRpm - profile.idle) / range, 0, 1);
  const elapsed = clamp(deltaSeconds, 0, 0.12);
  const tuning = drivingModeTuning[mode];
  if (pressed) {
    const riseSeconds = 0.8 / tuning.risingRate;
    const phase = Math.asin(progress) + (Math.PI / 2) * elapsed / riseSeconds;
    return profile.idle + range * Math.sin(Math.min(Math.PI / 2, phase));
  }
  const coastSeconds = 0.9 / tuning.fallingRate;
  const remaining = Math.max(0, Math.sqrt(progress) - elapsed / coastSeconds);
  return profile.idle + range * remaining ** 2;
}

export function resolveEngineLoad(
  throttle: number,
  powerDemand: number,
  speedKmh: number,
  mode: DrivingMode,
  shifting = false,
  accelerationMs2?: number,
) {
  if (shifting) return 0.04;
  const requestedLoad = Math.max(clamp(throttle / 100, 0, 1), clamp(powerDemand, 0, 1) * 0.95);
  if (mode === 'traffic' && speedKmh >= 0.8) {
    return Math.max(requestedLoad, 0.28 + clamp(speedKmh / 25, 0, 1) * 0.08);
  }
  if (accelerationMs2 === undefined || speedKmh <= 10) return requestedLoad;

  const roadSpeedRatio = clamp(speedKmh / 140, 0, 1);
  const movingProgress = clamp((speedKmh - 10) / 20, 0, 1);
  const smoothMovingProgress = movingProgress * movingProgress * (3 - 2 * movingProgress);
  const cruiseLoad = (0.05 + 0.35 * roadSpeedRatio ** 1.55) * smoothMovingProgress;
  const coastProgress = clamp((-accelerationMs2 - 0.05) / 0.65, 0, 1);
  const coastFade = 1 - coastProgress * coastProgress * (3 - 2 * coastProgress);
  return Math.max(requestedLoad, cruiseLoad * coastFade);
}

export function compensateAudioSpeed(
  speedKmh: number,
  accelerationMs2: number,
  outputMode: AudioOutputMode,
  latencyTrimMs = 0,
) {
  const outputLatencySeconds = outputMode === 'bluetooth' ? 0.28 : outputMode === 'headphones' ? 0.03 : 0;
  const predictionSeconds = outputLatencySeconds + clamp(latencyTrimMs, 0, 250) / 1000;
  const predictedDeltaKmh = clamp(accelerationMs2, -12, 12) * 3.6 * predictionSeconds;
  return Math.max(0, speedKmh + predictedDeltaKmh);
}

export function approachSimulationSpeed(speedKmh: number, targetSpeedKmh: number, deltaSeconds: number) {
  const difference = targetSpeedKmh - speedKmh;
  if (Math.abs(difference) < 0.05) return targetSpeedKmh;
  const rateKmhPerSecond = difference > 0
    ? clamp(Math.abs(difference) * 0.16, 2.5, 12)
    : clamp(Math.abs(difference) * 0.22, 3.5, 16);
  return moveTowards(speedKmh, targetSpeedKmh, rateKmhPerSecond * clamp(deltaSeconds, 0, 0.12));
}

export function selectAutomaticGear(
  speed: number,
  currentGear: number,
  throttle: number,
  profile: DrivetrainProfile,
  mode: DrivingMode = 'adaptive',
) {
  if (mode === 'traffic' && speed < 30) return 1;
  const tuning = drivingModeTuning[mode];
  const normalizedLoad = clamp(throttle / 100, 0, 1);
  const upshiftRatio = tuning.upshiftRatio + tuning.upshiftLoadBonus * normalizedLoad;
  let nextGear = currentGear;

  while (nextGear < GEAR_SPEED_FRACTIONS.length && rawDrivetrainRpm(speed, nextGear, throttle, profile, mode) > profile.redline * upshiftRatio) {
    nextGear += 1;
  }

  while (nextGear > 1) {
    const currentRpm = drivetrainRpm(speed, nextGear, throttle, profile, 0, mode);
    const lowerGearRpm = rawDrivetrainRpm(speed, nextGear - 1, throttle, profile, mode);
    const needsLowerGear = currentRpm < profile.redline * tuning.downshiftRatio
      || (throttle > tuning.kickdownThrottle && currentRpm < profile.redline * tuning.kickdownRatio);
    if (!needsLowerGear || lowerGearRpm >= profile.redline * 0.9) break;
    nextGear -= 1;
  }

  return nextGear;
}

export function isCarBrowser(userAgent: string) {
  return /tesla|qtcarbrowser/i.test(userAgent);
}

export function shouldRestartGpsTracking(nowMs: number, watchStartedAtMs: number, lastFixAtMs: number) {
  return nowMs - Math.max(watchStartedAtMs, lastFixAtMs) >= GPS_RESTART_AFTER_MS;
}
