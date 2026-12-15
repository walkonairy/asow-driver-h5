import {
  collectEngineAudioUrls,
  type CarAudioTuning,
  type MechanicalTuning,
  type RpmLayerMode,
  type RpmLoopLayer,
  type RpmLoopTuning,
  type SampleEngineOptions,
  type StartupSound,
  type ThrottleTransient,
} from '@/lib/sample-engine';

export type EngineProfile = {
  id: string;
  name: string;
  subtitle: string;
  model: string;
  make: string;
  series: string;
  aliases?: string;
  spec: string;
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

export const publicPath = '/driver';
const premiumAudioPath = `${publicPath}/audio/premium-demo`;
const unityAudioPath = `${publicPath}/audio/unity-free`;
const lfaAudioVersion = '20260904-seam1';
const featuredProfileOrder = [
  'lfa-v10',
  'r8-v10',
  'wrx-flat4',
  'cayenne-v8',
  'camaro-zl1-v8',
  'viper-gts-v10',
  'rx8-rotary',
  'macan-v6',
  'a4-20t',
  'bmw-e46-i6',
];
const mechanicalTrimDbByProfile: Record<string, number> = {
  v8: 0,
  flat6: 0,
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

export const profiles: EngineProfile[] = (
  [
    {
      id: 'v8',
      make: '意大利原型',
      series: '高转 V8',
      spec: 'V8 双循环',
      name: '意大利 V8 风格',
      subtitle: '高转 · 双循环负载',
      model: '高转 V8 原型',
      cylinders: 8,
      idle: 850,
      redline: 9000,
      topSpeed: 315,
      audioUrl: `${publicPath}/audio/free-demo/v8-load.wav`,
      sampleStart: 0.1,
      sampleEnd: 0.86,
      loadUrl: `${publicPath}/audio/free-demo/v8-load.wav`,
      coastUrl: `${publicPath}/audio/free-demo/v8-coast.wav`,
      anchorRpm: 5570,
    },
    {
      id: 'flat6',
      make: '德国原型',
      series: 'Flat-6',
      spec: '水平对置六缸',
      name: '德国 Flat-6 风格',
      subtitle: '金属 · 双循环负载',
      model: '水平对置原型',
      cylinders: 6,
      idle: 900,
      redline: 8400,
      topSpeed: 305,
      audioUrl: `${publicPath}/audio/free-demo/flat6-load.wav`,
      sampleStart: 0.09,
      sampleEnd: 0.84,
      loadUrl: `${publicPath}/audio/free-demo/flat6-load.wav`,
      coastUrl: `${publicPath}/audio/free-demo/flat6-coast.wav`,
      anchorRpm: 5500,
    },
    {
      id: 'gt-v8',
      make: '美式 GT 原型',
      series: 'GT V8',
      spec: '大排量 V8',
      name: '美式 GT V8',
      subtitle: '浑厚 · 大排量脉冲',
      model: 'FMC GT4 风格',
      cylinders: 8,
      idle: 780,
      redline: 7000,
      topSpeed: 310,
      audioUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      loadUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`,
      coastUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`,
      anchorRpm: 5000,
    },
    {
      id: 'japan-v6',
      make: '日系原型',
      series: '自吸 V6',
      spec: '自然吸气 V6',
      name: '日系 V6 自吸',
      subtitle: '清亮 · 线性高转',
      model: 'Murasama NSX 风格',
      cylinders: 6,
      idle: 800,
      redline: 8200,
      topSpeed: 285,
      audioUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      loadUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`,
      coastUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`,
      anchorRpm: 5600,
    },
    {
      id: 'british-v6',
      make: '英伦原型',
      series: '双涡轮 V6',
      spec: '双涡轮 V6',
      name: '英伦双涡轮 V6',
      subtitle: '低沉 · 涡轮扭矩感',
      model: 'Lynx 220 风格',
      cylinders: 6,
      idle: 750,
      redline: 7200,
      topSpeed: 340,
      audioUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      loadUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`,
      coastUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`,
      anchorRpm: 4800,
    },
    {
      id: 'formula-v10',
      make: '方程式原型',
      series: 'Formula V10',
      spec: '3.0L V10',
      name: '方程式 V10',
      subtitle: '尖锐 · 万转竞赛声线',
      model: '3.0L V10 原型',
      cylinders: 10,
      idle: 5000,
      redline: 19000,
      topSpeed: 360,
      audioUrl: `${publicPath}/audio/free-demo/f1v10.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      loadUrl: `${publicPath}/audio/free-demo/f1v10.wav`,
      coastUrl: `${publicPath}/audio/free-demo/f1v10.wav`,
      anchorRpm: 12250,
    },
    {
      id: 'lfa-v10',
      aliases: '雷克萨斯 凌志',
      make: 'Lexus',
      series: 'LFA',
      spec: '4.8L V10',
      name: 'LFA 4.8 V10',
      subtitle: '机械声提前介入 · 三段 V10 循环',
      model: 'Lexus LFA 4.8 V10',
      cylinders: 10,
      idle: 1000,
      redline: 9000,
      topSpeed: 325,
      audioUrl: `${premiumAudioPath}/lfa-v10-2000.wav?v=${lfaAudioVersion}`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/lfa-v10-idle.wav?v=${lfaAudioVersion}`,
          anchorRpm: 800,
          playbackRate: [0.9, 2.3],
          lowpassHz: 2400,
        },
        {
          url: `${premiumAudioPath}/lfa-v10-2000.wav?v=${lfaAudioVersion}`,
          anchorRpm: 2000,
          playbackRate: [0.68, 1.7],
          crossfadeFromPreviousRpm: [1250, 1450],
        },
        {
          url: `${premiumAudioPath}/lfa-v10-8000.wav?v=${lfaAudioVersion}`,
          anchorRpm: 8000,
          playbackRate: [1500 / 8000, 1.25],
          trafficMinimumRate: 0.42,
          crossfadeFromPreviousRpm: [1500, 2500],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 12500, bassDb: 0.5, presenceDb: -1.2 },
    },
    {
      id: 'r8-v10',
      aliases: '奥迪',
      make: 'Audi',
      series: 'R8',
      spec: '5.2L V10',
      name: 'Audi R8 5.2 V10',
      subtitle: '真实怠速 · 同车 V10 机械循环',
      model: 'Audi R8 2017 5.2 V10',
      cylinders: 10,
      idle: 800,
      redline: 8700,
      topSpeed: 330,
      audioUrl: `${premiumAudioPath}/r8-v10-3300.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/r8-v10-idle.wav`,
          anchorRpm: 800,
          playbackRate: [0.9, 2.45],
          lowpassHz: 2600,
        },
        {
          url: `${premiumAudioPath}/r8-v10-3300.wav`,
          anchorRpm: 3300,
          playbackRate: [0.5, 1.65],
          crossfadeFromPreviousRpm: [1600, 1950],
        },
        {
          url: `${premiumAudioPath}/r8-v10-6000-derived.wav`,
          anchorRpm: 6000,
          playbackRate: [0.75, 1.48],
          crossfadeFromPreviousRpm: [4600, 5200],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 12500, bassDb: 0.3, presenceDb: -1.3 },
      rpmLoopTuning: { highpassHz: 55, mudDb: -2, presenceDb: 0.8 },
      throttleTransient: {
        url: `${premiumAudioPath}/r8-v10-throttle.wav`,
        trimDb: -8,
        startOffsetSeconds: 0.15,
      },
    },
    {
      id: 'wrx-flat4',
      aliases: '斯巴鲁 翼豹',
      make: 'Subaru',
      series: 'Impreza WRX',
      spec: '水平对置四缸',
      name: 'WRX 水平对置四缸',
      subtitle: '机械怠速 · 四段水平对置',
      model: 'Subaru Impreza WRX',
      cylinders: 4,
      idle: 750,
      redline: 7000,
      topSpeed: 250,
      audioUrl: `${premiumAudioPath}/wrx-boxer-2000.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/wrx-boxer-idle.wav`,
          anchorRpm: 700,
          playbackRate: [0.85, 2.1],
          lowpassHz: 2600,
        },
        {
          url: `${premiumAudioPath}/wrx-boxer-2000.wav`,
          anchorRpm: 2000,
          playbackRate: [0.68, 1.5],
          crossfadeFromPreviousRpm: [1250, 1450],
        },
        {
          url: `${premiumAudioPath}/wrx-5000.wav`,
          anchorRpm: 5000,
          playbackRate: [0.5, 1.4],
          crossfadeFromPreviousRpm: [2200, 2800],
        },
        {
          url: `${premiumAudioPath}/wrx-6000.wav`,
          anchorRpm: 6000,
          playbackRate: [0.65, 1.3],
          crossfadeFromPreviousRpm: [5000, 5600],
        },
      ],
      rpmLoopTuning: { highpassHz: 55, mudDb: -2.5, presenceDb: 1.2 },
      throttleTransient: {
        url: `${premiumAudioPath}/wrx-boxer-throttle.wav`,
        trimDb: -5,
        startOffsetSeconds: 0.22,
      },
    },
    {
      id: 'cayenne-v8',
      aliases: '保时捷 卡宴',
      make: 'Porsche',
      series: 'Cayenne',
      spec: '4.8L V8',
      name: 'Cayenne 4.8 V8',
      subtitle: '机械怠速 · 三段 V8 循环',
      model: 'Porsche Cayenne 4.8 V8',
      cylinders: 8,
      idle: 700,
      redline: 6800,
      topSpeed: 275,
      audioUrl: `${premiumAudioPath}/cayenne-v8-2000.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/cayenne-v8-idle.wav`,
          anchorRpm: 600,
          playbackRate: [0.9, 2.3],
          lowpassHz: 2400,
        },
        {
          url: `${premiumAudioPath}/cayenne-v8-2000.wav`,
          anchorRpm: 2000,
          playbackRate: [0.68, 1.55],
          crossfadeFromPreviousRpm: [1250, 1450],
        },
        {
          url: `${premiumAudioPath}/cayenne-v8-5000.wav`,
          anchorRpm: 5000,
          playbackRate: [0.55, 1.4],
          crossfadeFromPreviousRpm: [2400, 3100],
        },
      ],
      throttleTransient: {
        url: `${premiumAudioPath}/cayenne-v8-throttle.wav`,
        trimDb: -8,
      },
    },
    {
      id: 'camaro-zl1-v8',
      aliases: '雪佛兰 科迈罗',
      make: 'Chevrolet',
      series: 'Camaro ZL1',
      spec: '机械增压 V8',
      name: 'Camaro ZL1 V8',
      subtitle: '真实怠速 · 四段美式机械循环',
      model: 'Chevrolet Camaro ZL1 2014',
      cylinders: 8,
      idle: 800,
      redline: 6500,
      topSpeed: 296,
      audioUrl: `${premiumAudioPath}/camaro-zl1-1950.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/camaro-zl1-idle.wav`,
          anchorRpm: 800,
          playbackRate: [0.88, 2.3],
          lowpassHz: 2600,
        },
        {
          url: `${premiumAudioPath}/camaro-zl1-1950.wav`,
          anchorRpm: 1950,
          playbackRate: [0.68, 1.75],
          crossfadeFromPreviousRpm: [1250, 1450],
        },
        {
          url: `${premiumAudioPath}/camaro-zl1-3720.wav`,
          anchorRpm: 3720,
          playbackRate: [0.68, 1.55],
          crossfadeFromPreviousRpm: [2500, 2900],
        },
        {
          url: `${premiumAudioPath}/camaro-zl1-4990.wav`,
          anchorRpm: 4990,
          playbackRate: [0.72, 1.4],
          crossfadeFromPreviousRpm: [4000, 4500],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 11000, bassDb: 1.2, presenceDb: -1.4 },
      rpmLoopTuning: { highpassHz: 45, mudDb: -1, presenceDb: 0.6 },
      throttleTransient: {
        url: `${premiumAudioPath}/camaro-zl1-throttle.wav`,
        trimDb: -2.5,
        startOffsetSeconds: 0.03,
      },
    },
    {
      id: 'viper-gts-v10',
      aliases: '道奇 蝰蛇',
      make: 'Dodge',
      series: 'Viper GTS',
      spec: '自然吸气 V10',
      name: 'Viper GTS V10',
      subtitle: '真实怠速 · 三段大排量自然吸气',
      model: 'Dodge Viper GTS 2014',
      cylinders: 10,
      idle: 800,
      redline: 6400,
      topSpeed: 332,
      audioUrl: `${premiumAudioPath}/viper-gts-2180.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/viper-gts-idle.wav`,
          anchorRpm: 800,
          playbackRate: [0.88, 2.3],
          lowpassHz: 2500,
        },
        {
          url: `${premiumAudioPath}/viper-gts-2180.wav`,
          anchorRpm: 2180,
          playbackRate: [0.65, 1.65],
          crossfadeFromPreviousRpm: [1300, 1550],
        },
        {
          url: `${premiumAudioPath}/viper-gts-4000.wav`,
          anchorRpm: 4000,
          playbackRate: [0.68, 1.65],
          crossfadeFromPreviousRpm: [2800, 3300],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 10500, bassDb: 1.5, presenceDb: -1.8 },
      rpmLoopTuning: { highpassHz: 45, mudDb: -1, presenceDb: 0.5 },
      throttleTransient: {
        url: `${premiumAudioPath}/viper-gts-throttle.wav`,
        trimDb: -8,
        startOffsetSeconds: 0.03,
      },
    },
    {
      id: 'rx8-rotary',
      aliases: '马自达',
      make: 'Mazda 风格',
      series: 'RX-8',
      spec: '双转子',
      name: 'RX-8 双转子',
      subtitle: '多转速录音 · 负载/滑行双轨',
      model: 'Skril Rotary x8 · RX-8 风格',
      cylinders: 2,
      engineType: '双转子',
      idle: 900,
      redline: 9000,
      topSpeed: 235,
      audioUrl: `${unityAudioPath}/rotary-x8/low_on.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${unityAudioPath}/rotary-x8/idle.wav`,
          anchorRpm: 900,
          trimDb: 1,
          playbackRate: [0.9, 2.2],
          lowpassHz: 3400,
        },
        {
          url: `${unityAudioPath}/rotary-x8/low_on.wav`,
          coastUrl: `${unityAudioPath}/rotary-x8/low_off.wav`,
          coastTrimDb: -4.1,
          anchorRpm: 2500,
          playbackRate: [0.68, 1.65],
          crossfadeFromPreviousRpm: [1500, 1800],
        },
        {
          url: `${unityAudioPath}/rotary-x8/med_on.wav`,
          coastUrl: `${unityAudioPath}/rotary-x8/med_off.wav`,
          coastTrimDb: -5.1,
          anchorRpm: 5000,
          playbackRate: [0.72, 1.45],
          crossfadeFromPreviousRpm: [3600, 4200],
        },
        {
          url: `${unityAudioPath}/rotary-x8/high_on.wav`,
          coastUrl: `${unityAudioPath}/rotary-x8/high_off.wav`,
          coastTrimDb: -4.8,
          anchorRpm: 7500,
          playbackRate: [0.75, 1.28],
          crossfadeFromPreviousRpm: [6100, 6800],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 13500, bassDb: -0.5, presenceDb: -0.8 },
      rpmLoopTuning: { highpassHz: 65, mudDb: -2.5, presenceDb: 0.7 },
      startupSound: {
        url: `${unityAudioPath}/rotary-x8/startup.wav`,
        trimDb: 2,
      },
    },
    {
      id: 'macan-v6',
      aliases: '保时捷',
      make: 'Porsche',
      series: 'Macan S',
      spec: '3.0L V6',
      name: 'Macan S 3.0 V6',
      subtitle: '衍生低转 · 三段双涡轮机械循环',
      model: 'Porsche Macan S 3.0 V6',
      cylinders: 6,
      idle: 700,
      redline: 6800,
      topSpeed: 254,
      audioUrl: `${premiumAudioPath}/macan-v6-2100.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/macan-v6-idle-derived.wav`,
          anchorRpm: 700,
          playbackRate: [0.9, 2.3],
          lowpassHz: 2400,
        },
        {
          url: `${premiumAudioPath}/macan-v6-2100.wav`,
          anchorRpm: 2100,
          playbackRate: [0.65, 1.75],
          crossfadeFromPreviousRpm: [1250, 1450],
        },
        {
          url: `${premiumAudioPath}/macan-v6-4500-derived.wav`,
          anchorRpm: 4500,
          playbackRate: [0.65, 1.52],
          crossfadeFromPreviousRpm: [2800, 3400],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 10000, bassDb: 1, presenceDb: -1.8 },
      rpmLoopTuning: { highpassHz: 48, mudDb: -1.5, presenceDb: 0.3 },
      throttleTransient: {
        url: `${premiumAudioPath}/macan-v6-throttle-derived.wav`,
        trimDb: -7,
      },
    },
    {
      id: 'a4-20t',
      aliases: '奥迪',
      make: 'Audi',
      series: 'A4 allroad',
      spec: '2.0 TFSI',
      name: 'Audi A4 2.0T',
      subtitle: '衍生低转 · 三段涡轮四缸循环',
      model: 'Audi A4 Allroad 2.0 TFSI',
      cylinders: 4,
      idle: 800,
      redline: 6500,
      topSpeed: 230,
      audioUrl: `${premiumAudioPath}/a4-20t-2200-derived.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${premiumAudioPath}/a4-20t-idle-derived.wav`,
          anchorRpm: 800,
          playbackRate: [0.85, 2.2],
          lowpassHz: 2400,
        },
        {
          url: `${premiumAudioPath}/a4-20t-2200-derived.wav`,
          anchorRpm: 2200,
          playbackRate: [0.65, 1.7],
          crossfadeFromPreviousRpm: [1350, 1600],
        },
        {
          url: `${premiumAudioPath}/a4-20t-4830.wav`,
          anchorRpm: 4830,
          playbackRate: [0.62, 1.4],
          crossfadeFromPreviousRpm: [3000, 3600],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 10000, bassDb: 0.5, presenceDb: -1.7 },
      rpmLoopTuning: { highpassHz: 55, mudDb: -2, presenceDb: 0.3 },
      throttleTransient: {
        url: `${premiumAudioPath}/a4-20t-throttle-derived.wav`,
        trimDb: -7.5,
      },
    },
    {
      id: 'bmw-e46-i6',
      aliases: '宝马',
      make: 'BMW 风格',
      series: 'E46 330i',
      spec: '直列六缸',
      name: 'BMW E46 330i 直六',
      subtitle: '多转速录音 · 负载/滑行双轨',
      model: 'German i6 · E46 330i 风格',
      cylinders: 6,
      idle: 800,
      redline: 6500,
      topSpeed: 250,
      audioUrl: `${unityAudioPath}/i6-german/low_on.wav`,
      sampleStart: 0,
      sampleEnd: 1,
      rpmLayers: [
        {
          url: `${unityAudioPath}/i6-german/idle.wav`,
          anchorRpm: 800,
          trimDb: 3,
          playbackRate: [0.9, 2.25],
          lowpassHz: 3200,
        },
        {
          url: `${unityAudioPath}/i6-german/low_on.wav`,
          coastUrl: `${unityAudioPath}/i6-german/low_off.wav`,
          coastTrimDb: -0.6,
          anchorRpm: 1800,
          playbackRate: [0.68, 1.65],
          crossfadeFromPreviousRpm: [1200, 1450],
        },
        {
          url: `${unityAudioPath}/i6-german/med_on.wav`,
          coastUrl: `${unityAudioPath}/i6-german/med_off.wav`,
          coastTrimDb: -2.6,
          anchorRpm: 3500,
          playbackRate: [0.72, 1.5],
          crossfadeFromPreviousRpm: [2500, 2950],
        },
        {
          url: `${unityAudioPath}/i6-german/high_on.wav`,
          coastUrl: `${unityAudioPath}/i6-german/high_off.wav`,
          coastTrimDb: -2.4,
          anchorRpm: 5500,
          playbackRate: [0.75, 1.28],
          crossfadeFromPreviousRpm: [4300, 4800],
        },
      ],
      carAudioTuning: { lowpassBaseHz: 12000, bassDb: 1, presenceDb: -1.2 },
      rpmLoopTuning: { highpassHz: 42, mudDb: -1.5, presenceDb: 0.5 },
      startupSound: {
        url: `${unityAudioPath}/i6-german/startup.wav`,
        trimDb: 2.5,
      },
    },
  ] satisfies EngineProfile[]
).sort((left, right) => {
  const leftIndex = featuredProfileOrder.indexOf(left.id);
  const rightIndex = featuredProfileOrder.indexOf(right.id);
  const fallbackIndex = featuredProfileOrder.length;
  return (
    (leftIndex < 0 ? fallbackIndex : leftIndex) -
    (rightIndex < 0 ? fallbackIndex : rightIndex)
  );
});

// Manufacturer marks from https://github.com/filippofilip95/car-logos-dataset
// The six reference sounds belong to the prototype group, not to a car make.
const brandLabels = new Map([
  ['Lexus', '雷克萨斯'],
  ['Audi', '奥迪'],
  ['Subaru', '斯巴鲁'],
  ['Porsche', '保时捷'],
  ['Chevrolet', '雪佛兰'],
  ['Dodge', '道奇'],
  ['Mazda 风格', '马自达'],
  ['BMW 风格', '宝马'],
]);

export const garageBrands = [...brandLabels.keys(), 'prototype'].map((make) => {
  const id = make.replace(' 风格', '').toLowerCase();
  const prototype = make === 'prototype';
  return {
    id,
    label: brandLabels.get(make) ?? '原型车',
    logo: prototype ? null : `${publicPath}/garage/brands/${id}.png`,
    models: profiles.filter((item) => prototype ? !brandLabels.has(item.make) : item.make === make),
  };
}).filter((brand) => brand.models.length > 0);

export function createEngineOptions(
  profile: EngineProfile,
  initialRpm?: number,
  carAudio = false,
  playStartupSound = false,
  initialRpmLayerMode: RpmLayerMode = 'normal',
): SampleEngineOptions {
  const mechanicalTrimDb = mechanicalTrimDbByProfile[profile.id];
  const mechanicalTuning: MechanicalTuning | undefined =
    mechanicalTrimDb === undefined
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

export function profileAudioUrls(profile: EngineProfile) {
  return collectEngineAudioUrls(
    createEngineOptions(profile, profile.idle, false, true),
  );
}

export function engineCoverUrl(profile: EngineProfile) {
  return `${publicPath}/garage/${profile.id}.webp`;
}
