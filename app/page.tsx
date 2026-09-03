'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Gauge, LocateFixed, Radio, Volume2 } from 'lucide-react';
import { advanceRpm, applySimulationBrake, compensateAudioSpeed, drivetrainRpm, frameDeltaSeconds, isCarBrowser, resolveEngineLoad, selectAutomaticGear, shouldRestartGpsTracking, updatePowerDemand, type AudioOutputMode, type DrivingMode } from '@/lib/driving-model';
import { GpsSpeedTracker } from '@/lib/gps-speed-tracker';
import { clearOfflineResources, downloadOfflineResources, isOfflineProfileCached, markOfflineProfiles, uniqueOfflineUrls } from '@/lib/offline-cache';
import { collectEngineAudioUrls, preloadEngineAudio, SampleEngine, type CarAudioTuning, type MechanicalTuning, type RpmLayerMode, type RpmLoopLayer, type RpmLoopTuning, type SampleEngineOptions, type StartupSound, type ThrottleTransient } from '@/lib/sample-engine';

type EngineProfile = {
  id: string;
  name: string;
  subtitle: string;
  model: string;
  cylinders: number;
  engineType?: string;
  idle: number;
  redline: number;
  audioUrl: string;
  sampleStart: number;
  sampleEnd: number;
  loadUrl?: string;
  coastUrl?: string;
  anchorRpm?: number;
  rpmLayers?: readonly RpmLoopLayer[];
  carAudioTuning?: CarAudioTuning;
  rpmLoopTuning?: RpmLoopTuning;
  throttleTransient?: ThrottleTransient;
  startupSound?: StartupSound;
  topSpeed: number;
};

const publicPath = '/driver';
const premiumAudioPath = `${publicPath}/audio/premium-demo`;
const unityAudioPath = `${publicPath}/audio/unity-free`;
const featuredProfileOrder = ['lfa-v10', 'r8-v10', 'wrx-flat4', 'cayenne-v8', 'camaro-zl1-v8', 'viper-gts-v10', 'rx8-rotary', 'macan-v6', 'a4-20t', 'bmw-e46-i6'];
const mechanicalTrimDbByProfile: Record<string, number> = {
  'v8': 0,
  'flat6': 0,
  'gt-v8': 1,
  'japan-v6': 1,
  'british-v6': 1,
  'formula-v10': 1,
  'lfa-v10': 0,
  'r8-v10': 0,
  'wrx-flat4': 0,
  'cayenne-v8': 0,
  'camaro-zl1-v8': 0,
  'viper-gts-v10': 0,
  'macan-v6': 0,
  'a4-20t': 0,
};

const profiles: EngineProfile[] = ([
  { id: 'v8', name: '意大利 V8 风格', subtitle: '高转 · 双循环负载', model: '高转 V8 原型', cylinders: 8, idle: 850, redline: 9000, topSpeed: 315, audioUrl: `${publicPath}/audio/free-demo/v8-load.wav`, sampleStart: 0.1, sampleEnd: 0.86, loadUrl: `${publicPath}/audio/free-demo/v8-load.wav`, coastUrl: `${publicPath}/audio/free-demo/v8-coast.wav`, anchorRpm: 5570 },
  { id: 'flat6', name: '德国 Flat-6 风格', subtitle: '金属 · 双循环负载', model: '水平对置原型', cylinders: 6, idle: 900, redline: 8400, topSpeed: 305, audioUrl: `${publicPath}/audio/free-demo/flat6-load.wav`, sampleStart: 0.09, sampleEnd: 0.84, loadUrl: `${publicPath}/audio/free-demo/flat6-load.wav`, coastUrl: `${publicPath}/audio/free-demo/flat6-coast.wav`, anchorRpm: 5500 },
  { id: 'gt-v8', name: '美式 GT V8', subtitle: '浑厚 · 大排量脉冲', model: 'FMC GT4 风格', cylinders: 8, idle: 780, redline: 7000, topSpeed: 310, audioUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, anchorRpm: 5000 },
  { id: 'japan-v6', name: '日系 V6 自吸', subtitle: '清亮 · 线性高转', model: 'Murasama NSX 风格', cylinders: 6, idle: 800, redline: 8200, topSpeed: 285, audioUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, anchorRpm: 5600 },
  { id: 'british-v6', name: '英伦双涡轮 V6', subtitle: '低沉 · 涡轮扭矩感', model: 'Lynx 220 风格', cylinders: 6, idle: 750, redline: 7200, topSpeed: 340, audioUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, anchorRpm: 4800 },
  { id: 'formula-v10', name: '方程式 V10', subtitle: '尖锐 · 万转竞赛声线', model: '3.0L V10 原型', cylinders: 10, idle: 5000, redline: 19000, topSpeed: 360, audioUrl: `${publicPath}/audio/free-demo/f1v10.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/f1v10.wav`, coastUrl: `${publicPath}/audio/free-demo/f1v10.wav`, anchorRpm: 12250 },
  {
    id: 'lfa-v10', name: 'LFA 4.8 V10', subtitle: '机械声提前介入 · 三段 V10 循环', model: 'Lexus LFA 4.8 V10', cylinders: 10,
    idle: 1000, redline: 9000, topSpeed: 325, audioUrl: `${premiumAudioPath}/lfa-v10-2000.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/lfa-v10-idle.wav`, anchorRpm: 800, playbackRate: [0.9, 2.3], lowpassHz: 2400 },
      { url: `${premiumAudioPath}/lfa-v10-2000.wav`, anchorRpm: 2000, playbackRate: [0.68, 1.7], crossfadeFromPreviousRpm: [1250, 1450] },
      { url: `${premiumAudioPath}/lfa-v10-8000.wav`, anchorRpm: 8000, playbackRate: [0.42, 1.25], crossfadeFromPreviousRpm: [1500, 2500] },
    ],
    carAudioTuning: { lowpassBaseHz: 12500, bassDb: 0.5, presenceDb: -1.2 },
  },
  {
    id: 'r8-v10', name: 'Audi R8 5.2 V10', subtitle: '真实怠速 · 同车 V10 机械循环', model: 'Audi R8 2017 5.2 V10', cylinders: 10,
    idle: 800, redline: 8700, topSpeed: 330, audioUrl: `${premiumAudioPath}/r8-v10-3300.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/r8-v10-idle.wav`, anchorRpm: 800, playbackRate: [0.9, 2.45], lowpassHz: 2600 },
      { url: `${premiumAudioPath}/r8-v10-3300.wav`, anchorRpm: 3300, playbackRate: [0.5, 1.65], crossfadeFromPreviousRpm: [1600, 1950] },
      { url: `${premiumAudioPath}/r8-v10-6000-derived.wav`, anchorRpm: 6000, playbackRate: [0.75, 1.48], crossfadeFromPreviousRpm: [4600, 5200] },
    ],
    carAudioTuning: { lowpassBaseHz: 12500, bassDb: 0.3, presenceDb: -1.3 },
    rpmLoopTuning: { highpassHz: 55, mudDb: -2, presenceDb: 0.8 },
    throttleTransient: { url: `${premiumAudioPath}/r8-v10-throttle.wav`, trimDb: -8, startOffsetSeconds: 0.15 },
  },
  {
    id: 'wrx-flat4', name: 'WRX 水平对置四缸', subtitle: '机械怠速 · 四段水平对置', model: 'Subaru Impreza WRX', cylinders: 4,
    idle: 750, redline: 7000, topSpeed: 250, audioUrl: `${premiumAudioPath}/wrx-boxer-2000.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/wrx-boxer-idle.wav`, anchorRpm: 700, playbackRate: [0.85, 2.1], lowpassHz: 2600 },
      { url: `${premiumAudioPath}/wrx-boxer-2000.wav`, anchorRpm: 2000, playbackRate: [0.68, 1.5], crossfadeFromPreviousRpm: [1250, 1450] },
      { url: `${premiumAudioPath}/wrx-5000.wav`, anchorRpm: 5000, playbackRate: [0.5, 1.4], crossfadeFromPreviousRpm: [2200, 2800] },
      { url: `${premiumAudioPath}/wrx-6000.wav`, anchorRpm: 6000, playbackRate: [0.65, 1.3], crossfadeFromPreviousRpm: [5000, 5600] },
    ],
    rpmLoopTuning: { highpassHz: 55, mudDb: -2.5, presenceDb: 1.2 },
    throttleTransient: { url: `${premiumAudioPath}/wrx-boxer-throttle.wav`, trimDb: -5, startOffsetSeconds: 0.22 },
  },
  {
    id: 'cayenne-v8', name: 'Cayenne 4.8 V8', subtitle: '机械怠速 · 三段 V8 循环', model: 'Porsche Cayenne 4.8 V8', cylinders: 8,
    idle: 700, redline: 6800, topSpeed: 275, audioUrl: `${premiumAudioPath}/cayenne-v8-2000.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/cayenne-v8-idle.wav`, anchorRpm: 600, playbackRate: [0.9, 2.3], lowpassHz: 2400 },
      { url: `${premiumAudioPath}/cayenne-v8-2000.wav`, anchorRpm: 2000, playbackRate: [0.68, 1.55], crossfadeFromPreviousRpm: [1250, 1450] },
      { url: `${premiumAudioPath}/cayenne-v8-5000.wav`, anchorRpm: 5000, playbackRate: [0.55, 1.4], crossfadeFromPreviousRpm: [2400, 3100] },
    ],
    throttleTransient: { url: `${premiumAudioPath}/cayenne-v8-throttle.wav`, trimDb: -8 },
  },
  {
    id: 'camaro-zl1-v8', name: 'Camaro ZL1 V8', subtitle: '真实怠速 · 四段美式机械循环', model: 'Chevrolet Camaro ZL1 2014', cylinders: 8,
    idle: 800, redline: 6500, topSpeed: 296, audioUrl: `${premiumAudioPath}/camaro-zl1-1950.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/camaro-zl1-idle.wav`, anchorRpm: 800, playbackRate: [0.88, 2.3], lowpassHz: 2600 },
      { url: `${premiumAudioPath}/camaro-zl1-1950.wav`, anchorRpm: 1950, playbackRate: [0.68, 1.75], crossfadeFromPreviousRpm: [1250, 1450] },
      { url: `${premiumAudioPath}/camaro-zl1-3720.wav`, anchorRpm: 3720, playbackRate: [0.68, 1.55], crossfadeFromPreviousRpm: [2500, 2900] },
      { url: `${premiumAudioPath}/camaro-zl1-4990.wav`, anchorRpm: 4990, playbackRate: [0.72, 1.4], crossfadeFromPreviousRpm: [4000, 4500] },
    ],
    carAudioTuning: { lowpassBaseHz: 11000, bassDb: 1.2, presenceDb: -1.4 },
    rpmLoopTuning: { highpassHz: 45, mudDb: -1, presenceDb: 0.6 },
    throttleTransient: { url: `${premiumAudioPath}/camaro-zl1-throttle.wav`, trimDb: -2.5, startOffsetSeconds: 0.03 },
  },
  {
    id: 'viper-gts-v10', name: 'Viper GTS V10', subtitle: '真实怠速 · 三段大排量自然吸气', model: 'Dodge Viper GTS 2014', cylinders: 10,
    idle: 800, redline: 6400, topSpeed: 332, audioUrl: `${premiumAudioPath}/viper-gts-2180.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/viper-gts-idle.wav`, anchorRpm: 800, playbackRate: [0.88, 2.3], lowpassHz: 2500 },
      { url: `${premiumAudioPath}/viper-gts-2180.wav`, anchorRpm: 2180, playbackRate: [0.65, 1.65], crossfadeFromPreviousRpm: [1300, 1550] },
      { url: `${premiumAudioPath}/viper-gts-4000.wav`, anchorRpm: 4000, playbackRate: [0.68, 1.65], crossfadeFromPreviousRpm: [2800, 3300] },
    ],
    carAudioTuning: { lowpassBaseHz: 10500, bassDb: 1.5, presenceDb: -1.8 },
    rpmLoopTuning: { highpassHz: 45, mudDb: -1, presenceDb: 0.5 },
    throttleTransient: { url: `${premiumAudioPath}/viper-gts-throttle.wav`, trimDb: -8, startOffsetSeconds: 0.03 },
  },
  {
    id: 'rx8-rotary', name: 'RX-8 双转子', subtitle: '多转速录音 · 负载/滑行双轨', model: 'Skril Rotary x8 · RX-8 风格', cylinders: 2, engineType: '双转子',
    idle: 900, redline: 9000, topSpeed: 235, audioUrl: `${unityAudioPath}/rotary-x8/low_on.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${unityAudioPath}/rotary-x8/idle.wav`, anchorRpm: 900, trimDb: 1, playbackRate: [0.9, 2.2], lowpassHz: 3400 },
      { url: `${unityAudioPath}/rotary-x8/low_on.wav`, coastUrl: `${unityAudioPath}/rotary-x8/low_off.wav`, coastTrimDb: -4.1, anchorRpm: 2500, playbackRate: [0.68, 1.65], crossfadeFromPreviousRpm: [1500, 1800] },
      { url: `${unityAudioPath}/rotary-x8/med_on.wav`, coastUrl: `${unityAudioPath}/rotary-x8/med_off.wav`, coastTrimDb: -5.1, anchorRpm: 5000, playbackRate: [0.72, 1.45], crossfadeFromPreviousRpm: [3600, 4200] },
      { url: `${unityAudioPath}/rotary-x8/high_on.wav`, coastUrl: `${unityAudioPath}/rotary-x8/high_off.wav`, coastTrimDb: -4.8, anchorRpm: 7500, playbackRate: [0.75, 1.28], crossfadeFromPreviousRpm: [6100, 6800] },
    ],
    carAudioTuning: { lowpassBaseHz: 13500, bassDb: -0.5, presenceDb: -0.8 },
    rpmLoopTuning: { highpassHz: 65, mudDb: -2.5, presenceDb: 0.7 },
    startupSound: { url: `${unityAudioPath}/rotary-x8/startup.wav`, trimDb: 2 },
  },
  {
    id: 'macan-v6', name: 'Macan S 3.0 V6', subtitle: '衍生低转 · 三段双涡轮机械循环', model: 'Porsche Macan S 3.0 V6', cylinders: 6,
    idle: 700, redline: 6800, topSpeed: 254, audioUrl: `${premiumAudioPath}/macan-v6-2100.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/macan-v6-idle-derived.wav`, anchorRpm: 700, playbackRate: [0.9, 2.3], lowpassHz: 2400 },
      { url: `${premiumAudioPath}/macan-v6-2100.wav`, anchorRpm: 2100, playbackRate: [0.65, 1.75], crossfadeFromPreviousRpm: [1250, 1450] },
      { url: `${premiumAudioPath}/macan-v6-4500-derived.wav`, anchorRpm: 4500, playbackRate: [0.65, 1.52], crossfadeFromPreviousRpm: [2800, 3400] },
    ],
    carAudioTuning: { lowpassBaseHz: 10000, bassDb: 1, presenceDb: -1.8 },
    rpmLoopTuning: { highpassHz: 48, mudDb: -1.5, presenceDb: 0.3 },
    throttleTransient: { url: `${premiumAudioPath}/macan-v6-throttle-derived.wav`, trimDb: -7 },
  },
  {
    id: 'a4-20t', name: 'Audi A4 2.0T', subtitle: '衍生低转 · 三段涡轮四缸循环', model: 'Audi A4 Allroad 2.0 TFSI', cylinders: 4,
    idle: 800, redline: 6500, topSpeed: 230, audioUrl: `${premiumAudioPath}/a4-20t-2200-derived.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${premiumAudioPath}/a4-20t-idle-derived.wav`, anchorRpm: 800, playbackRate: [0.85, 2.2], lowpassHz: 2400 },
      { url: `${premiumAudioPath}/a4-20t-2200-derived.wav`, anchorRpm: 2200, playbackRate: [0.65, 1.7], crossfadeFromPreviousRpm: [1350, 1600] },
      { url: `${premiumAudioPath}/a4-20t-4830.wav`, anchorRpm: 4830, playbackRate: [0.62, 1.4], crossfadeFromPreviousRpm: [3000, 3600] },
    ],
    carAudioTuning: { lowpassBaseHz: 10000, bassDb: 0.5, presenceDb: -1.7 },
    rpmLoopTuning: { highpassHz: 55, mudDb: -2, presenceDb: 0.3 },
    throttleTransient: { url: `${premiumAudioPath}/a4-20t-throttle-derived.wav`, trimDb: -7.5 },
  },
  {
    id: 'bmw-e46-i6', name: 'BMW E46 330i 直六', subtitle: '多转速录音 · 负载/滑行双轨', model: 'German i6 · E46 330i 风格', cylinders: 6,
    idle: 800, redline: 6500, topSpeed: 250, audioUrl: `${unityAudioPath}/i6-german/low_on.wav`, sampleStart: 0, sampleEnd: 1,
    rpmLayers: [
      { url: `${unityAudioPath}/i6-german/idle.wav`, anchorRpm: 800, trimDb: 3, playbackRate: [0.9, 2.25], lowpassHz: 3200 },
      { url: `${unityAudioPath}/i6-german/low_on.wav`, coastUrl: `${unityAudioPath}/i6-german/low_off.wav`, coastTrimDb: -0.6, anchorRpm: 1800, playbackRate: [0.68, 1.65], crossfadeFromPreviousRpm: [1200, 1450] },
      { url: `${unityAudioPath}/i6-german/med_on.wav`, coastUrl: `${unityAudioPath}/i6-german/med_off.wav`, coastTrimDb: -2.6, anchorRpm: 3500, playbackRate: [0.72, 1.5], crossfadeFromPreviousRpm: [2500, 2950] },
      { url: `${unityAudioPath}/i6-german/high_on.wav`, coastUrl: `${unityAudioPath}/i6-german/high_off.wav`, coastTrimDb: -2.4, anchorRpm: 5500, playbackRate: [0.75, 1.28], crossfadeFromPreviousRpm: [4300, 4800] },
    ],
    carAudioTuning: { lowpassBaseHz: 12000, bassDb: 1, presenceDb: -1.2 },
    rpmLoopTuning: { highpassHz: 42, mudDb: -1.5, presenceDb: 0.5 },
    startupSound: { url: `${unityAudioPath}/i6-german/startup.wav`, trimDb: 2.5 },
  },
] satisfies EngineProfile[]).sort((left, right) => {
  const leftIndex = featuredProfileOrder.indexOf(left.id);
  const rightIndex = featuredProfileOrder.indexOf(right.id);
  const fallbackIndex = featuredProfileOrder.length;
  return (leftIndex < 0 ? fallbackIndex : leftIndex) - (rightIndex < 0 ? fallbackIndex : rightIndex);
});

const PROFILE_STORAGE_KEY = 'asow-driver-profile';
const GEARBOX_STORAGE_KEY = 'asow-driver-gearbox';
const DRIVING_MODE_STORAGE_KEY = 'asow-driver-driving-mode';
const OUTPUT_MODE_STORAGE_KEY = 'asow-driver-output-mode';
const LATENCY_TRIM_STORAGE_KEY = 'asow-driver-latency-trim';
const drivingModeOptions: { id: DrivingMode; label: string }[] = [
  { id: 'traffic', label: '拥堵' },
  { id: 'smooth', label: '平顺' },
  { id: 'adaptive', label: '自适应' },
  { id: 'aggressive', label: '激进' },
];
const drivingModeDescriptions: Record<DrivingMode, string> = {
  traffic: '停车怠速，移动后直接使用高转机械层',
  smooth: '提前升挡，以速度为主保持低转',
  adaptive: '轻踩早升挡，急加速自动保挡',
  aggressive: '延后升挡，持续保持高转声浪',
};
const outputModeOptions: { id: AudioOutputMode; label: string }[] = [
  { id: 'car', label: '车机直放' },
  { id: 'headphones', label: '手机 / 耳机' },
  { id: 'bluetooth', label: '汽车蓝牙' },
];

function createEngineOptions(profile: EngineProfile, initialRpm?: number, carAudio = false, playStartupSound = false, initialRpmLayerMode: RpmLayerMode = 'normal'): SampleEngineOptions {
  const mechanicalTrimDb = mechanicalTrimDbByProfile[profile.id];
  const mechanicalTuning: MechanicalTuning | undefined = mechanicalTrimDb === undefined
    ? undefined
    : { trimDb: mechanicalTrimDb, speedBoost: true };
  return {
    url: profile.audioUrl,
    sampleStart: profile.sampleStart,
    sampleEnd: profile.sampleEnd,
    loadUrl: profile.loadUrl,
    coastUrl: profile.coastUrl,
    anchorRpm: profile.anchorRpm,
    rpmLayers: profile.rpmLayers,
    carAudio,
    carAudioTuning: profile.carAudioTuning,
    rpmLoopTuning: profile.rpmLoopTuning,
    mechanicalTuning,
    throttleTransient: profile.throttleTransient,
    startupSound: profile.startupSound,
    playStartupSound,
    initialRpm,
    initialRpmLayerMode,
  };
}

function profileAudioUrls(profile: EngineProfile) {
  return collectEngineAudioUrls(createEngineOptions(profile, profile.idle, false, true));
}

export default function Home() {
  const [profile, setProfile] = useState(profiles[0]);
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [running, setRunning] = useState(false);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [acceleratorPressed, setAcceleratorPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [throttle, setThrottle] = useState(0);
  const [powerDemand, setPowerDemand] = useState(0);
  const [speed, setSpeed] = useState(0);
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
  const [soundSpeed, setSoundSpeed] = useState(0);
  const [shifting, setShifting] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsLabel, setGpsLabel] = useState('GPS 关闭');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const engineRef = useRef<SampleEngine | null>(null);
  const pendingEngineRef = useRef<SampleEngine | null>(null);
  const activeProfileRef = useRef(profile);
  const throttleRef = useRef(0);
  const powerDemandRef = useRef(0);
  const speedRef = useRef(0);
  const soundSpeedRef = useRef(0);
  const gearRef = useRef(1);
  const rpmRef = useRef(profile.idle);
  const shiftingRef = useRef(false);
  const shiftCooldownRef = useRef(0);
  const shiftTimerRef = useRef<number | null>(null);
  const preloadTimerRef = useRef<number | null>(null);
  const audioRequestRef = useRef(0);
  const gpsTrackerRef = useRef(new GpsSpeedTracker());

  const refreshOfflineProfiles = useCallback(async () => {
    if (!('caches' in window)) return;
    const downloaded = new Set<string>();
    await Promise.all(profiles.map(async (candidate) => {
      if (await isOfflineProfileCached(candidate.id, profileAudioUrls(candidate))) downloaded.add(candidate.id);
    }));
    setDownloadedProfileIds(downloaded);
    setOfflineMessage(downloaded.size === profiles.length
      ? '全部声浪已保存在车机'
      : downloaded.size > 0
        ? `已下载 ${downloaded.size} / ${profiles.length} 款声浪`
        : '可提前下载，下一次无需重新加载音频');
  }, []);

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
    gpsTrackerRef.current.reset();
    powerDemandRef.current = 0;
    setPowerDemand(0);
    setAcceleratorPressed(false);
    setBrakePressed(false);
    setGpsActive(true);
    setGpsLabel('GPS 搜索中');
    return true;
  }, []);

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
        if (cancelled) return;
        setOfflineAvailable(true);
        await refreshOfflineProfiles();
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
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, profile.id);
      window.localStorage.setItem(GEARBOX_STORAGE_KEY, gearbox);
      window.localStorage.setItem(DRIVING_MODE_STORAGE_KEY, drivingMode);
      window.localStorage.setItem(OUTPUT_MODE_STORAGE_KEY, outputMode);
      window.localStorage.setItem(LATENCY_TRIM_STORAGE_KEY, String(latencyTrimMs));
    } catch {
      // Keep driving controls usable even when local storage is unavailable.
    }
  }, [drivingMode, gearbox, latencyTrimMs, outputMode, preferencesReady, profile.id]);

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
    let watch: number | null = null;
    let watchStartedAtMs = Date.now();
    let lastFixAtMs = 0;

    const receivePosition = (position: GeolocationPosition) => {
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
      if (error.code === error.PERMISSION_DENIED) {
        setGpsActive(false);
        setGpsLabel('GPS 未授权');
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
      window.clearInterval(watchdog);
      document.removeEventListener('visibilitychange', recoverTracking);
      window.removeEventListener('focus', recoverTracking);
      window.removeEventListener('pageshow', recoverTracking);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
    };
  }, [gpsActive]);

  useEffect(() => {
    if (!running) return;
    let previousTickMs = performance.now();
    const timer = window.setInterval(() => {
      const currentTickMs = performance.now();
      const deltaSeconds = frameDeltaSeconds(previousTickMs, currentTickMs);
      previousTickMs = currentTickMs;
      let nextSpeed = speedRef.current;
      let nextThrottle = throttleRef.current;
      let nextAcceleration = 0;

      if (!gpsActive) {
        const previousSpeed = nextSpeed;
        const frameScale = deltaSeconds / 0.04;
        if (brakePressed) {
          nextThrottle = Math.max(0, nextThrottle - 12 * frameScale);
          nextSpeed = applySimulationBrake(nextSpeed, deltaSeconds);
        } else {
          nextThrottle = acceleratorPressed ? Math.min(100, nextThrottle + 7 * frameScale) : Math.max(0, nextThrottle - 5 * frameScale);
          const acceleration = Math.max(0.42, 1.2 - nextSpeed / 380);
          nextSpeed = acceleratorPressed ? Math.min(profile.topSpeed, nextSpeed + acceleration * frameScale) : Math.max(0, nextSpeed - 0.48 * frameScale);
        }
        nextAcceleration = (nextSpeed - previousSpeed) / 3.6 / deltaSeconds;
        throttleRef.current = nextThrottle;
        speedRef.current = nextSpeed;
        setThrottle(nextThrottle);
        setSpeed(nextSpeed);
      } else {
        const gpsDynamics = gpsTrackerRef.current.tick(0.04, Date.now());
        if (gpsDynamics.hasFix) {
          nextSpeed = gpsDynamics.audioSpeedKmh;
          nextAcceleration = gpsDynamics.isStale ? 0 : gpsDynamics.accelerationMs2;
          nextThrottle = nextSpeed < 1 ? 0 : Math.max(0, Math.min(100, 10 + gpsDynamics.accelerationMs2 * 16));
          speedRef.current = nextSpeed;
          throttleRef.current = nextThrottle;
          setThrottle(nextThrottle);
        }
      }

      const nextSoundSpeed = compensateAudioSpeed(nextSpeed, nextAcceleration, outputMode, latencyTrimMs);
      soundSpeedRef.current = nextSoundSpeed;
      setSoundSpeed(nextSoundSpeed);

      const nextPowerDemand = updatePowerDemand(powerDemandRef.current, nextAcceleration, deltaSeconds);
      powerDemandRef.current = nextPowerDemand;
      setPowerDemand(nextPowerDemand);

      shiftCooldownRef.current = Math.max(0, shiftCooldownRef.current - deltaSeconds);
      if (gearbox === 'auto' && !shiftingRef.current && shiftCooldownRef.current === 0) {
        beginShift(selectAutomaticGear(nextSoundSpeed, gearRef.current, Math.max(nextThrottle, nextPowerDemand * 100), profile, drivingMode));
      }

      const targetRpm = drivetrainRpm(nextSoundSpeed, gearRef.current, nextThrottle, profile, nextPowerDemand, drivingMode);
      const nextRpm = advanceRpm(rpmRef.current, targetRpm, profile.redline, nextAcceleration, deltaSeconds, drivingMode, shiftingRef.current);
      rpmRef.current = nextRpm;
      setRpm(nextRpm);
    }, 40);
    return () => window.clearInterval(timer);
  }, [acceleratorPressed, brakePressed, drivingMode, gearbox, gpsActive, latencyTrimMs, outputMode, profile, running]);

  useEffect(() => {
    engineRef.current?.setDynamics(rpm, profile.redline, resolveEngineLoad(throttle, powerDemand, soundSpeed, drivingMode, shifting), soundSpeed, drivingMode === 'traffic' ? 'idle-high' : 'normal', shifting);
  }, [drivingMode, powerDemand, profile.redline, rpm, shifting, soundSpeed, throttle]);

  async function chooseProfile(nextProfile: EngineProfile) {
    if (activeProfileRef.current.id === nextProfile.id && running) {
      if (pendingEngineRef.current) {
        audioRequestRef.current += 1;
        pendingEngineRef.current.stop();
        pendingEngineRef.current = null;
      }
      setAudioStatus('ready');
      return;
    }
    if (!gpsActive && isCarBrowser(navigator.userAgent)) startGps();
    const request = ++audioRequestRef.current;
    pendingEngineRef.current?.stop();
    const previousEngine = engineRef.current;
    setAcceleratorPressed(false);
    setBrakePressed(false);
    setRunning(Boolean(previousEngine));
    setAudioStatus('loading');
    const engine = new SampleEngine();
    pendingEngineRef.current = engine;
    const initialRpm = drivetrainRpm(soundSpeedRef.current, gearRef.current, throttleRef.current, nextProfile, powerDemandRef.current, drivingMode);
    try {
      await engine.start(createEngineOptions(nextProfile, initialRpm, isCarBrowser(navigator.userAgent), !previousEngine && speedRef.current < 1, drivingMode === 'traffic' ? 'idle-high' : 'normal'));
      if (request !== audioRequestRef.current || pendingEngineRef.current !== engine) {
        engine.stop();
        return;
      }
      const nextRpm = drivetrainRpm(soundSpeedRef.current, gearRef.current, throttleRef.current, nextProfile, powerDemandRef.current, drivingMode);
      engine.setDynamics(nextRpm, nextProfile.redline, resolveEngineLoad(throttleRef.current, powerDemandRef.current, soundSpeedRef.current, drivingMode), soundSpeedRef.current, drivingMode === 'traffic' ? 'idle-high' : 'normal');
      pendingEngineRef.current = null;
      engineRef.current = engine;
      activeProfileRef.current = nextProfile;
      previousEngine?.stop();
      setProfile(nextProfile);
      rpmRef.current = nextRpm;
      setRpm(nextRpm);
      setRunning(true);
      setAudioStatus('ready');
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
  }

  function stopGps() {
    gpsTrackerRef.current.reset();
    setGpsActive(false);
    setGpsLabel('GPS 关闭');
    speedRef.current = 0;
    soundSpeedRef.current = 0;
    throttleRef.current = 0;
    powerDemandRef.current = 0;
    setSpeed(0);
    setSoundSpeed(0);
    setThrottle(0);
    setPowerDemand(0);
  }

  function toggleGps() {
    if (gpsActive) stopGps();
    else startGps();
  }

  function pressAccelerator(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    engineRef.current?.triggerThrottleTransient(1);
    setBrakePressed(false);
    setAcceleratorPressed(true);
  }

  function pressBrake(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setAcceleratorPressed(false);
    setBrakePressed(true);
  }

  function shift(nextGear: number) {
    if (nextGear < gearRef.current && drivetrainRpm(soundSpeedRef.current, nextGear, throttleRef.current, profile, powerDemandRef.current, drivingMode) >= profile.redline * 0.97) return;
    beginShift(nextGear);
  }

  function startExperience() {
    setWelcomeOpen(false);
    startGps();
    void chooseProfile(profiles[0]);
  }

  async function downloadProfiles(targets: readonly EngineProfile[]) {
    if (!offlineAvailable || offlineDownloading) return;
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
      const audioUrls = uniqueOfflineUrls(targets.flatMap(profileAudioUrls));
      await downloadOfflineResources(audioUrls, (progress) => {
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
  }

  async function clearDownloads() {
    if (offlineDownloading) return;
    await clearOfflineResources();
    setDownloadedProfileIds(new Set());
    setOfflineProgress({ completed: 0, total: 0 });
    setOfflineMessage('离线声浪已清除');
  }

  const rpmRatio = Math.min(1, rpm / profile.redline);
  const currentProfileDownloaded = downloadedProfileIds.has(profile.id);
  const allProfilesDownloaded = downloadedProfileIds.size === profiles.length;

  return (
    <main className={`driver-shell ${welcomeOpen ? 'welcome-visible' : ''}`}>
      {welcomeOpen && (
        <div className="welcome-backdrop">
          <dialog className="welcome-dialog" open aria-labelledby="welcome-title" aria-describedby="welcome-description">
            <div className="welcome-brand"><span className="brand-mark">A</span><span>ASOW <b>DRIVER</b></span></div>
            <p className="welcome-kicker">驾驶声浪系统已就绪</p>
            <h1 id="welcome-title">让每一次加速，都有机械回应。</h1>
            <p id="welcome-description" className="welcome-description">声浪会跟随实时速度、加速度和挡位变化。开始后将自动播放第一款 LFA 4.8 V10，并尝试获取 GPS 车速。</p>
            <ul className="welcome-points">
              <li>专为车机横屏和手机浏览器设计</li>
              <li>定位只在当前设备上计算车速，不会上传</li>
              <li>驾驶时请专注道路，避免频繁操作屏幕</li>
            </ul>
            <p className="welcome-safety">本页面声浪仅供娱乐，实际速度请始终以车辆仪表为准。</p>
            <button className="welcome-start" type="button" autoFocus onClick={startExperience}>
              <span>开始体验</span>
              <small>LFA 4.8 V10</small>
            </button>
          </dialog>
        </div>
      )}
      <header className="topbar">
        <a className="brand" href="#drive" aria-label="ASOW Driver 首页"><span className="brand-mark">A</span><span>ASOW <b>DRIVER</b></span></a>
        <div className={`status ${running ? 'is-live' : ''}`}><span /> {audioStatus === 'loading' ? '正在切换声浪' : audioStatus === 'error' ? '声浪加载失败' : running ? '声浪运行中' : '请选择驾驶声浪'}</div>
        <div className="sound-chip"><Volume2 size={16} /> {profile.name}</div>
      </header>

      <section id="drive" className="cockpit" aria-label="驾驶控制台">
        <div className="drive-layout">
          <aside className="sound-rail" aria-labelledby="sound-rail-title">
            <div className="sound-rail-heading">
              <div><span>{profiles.length} 种发动机性格</span><h2 id="sound-rail-title">选择驾驶声浪</h2></div>
              <Radio aria-hidden="true" />
            </div>
            <p className="sound-rail-help">点按即可播放，行驶中也能随时切换。</p>
            <div className="sound-list">
              {profiles.map((item) => (
                <button key={item.id} className={`sound-option ${profile.id === item.id ? 'active' : ''}`} onClick={() => void chooseProfile(item)} aria-pressed={profile.id === item.id && running}>
                  <span className="sound-option-copy"><strong>{item.name}</strong><small>{item.subtitle}</small></span>
                  <span className="sound-option-meta">{item.engineType ?? `${item.cylinders} 缸`} · {Math.round(item.redline / 100) / 10}K</span>
                </button>
              ))}
            </div>
            <p className="rail-status">{audioStatus === 'loading' ? '正在载入所选声浪…' : audioStatus === 'error' ? '加载失败，请重新点选' : running ? `${profile.name}正在播放` : '选择一种声浪开始'}</p>
          </aside>

          <div className="drive-console">
            <div className="telemetry-row">
              <div><span>油门开度</span><strong>{Math.round(throttle)}%</strong></div>
              <div><span>速度来源</span><strong>{gpsActive ? 'GPS 实时车速' : '长按模拟'}</strong></div>
              <div><span>定位状态</span><strong>{gpsLabel}</strong></div>
            </div>

            <div className="dial-wrap">
              <svg className="dial" viewBox="0 0 420 420" aria-label={`当前时速 ${Math.round(speed)} 公里`}>
                <circle className="dial-track" cx="210" cy="210" r="172" pathLength="100" />
                <circle className="dial-progress" cx="210" cy="210" r="172" pathLength="100" style={{ strokeDashoffset: 100 - rpmRatio * 100 }} />
              </svg>
              <div className="dial-content">
                <span className="gear-label">挡位</span>
                <span className="gear">{running ? (shifting ? '·' : gear) : 'N'}</span>
                <strong className="speed">{Math.round(speed)}</strong>
                <span className="unit">公里 / 小时</span>
                <div className="rpm"><Gauge size={15} /> {Math.round(rpm).toLocaleString()} 转 / 分</div>
              </div>
              <div className="redline" aria-hidden="true">红线 {Math.round(profile.redline / 100) / 10}K</div>
            </div>

            <div className="control-deck pedal-deck">
              <button
                className={`accelerator-button ${acceleratorPressed ? 'is-pressed' : ''}`}
                disabled={!running || gpsActive}
                onPointerDown={pressAccelerator}
                onPointerUp={() => setAcceleratorPressed(false)}
                onPointerCancel={() => setAcceleratorPressed(false)}
                onLostPointerCapture={() => setAcceleratorPressed(false)}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault();
                    if (!event.repeat) engineRef.current?.triggerThrottleTransient(1);
                    setBrakePressed(false);
                    setAcceleratorPressed(true);
                  }
                }}
                onKeyUp={() => setAcceleratorPressed(false)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span>{acceleratorPressed ? '全油门加速中' : '按住油门'}</span>
                <small>{gpsActive ? 'GPS 模式下自动控制' : running ? '松开后自动减速' : '先在左侧选择声浪'}</small>
              </button>
              <button
                className={`brake-button ${brakePressed ? 'is-pressed' : ''}`}
                disabled={!running || gpsActive}
                onPointerDown={pressBrake}
                onPointerUp={() => setBrakePressed(false)}
                onPointerCancel={() => setBrakePressed(false)}
                onLostPointerCapture={() => setBrakePressed(false)}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    setAcceleratorPressed(false);
                    setBrakePressed(true);
                  }
                }}
                onKeyUp={() => setBrakePressed(false)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span>{brakePressed ? '强力制动中' : '按住刹车'}</span>
                <small>{gpsActive ? 'GPS 模式下自动控制' : running ? '松开停止制动' : '先在左侧选择声浪'}</small>
              </button>
            </div>

            <div className="secondary-controls">
              <div className="gearbox-toggle" aria-label="变速箱模式">
                <button className={gearbox === 'auto' ? 'active' : ''} onClick={() => setGearbox('auto')}>自动</button>
                <button className={gearbox === 'manual' ? 'active' : ''} onClick={() => setGearbox('manual')}>手动</button>
              </div>
              <div className="paddles" aria-label="手动换挡">
                <button disabled={gearbox !== 'manual' || gear <= 1} onClick={() => shift(Math.max(1, gear - 1))}><ChevronDown /> 降挡</button>
                <button disabled={gearbox !== 'manual' || gear >= 7} onClick={() => shift(Math.min(7, gear + 1))}><ChevronUp /> 升挡</button>
              </div>
              <button className={`gps-button ${gpsActive ? 'active' : ''}`} onClick={toggleGps}><LocateFixed /> {gpsActive ? '关闭 GPS' : '启用 GPS'}</button>
            </div>

            <div className="drive-settings" aria-label="驾驶声浪设置">
              <div className="setting-row">
                <div className="setting-copy"><span>驾驶响应</span><small>{drivingModeDescriptions[drivingMode]}</small></div>
                <fieldset className="setting-options driving-options">
                  <legend>驾驶响应模式</legend>
                  {drivingModeOptions.map((option) => (
                    <button key={option.id} className={drivingMode === option.id ? 'active' : ''} onClick={() => setDrivingMode(option.id)} aria-pressed={drivingMode === option.id}>
                      {option.label}
                    </button>
                  ))}
                </fieldset>
              </div>
              <div className="setting-row">
                <div className="setting-copy"><span>播放方式</span><small>只补偿声浪延迟，不改变仪表速度</small></div>
                <fieldset className="setting-options output-options">
                  <legend>声音播放方式</legend>
                  {outputModeOptions.map((option) => (
                    <button key={option.id} className={outputMode === option.id ? 'active' : ''} onClick={() => setOutputMode(option.id)} aria-pressed={outputMode === option.id}>
                      {option.label}
                    </button>
                  ))}
                </fieldset>
              </div>
              <label className="latency-control">
                <span>声音提前微调</span>
                <input type="range" min="0" max="250" step="25" value={latencyTrimMs} onInput={(event) => setLatencyTrimMs(Number(event.currentTarget.value))} />
                <strong>{latencyTrimMs} ms</strong>
              </label>
              <div className="setting-row offline-setting">
                <div className="setting-copy">
                  <span>离线声浪</span>
                  <small>{offlineMessage}</small>
                  {offlineDownloading && offlineProgress.total > 0 && (
                    <progress value={offlineProgress.completed} max={offlineProgress.total} aria-label="离线声浪下载进度" />
                  )}
                </div>
                <div className="offline-actions">
                  <button disabled={!offlineAvailable || offlineDownloading} onClick={() => void downloadProfiles([profile])}>
                    {currentProfileDownloaded ? '更新当前' : '下载当前'}
                  </button>
                  <button disabled={!offlineAvailable || offlineDownloading} onClick={() => void downloadProfiles(profiles)}>
                    {allProfilesDownloaded ? '更新全部' : '下载全部 · 约 57 MB'}
                  </button>
                  {downloadedProfileIds.size > 0 && (
                    <button className="clear-downloads" disabled={offlineDownloading} onClick={() => void clearDownloads()}>清除</button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="footer-note"><span>ASOW DRIVER / 开放声浪版</span><p>点选声浪即可播放；行驶时开启 GPS。</p><span>负载混音 · 真实换挡</span></footer>
    </main>
  );
}
