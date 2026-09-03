export type RpmLoopLayer = {
  url: string;
  coastUrl?: string;
  coastTrimDb?: number;
  anchorRpm: number;
  trimDb?: number;
  playbackRate?: readonly [minimum: number, maximum: number];
  crossfadeFromPreviousRpm?: readonly [start: number, end: number];
  lowpassHz?: number;
};

export type CarAudioTuning = {
  lowpassBaseHz?: number;
  bassDb?: number;
  presenceDb?: number;
};

export type RpmLoopTuning = {
  highpassHz?: number;
  mudDb?: number;
  presenceDb?: number;
};

export type ThrottleTransient = {
  url: string;
  trimDb?: number;
  startOffsetSeconds?: number;
};

export type StartupSound = ThrottleTransient;

export type MechanicalTuning = {
  trimDb?: number;
  speedBoost?: boolean;
};

export type SampleEngineOptions = {
  url?: string;
  sampleStart?: number;
  sampleEnd?: number;
  loadUrl?: string;
  coastUrl?: string;
  anchorRpm?: number;
  rpmLayers?: readonly RpmLoopLayer[];
  carAudio?: boolean;
  carAudioTuning?: CarAudioTuning;
  rpmLoopTuning?: RpmLoopTuning;
  mechanicalTuning?: MechanicalTuning;
  throttleTransient?: ThrottleTransient;
  startupSound?: StartupSound;
  playStartupSound?: boolean;
  initialRpm?: number;
  initialRpmLayerMode?: RpmLayerMode;
};

export type RpmLayerMix = {
  weight: number;
  gain: number;
  playbackRate: number;
};

export type RpmLayerLoadGains = {
  loadGain: number;
  coastGain: number;
};

export type RpmLayerMode = 'normal' | 'idle-high';

export function resolveMechanicalGain(speedKmh: number, tuning: MechanicalTuning | undefined) {
  if (!tuning) return 1;
  let speedBoostDb = 0;
  if (tuning.speedBoost) {
    if (speedKmh <= 80) {
      const progress = clamp((speedKmh - 10) / 10, 0, 1);
      speedBoostDb = 1.5 * progress * progress * (3 - 2 * progress);
    } else if (speedKmh <= 120) {
      const progress = clamp((speedKmh - 80) / 40, 0, 1);
      speedBoostDb = 1.5 + 1.5 * progress * progress * (3 - 2 * progress);
    } else {
      const progress = clamp((speedKmh - 120) / 60, 0, 1);
      speedBoostDb = 3 + progress * progress * (3 - 2 * progress);
    }
  }
  return decibelsToGain((tuning.trimDb ?? 0) + speedBoostDb);
}

export type ThrottleTransientGateState = {
  initialized: boolean;
  armed: boolean;
  previousLoad: number;
  lastTriggerAt: number;
};

const THROTTLE_TRANSIENT_TRIGGER_LOAD = 0.22;
const THROTTLE_TRANSIENT_RESET_LOAD = 0.1;
const THROTTLE_TRANSIENT_COOLDOWN_SECONDS = 0.32;
const MAX_THROTTLE_TRANSIENT_VOICES = 2;
const MIN_THROTTLE_TRANSIENT_DURATION_SECONDS = 0.12;
const MAX_ENCODED_AUDIO_CACHE_ENTRIES = 12;
const MAX_DECODED_AUDIO_CACHE_ENTRIES = 24;

let sharedAudioContext: AudioContext | null = null;
const encodedAudioCache = new Map<string, Promise<ArrayBuffer>>();
const decodedAudioCache = new Map<string, Promise<AudioBuffer>>();

function readRecentCacheEntry<T>(cache: Map<string, T>, key: string) {
  const value = cache.get(key);
  if (value === undefined) return undefined;
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function trimCache<T>(cache: Map<string, T>, maximumEntries: number) {
  while (cache.size > maximumEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) return;
    cache.delete(oldestKey);
  }
}

function loadEncodedAudio(url: string) {
  const cached = readRecentCacheEntry(encodedAudioCache, url);
  if (cached) return cached;

  const request = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`无法加载发动机录音：${url}`);
      return response.arrayBuffer();
    })
    .catch((error) => {
      if (encodedAudioCache.get(url) === request) encodedAudioCache.delete(url);
      throw error;
    });
  encodedAudioCache.set(url, request);
  trimCache(encodedAudioCache, MAX_ENCODED_AUDIO_CACHE_ENTRIES);
  return request;
}

function getSharedAudioContext() {
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioContext({ latencyHint: 'interactive' });
    decodedAudioCache.clear();
  }
  return sharedAudioContext;
}

function loadDecodedAudio(context: AudioContext, url: string) {
  const cached = readRecentCacheEntry(decodedAudioCache, url);
  if (cached) return cached;

  const encodedRequest = loadEncodedAudio(url);
  const request = encodedRequest
    .then((encoded) => context.decodeAudioData(encoded.slice(0)))
    .then((buffer) => {
      if (encodedAudioCache.get(url) === encodedRequest) encodedAudioCache.delete(url);
      return buffer;
    })
    .catch((error) => {
      if (decodedAudioCache.get(url) === request) decodedAudioCache.delete(url);
      throw error;
    });
  decodedAudioCache.set(url, request);
  trimCache(decodedAudioCache, MAX_DECODED_AUDIO_CACHE_ENTRIES);
  return request;
}

function waitForAbort<T>(request: Promise<T>, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(new DOMException('声浪载入已取消', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const handleAbort = () => reject(new DOMException('声浪载入已取消', 'AbortError'));
    signal.addEventListener('abort', handleAbort, { once: true });
    request.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      },
    );
  });
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function decibelsToGain(decibels: number) {
  return Math.pow(10, decibels / 20);
}

export function createThrottleTransientGate(): ThrottleTransientGateState {
  return { initialized: false, armed: true, previousLoad: 0, lastTriggerAt: Number.NEGATIVE_INFINITY };
}

export function advanceThrottleTransientGate(state: ThrottleTransientGateState, load: number, nowSeconds: number) {
  const nextLoad = clamp(load, 0, 1);
  if (!state.initialized) {
    return {
      state: { initialized: true, armed: nextLoad <= THROTTLE_TRANSIENT_RESET_LOAD, previousLoad: nextLoad, lastTriggerAt: state.lastTriggerAt },
      trigger: false,
      strength: 0,
    };
  }

  let armed = state.armed || nextLoad <= THROTTLE_TRANSIENT_RESET_LOAD;
  const trigger = armed
    && state.previousLoad < THROTTLE_TRANSIENT_TRIGGER_LOAD
    && nextLoad >= THROTTLE_TRANSIENT_TRIGGER_LOAD
    && nowSeconds - state.lastTriggerAt >= THROTTLE_TRANSIENT_COOLDOWN_SECONDS;
  if (trigger) armed = false;

  return {
    state: {
      initialized: true,
      armed,
      previousLoad: nextLoad,
      lastTriggerAt: trigger ? nowSeconds : state.lastTriggerAt,
    },
    trigger,
    strength: trigger ? clamp(0.55 + (nextLoad - state.previousLoad) * 1.8, 0.55, 1) : 0,
  };
}

export function resolveThrottleTransientWindow(bufferDuration: number, requestedStartOffset = 0) {
  const duration = Number.isFinite(bufferDuration) ? Math.max(0, bufferDuration) : 0;
  const safeOffset = Number.isFinite(requestedStartOffset) ? Math.max(0, requestedStartOffset) : 0;
  const startOffset = Math.min(safeOffset, Math.max(0, duration - MIN_THROTTLE_TRANSIENT_DURATION_SECONDS));
  return { startOffset, duration: duration - startOffset };
}

function transitionRange(previous: RpmLoopLayer, current: RpmLoopLayer) {
  const explicit = current.crossfadeFromPreviousRpm;
  if (explicit && explicit[0] > 0 && explicit[1] > explicit[0]) return explicit;

  const midpoint = Math.sqrt(previous.anchorRpm * current.anchorRpm);
  const start = Math.max(previous.anchorRpm, midpoint * 0.9);
  const end = Math.min(current.anchorRpm, midpoint * 1.1);
  if (end > start) return [start, end] as const;

  const distance = current.anchorRpm - previous.anchorRpm;
  return [previous.anchorRpm + distance * 0.4, previous.anchorRpm + distance * 0.6] as const;
}

export function resolveRpmLayerMix(rpm: number, layers: readonly RpmLoopLayer[], playbackRateScale = 1): RpmLayerMix[] {
  if (layers.length === 0) return [];

  const weights = layers.map(() => 0);
  const safeRpm = Math.max(1, rpm);

  if (layers.length === 1) {
    weights[0] = 1;
  } else {
    let resolved = false;
    for (let index = 1; index < layers.length; index += 1) {
      const [start, end] = transitionRange(layers[index - 1], layers[index]);
      if (safeRpm < start) {
        weights[index - 1] = 1;
        resolved = true;
        break;
      }
      if (safeRpm <= end) {
        const progress = clamp((Math.log(safeRpm) - Math.log(start)) / (Math.log(end) - Math.log(start)), 0, 1);
        const smoothProgress = progress * progress * (3 - 2 * progress);
        const angle = smoothProgress * Math.PI / 2;
        weights[index - 1] = Math.cos(angle);
        weights[index] = Math.sin(angle);
        resolved = true;
        break;
      }
    }
    if (!resolved) weights[layers.length - 1] = 1;
  }

  return layers.map((layer, index) => {
    const [minimumRate, maximumRate] = layer.playbackRate ?? [0.38, 1.55];
    return {
      weight: weights[index],
      gain: weights[index] * decibelsToGain(layer.trimDb ?? 0),
      playbackRate: clamp((safeRpm / layer.anchorRpm) * playbackRateScale, minimumRate, maximumRate),
    };
  });
}

export function resolveTrafficRpmLayerMix(rpm: number, speedKmh: number, layers: readonly RpmLoopLayer[], shifting = false): RpmLayerMix[] {
  if (layers.length < 2) return resolveRpmLayerMix(rpm, layers, shifting ? 0.9 : 1);
  const progress = clamp((speedKmh - 0.8) / 3.2, 0, 1);
  const smoothProgress = progress * progress * (3 - 2 * progress);
  const angle = smoothProgress * Math.PI / 2;
  const safeRpm = Math.max(1, rpm);

  return layers.map((layer, index) => {
    const [minimumRate, maximumRate] = layer.playbackRate ?? [0.38, 1.55];
    const weight = index === 0
      ? Math.cos(angle)
      : index === layers.length - 1
        ? Math.sin(angle)
        : 0;
    const highRateProgress = 1 - Math.exp(-Math.max(0, speedKmh - 4) / 70);
    const speedDrivenRate = minimumRate + highRateProgress * (maximumRate - minimumRate);
    const rpmDrivenRate = clamp(safeRpm / layer.anchorRpm, minimumRate, maximumRate);
    const rpmBlendProgress = clamp((speedKmh - 30) / 30, 0, 1);
    const rpmBlend = rpmBlendProgress * rpmBlendProgress * (3 - 2 * rpmBlendProgress) * 0.35;
    const trafficHighRate = speedDrivenRate + (rpmDrivenRate - speedDrivenRate) * rpmBlend;
    return {
      weight,
      gain: weight * decibelsToGain(layer.trimDb ?? 0),
      playbackRate: index === layers.length - 1
        ? clamp(trafficHighRate * (shifting ? 0.9 : 1), minimumRate, maximumRate)
        : clamp(safeRpm / layer.anchorRpm, minimumRate, maximumRate),
    };
  });
}

export function resolveRpmLayerLoadGains(layerGain: number, load: number, hasCoastTrack: boolean, coastTrimDb = 0): RpmLayerLoadGains {
  if (!hasCoastTrack) return { loadGain: layerGain, coastGain: 0 };
  const normalizedLoad = clamp(load, 0, 1);
  return {
    loadGain: layerGain * Math.sqrt(normalizedLoad),
    coastGain: layerGain * decibelsToGain(coastTrimDb) * Math.sqrt(1 - normalizedLoad),
  };
}

export function resolveInitialRpmLayerIndices(rpm: number, layers: readonly RpmLoopLayer[], mode: RpmLayerMode = 'normal') {
  if (mode === 'idle-high' && layers.length > 1) return [0, layers.length - 1];
  const activeIndices = resolveRpmLayerMix(rpm, layers)
    .map((layer, index) => ({ index, weight: layer.weight }))
    .filter((layer) => layer.weight > 0)
    .map((layer) => layer.index);
  return activeIndices.length > 0 ? activeIndices : layers.length > 0 ? [0] : [];
}

export function collectEngineAudioUrls(options: SampleEngineOptions) {
  const continuousUrls = options.rpmLayers?.length
    ? options.rpmLayers.flatMap((layer) => [layer.url, ...(layer.coastUrl ? [layer.coastUrl] : [])])
    : options.loadUrl && options.coastUrl
      ? [options.loadUrl, options.coastUrl]
      : options.url
        ? [options.url]
        : [];
  return [...new Set([
    ...continuousUrls,
    ...(options.throttleTransient ? [options.throttleTransient.url] : []),
    ...(options.startupSound && options.playStartupSound ? [options.startupSound.url] : []),
  ])];
}

function collectInitialAudioUrls(options: SampleEngineOptions) {
  if (!options.rpmLayers?.length || options.initialRpm === undefined) return collectEngineAudioUrls(options);
  const layers = normalizeRpmLayers(options.rpmLayers);
  const urls = resolveInitialRpmLayerIndices(options.initialRpm, layers, options.initialRpmLayerMode)
    .flatMap((index) => [layers[index].url, ...(layers[index].coastUrl ? [layers[index].coastUrl] : [])]);
  if (options.throttleTransient) urls.push(options.throttleTransient.url);
  if (options.startupSound && options.playStartupSound) urls.push(options.startupSound.url);
  return [...new Set(urls)];
}

export async function preloadEngineAudio(options: SampleEngineOptions) {
  await Promise.allSettled(collectInitialAudioUrls(options).map((url) => loadEncodedAudio(url)));
}

function normalizeRpmLayers(layers: readonly RpmLoopLayer[] | undefined) {
  if (!layers || layers.length === 0) return [];
  const normalized = [...layers].sort((left, right) => left.anchorRpm - right.anchorRpm);
  normalized.forEach((layer, index) => {
    if (!layer.url || !Number.isFinite(layer.anchorRpm) || layer.anchorRpm <= 0) {
      throw new Error('多转速声浪配置无效');
    }
    if (index > 0 && layer.anchorRpm === normalized[index - 1].anchorRpm) {
      throw new Error('多转速声浪不能使用重复转速锚点');
    }
  });
  return normalized;
}

export class SampleEngine {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private rpmLoopBus: GainNode | null = null;
  private loopSources: Array<AudioBufferSourceNode | null> = [];
  private loopGains: Array<GainNode | null> = [];
  private coastLoopSources: Array<AudioBufferSourceNode | null> = [];
  private coastLoopGains: Array<GainNode | null> = [];
  private rpmLayers: RpmLoopLayer[] = [];
  private startupVoice: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private startupMixUntil = 0;
  private throttleTransientBuffer: AudioBuffer | null = null;
  private throttleTransientGain = decibelsToGain(-8);
  private throttleTransientStartOffset = 0;
  private throttleTransientVoices: Array<{ source: AudioBufferSourceNode; gain: GainNode }> = [];
  private throttleTransientGate = createThrottleTransientGate();
  private anchorRpm = 5500;
  private timer: number | null = null;
  private nextGrainTime = 0;
  private rpmRatio = 0;
  private currentRpm = 0;
  private load = 0;
  private sampleStart = 0.08;
  private sampleEnd = 0.86;
  private stopped = false;
  private carAudio = false;
  private carLowpassBaseHz = 8800;
  private carBassDb = 1.4;
  private carPresenceDb = -3;
  private mechanicalTuning: MechanicalTuning | undefined;
  private abortController: AbortController | null = null;

  async start(options: SampleEngineOptions) {
    const context = getSharedAudioContext();
    this.context = context;
    this.stopped = false;
    this.sampleStart = options.sampleStart ?? this.sampleStart;
    this.sampleEnd = options.sampleEnd ?? this.sampleEnd;
    this.anchorRpm = options.anchorRpm ?? this.anchorRpm;
    this.carAudio = options.carAudio ?? false;
    this.carLowpassBaseHz = options.carAudioTuning?.lowpassBaseHz ?? this.carLowpassBaseHz;
    this.carBassDb = options.carAudioTuning?.bassDb ?? this.carBassDb;
    this.carPresenceDb = options.carAudioTuning?.presenceDb ?? this.carPresenceDb;
    this.mechanicalTuning = options.mechanicalTuning;
    this.rpmLayers = normalizeRpmLayers(options.rpmLayers);
    this.currentRpm = options.initialRpm ?? this.rpmLayers[0]?.anchorRpm ?? 0;

    const legacyLoopUrls = options.loadUrl && options.coastUrl ? [options.loadUrl, options.coastUrl] : [];
    const continuousUrls = this.rpmLayers.length > 0
      ? this.rpmLayers.flatMap((layer) => [layer.url, ...(layer.coastUrl ? [layer.coastUrl] : [])])
      : legacyLoopUrls.length > 0
        ? legacyLoopUrls
        : options.url
          ? [options.url]
          : [];
    if (continuousUrls.length === 0) throw new Error('没有可用的发动机录音');
    const urls = collectEngineAudioUrls({ ...options, rpmLayers: this.rpmLayers });
    const immediateUrls = this.rpmLayers.length > 0
      ? collectInitialAudioUrls({ ...options, rpmLayers: this.rpmLayers })
      : urls;

    const abortController = new AbortController();
    this.abortController = abortController;
    const buffers = await Promise.all(immediateUrls.map((url) => waitForAbort(loadDecodedAudio(context, url), abortController.signal)));
    this.ensureActive();
    this.abortController = null;
    this.buffer = buffers[0];
    await context.resume();
    this.ensureActive();

    const bufferByUrl = new Map(immediateUrls.map((url, index) => [url, buffers[index]]));
    this.throttleTransientBuffer = options.throttleTransient ? bufferByUrl.get(options.throttleTransient.url) ?? null : null;
    this.throttleTransientGain = decibelsToGain(options.throttleTransient?.trimDb ?? -8);
    this.throttleTransientStartOffset = options.throttleTransient?.startOffsetSeconds ?? 0;
    this.throttleTransientGate = createThrottleTransientGate();
    const master = context.createGain();
    const highpass = context.createBiquadFilter();
    const bass = context.createBiquadFilter();
    const mud = context.createBiquadFilter();
    const presence = context.createBiquadFilter();
    const lowpass = context.createBiquadFilter();
    const compressor = context.createDynamicsCompressor();
    const limiter = context.createDynamicsCompressor();

    master.gain.value = 0.0001;
    highpass.type = 'highpass';
    highpass.frequency.value = this.carAudio ? 42 : 30;
    highpass.Q.value = 0.5;
    bass.type = 'lowshelf';
    bass.frequency.value = 120;
    bass.gain.value = this.carAudio ? this.carBassDb : 0;
    mud.type = 'peaking';
    mud.frequency.value = 340;
    mud.Q.value = 0.82;
    mud.gain.value = this.carAudio ? -2 : 0;
    presence.type = 'peaking';
    presence.frequency.value = this.carAudio ? 2800 : 1800;
    presence.Q.value = this.carAudio ? 0.9 : 0.72;
    presence.gain.value = this.carAudio ? this.carPresenceDb : 1.5;
    lowpass.type = 'lowpass';
    lowpass.frequency.value = this.carAudio ? this.carLowpassBaseHz : 20000;
    lowpass.Q.value = 0.55;
    compressor.threshold.value = this.carAudio ? -10 : -8;
    compressor.knee.value = this.carAudio ? 8 : 10;
    compressor.ratio.value = this.carAudio ? 2.2 : 1.6;
    compressor.attack.value = this.carAudio ? 0.008 : 0.012;
    compressor.release.value = this.carAudio ? 0.16 : 0.12;
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;

    if (this.carAudio) {
      master.connect(highpass).connect(bass).connect(mud).connect(presence).connect(lowpass).connect(compressor).connect(limiter).connect(context.destination);
    } else {
      master.connect(highpass).connect(presence).connect(compressor).connect(context.destination);
    }
    master.gain.exponentialRampToValueAtTime(this.carAudio ? 0.5 : 0.68, context.currentTime + 0.32);
    this.master = master;
    this.filter = presence;
    this.bassFilter = bass;
    this.lowpassFilter = lowpass;

    const startupBuffer = options.startupSound && options.playStartupSound
      ? bufferByUrl.get(options.startupSound.url)
      : undefined;
    if (startupBuffer && options.startupSound) this.playStartup(startupBuffer, options.startupSound);

    if (this.rpmLayers.length > 0) {
      const loopBus = context.createGain();
      loopBus.gain.value = 0.0001;
      if (options.rpmLoopTuning) {
        const loopHighpass = context.createBiquadFilter();
        const loopMud = context.createBiquadFilter();
        const loopPresence = context.createBiquadFilter();
        loopHighpass.type = 'highpass';
        loopHighpass.frequency.value = options.rpmLoopTuning.highpassHz ?? 30;
        loopHighpass.Q.value = 0.65;
        loopMud.type = 'peaking';
        loopMud.frequency.value = 340;
        loopMud.Q.value = 0.9;
        loopMud.gain.value = options.rpmLoopTuning.mudDb ?? 0;
        loopPresence.type = 'peaking';
        loopPresence.frequency.value = 1600;
        loopPresence.Q.value = 0.8;
        loopPresence.gain.value = options.rpmLoopTuning.presenceDb ?? 0;
        loopBus.connect(loopHighpass).connect(loopMud).connect(loopPresence).connect(master);
      } else {
        loopBus.connect(master);
      }
      this.rpmLoopBus = loopBus;
      this.loopSources = this.rpmLayers.map(() => null);
      this.loopGains = this.rpmLayers.map(() => null);
      this.coastLoopSources = this.rpmLayers.map(() => null);
      this.coastLoopGains = this.rpmLayers.map(() => null);
      this.rpmLayers.forEach((layer, index) => {
        const loadBuffer = bufferByUrl.get(layer.url);
        const coastBuffer = layer.coastUrl ? bufferByUrl.get(layer.coastUrl) : undefined;
        if (loadBuffer && (!layer.coastUrl || coastBuffer)) this.attachRpmLayer(context, index, loadBuffer, coastBuffer);
      });
      void this.loadRemainingRpmLayers(context, bufferByUrl);
    } else if (legacyLoopUrls.length > 0) {
      buffers.forEach((buffer, index) => {
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.playbackRate.value = this.carAudio ? 0.38 : 0.32;
        gain.gain.value = buffers.length === 1 ? (this.carAudio ? 0.58 : 0.76) : index === 0 ? 0.0001 : (this.carAudio ? 0.61 : 0.72);
        source.connect(gain).connect(master);
        source.start();
        this.loopSources.push(source);
        this.loopGains.push(gain);
      });
    } else {
      this.nextGrainTime = context.currentTime;
      this.scheduleGrains();
      this.timer = window.setInterval(() => this.scheduleGrains(), 60);
    }
  }

  setDynamics(rpm: number, redline: number, load: number, speedKmh = 0, rpmLayerMode: RpmLayerMode = 'normal', shifting = false) {
    if (!this.context || !this.filter) return;
    this.currentRpm = rpm;
    this.rpmRatio = clamp(rpm / redline, 0, 1);
    this.load = clamp(load, 0, 1);

    const now = this.context.currentTime;
    const mechanicalGain = resolveMechanicalGain(speedKmh, this.mechanicalTuning);
    const transientDecision = advanceThrottleTransientGate(this.throttleTransientGate, this.load, now);
    this.throttleTransientGate = transientDecision.state;
    if (transientDecision.trigger && this.rpmRatio <= 0.5) this.playThrottleTransient(transientDecision.strength);
    this.filter.frequency.setTargetAtTime(this.carAudio ? 2500 + this.rpmRatio * 1200 : 1200 + this.rpmRatio * 1800, now, 0.08);
    this.filter.gain.setTargetAtTime(this.carAudio ? this.carPresenceDb + this.load * 1.2 : 1.2 + this.load * 1.3, now, 0.08);
    if (this.carAudio) {
      this.bassFilter?.gain.setTargetAtTime(this.carBassDb + this.load * 1.4, now, 0.1);
      this.lowpassFilter?.frequency.setTargetAtTime(Math.min(20000, this.carLowpassBaseHz + this.rpmRatio * 3000), now, 0.12);
    }

    if (this.rpmLayers.length > 0 && this.rpmLoopBus) {
      const mix = rpmLayerMode === 'idle-high'
        ? resolveTrafficRpmLayerMix(rpm, speedKmh, this.rpmLayers, shifting)
        : resolveRpmLayerMix(rpm, this.rpmLayers, shifting ? 0.9 : 1);
      mix.forEach((layerMix, index) => {
        const layer = this.rpmLayers[index];
        const loadMix = resolveRpmLayerLoadGains(layerMix.gain, this.load, Boolean(layer.coastUrl), layer.coastTrimDb);
        this.loopSources[index]?.playbackRate.setTargetAtTime(layerMix.playbackRate, now, 0.04);
        this.coastLoopSources[index]?.playbackRate.setTargetAtTime(layerMix.playbackRate, now, 0.04);
        this.loopGains[index]?.gain.setTargetAtTime(Math.max(0.0001, loadMix.loadGain), now, 0.05);
        this.coastLoopGains[index]?.gain.setTargetAtTime(Math.max(0.0001, loadMix.coastGain), now, 0.07);
      });
      const hasCoastTracks = this.rpmLayers.some((layer) => Boolean(layer.coastUrl));
      const baseGain = this.carAudio ? 0.68 : 0.74;
      const loadGain = hasCoastTracks ? 0.08 : this.carAudio ? 0.2 : 0.22;
      const targetGain = (baseGain + Math.sqrt(this.load) * loadGain) * mechanicalGain * (shifting ? 0.72 : 1);
      this.rpmLoopBus.gain.setTargetAtTime(now < this.startupMixUntil ? 0.08 : targetGain, now, 0.06);
      return;
    }

    if (this.loopSources.length > 0) {
      const minimumRate = this.carAudio ? 0.38 : 0.32;
      const maximumRate = this.carAudio ? 1.42 : 1.55;
      const playbackRate = clamp((rpm / this.anchorRpm) * (shifting ? 0.9 : 1), minimumRate, maximumRate);
      this.loopSources.forEach((source) => source?.playbackRate.setTargetAtTime(playbackRate, now, 0.06));
      if (this.loopSources.length === 1) {
        const baseGain = this.carAudio ? 0.58 : 0.76;
        const loadGain = this.carAudio ? 0.2 : 0.22;
        this.loopGains[0]?.gain.setTargetAtTime((baseGain + Math.sqrt(this.load) * loadGain) * mechanicalGain * (shifting ? 0.72 : 1), now, 0.06);
      } else {
        const loadGain = this.carAudio ? 0.78 : 0.9;
        const coastGain = this.carAudio ? 0.58 : 0.68;
        this.loopGains[0]?.gain.setTargetAtTime((0.04 + Math.sqrt(this.load) * loadGain) * mechanicalGain * (shifting ? 0.72 : 1), now, 0.05);
        this.loopGains[1]?.gain.setTargetAtTime(0.04 + Math.sqrt(1 - this.load) * coastGain, now, 0.08);
      }
    }
  }

  async resume() {
    if (!this.context || this.context.state === 'closed') return false;
    if (this.context.state !== 'suspended') return true;
    try {
      await this.context.resume();
      return true;
    } catch {
      return false;
    }
  }

  triggerThrottleTransient(strength = 1) {
    const context = this.context;
    if (!context || !this.throttleTransientBuffer || this.stopped || this.rpmRatio > 0.5) return false;
    const now = context.currentTime;
    if (now - this.throttleTransientGate.lastTriggerAt < THROTTLE_TRANSIENT_COOLDOWN_SECONDS) return false;

    this.throttleTransientGate = {
      initialized: true,
      armed: false,
      previousLoad: this.load,
      lastTriggerAt: now,
    };
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    return this.playThrottleTransient(strength);
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.abortController?.abort();
    this.abortController = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;

    const context = this.context;
    const master = this.master;
    const sources = [
      ...this.loopSources.filter((source): source is AudioBufferSourceNode => source !== null),
      ...this.coastLoopSources.filter((source): source is AudioBufferSourceNode => source !== null),
      ...this.throttleTransientVoices.map((voice) => voice.source),
      ...(this.startupVoice ? [this.startupVoice.source] : []),
    ];
    this.context = null;
    this.master = null;
    this.filter = null;
    this.bassFilter = null;
    this.lowpassFilter = null;
    this.rpmLoopBus = null;
    this.loopSources = [];
    this.loopGains = [];
    this.coastLoopSources = [];
    this.coastLoopGains = [];
    this.rpmLayers = [];
    this.startupVoice = null;
    this.startupMixUntil = 0;
    this.throttleTransientBuffer = null;
    this.throttleTransientStartOffset = 0;
    this.throttleTransientVoices = [];
    this.throttleTransientGate = createThrottleTransientGate();
    this.currentRpm = 0;
    this.mechanicalTuning = undefined;
    if (!context || context.state === 'closed') return;
    if (!master) return;

    const now = context.currentTime;
    master.gain.cancelAndHoldAtTime(now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    sources.forEach((source) => {
      try {
        source.stop(now + 0.23);
      } catch {
        // A source can already be stopped while a rapid profile switch is settling.
      }
    });
    window.setTimeout(() => {
      sources.forEach((source) => source.disconnect());
      master.disconnect();
    }, 260);
  }

  private attachRpmLayer(context: AudioContext, index: number, loadBuffer: AudioBuffer, coastBuffer?: AudioBuffer) {
    const layer = this.rpmLayers[index];
    const loopBus = this.rpmLoopBus;
    if (!layer || !loopBus || this.stopped || this.context !== context || this.loopSources[index]) return;

    const loadSource = context.createBufferSource();
    const loadGain = context.createGain();
    const initialMix = resolveRpmLayerMix(this.currentRpm || layer.anchorRpm, this.rpmLayers)[index];
    loadSource.buffer = loadBuffer;
    loadSource.loop = true;
    loadSource.playbackRate.value = initialMix.playbackRate;
    // A decoded layer may arrive while the car is already accelerating. Start it
    // silent and let the next dynamics frame fade it in instead of exposing the
    // buffer's first sample at full gain.
    loadGain.gain.value = 0.0001;
    let destination: AudioNode = loopBus;
    if (layer.lowpassHz) {
      const lowpass = context.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = layer.lowpassHz;
      lowpass.Q.value = 0.6;
      lowpass.connect(loopBus);
      destination = lowpass;
    }
    loadSource.connect(loadGain).connect(destination);
    loadSource.start();
    this.loopSources[index] = loadSource;
    this.loopGains[index] = loadGain;

    if (coastBuffer) {
      const coastSource = context.createBufferSource();
      const coastGain = context.createGain();
      coastSource.buffer = coastBuffer;
      coastSource.loop = true;
      coastSource.playbackRate.value = initialMix.playbackRate;
      coastGain.gain.value = 0.0001;
      coastSource.connect(coastGain).connect(destination);
      coastSource.start();
      this.coastLoopSources[index] = coastSource;
      this.coastLoopGains[index] = coastGain;
    }
  }

  private async loadRemainingRpmLayers(context: AudioContext, loadedBuffers: Map<string, AudioBuffer>) {
    await Promise.allSettled(this.rpmLayers.map(async (layer, index) => {
      if (this.loopSources[index]) return;
      const loadBuffer = loadedBuffers.get(layer.url) ?? await loadDecodedAudio(context, layer.url);
      const coastBuffer = layer.coastUrl
        ? loadedBuffers.get(layer.coastUrl) ?? await loadDecodedAudio(context, layer.coastUrl)
        : undefined;
      this.attachRpmLayer(context, index, loadBuffer, coastBuffer);
    }));
  }

  private playStartup(buffer: AudioBuffer, startup: StartupSound) {
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.stopped) return;
    const playbackWindow = resolveThrottleTransientWindow(buffer.duration, startup.startOffsetSeconds ?? 0);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = decibelsToGain(startup.trimDb ?? 0);
    source.connect(gain).connect(master);
    this.startupVoice = { source, gain };
    this.startupMixUntil = context.currentTime + playbackWindow.duration;
    source.onended = () => {
      if (this.startupVoice?.source === source) this.startupVoice = null;
      source.disconnect();
      gain.disconnect();
    };
    source.start(context.currentTime, playbackWindow.startOffset);
  }

  private ensureActive() {
    if (this.stopped) throw new Error('发动机声浪载入已取消');
  }

  private playThrottleTransient(strength: number) {
    const context = this.context;
    const buffer = this.throttleTransientBuffer;
    const master = this.master;
    if (!context || !buffer || !master || this.stopped) return false;

    const now = context.currentTime;
    if (this.throttleTransientVoices.length >= MAX_THROTTLE_TRANSIENT_VOICES) {
      const oldest = this.throttleTransientVoices.shift();
      if (oldest) {
        oldest.gain.gain.cancelAndHoldAtTime(now);
        oldest.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
        try {
          oldest.source.stop(now + 0.016);
        } catch {
          // The oldest one-shot may already be ending naturally.
        }
      }
    }

    const source = context.createBufferSource();
    const gain = context.createGain();
    const peakGain = this.throttleTransientGain * (0.7 + clamp(strength, 0, 1) * 0.3);
    const playbackWindow = resolveThrottleTransientWindow(buffer.duration, this.throttleTransientStartOffset);
    const endTime = now + playbackWindow.duration;
    source.buffer = buffer;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain * 0.72), now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, endTime);
    source.connect(gain).connect(master);

    const voice = { source, gain };
    this.throttleTransientVoices.push(voice);
    source.onended = () => {
      this.throttleTransientVoices = this.throttleTransientVoices.filter((item) => item !== voice);
      source.disconnect();
      gain.disconnect();
    };
    source.start(now, playbackWindow.startOffset);
    source.stop(endTime + 0.01);
    return true;
  }

  private scheduleGrains() {
    const context = this.context;
    const buffer = this.buffer;
    const master = this.master;
    if (!context || !buffer || !master || this.stopped) return;

    const scheduleUntil = context.currentTime + 0.28;
    while (this.nextGrainTime < scheduleUntil) {
      const grainDuration = 0.95;
      const jitter = (Math.random() - 0.5) * 0.006;
      const positionRatio = this.sampleStart + (this.sampleEnd - this.sampleStart) * Math.pow(this.rpmRatio, 0.9);
      const offset = Math.max(0, Math.min(buffer.duration - grainDuration, buffer.duration * (positionRatio + jitter)));
      const source = context.createBufferSource();
      const envelope = context.createGain();

      source.buffer = buffer;
      source.playbackRate.value = 0.97 + this.rpmRatio * 0.08 + (Math.random() - 0.5) * 0.008;
      envelope.gain.setValueAtTime(0.0001, this.nextGrainTime);
      envelope.gain.exponentialRampToValueAtTime(0.38 + this.load * 0.07, this.nextGrainTime + 0.16);
      envelope.gain.setValueAtTime(0.38 + this.load * 0.07, this.nextGrainTime + grainDuration - 0.2);
      envelope.gain.exponentialRampToValueAtTime(0.0001, this.nextGrainTime + grainDuration);

      source.connect(envelope).connect(master);
      source.start(this.nextGrainTime, offset, grainDuration);
      source.stop(this.nextGrainTime + grainDuration + 0.02);
      this.nextGrainTime += 0.38;
    }
  }
}
