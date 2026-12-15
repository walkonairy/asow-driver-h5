'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import { AudioLines, ChevronLeft, ChevronRight, CircleGauge, Gauge, LayoutGrid, LocateFixed, Minus, Plus, Power, Radio, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { DriverInstruments } from '@/components/driver-instruments';
import { BrandSwitcher, EngineGarage } from '@/components/engine-garage';
import { DriverSettings } from '@/components/driver-settings';
import { advanceFreeRevRpm, advanceRpm, approachSimulationSpeed, compensateAudioSpeed, drivetrainRpm, frameDeltaSeconds, isCarBrowser, resolveEngineLoad, selectAutomaticGear, shouldRestartGpsTracking, updatePowerDemand, type AudioOutputMode, type DrivingMode } from '@/lib/driving-model';
import { GpsSpeedTracker } from '@/lib/gps-speed-tracker';
import { clearOfflineResources, downloadOfflineResources, isOfflineProfileCached, markOfflineProfiles, uniqueOfflineUrls } from '@/lib/offline-cache';
import { preloadEngineAudio, SampleEngine } from '@/lib/sample-engine';
import { createEngineOptions, engineCoverUrl, garageBrands, profileAudioUrls, profiles, publicPath, type EngineProfile } from '@/lib/engine-profiles';

const PROFILE_STORAGE_KEY = 'asow-driver-profile';
const BRAND_PROFILE_PREFIX = 'asow-driver-brand-';
const GEARBOX_STORAGE_KEY = 'asow-driver-gearbox';
const DRIVING_MODE_STORAGE_KEY = 'asow-driver-driving-mode';
const OUTPUT_MODE_STORAGE_KEY = 'asow-driver-output-mode';
const LATENCY_TRIM_STORAGE_KEY = 'asow-driver-latency-trim';
const VOLUME_STORAGE_KEY = 'asow-driver-volume';
const LAST_VOLUME_STORAGE_KEY = 'asow-driver-last-volume';
const MIN_REV_PULSE_MS = 160;
const AUDIO_TICK_MS = 20;
const DISPLAY_TICK_MS = 40;

export default function Home() {
  const [profile, setProfile] = useState(profiles[0]);
  const [view, setView] = useState<'drive' | 'garage'>('drive');
  const [requestProfile, setRequestProfile] = useState<EngineProfile | null>(null);
  const [revHeld, setRevHeld] = useState(false);
  const revInput = useRef({ held: false, pulseUntil: 0 });
  const [volume, setVolume] = useState(100);
  // Older installs only persisted 0 while muted, so the previous level is unknown.
  const lastVolume = useRef(20);
  const lastPlayedByBrand = useRef(new Map<string, EngineProfile>());
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const settingsRef = useRef<HTMLDialogElement>(null);
  const [running, setRunning] = useState(false);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [throttle, setThrottle] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [targetSpeed, setTargetSpeed] = useState(0);
  const [rpm, setRpm] = useState(profile.idle);
  const [gear, setGear] = useState(1);
  const [gearbox, setGearbox] = useState<'auto' | 'manual'>('auto');
  const [drivingMode, setDrivingMode] = useState<DrivingMode>('adaptive');
  const [outputMode, setOutputMode] = useState<AudioOutputMode>('car');
  const [latencyTrimMs, setLatencyTrimMs] = useState(0);
  const [offlineAvailable, setOfflineAvailable] = useState(false);
  const [offlineDownloading, setOfflineDownloading] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState({ completed: 0, total: 0 });
  const [offlineMessage, setOfflineMessage] = useState('正在检查离线资源');
  const [downloadedProfileIds, setDownloadedProfileIds] = useState<Set<string>>(() => new Set());
  const [shifting, setShifting] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsLabel, setGpsLabel] = useState('GPS 关闭');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const engineRef = useRef<SampleEngine | null>(null);
  const pendingEngineRef = useRef<SampleEngine | null>(null);
  const activeProfileRef = useRef(profile);
  const throttleRef = useRef(0);
  const powerDemandRef = useRef(0);
  const accelerationRef = useRef(0);
  const speedRef = useRef(0);
  const targetSpeedRef = useRef(0);
  const soundSpeedRef = useRef(0);
  const gearRef = useRef(1);
  const rpmRef = useRef(profile.idle);
  const shiftingRef = useRef(false);
  const shiftCooldownRef = useRef(0);
  const shiftTimerRef = useRef<number | null>(null);
  const preloadTimerRef = useRef<number | null>(null);
  const audioRequestRef = useRef(0);
  const gpsTrackerRef = useRef(new GpsSpeedTracker());

  function pressRev() {
    if (revInput.current.held) return;
    revInput.current = { held: true, pulseUntil: performance.now() + MIN_REV_PULSE_MS };
    setRevHeld(true);
  }

  function releaseRev() {
    revInput.current.held = false;
    setRevHeld(false);
  }

  const cancelRev = useCallback(() => {
    revInput.current = { held: false, pulseUntil: 0 };
    setRevHeld(false);
  }, []);

  useEffect(() => {
    const syncView = () => {
      setView(window.location.hash === '#garage' ? 'garage' : 'drive');
      cancelRev();
    };
    syncView();
    window.addEventListener('hashchange', syncView);
    window.addEventListener('blur', cancelRev);
    document.addEventListener('visibilitychange', cancelRev);
    return () => {
      window.removeEventListener('hashchange', syncView);
      window.removeEventListener('blur', cancelRev);
      document.removeEventListener('visibilitychange', cancelRev);
    };
  }, [cancelRev]);

  const refreshOfflineProfiles = useCallback(async () => {
    if (!('caches' in window)) return;
    const downloaded = new Set<string>();
    await Promise.all(profiles.map(async (candidate) => {
      if (await isOfflineProfileCached(candidate.id, profileAudioUrls(candidate))) downloaded.add(candidate.id);
    }));
    setDownloadedProfileIds(downloaded);
    setOfflineMessage(downloaded.size === profiles.length
      ? '全部声浪已保存在本机'
      : downloaded.size > 0
        ? `已下载 ${downloaded.size} / ${profiles.length} 款声浪`
        : '可提前下载，下一次无需重新加载音频');
  }, []);

  const resetMotion = useCallback(() => {
    gpsTrackerRef.current.reset();
    cancelRev();
    speedRef.current = 0;
    soundSpeedRef.current = 0;
    throttleRef.current = 0;
    setSpeed(0);
    setThrottle(0);
    powerDemandRef.current = 0;
    accelerationRef.current = 0;
    targetSpeedRef.current = 0;
    setTargetSpeed(0);
  }, [cancelRev]);

  const startGps = useCallback(() => {
    const localSecureHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !localSecureHost) {
      setGpsLabel('GPS 需要 HTTPS');
      return false;
    }
    if (!('geolocation' in navigator)) {
      setGpsLabel('GPS 不可用');
      return false;
    }
    resetMotion();
    setGpsActive(true);
    setGpsLabel('GPS 搜索中');
    return true;
  }, [resetMotion]);

  useEffect(() => {
    let cancelled = false;
    const prepareOfflineMode = async () => {
      const supported = process.env.NODE_ENV === 'production'
        && window.isSecureContext
        && 'caches' in window
        && 'serviceWorker' in navigator;
      if (!supported) {
        setOfflineMessage(process.env.NODE_ENV === 'production' ? '当前浏览器不支持离线下载' : '部署到 HTTPS 后可使用离线下载');
        return;
      }
      try {
        await navigator.serviceWorker.register(`${publicPath}/sw.js`, {
          scope: `${publicPath}/`,
          updateViaCache: 'none',
        });
        await navigator.serviceWorker.ready;
        if (cancelled) return;
        await refreshOfflineProfiles();
        if (!cancelled) setOfflineAvailable(true);
      } catch {
        if (!cancelled) setOfflineMessage('离线服务启动失败，请刷新页面重试');
      }
    };
    void prepareOfflineMode();
    return () => {
      cancelled = true;
    };
  }, [refreshOfflineProfiles]);

  useEffect(() => {
    const recoverAudio = () => {
      if (!document.hidden) void engineRef.current?.resume();
    };
    document.addEventListener('visibilitychange', recoverAudio);
    window.addEventListener('focus', recoverAudio);
    window.addEventListener('pageshow', recoverAudio);
    return () => {
      document.removeEventListener('visibilitychange', recoverAudio);
      window.removeEventListener('focus', recoverAudio);
      window.removeEventListener('pageshow', recoverAudio);
      audioRequestRef.current += 1;
      pendingEngineRef.current?.stop();
      engineRef.current?.stop();
      if (shiftTimerRef.current !== null) window.clearTimeout(shiftTimerRef.current);
      if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      let preferredProfile = profiles[0];
      try {
        const savedProfile = profiles.find((item) => item.id === window.localStorage.getItem(PROFILE_STORAGE_KEY));
        if (savedProfile) {
          preferredProfile = savedProfile;
          activeProfileRef.current = savedProfile;
          setProfile(savedProfile);
          rpmRef.current = savedProfile.idle;
          setRpm(savedProfile.idle);
        }
        const savedGearbox = window.localStorage.getItem(GEARBOX_STORAGE_KEY);
        if (savedGearbox === 'auto' || savedGearbox === 'manual') setGearbox(savedGearbox);
        const savedDrivingMode = window.localStorage.getItem(DRIVING_MODE_STORAGE_KEY);
        if (savedDrivingMode === 'traffic' || savedDrivingMode === 'smooth' || savedDrivingMode === 'adaptive' || savedDrivingMode === 'aggressive') {
          setDrivingMode(savedDrivingMode);
        }
        const savedOutputMode = window.localStorage.getItem(OUTPUT_MODE_STORAGE_KEY);
        if (savedOutputMode === 'car' || savedOutputMode === 'headphones' || savedOutputMode === 'bluetooth') {
          setOutputMode(savedOutputMode);
        } else if (!isCarBrowser(navigator.userAgent)) {
          setOutputMode('headphones');
        }
        const savedLatencyTrim = Number(window.localStorage.getItem(LATENCY_TRIM_STORAGE_KEY));
        if (Number.isFinite(savedLatencyTrim)) setLatencyTrimMs(Math.max(0, Math.min(250, savedLatencyTrim)));
        const savedVolume = window.localStorage.getItem(VOLUME_STORAGE_KEY);
        if (savedVolume !== null && Number.isFinite(Number(savedVolume))) setVolume(Math.max(0, Math.min(100, Number(savedVolume))));
        const previousVolume = Number(window.localStorage.getItem(LAST_VOLUME_STORAGE_KEY));
        if (previousVolume > 0 && previousVolume <= 100) lastVolume.current = previousVolume;
        for (const brand of garageBrands) {
          if (brand.models.length < 2) continue;
          const savedId = window.localStorage.getItem(BRAND_PROFILE_PREFIX + brand.id);
          const remembered = brand.models.find((model) => model.id === savedId);
          if (remembered) lastPlayedByBrand.current.set(brand.id, remembered);
        }
      } catch {
        // Device-local preferences are optional in restricted car browser modes.
      }
      void preloadEngineAudio(createEngineOptions(preferredProfile, preferredProfile.idle));
      setPreferencesReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!preferencesReady) return;
    if (volume > 0) lastVolume.current = volume;
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, profile.id);
      window.localStorage.setItem(GEARBOX_STORAGE_KEY, gearbox);
      window.localStorage.setItem(DRIVING_MODE_STORAGE_KEY, drivingMode);
      window.localStorage.setItem(OUTPUT_MODE_STORAGE_KEY, outputMode);
      window.localStorage.setItem(LATENCY_TRIM_STORAGE_KEY, String(latencyTrimMs));
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
      window.localStorage.setItem(LAST_VOLUME_STORAGE_KEY, String(lastVolume.current));
    } catch {
      // Keep driving controls usable even when local storage is unavailable.
    }
  }, [drivingMode, gearbox, latencyTrimMs, outputMode, preferencesReady, profile.id, volume]);

  useEffect(() => {
    if (!preferencesReady) return;
    const brand = garageBrands.find((item) => item.models.includes(profile));
    if (!brand || brand.models.length < 2) return;
    lastPlayedByBrand.current.set(brand.id, profile);
    try {
      window.localStorage.setItem(BRAND_PROFILE_PREFIX + brand.id, profile.id);
    } catch {
      // The in-memory selection still survives navigation to the garage.
    }
  }, [preferencesReady, profile]);

  useEffect(() => {
    engineRef.current?.setVolume(volume / 100);
    pendingEngineRef.current?.setVolume(volume / 100);
  }, [volume]);

  useEffect(() => {
    const maximum = Math.floor(profile.topSpeed / 5) * 5;
    if (targetSpeedRef.current <= maximum) return;
    targetSpeedRef.current = maximum;
    setTargetSpeed(maximum);
  }, [profile.topSpeed]);

  function beginShift(nextGear: number) {
    if (nextGear === gearRef.current || shiftingRef.current) return;
    shiftingRef.current = true;
    shiftCooldownRef.current = 0.36;
    gearRef.current = nextGear;
    setGear(nextGear);
    setShifting(true);
    shiftTimerRef.current = window.setTimeout(() => {
      shiftingRef.current = false;
      setShifting(false);
      shiftTimerRef.current = null;
    }, 160);
  }

  useEffect(() => {
    if (!gpsActive || !('geolocation' in navigator)) return;
    let watching = true;
    let watch: number | null = null;
    let watchStartedAtMs = Date.now();
    let lastFixAtMs = 0;

    const receivePosition = (position: GeolocationPosition) => {
      if (!watching) return;
      lastFixAtMs = Date.now();
      const measurement = gpsTrackerRef.current.acceptFix({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        sensorSpeedMs: position.coords.speed,
        receivedAtMs: lastFixAtMs,
      });
      setSpeed(measurement.displaySpeedKmh);
      const gapLabel = measurement.fixGapMs === null ? '' : ` · ${measurement.fixGapMs}ms`;
      setGpsLabel(`GPS 已定位 · ${measurement.source === 'sensor' ? '车速直读' : '坐标测速'}${gapLabel} · ±${Math.round(position.coords.accuracy)}m`);
    };

    const receiveError = (error: GeolocationPositionError) => {
      if (!watching) return;
      if (error.code === error.PERMISSION_DENIED) {
        resetMotion();
        setGpsActive(false);
        setGpsLabel('定位未授权，可在浏览器中允许后重试');
        return;
      }
      setGpsLabel(error.code === error.TIMEOUT ? 'GPS 重新定位中' : 'GPS 信号暂不可用');
    };

    const beginWatch = () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      watchStartedAtMs = Date.now();
      watch = navigator.geolocation.watchPosition(receivePosition, receiveError, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      });
    };

    const recoverTracking = () => {
      if (document.hidden || !shouldRestartGpsTracking(Date.now(), watchStartedAtMs, lastFixAtMs)) return;
      setGpsLabel('GPS 重新定位中');
      beginWatch();
    };

    beginWatch();
    const watchdog = window.setInterval(recoverTracking, 5000);
    document.addEventListener('visibilitychange', recoverTracking);
    window.addEventListener('focus', recoverTracking);
    window.addEventListener('pageshow', recoverTracking);
    return () => {
      watching = false;
      window.clearInterval(watchdog);
      document.removeEventListener('visibilitychange', recoverTracking);
      window.removeEventListener('focus', recoverTracking);
      window.removeEventListener('pageshow', recoverTracking);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
    };
  }, [gpsActive, resetMotion]);

  useEffect(() => {
    if (!running) return;
    let previousTickMs = performance.now();
    let displayElapsedMs = 0;
    let gpsWasStale = false;
    const timer = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine || activeProfileRef.current !== profile) return;
      const currentTickMs = performance.now();
      const deltaSeconds = frameDeltaSeconds(previousTickMs, currentTickMs);
      displayElapsedMs += currentTickMs - previousTickMs;
      previousTickMs = currentTickMs;
      let nextSpeed = speedRef.current;
      let nextThrottle = throttleRef.current;
      let nextAcceleration = 0;
      const stationary = !gpsActive && targetSpeedRef.current === 0 && nextSpeed < 1;
      const freeRev = stationary && (revInput.current.held || currentTickMs < revInput.current.pulseUntil);

      if (!gpsActive) {
        const previousSpeed = nextSpeed;
        const simulationTarget = Math.min(profile.topSpeed, targetSpeedRef.current);
        nextSpeed = approachSimulationSpeed(nextSpeed, simulationTarget, deltaSeconds);
        nextAcceleration = (nextSpeed - previousSpeed) / 3.6 / deltaSeconds;
        const holdingSpeed = Math.abs(simulationTarget - nextSpeed) < 0.1;
        nextThrottle = nextSpeed < 1
          ? 0
          : nextAcceleration > 0.05
            ? Math.min(100, 10 + nextAcceleration * 16)
            : holdingSpeed ? 10 : 0;
        if (freeRev) nextThrottle = 100;
      } else {
        const gpsDynamics = gpsTrackerRef.current.tick(deltaSeconds, Date.now());
        if (gpsDynamics.hasFix) {
          nextSpeed = gpsDynamics.audioSpeedKmh;
          nextAcceleration = gpsDynamics.accelerationMs2;
          nextThrottle = gpsDynamics.isStale || nextSpeed < 1 ? 0 : Math.max(0, Math.min(100, 10 + nextAcceleration * 16));
          if (gpsDynamics.isStale && !gpsWasStale) setGpsLabel('GPS 更新延迟 · 等待定位');
          gpsWasStale = gpsDynamics.isStale;
        }
      }

      speedRef.current = nextSpeed;
      throttleRef.current = nextThrottle;
      const nextSoundSpeed = compensateAudioSpeed(nextSpeed, nextAcceleration, outputMode, latencyTrimMs);
      soundSpeedRef.current = nextSoundSpeed;

      const predictiveDynamics = profile.id === 'lfa-v10';
      const nextPowerDemand = updatePowerDemand(
        powerDemandRef.current,
        nextAcceleration,
        deltaSeconds,
        predictiveDynamics ? accelerationRef.current : nextAcceleration,
      );
      accelerationRef.current = nextAcceleration;
      powerDemandRef.current = nextPowerDemand;

      shiftCooldownRef.current = Math.max(0, shiftCooldownRef.current - deltaSeconds);
      if (gearbox === 'auto' && !shiftingRef.current && shiftCooldownRef.current === 0) {
        beginShift(selectAutomaticGear(nextSoundSpeed, gearRef.current, Math.max(nextThrottle, nextPowerDemand * 100), profile, drivingMode));
      }

      const stationaryRev = stationary && (freeRev || rpmRef.current > profile.idle);
      const targetRpm = drivetrainRpm(nextSoundSpeed, gearRef.current, nextThrottle, profile, nextPowerDemand, drivingMode);
      const nextRpm = stationaryRev
        ? advanceFreeRevRpm(rpmRef.current, profile, freeRev, deltaSeconds, drivingMode)
        : advanceRpm(rpmRef.current, targetRpm, profile.redline, nextAcceleration, deltaSeconds, drivingMode, shiftingRef.current);
      const load = resolveEngineLoad(nextThrottle, nextPowerDemand, nextSoundSpeed, drivingMode, shiftingRef.current, predictiveDynamics ? nextAcceleration : undefined);
      engine.setDynamics(nextRpm, profile.redline, load, nextSoundSpeed, drivingMode === 'traffic' && !stationaryRev ? 'idle-high' : 'normal', shiftingRef.current);
      rpmRef.current = nextRpm;
      // Keep audio responsive without doubling dashboard renders on car browsers.
      if (displayElapsedMs >= DISPLAY_TICK_MS) {
        displayElapsedMs %= DISPLAY_TICK_MS;
        if (!gpsActive) setSpeed(nextSpeed);
        setThrottle(nextThrottle);
        setRpm(nextRpm);
      }
    }, AUDIO_TICK_MS);
    return () => window.clearInterval(timer);
  }, [drivingMode, gearbox, gpsActive, latencyTrimMs, outputMode, profile, running]);

  const cancelLoading = useCallback(() => {
    audioRequestRef.current += 1;
    pendingEngineRef.current?.stop();
    pendingEngineRef.current = null;
    setRequestProfile(null);
    setAudioStatus(engineRef.current ? 'ready' : 'idle');
  }, []);

  const chooseProfile = useCallback(async (nextProfile: EngineProfile) => {
    cancelRev();
    if (activeProfileRef.current.id === nextProfile.id && engineRef.current) {
      cancelLoading();
      return;
    }
    const request = ++audioRequestRef.current;
    pendingEngineRef.current?.stop();
    const previousEngine = engineRef.current;
    setRunning(Boolean(previousEngine));
    setAudioStatus('loading');
    setRequestProfile(nextProfile);
    const engine = new SampleEngine();
    engine.setVolume(volume / 100);
    pendingEngineRef.current = engine;
    const initialRpm = drivetrainRpm(soundSpeedRef.current, gearRef.current, throttleRef.current, nextProfile, powerDemandRef.current, drivingMode);
    try {
      await engine.start(createEngineOptions(nextProfile, initialRpm, isCarBrowser(navigator.userAgent), !previousEngine && speedRef.current < 1, drivingMode === 'traffic' ? 'idle-high' : 'normal'));
      if (request !== audioRequestRef.current || pendingEngineRef.current !== engine) {
        engine.stop();
        return;
      }
      const nextRpm = drivetrainRpm(soundSpeedRef.current, gearRef.current, throttleRef.current, nextProfile, powerDemandRef.current, drivingMode);
      const acceleration = nextProfile.id === 'lfa-v10' ? accelerationRef.current : undefined;
      engine.setDynamics(nextRpm, nextProfile.redline, resolveEngineLoad(throttleRef.current, powerDemandRef.current, soundSpeedRef.current, drivingMode, false, acceleration), soundSpeedRef.current, drivingMode === 'traffic' ? 'idle-high' : 'normal');
      pendingEngineRef.current = null;
      engineRef.current = engine;
      activeProfileRef.current = nextProfile;
      previousEngine?.stop();
      setProfile(nextProfile);
      rpmRef.current = nextRpm;
      setRpm(nextRpm);
      setRunning(true);
      setAudioStatus('ready');
      setRequestProfile(null);
      const profileIndex = profiles.findIndex((item) => item.id === nextProfile.id);
      const followingProfile = profiles[(profileIndex + 1) % profiles.length];
      if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
      preloadTimerRef.current = window.setTimeout(() => {
        preloadTimerRef.current = null;
        void preloadEngineAudio(createEngineOptions(followingProfile, followingProfile.idle, false, false, drivingMode === 'traffic' ? 'idle-high' : 'normal'));
      }, 1500);
    } catch {
      engine.stop();
      if (request === audioRequestRef.current) {
        pendingEngineRef.current = null;
        setRunning(Boolean(previousEngine));
        setAudioStatus('error');
      }
    }
  }, [cancelLoading, cancelRev, drivingMode, volume]);

  function stopGps() {
    resetMotion();
    setGpsActive(false);
    setGpsLabel('GPS 关闭');
  }

  function shift(nextGear: number) {
    if (nextGear < gearRef.current && drivetrainRpm(soundSpeedRef.current, nextGear, throttleRef.current, profile, powerDemandRef.current, drivingMode) >= profile.redline * 0.97) return;
    beginShift(nextGear);
  }

  function stopEngine() {
    audioRequestRef.current += 1;
    pendingEngineRef.current?.stop();
    engineRef.current?.stop();
    pendingEngineRef.current = null;
    engineRef.current = null;
    if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
    if (shiftTimerRef.current !== null) window.clearTimeout(shiftTimerRef.current);
    shiftingRef.current = false;
    shiftCooldownRef.current = 0;
    gearRef.current = 1;
    rpmRef.current = profile.idle;
    setRequestProfile(null);
    setAudioStatus('idle');
    setShifting(false);
    setRunning(false);
    setGear(1);
    setRpm(profile.idle);
    stopGps();
  }

  const loading = audioStatus === 'loading';
  const pendingProfile = loading ? requestProfile : null;
  const selectFromGarage = useCallback((candidate: EngineProfile) => {
    if (window.location.hash === '#garage') window.location.hash = 'drive';
    if (candidate === pendingProfile) return;
    void chooseProfile(candidate);
  }, [chooseProfile, pendingProfile]);

  const selectBrand = useCallback((brand: (typeof garageBrands)[number]) => {
    selectFromGarage(lastPlayedByBrand.current.get(brand.id) ?? brand.models[0]);
  }, [selectFromGarage]);

  const downloadProfiles = useCallback(async (all: boolean) => {
    if (!offlineAvailable || offlineDownloading) return;
    const targets = all ? profiles : [profile];
    setOfflineDownloading(true);
    setOfflineProgress({ completed: 0, total: 0 });
    setOfflineMessage(targets.length === profiles.length ? '正在准备全部声浪' : `正在准备 ${targets[0].name}`);
    try {
      if (navigator.storage?.persist) {
        try {
          await navigator.storage.persist();
        } catch {
          // Best-effort caching still works when persistent storage is unavailable.
        }
      }
      const packUrls = uniqueOfflineUrls([
        ...profiles.map(engineCoverUrl),
        ...garageBrands.flatMap((brand) => brand.logo ? [brand.logo] : []),
        ...targets.flatMap(profileAudioUrls),
      ]);
      await downloadOfflineResources(packUrls, (progress) => {
        setOfflineProgress(progress);
        setOfflineMessage(`正在下载 ${progress.completed} / ${progress.total}`);
      });
      await markOfflineProfiles(targets.map((candidate) => candidate.id));
      await refreshOfflineProfiles();
    } catch {
      setOfflineMessage('下载没有完成，请检查网络后重试');
    } finally {
      setOfflineDownloading(false);
    }
  }, [offlineAvailable, offlineDownloading, profile, refreshOfflineProfiles]);

  const clearDownloads = useCallback(async () => {
    if (offlineDownloading) return;
    setOfflineDownloading(true);
    setOfflineProgress({ completed: 0, total: 0 });
    try {
      await clearOfflineResources();
      setDownloadedProfileIds(new Set());
      setOfflineMessage('离线声浪已清除');
    } catch {
      setOfflineMessage('清除失败，请重试');
    } finally {
      setOfflineDownloading(false);
    }
  }, [offlineDownloading]);

  const simulationMaxSpeed = Math.floor(profile.topSpeed / 5) * 5;
  const cursor = profiles.indexOf(pendingProfile ?? profile);
  const stepModel = useCallback((direction: number) => {
    const index = (cursor + direction + profiles.length) % profiles.length;
    void chooseProfile(profiles[index]);
  }, [chooseProfile, cursor]);

  useEffect(() => {
    if (view !== 'drive' || !preferencesReady) return;
    const changeModel = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || settingsRef.current?.open) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      stepModel(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', changeModel);
    return () => window.removeEventListener('keydown', changeModel);
  }, [view, preferencesReady, stepModel]);

  function changeTargetSpeed(value: number) {
    const nextTarget = Math.max(0, Math.min(value, simulationMaxSpeed));
    targetSpeedRef.current = nextTarget;
    setTargetSpeed(nextTarget);
    cancelRev();
  }
  const canRev = running && !loading && !gpsActive && speed < 1 && targetSpeed === 0;
  const currentGear = !running || revHeld || (canRev && rpm > profile.idle) ? 'N' : shifting ? '·' : String(gear);
  const garageProps = { activeId: profile.id, pendingId: pendingProfile?.id ?? null, running, onChoose: selectFromGarage };
  const statusText = loading ? `正在载入 ${requestProfile?.series ?? ''}` : running ? '引擎运行中' : '引擎待机';
  const gpsNotice = gpsActive || gpsLabel !== 'GPS 关闭' ? gpsLabel : '';
  const openSettings = () => {
    cancelRev();
    settingsRef.current?.showModal();
  };

  return (
    <div className="driver-shell">
      <header className="masthead">
        <div className="masthead-inner">
          <a className="wordmark" href="#drive" aria-label="ASOW Driver 驾驶舱">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span>ASOW <b>DRIVER</b></span>
          </a>
          <nav className="main-nav" aria-label="主导航">
            <a href="#drive" aria-current={view === 'drive' ? 'page' : undefined}><Gauge />驾驶舱</a>
            <a href="#garage" aria-current={view === 'garage' ? 'page' : undefined}><LayoutGrid />声浪车库</a>
          </nav>
          <div className="header-tools">
            <div className="quick-volume">
              <button type="button" disabled={!preferencesReady} aria-label={volume ? '静音' : '恢复声音'} onClick={() => setVolume(volume ? 0 : lastVolume.current)}>
                {volume ? <Volume2 /> : <VolumeX />}
              </button>
              <input className="track-slider" type="range" aria-label="快捷音量" min="0" max="100" value={volume}
                style={{ '--fill': `${volume}%` } as CSSProperties}
                onChange={(event) => setVolume(Number(event.currentTarget.value))} />
              <span>{volume}%</span>
            </div>
            <button className="settings-trigger" type="button" aria-label="调校设置" onClick={openSettings}><SlidersHorizontal /><span>调校设置</span></button>
          </div>
        </div>
      </header>

      <main className="workspace">
        {view === 'garage' ? <EngineGarage {...garageProps} /> : (
          <>
            <h1 className="sr-only">声浪驾驶舱</h1>
            <div className="cockpit-grid">
              <section
                className="vehicle-hero"
                aria-label={`当前声浪 ${profile.make} ${profile.series}`}
                onPointerDown={(event) => {
                  if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button, a, input')) return;
                  swipeStart.current = { x: event.clientX, y: event.clientY };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerCancel={() => { swipeStart.current = null; }}
                onPointerUp={(event) => {
                  if (!event.isPrimary) return;
                  const start = swipeStart.current;
                  swipeStart.current = null;
                  if (!start) return;
                  const dx = event.clientX - start.x;
                  const dy = event.clientY - start.y;
                  if (Math.abs(dx) > 48 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepModel(dx < 0 ? 1 : -1);
                }}
              >
                <div className="scene" key={profile.id}>
                  <Image className="hero-photo" src={engineCoverUrl(profile)} width={764} height={508} loading="eager" fetchPriority="high" draggable={false} alt="" unoptimized />
                </div>
                <div className="hero-content">
                  <div className="vehicle-name" aria-live="polite">
                    {audioStatus === 'error' && requestProfile ? (
                      <div className="audio-error" role="alert">
                        <span>{requestProfile.series} 加载失败</span>
                        <button type="button" onClick={() => void chooseProfile(requestProfile)}>重新加载</button>
                      </div>
                    ) : (
                      <output className={`engine-status${running ? ' live' : ''}${loading ? ' loading' : ''}`}><i />{statusText}</output>
                    )}
                    <p>{profile.make}</p>
                    <h2 className={profile.series.length > 7 ? 'long-name' : profile.series.length > 4 ? 'medium-name' : undefined}>{profile.series}</h2>
                    <div className="vehicle-spec"><strong>{profile.spec}</strong><span />红线 {profile.redline.toLocaleString('en-US')} rpm</div>
                  </div>
                  <div className="model-pager">
                    <button type="button" onClick={() => stepModel(-1)} aria-label="上一款车型" aria-keyshortcuts="ArrowLeft"><ChevronLeft /></button>
                    <span><b>{String(cursor + 1).padStart(2, '0')}</b> / {profiles.length}</span>
                    <button type="button" onClick={() => stepModel(1)} aria-label="下一款车型" aria-keyshortcuts="ArrowRight"><ChevronRight /></button>
                  </div>
                  <DriverInstruments rpm={running ? rpm : 0} redline={profile.redline} speed={speed} throttle={throttle} gear={currentGear} gpsActive={gpsActive} />
                  <div className="hero-actions">
                    <button className={`ignition${running ? ' running' : ''}`} type="button" disabled={!preferencesReady}
                      onClick={loading ? cancelLoading : running ? stopEngine : () => void chooseProfile(profile)}>
                      <Power />{loading ? '取消载入' : running ? '关闭引擎' : '启动引擎'}
                    </button>
                    <button type="button" className="rev-button" disabled={!canRev} aria-pressed={revHeld}
                      title={canRev ? '轻点补油，按住提高转速，松开回到怠速' : '在模拟模式点火并停稳后可轰油'}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || !event.isPrimary) return;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        pressRev();
                      }}
                      onPointerUp={releaseRev} onPointerCancel={cancelRev}
                      onLostPointerCapture={() => { if (revInput.current.held) cancelRev(); }}
                      onKeyDown={(event) => {
                        if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); pressRev(); }
                      }}
                      onKeyUp={(event) => {
                        if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); releaseRev(); }
                      }}
                      onContextMenu={(event) => event.preventDefault()} onBlur={cancelRev}>
                      <AudioLines />按住轰油
                    </button>
                  </div>
                </div>
              </section>

              <section className="control-panel" aria-label="驾驶控制">
                <div className="source-control">
                  <fieldset className="source-toggle segmented" aria-label="速度来源">
                    <button type="button" aria-pressed={!gpsActive} onClick={() => { if (gpsActive || gpsNotice) stopGps(); }}><CircleGauge />模拟驾驶</button>
                    <button type="button" aria-pressed={gpsActive} onClick={() => { if (!gpsActive) startGps(); }}><LocateFixed />GPS 实车</button>
                  </fieldset>
                </div>
                {gpsActive ? (
                  <div className="gps-info">
                    <strong><Radio />{gpsNotice}</strong>
                    <span>定位仅在本机用于计算车速</span>
                  </div>
                ) : (
                  <div className="target-control">
                    <button type="button" className="step-speed" aria-label="目标车速降低 5 公里每小时" disabled={targetSpeed <= 0} onClick={() => changeTargetSpeed(targetSpeed - 5)}><Minus /></button>
                    <label>
                      <span className="field-heading"><span>目标车速</span><output>{targetSpeed} <small>km/h</small></output></span>
                      <input className="track-slider" type="range" min="0" max={simulationMaxSpeed} step="5" value={targetSpeed} aria-label="模拟目标速度"
                        style={{ '--fill': `${targetSpeed / simulationMaxSpeed * 100}%` } as CSSProperties}
                        onChange={(event) => changeTargetSpeed(Number(event.currentTarget.value))} />
                    </label>
                    <button type="button" className="step-speed" aria-label="目标车速提高 5 公里每小时" disabled={targetSpeed >= simulationMaxSpeed} onClick={() => changeTargetSpeed(targetSpeed + 5)}><Plus /></button>
                  </div>
                )}
                {!gpsActive && gpsNotice && <output className="gps-warning">{gpsNotice}</output>}
                <div className="gearbox-row">
                  <span>变速箱</span>
                  <fieldset className="segmented compact" aria-label="变速箱模式">
                    <button type="button" aria-pressed={gearbox === 'auto'} onClick={() => setGearbox('auto')}>自动</button>
                    <button type="button" aria-pressed={gearbox === 'manual'} onClick={() => setGearbox('manual')}>手动</button>
                  </fieldset>
                  {gearbox === 'manual' && <div className="shift-paddles">
                    <button type="button" aria-label="降挡" disabled={!running || shifting || gear <= 1} onClick={() => shift(gear - 1)}><Minus /><span>降挡</span></button>
                    <button type="button" aria-label="升挡" disabled={!running || shifting || gear >= 7} onClick={() => shift(gear + 1)}><Plus /><span>升挡</span></button>
                  </div>}
                </div>
              </section>
              <BrandSwitcher {...garageProps} browsingProfile={requestProfile ?? profile} onBrand={selectBrand} />
            </div>
          </>
        )}
      </main>
      <footer className="footer"><p>行驶中请专注道路，实际车速以车辆仪表为准。</p></footer>
      <DriverSettings dialogRef={settingsRef} volume={volume} onVolume={setVolume} drivingMode={drivingMode} onDrivingMode={setDrivingMode}
        outputMode={outputMode} onOutputMode={setOutputMode} latency={latencyTrimMs} onLatency={setLatencyTrimMs}
        offlineAvailable={offlineAvailable} downloading={offlineDownloading} downloadProgress={offlineProgress} offlineMessage={offlineMessage}
        currentDownloaded={downloadedProfileIds.has(profile.id)} allDownloaded={downloadedProfileIds.size === profiles.length}
        hasDownloads={downloadedProfileIds.size > 0} onDownload={downloadProfiles} onClear={clearDownloads} />
    </div>
  );
}
