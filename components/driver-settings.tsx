import { memo, type CSSProperties, type RefObject } from 'react';
import { Download, SlidersHorizontal, Volume2, X } from 'lucide-react';
import type { AudioOutputMode, DrivingMode } from '@/lib/driving-model';

const drivingModes: { id: DrivingMode; label: string; detail: string }[] = [
  {
    id: 'traffic',
    label: '拥堵',
    detail: '停车保持怠速，起步后突出高转机械声。',
  },
  { id: 'smooth', label: '平顺', detail: '提前升挡，巡航时保持低转速。' },
  {
    id: 'adaptive',
    label: '自适应',
    detail: '轻踩油门提早升挡，急加速时延后升挡。',
  },
  {
    id: 'aggressive',
    label: '激进',
    detail: '推迟升挡，让引擎在高转速区停留更久。',
  },
];

const outputs: { id: AudioOutputMode; label: string }[] = [
  { id: 'car', label: '车机直放' },
  { id: 'headphones', label: '手机 / 耳机' },
  { id: 'bluetooth', label: '汽车蓝牙' },
];

type SettingsProps = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  volume: number;
  onVolume: (value: number) => void;
  drivingMode: DrivingMode;
  onDrivingMode: (mode: DrivingMode) => void;
  outputMode: AudioOutputMode;
  onOutputMode: (mode: AudioOutputMode) => void;
  latency: number;
  onLatency: (value: number) => void;
  offlineAvailable: boolean;
  downloading: boolean;
  downloadProgress: { completed: number; total: number };
  offlineMessage: string;
  currentDownloaded: boolean;
  allDownloaded: boolean;
  hasDownloads: boolean;
  onDownload: (all: boolean) => void;
  onClear: () => void;
};

export const DriverSettings = memo(function DriverSettings(
  props: SettingsProps,
) {
  const {
    dialogRef,
    volume,
    drivingMode,
    outputMode,
    latency,
    downloading,
    downloadProgress,
  } = props;
  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-heading"
      closedby="any"
    >
      <div className="settings-content">
        <div className="settings-heading">
          <h2 id="settings-heading">
            <SlidersHorizontal />
            调校设置
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭设置"
            onClick={() => dialogRef.current?.close()}
          >
            <X />
          </button>
        </div>
        <div className="settings-body">
          <label className="setting-field">
            <span className="field-heading">
              <span>
                <Volume2 />
                播放音量
              </span>
              <output>{volume}%</output>
            </span>
            <input
              className="track-slider"
              type="range"
              min="0"
              max="100"
              value={volume}
              aria-label="播放音量"
              style={{ '--fill': `${volume}%` } as CSSProperties}
              onChange={(event) =>
                props.onVolume(Number(event.currentTarget.value))
              }
            />
          </label>
          <fieldset className="setting-field">
            <legend>驾驶响应</legend>
            <div className="segmented">
              {drivingModes.map((mode) => (
                <button
                  type="button"
                  key={mode.id}
                  aria-pressed={mode.id === drivingMode}
                  onClick={() => props.onDrivingMode(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p>
              {drivingModes.find((mode) => mode.id === drivingMode)?.detail}
            </p>
          </fieldset>
          <fieldset className="setting-field">
            <legend>播放设备</legend>
            <div className="segmented">
              {outputs.map((mode) => (
                <button
                  type="button"
                  key={mode.id}
                  aria-pressed={mode.id === outputMode}
                  onClick={() => props.onOutputMode(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="setting-field">
            <span className="field-heading">
              <span>声音提前量</span>
              <output>{latency} ms</output>
            </span>
            <input
              className="track-slider"
              type="range"
              min="0"
              max="250"
              step="25"
              value={latency}
              aria-label="声音提前量"
              style={{ '--fill': `${latency / 2.5}%` } as CSSProperties}
              onChange={(event) =>
                props.onLatency(Number(event.currentTarget.value))
              }
            />
          </label>
          <div className="setting-field offline-field">
            <h3>
              <Download />
              离线声浪
            </h3>
            <output>{props.offlineMessage}</output>
            {downloading && downloadProgress.total > 0 && (
              <progress
                value={downloadProgress.completed}
                max={downloadProgress.total}
                aria-label="下载进度"
              />
            )}
            <div className="offline-actions">
              <button
                type="button"
                className="subtle-button"
                disabled={!props.offlineAvailable || downloading}
                onClick={() => props.onDownload(false)}
              >
                {props.currentDownloaded ? '更新当前' : '下载当前车型'}
              </button>
              <button
                type="button"
                className="subtle-button"
                disabled={!props.offlineAvailable || downloading}
                onClick={() => props.onDownload(true)}
              >
                {props.allDownloaded ? '更新全部' : '下载全部 · 约 57 MB'}
              </button>
              {props.hasDownloads && (
                <button
                  type="button"
                  className="subtle-button"
                  disabled={downloading}
                  onClick={props.onClear}
                >
                  清除下载
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
});
