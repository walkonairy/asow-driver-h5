export type SampleEngineOptions = {
  url?: string;
  sampleStart?: number;
  sampleEnd?: number;
  loadUrl?: string;
  coastUrl?: string;
  anchorRpm?: number;
};

export class SampleEngine {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private loopSources: AudioBufferSourceNode[] = [];
  private loopGains: GainNode[] = [];
  private anchorRpm = 5500;
  private timer: number | null = null;
  private nextGrainTime = 0;
  private rpmRatio = 0;
  private load = 0;
  private sampleStart = 0.08;
  private sampleEnd = 0.86;
  private stopped = false;

  async start(options: SampleEngineOptions) {
    this.context = new AudioContext({ latencyHint: 'interactive' });
    this.stopped = false;
    this.sampleStart = options.sampleStart ?? this.sampleStart;
    this.sampleEnd = options.sampleEnd ?? this.sampleEnd;
    this.anchorRpm = options.anchorRpm ?? this.anchorRpm;

    const urls = options.loadUrl && options.coastUrl ? [options.loadUrl, options.coastUrl] : options.url ? [options.url] : [];
    if (urls.length === 0) throw new Error('没有可用的发动机录音');
    const responses = await Promise.all(urls.map((url) => fetch(url)));
    if (responses.some((response) => !response.ok)) throw new Error('无法加载发动机录音');
    const buffers = await Promise.all(responses.map(async (response) => this.context!.decodeAudioData(await response.arrayBuffer())));
    this.buffer = buffers[0];
    await this.context.resume();

    const master = this.context.createGain();
    const highpass = this.context.createBiquadFilter();
    const presence = this.context.createBiquadFilter();
    const compressor = this.context.createDynamicsCompressor();

    master.gain.value = 0.0001;
    highpass.type = 'highpass';
    highpass.frequency.value = 30;
    highpass.Q.value = 0.5;
    presence.type = 'peaking';
    presence.frequency.value = 1800;
    presence.Q.value = 0.72;
    presence.gain.value = 1.5;
    compressor.threshold.value = -8;
    compressor.knee.value = 10;
    compressor.ratio.value = 1.6;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.12;

    master.connect(highpass).connect(presence).connect(compressor).connect(this.context.destination);
    master.gain.exponentialRampToValueAtTime(0.68, this.context.currentTime + 0.32);
    this.master = master;
    this.filter = presence;

    if (buffers.length === 2) {
      buffers.forEach((buffer, index) => {
        const source = this.context!.createBufferSource();
        const gain = this.context!.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.playbackRate.value = 0.32;
        gain.gain.value = index === 0 ? 0.0001 : 0.72;
        source.connect(gain).connect(master);
        source.start();
        this.loopSources.push(source);
        this.loopGains.push(gain);
      });
    } else {
      this.nextGrainTime = this.context.currentTime;
      this.scheduleGrains();
      this.timer = window.setInterval(() => this.scheduleGrains(), 60);
    }
  }

  setDynamics(rpm: number, redline: number, load: number) {
    if (!this.context || !this.filter) return;
    this.rpmRatio = Math.max(0, Math.min(1, rpm / redline));
    this.load = Math.max(0, Math.min(1, load));

    const now = this.context.currentTime;
    this.filter.frequency.setTargetAtTime(1200 + this.rpmRatio * 1800, now, 0.08);
    this.filter.gain.setTargetAtTime(1.2 + this.load * 1.3, now, 0.08);
    if (this.loopSources.length === 2) {
      const playbackRate = Math.max(0.32, Math.min(1.55, rpm / this.anchorRpm));
      this.loopSources.forEach((source) => source.playbackRate.setTargetAtTime(playbackRate, now, 0.06));
      this.loopGains[0].gain.setTargetAtTime(0.04 + Math.sqrt(this.load) * 0.9, now, 0.05);
      this.loopGains[1].gain.setTargetAtTime(0.04 + Math.sqrt(1 - this.load) * 0.68, now, 0.08);
    }
  }

  async resume() {
    if (!this.context || this.context.state !== 'suspended') return true;
    try {
      await this.context.resume();
      return true;
    } catch {
      return false;
    }
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;

    if (!this.context || !this.master) return;
    const context = this.context;
    const now = context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(this.master.gain.value, 0.0001), now);
    this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    window.setTimeout(() => {
      void context.close();
    }, 260);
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
