'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Gauge, LocateFixed, Radio, Volume2 } from 'lucide-react';
import { SampleEngine } from '@/lib/sample-engine';

type EngineProfile = {
  id: string;
  name: string;
  subtitle: string;
  model: string;
  cylinders: number;
  idle: number;
  redline: number;
  audioUrl: string;
  sampleStart: number;
  sampleEnd: number;
  loadUrl?: string;
  coastUrl?: string;
  anchorRpm?: number;
  topSpeed: number;
};

const publicPath = '/driver';

const profiles: EngineProfile[] = [
  { id: 'v8', name: '意大利 V8 风格', subtitle: '高转 · 双循环负载', model: '高转 V8 原型', cylinders: 8, idle: 850, redline: 9000, topSpeed: 315, audioUrl: `${publicPath}/audio/v8-ferrari.ogg`, sampleStart: 0.1, sampleEnd: 0.86, loadUrl: `${publicPath}/audio/free-demo/v8-load.wav`, coastUrl: `${publicPath}/audio/free-demo/v8-coast.wav`, anchorRpm: 5570 },
  { id: 'flat6', name: '德国 Flat-6 风格', subtitle: '金属 · 双循环负载', model: '水平对置原型', cylinders: 6, idle: 900, redline: 8400, topSpeed: 305, audioUrl: `${publicPath}/audio/flat6-porsche.ogg`, sampleStart: 0.09, sampleEnd: 0.84, loadUrl: `${publicPath}/audio/free-demo/flat6-load.wav`, coastUrl: `${publicPath}/audio/free-demo/flat6-coast.wav`, anchorRpm: 5500 },
  { id: 'gt-v8', name: '美式 GT V8', subtitle: '浑厚 · 大排量脉冲', model: 'FMC GT4 风格', cylinders: 8, idle: 780, redline: 7000, topSpeed: 310, audioUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-fmc-gt4.wav`, anchorRpm: 5000 },
  { id: 'japan-v6', name: '日系 V6 自吸', subtitle: '清亮 · 线性高转', model: 'Murasama NSX 风格', cylinders: 6, idle: 800, redline: 8200, topSpeed: 285, audioUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-murasama-nsx.wav`, anchorRpm: 5600 },
  { id: 'british-v6', name: '英伦双涡轮 V6', subtitle: '低沉 · 涡轮扭矩感', model: 'Lynx 220 风格', cylinders: 6, idle: 750, redline: 7200, topSpeed: 340, audioUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-lynx-220.wav`, anchorRpm: 4800 },
  { id: 'classic-flat6', name: '经典后置六缸', subtitle: '粗粝 · 老派机械感', model: 'Boxer 96 风格', cylinders: 6, idle: 820, redline: 7800, topSpeed: 290, audioUrl: `${publicPath}/audio/free-demo/sc-boxer-96.wav`, sampleStart: 0, sampleEnd: 1, loadUrl: `${publicPath}/audio/free-demo/sc-boxer-96.wav`, coastUrl: `${publicPath}/audio/free-demo/sc-boxer-96.wav`, anchorRpm: 5200 },
];

const gearSpeedFractions = [0.22, 0.34, 0.47, 0.62, 0.78, 0.92, 1];

function drivetrainRpm(speed: number, gear: number, throttle: number, profile: EngineProfile) {
  const gearRedlineSpeed = profile.topSpeed * gearSpeedFractions[gear - 1];
  const coupledRpm = (speed / gearRedlineSpeed) * profile.redline;
  const launchSlip = Math.max(0, 1 - speed / 18) * (throttle / 100) * profile.redline * 0.24;
  return Math.max(profile.idle, Math.min(profile.redline, coupledRpm + launchSlip));
}

function moveTowards(current: number, target: number, maximumDelta: number) {
  if (Math.abs(target - current) <= maximumDelta) return target;
  return current + Math.sign(target - current) * maximumDelta;
}

function distanceMeters(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const earthRadius = 6371000;
  const toRadians = Math.PI / 180;
  const latitudeDelta = (to.latitude - from.latitude) * toRadians;
  const longitudeDelta = (to.longitude - from.longitude) * toRadians;
  const firstLatitude = from.latitude * toRadians;
  const secondLatitude = to.latitude * toRadians;
  const value = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export default function Home() {
  const [profile, setProfile] = useState(profiles[0]);
  const [running, setRunning] = useState(false);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [acceleratorPressed, setAcceleratorPressed] = useState(false);
  const [throttle, setThrottle] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [rpm, setRpm] = useState(profile.idle);
  const [gear, setGear] = useState(1);
  const [gearbox, setGearbox] = useState<'auto' | 'manual'>('auto');
  const [shifting, setShifting] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsLabel, setGpsLabel] = useState('GPS 关闭');
  const engineRef = useRef<SampleEngine | null>(null);
  const throttleRef = useRef(0);
  const speedRef = useRef(0);
  const gearRef = useRef(1);
  const rpmRef = useRef(profile.idle);
  const shiftingRef = useRef(false);
  const shiftCooldownRef = useRef(0);
  const shiftTimerRef = useRef<number | null>(null);
  const audioRequestRef = useRef(0);
  const lastGpsRef = useRef<{ latitude: number; longitude: number; speed: number; time: number } | null>(null);

  useEffect(() => () => {
    engineRef.current?.stop();
    if (shiftTimerRef.current !== null) window.clearTimeout(shiftTimerRef.current);
  }, []);

  function beginShift(nextGear: number) {
    if (nextGear === gearRef.current || shiftingRef.current) return;
    shiftingRef.current = true;
    shiftCooldownRef.current = 0.74;
    gearRef.current = nextGear;
    setGear(nextGear);
    setShifting(true);
    shiftTimerRef.current = window.setTimeout(() => {
      shiftingRef.current = false;
      setShifting(false);
      shiftTimerRef.current = null;
    }, 220);
  }

  useEffect(() => {
    if (!gpsActive || !('geolocation' in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const now = position.timestamp || Date.now();
        const previous = lastGpsRef.current;
        const elapsed = previous ? Math.max(0.25, (now - previous.time) / 1000) : 1;
        const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        const distanceSpeed = previous ? (distanceMeters(previous, point) / elapsed) * 3.6 : 0;
        const sensorSpeed = typeof position.coords.speed === 'number' && position.coords.speed >= 0 ? position.coords.speed * 3.6 : null;
        const measuredSpeed = sensorSpeed !== null && sensorSpeed > 0.6 ? sensorSpeed : distanceSpeed;
        const nextSpeed = previous ? previous.speed + (Math.min(400, measuredSpeed) - previous.speed) * 0.42 : measuredSpeed;
        const acceleration = previous ? (nextSpeed - previous.speed) / elapsed : 0;
        const estimatedThrottle = nextSpeed < 1 ? 0 : Math.max(0, Math.min(100, 12 + acceleration * 7));

        lastGpsRef.current = { ...point, speed: nextSpeed, time: now };
        speedRef.current = nextSpeed;
        throttleRef.current = estimatedThrottle;
        setSpeed(nextSpeed);
        setThrottle(estimatedThrottle);
        setGpsLabel(`GPS 已定位 · ±${Math.round(position.coords.accuracy)}m`);
      },
      (error) => {
        setGpsActive(false);
        setGpsLabel(error.code === 1 ? 'GPS 未授权' : error.code === 3 ? 'GPS 定位超时' : 'GPS 暂不可用');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [gpsActive]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      let nextSpeed = speedRef.current;
      let nextThrottle = throttleRef.current;

      if (!gpsActive) {
        nextThrottle = acceleratorPressed ? Math.min(100, nextThrottle + 7) : Math.max(0, nextThrottle - 5);
        const acceleration = Math.max(0.42, 1.2 - nextSpeed / 380);
        nextSpeed = acceleratorPressed ? Math.min(profile.topSpeed, nextSpeed + acceleration) : Math.max(0, nextSpeed - 0.48);
        throttleRef.current = nextThrottle;
        speedRef.current = nextSpeed;
        setThrottle(nextThrottle);
        setSpeed(nextSpeed);
      }

      shiftCooldownRef.current = Math.max(0, shiftCooldownRef.current - 0.04);
      if (gearbox === 'auto' && !shiftingRef.current && shiftCooldownRef.current === 0) {
        const currentGear = gearRef.current;
        const currentTarget = drivetrainRpm(nextSpeed, currentGear, nextThrottle, profile);
        if (currentTarget > profile.redline * 0.88 && currentGear < 7) {
          beginShift(currentGear + 1);
        } else if (currentGear > 1) {
          const lowerGearRpm = drivetrainRpm(nextSpeed, currentGear - 1, nextThrottle, profile);
          const needsLowerGear = currentTarget < profile.redline * 0.36 || (nextThrottle > 70 && currentTarget < profile.redline * 0.55);
          if (needsLowerGear && lowerGearRpm < profile.redline * 0.9) beginShift(currentGear - 1);
        }
      }

      const targetRpm = drivetrainRpm(nextSpeed, gearRef.current, nextThrottle, profile);
      const currentRpm = rpmRef.current;
      const rpmPerSecond = targetRpm > currentRpm ? (shiftingRef.current ? 12500 : 8200) : (shiftingRef.current ? 10500 : 5600);
      const nextRpm = moveTowards(currentRpm, targetRpm, rpmPerSecond * 0.04);
      rpmRef.current = nextRpm;
      setRpm(nextRpm);
    }, 40);
    return () => window.clearInterval(timer);
  }, [acceleratorPressed, gearbox, gpsActive, profile, running]);

  useEffect(() => {
    engineRef.current?.setDynamics(rpm, profile.redline, shifting ? 0.04 : throttle / 100);
  }, [profile.redline, rpm, shifting, throttle]);

  async function chooseProfile(nextProfile: EngineProfile) {
    if (profile.id === nextProfile.id && running) return;
    const request = ++audioRequestRef.current;
    engineRef.current?.stop();
    engineRef.current = null;
    setAcceleratorPressed(false);
    setRunning(false);
    setAudioStatus('loading');
    setProfile(nextProfile);
    const nextRpm = drivetrainRpm(speedRef.current, gearRef.current, throttleRef.current, nextProfile);
    rpmRef.current = nextRpm;
    setRpm(nextRpm);
    const engine = new SampleEngine();
    engineRef.current = engine;
    try {
      await engine.start({
        url: nextProfile.audioUrl,
        sampleStart: nextProfile.sampleStart,
        sampleEnd: nextProfile.sampleEnd,
        loadUrl: nextProfile.loadUrl,
        coastUrl: nextProfile.coastUrl,
        anchorRpm: nextProfile.anchorRpm,
      });
      if (request !== audioRequestRef.current) {
        engine.stop();
        return;
      }
      engine.setDynamics(nextRpm, nextProfile.redline, throttleRef.current / 100);
      setRunning(true);
      setAudioStatus('ready');
    } catch {
      engine.stop();
      if (request === audioRequestRef.current) {
        engineRef.current = null;
        setAudioStatus('error');
      }
    }
  }

  function toggleGps() {
    const localSecureHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !localSecureHost) {
      setGpsLabel('GPS 需要 HTTPS');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsLabel('GPS 不可用');
      return;
    }
    const next = !gpsActive;
    setGpsActive(next);
    setGpsLabel(next ? 'GPS 搜索中' : 'GPS 关闭');
    lastGpsRef.current = null;
    if (!next) {
      speedRef.current = 0;
      throttleRef.current = 0;
      setSpeed(0);
      setThrottle(0);
    }
  }

  function pressAccelerator(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setAcceleratorPressed(true);
  }

  function shift(nextGear: number) {
    if (nextGear < gearRef.current && drivetrainRpm(speedRef.current, nextGear, throttleRef.current, profile) >= profile.redline * 0.97) return;
    beginShift(nextGear);
  }

  const rpmRatio = Math.min(1, rpm / profile.redline);

  return (
    <main className="driver-shell">
      <header className="topbar">
        <a className="brand" href="#drive" aria-label="ASOW Driver 首页"><span className="brand-mark">A</span><span>ASOW <b>DRIVER</b></span></a>
        <div className={`status ${running ? 'is-live' : ''}`}><span /> {audioStatus === 'loading' ? '正在切换声浪' : audioStatus === 'error' ? '声浪加载失败' : running ? '声浪运行中' : '请选择驾驶声浪'}</div>
        <div className="sound-chip"><Volume2 size={16} /> {profile.name}</div>
      </header>

      <section id="drive" className="cockpit" aria-label="驾驶控制台">
        <div className="drive-layout">
          <aside className="sound-rail" aria-labelledby="sound-rail-title">
            <div className="sound-rail-heading">
              <div><span>6 种发动机性格</span><h2 id="sound-rail-title">选择驾驶声浪</h2></div>
              <Radio aria-hidden="true" />
            </div>
            <p className="sound-rail-help">点按即可播放，行驶中也能随时切换。</p>
            <div className="sound-list">
              {profiles.map((item) => (
                <button key={item.id} className={`sound-option ${profile.id === item.id ? 'active' : ''}`} onClick={() => void chooseProfile(item)} aria-pressed={profile.id === item.id && running}>
                  <span className="sound-option-copy"><strong>{item.name}</strong><small>{item.subtitle}</small></span>
                  <span className="sound-option-meta">{item.cylinders} 缸 · {Math.round(item.redline / 100) / 10}K</span>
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
                <circle className="dial-progress" cx="210" cy="210" r="172" pathLength="100" style={{ strokeDashoffset: 100 - rpmRatio * 74 }} />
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
                onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') setAcceleratorPressed(true); }}
                onKeyUp={() => setAcceleratorPressed(false)}
                onContextMenu={(event) => event.preventDefault()}
              >
                <span>{acceleratorPressed ? '全油门加速中' : '按住油门'}</span>
                <small>{gpsActive ? 'GPS 模式下自动控制' : running ? '松开后自动减速' : '先在左侧选择声浪'}</small>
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
          </div>
        </div>
      </section>

      <footer className="footer-note"><span>ASOW DRIVER / 开放声浪版</span><p>点选声浪即可播放；行驶时开启 GPS。</p><span>负载混音 · 真实换挡</span></footer>
    </main>
  );
}
