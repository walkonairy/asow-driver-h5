export type DrivetrainProfile = {
  idle: number;
  redline: number;
  topSpeed: number;
};

const GEAR_SPEED_FRACTIONS = [0.22, 0.34, 0.47, 0.62, 0.78, 0.92, 1];
const GPS_RESTART_AFTER_MS = 20000;

function rawDrivetrainRpm(speed: number, gear: number, throttle: number, profile: DrivetrainProfile) {
  const gearRedlineSpeed = profile.topSpeed * GEAR_SPEED_FRACTIONS[gear - 1];
  const coupledRpm = (speed / gearRedlineSpeed) * profile.redline;
  const launchSlip = Math.max(0, 1 - speed / 18) * (throttle / 100) * profile.redline * 0.24;
  return coupledRpm + launchSlip;
}

export function updatePowerDemand(currentDemand: number, accelerationMs2: number, deltaSeconds: number) {
  const targetDemand = Math.max(0, Math.min(1, (accelerationMs2 - 0.8) / 6.2));
  const timeConstant = targetDemand > currentDemand ? 0.1 : accelerationMs2 < -0.8 ? 0.12 : 0.75;
  const response = 1 - Math.exp(-Math.max(0, deltaSeconds) / timeConstant);
  return currentDemand + (targetDemand - currentDemand) * response;
}

export function drivetrainRpm(speed: number, gear: number, throttle: number, profile: DrivetrainProfile, powerDemand = 0) {
  const demand = Math.max(0, Math.min(1, powerDemand));
  const throttleRatio = Math.max(0, Math.min(1, throttle / 100));
  const accelerationBoost = profile.redline * 0.22 * demand * (0.5 + throttleRatio * 0.5);
  return Math.max(profile.idle, Math.min(profile.redline, rawDrivetrainRpm(speed, gear, throttle, profile) + accelerationBoost));
}

export function applySimulationBrake(speed: number) {
  const braking = Math.min(1.8, 0.9 + speed / 250);
  return Math.max(0, speed - braking);
}

export function selectAutomaticGear(speed: number, currentGear: number, throttle: number, profile: DrivetrainProfile) {
  let nextGear = currentGear;

  while (nextGear < GEAR_SPEED_FRACTIONS.length && rawDrivetrainRpm(speed, nextGear, throttle, profile) > profile.redline * 0.88) {
    nextGear += 1;
  }

  while (nextGear > 1) {
    const currentRpm = drivetrainRpm(speed, nextGear, throttle, profile);
    const lowerGearRpm = rawDrivetrainRpm(speed, nextGear - 1, throttle, profile);
    const needsLowerGear = currentRpm < profile.redline * 0.36
      || (throttle > 70 && currentRpm < profile.redline * 0.55);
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
