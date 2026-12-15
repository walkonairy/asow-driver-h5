export type GpsSpeedSource = 'sensor' | 'coordinates';

export type GpsFix = {
  latitude: number;
  longitude: number;
  sensorSpeedMs: number | null;
  receivedAtMs: number;
};

export type GpsMeasurement = {
  displaySpeedKmh: number;
  fixGapMs: number | null;
  source: GpsSpeedSource;
};

export type GpsDynamics = {
  audioSpeedKmh: number;
  accelerationMs2: number;
  hasFix: boolean;
  isStale: boolean;
};

const EARTH_RADIUS_METERS = 6371000;
const MAX_GPS_SPEED_KMH = 400;
const MAX_COORDINATE_SPEED_KMH = 260;
const MAX_PREDICTION_RATE_KMH_PER_SECOND = 60;
const MAX_AUDIO_LEAD_KMH = 5;
const PREDICTION_HOLD_MS = 1000;
const STALE_FIX_MS = 2800;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function distanceMeters(from: GpsFix, to: GpsFix) {
  const toRadians = Math.PI / 180;
  const latitudeDelta = (to.latitude - from.latitude) * toRadians;
  const longitudeDelta = (to.longitude - from.longitude) * toRadians;
  const firstLatitude = from.latitude * toRadians;
  const secondLatitude = to.latitude * toRadians;
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export class GpsSpeedTracker {
  private lastFix: GpsFix | null = null;
  private sourceSpeedKmh = 0;
  private predictionRateKmhPerSecond = 0;
  private audioSpeedKmh = 0;
  private audioRateKmhPerSecond = 0;
  private accelerationMs2 = 0;

  acceptFix(fix: GpsFix): GpsMeasurement {
    const previous = this.lastFix;
    const elapsedSeconds = previous ? Math.max(0.15, (fix.receivedAtMs - previous.receivedAtMs) / 1000) : 0;
    const hasSensorSpeed = typeof fix.sensorSpeedMs === 'number'
      && Number.isFinite(fix.sensorSpeedMs)
      && fix.sensorSpeedMs >= 0;
    const coordinateSpeedKmh = previous && elapsedSeconds > 0
      ? (distanceMeters(previous, fix) / elapsedSeconds) * 3.6
      : 0;
    const measuredSpeedKmh = clamp(
      hasSensorSpeed ? fix.sensorSpeedMs! * 3.6 : Math.min(MAX_COORDINATE_SPEED_KMH, coordinateSpeedKmh),
      0,
      MAX_GPS_SPEED_KMH,
    );

    const gapMs = previous ? Math.max(0, Math.round(fix.receivedAtMs - previous.receivedAtMs)) : null;
    if (gapMs === null) {
      this.audioSpeedKmh = measuredSpeedKmh;
    } else if (measuredSpeedKmh === 0 || gapMs > STALE_FIX_MS) {
      this.predictionRateKmhPerSecond = 0;
      this.accelerationMs2 = 0;
      this.audioRateKmhPerSecond = 0;
    } else {
      const measuredRate = (measuredSpeedKmh - this.sourceSpeedKmh) / elapsedSeconds;
      const boundedRate = clamp(measuredRate, -MAX_PREDICTION_RATE_KMH_PER_SECOND, MAX_PREDICTION_RATE_KMH_PER_SECOND);
      const response = 1 - Math.exp(-elapsedSeconds / 0.35);
      this.predictionRateKmhPerSecond = lerp(this.predictionRateKmhPerSecond, boundedRate, response);
    }

    this.sourceSpeedKmh = measuredSpeedKmh;
    this.lastFix = fix;

    return {
      displaySpeedKmh: measuredSpeedKmh,
      fixGapMs: gapMs,
      source: hasSensorSpeed ? 'sensor' : 'coordinates',
    };
  }

  tick(deltaSeconds: number, nowMs: number): GpsDynamics {
    if (!this.lastFix) {
      return { audioSpeedKmh: 0, accelerationMs2: 0, hasFix: false, isStale: false };
    }

    const elapsed = clamp(deltaSeconds, 0, 0.1);
    // Anticipate between fixes, then return to the measured speed if the next
    // fix never arrives. Integrating the last acceleration indefinitely causes
    // audible upshifts in tunnels.
    const ageMs = Math.max(0, nowMs - this.lastFix.receivedAtMs);
    const isStale = ageMs > STALE_FIX_MS;
    const fade = clamp((ageMs - PREDICTION_HOLD_MS) / (STALE_FIX_MS - PREDICTION_HOLD_MS), 0, 1);
    const confidence = 1 - fade * fade * (3 - 2 * fade);
    const leadSeconds = Math.min(ageMs, PREDICTION_HOLD_MS) / 1000;
    const lead = clamp(this.predictionRateKmhPerSecond * leadSeconds, -MAX_AUDIO_LEAD_KMH, MAX_AUDIO_LEAD_KMH);
    const targetSpeed = clamp(this.sourceSpeedKmh + lead * confidence, 0, MAX_GPS_SPEED_KMH);

    const springFrequency = 20;
    const steps = Math.max(1, Math.ceil(elapsed / 0.02));
    const step = elapsed / steps;
    for (let index = 0; index < steps; index += 1) {
      const springAcceleration = (targetSpeed - this.audioSpeedKmh) * springFrequency ** 2
        - this.audioRateKmhPerSecond * springFrequency * 2;
      this.audioRateKmhPerSecond += springAcceleration * step;
      this.audioSpeedKmh = Math.max(0, this.audioSpeedKmh + this.audioRateKmhPerSecond * step);
    }

    // Pedal demand follows measured acceleration. The spring can catch up
    // with one second of GPS movement in 200 ms, exaggerating it fivefold.
    const measuredAccelerationMs2 = clamp(this.predictionRateKmhPerSecond / 3.6, -14, 14);
    const accelerationResponse = Math.abs(measuredAccelerationMs2) > Math.abs(this.accelerationMs2) ? 12 : 4;
    this.accelerationMs2 = lerp(this.accelerationMs2, measuredAccelerationMs2, 1 - Math.exp(-elapsed * accelerationResponse));

    return {
      audioSpeedKmh: this.audioSpeedKmh,
      accelerationMs2: this.accelerationMs2 * confidence,
      hasFix: true,
      isStale,
    };
  }

  reset() {
    this.lastFix = null;
    this.sourceSpeedKmh = 0;
    this.predictionRateKmhPerSecond = 0;
    this.audioSpeedKmh = 0;
    this.audioRateKmhPerSecond = 0;
    this.accelerationMs2 = 0;
  }
}
