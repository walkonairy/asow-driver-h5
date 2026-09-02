export type RpmLoopLayer = {
  url: string;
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
  throttleTransient?: ThrottleTransient;
};

export type RpmLayerMix = {
  weight: number;
  gain: number;
  playbackRate: number;
};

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

export function resolveRpmLayerMix(rpm: number, layers: readonly RpmLoopLayer[]): RpmLayerMix[] {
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
      playbackRate: clamp(safeRpm / layer.anchorRpm, minimumRate, maximumRate),
    };
  });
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
  private loopSources: AudioBufferSourceNode[] = [];
  private loopGains: GainNode[] = [];
  private rpmLayers: RpmLoopLayer[] = [];
  private throttleTransientBuffer: AudioBuffer | null = null;
  private throttleTransientGain = decibelsToGain(-8);
  private throttleTransientStartOffset = 0;
  private throttleTransientVoices: Array<{ source: AudioBufferSourceNode; gain: GainNode }> = [];
  private throttleTransientGate = createThrottleTransientGate();
  private anchorRpm = 5500;
  private timer: number | null = null;
  private nextGrainTime = 0;
  private rpmRatio = 0;
  private load = 0;
  private sampleStart = 0.08;
  private sampleEnd = 0.86;
  private stopped = false;
  private carAudio = false;
  private carLowpassBaseHz = 8800;
  private carBassDb = 1.4;
  private carPresenceDb = -3;
  private abortController: AbortController | null = null;

  async start(options: SampleEngineOptions) {
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    this.stopped = false;
    this.sampleStart = options.sampleStart ?? this.sampleStart;
    this.sampleEnd = options.sampleEnd ?? this.sampleEnd;
    this.anchorRpm = options.anchorRpm ?? this.anchorRpm;
    this.carAudio = options.carAudio ?? false;
    this.carLowpassBaseHz = options.carAudioTuning?.lowpassBaseHz ?? this.carLowpassBaseHz;
    this.carBassDb = options.carAudioTuning?.bassDb ?? this.carBassDb;
    this.carPresenceDb = options.carAudioTuning?.presenceDb ?? this.carPresenceDb;
    this.rpmLayers = normalizeRpmLayers(options.rpmLayers);

    const legacyLoopUrls = options.loadUrl && options.coastUrl ? [options.loadUrl, options.coastUrl] : [];
    const continuousUrls = this.rpmLayers.length > 0
      ? this.rpmLayers.map((layer) => layer.url)
      : legacyLoopUrls.length > 0
        ? legacyLoopUrls
        : options.url
          ? [options.url]
          : [];
    if (continuousUrls.length === 0) throw new Error('没有可用的发动机录音');
    const urls = [...new Set([...continuousUrls, ...(options.throttleTransient ? [options.throttleTransient.url] : [])])];

    const abortController = new AbortController();
    this.abortController = abortController;
    const responses = await Promise.all(urls.map((url) => fetch(url, { signal: abortController.signal })));
    this.ensureActive();
    if (responses.some((response) => !response.ok)) throw new Error('无法加载发动机录音');
    const buffers = await Promise.all(responses.map(async (response) => context.decodeAudioData(await response.arrayBuffer())));
    this.ensureActive();
    this.abortController = null;
    this.buffer = buffers[0];
    await context.resume();
    this.ensureActive();

    const bufferByUrl = new Map(urls.map((url, index) => [url, buffers[index]]));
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
      this.rpmLayers.forEach((layer) => {
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = bufferByUrl.get(layer.url) ?? null;
        source.loop = true;
        gain.gain.value = 0.0001;
        if (layer.lowpassHz) {
          const lowpass = context.createBiquadFilter();
          lowpass.type = 'lowpass';
          lowpass.frequency.value = layer.lowpassHz;
          lowpass.Q.value = 0.6;
          source.connect(lowpass).connect(gain).connect(loopBus);
        } else {
          source.connect(gain).connect(loopBus);
        }
        source.start();
        this.loopSources.push(source);
        this.loopGains.push(gain);
      });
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

  setDynamics(rpm: number, redline: number, load: number) {
    if (!this.context || !this.filter) return;
    this.rpmRatio = clamp(rpm / redline, 0, 1);
    this.load = clamp(load, 0, 1);

    const now = this.context.currentTime;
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
      const mix = resolveRpmLayerMix(rpm, this.rpmLayers);
      mix.forEach((layer, index) => {
        this.loopSources[index].playbackRate.setTargetAtTime(layer.playbackRate, now, 0.04);
        this.loopGains[index].gain.setTargetAtTime(Math.max(0.0001, layer.gain), now, 0.05);
      });
      const baseGain = this.carAudio ? 0.68 : 0.74;
      const loadGain = this.carAudio ? 0.2 : 0.22;
      this.rpmLoopBus.gain.setTargetAtTime(baseGain + Math.sqrt(this.load) * loadGain, now, 0.06);
      return;
    }

    if (this.loopSources.length > 0) {
      const minimumRate = this.carAudio ? 0.38 : 0.32;
      const maximumRate = this.carAudio ? 1.42 : 1.55;
      const playbackRate = clamp(rpm / this.anchorRpm, minimumRate, maximumRate);
      this.loopSources.forEach((source) => source.playbackRate.setTargetAtTime(playbackRate, now, 0.06));
      if (this.loopSources.length === 1) {
        const baseGain = this.carAudio ? 0.58 : 0.76;
        const loadGain = this.carAudio ? 0.2 : 0.22;
        this.loopGains[0].gain.setTargetAtTime(baseGain + Math.sqrt(this.load) * loadGain, now, 0.06);
      } else {
        const loadGain = this.carAudio ? 0.78 : 0.9;
        const coastGain = this.carAudio ? 0.58 : 0.68;
        this.loopGains[0].gain.setTargetAtTime(0.04 + Math.sqrt(this.load) * loadGain, now, 0.05);
        this.loopGains[1].gain.setTargetAtTime(0.04 + Math.sqrt(1 - this.load) * coastGain, now, 0.08);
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
    const sources = [...this.loopSources, ...this.throttleTransientVoices.map((voice) => voice.source)];
    this.context = null;
    this.master = null;
    this.filter = null;
    this.bassFilter = null;
    this.lowpassFilter = null;
    this.rpmLoopBus = null;
    this.loopSources = [];
    this.loopGains = [];
    this.rpmLayers = [];
    this.throttleTransientBuffer = null;
    this.throttleTransientStartOffset = 0;
    this.throttleTransientVoices = [];
    this.throttleTransientGate = createThrottleTransientGate();
    if (!context || context.state === 'closed') return;

    const closeContext = () => {
      if (context.state !== 'closed') void context.close().catch(() => undefined);
    };
    if (!master) {
      closeContext();
      return;
    }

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
    window.setTimeout(closeContext, 260);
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
