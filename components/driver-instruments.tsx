import { memo, type CSSProperties } from 'react';

// The scale sweeps clockwise from the lower left, like the LFA tachometer.
function dialPoint(fraction: number, radius: number) {
  const angle = ((153 + 234 * fraction) * Math.PI) / 180;
  return {
    x: 150 + radius * Math.cos(angle),
    y: 119 + radius * Math.sin(angle),
  };
}

function arc(radius: number) {
  const from = dialPoint(0, radius);
  const to = dialPoint(1, radius);
  return `M ${from.x} ${from.y} A ${radius} ${radius} 0 1 1 ${to.x} ${to.y}`;
}

const DialScale = memo(function DialScale({
  maximum,
  redline,
}: {
  maximum: number;
  redline: number;
}) {
  const divisions = maximum / (maximum > 10000 ? 2000 : 1000);
  const ticks = divisions * 5;
  return (
    <g aria-hidden="true">
      <path d={arc(115)} className="dial-edge" />
      <path d={arc(108)} className="dial-track" />
      <path d={arc(108)} className="dial-redline" pathLength="100"
        strokeDasharray={`0 ${(redline / maximum) * 87} 100`} />
      {Array.from({ length: ticks + 1 }, (_, index) => {
        const fraction = index / ticks;
        const major = index % 5 === 0;
        const start = dialPoint(fraction, 100);
        const end = dialPoint(fraction, major ? 89 : 95);
        const label = dialPoint(fraction, 76);
        return (
          <g
            key={index}
            className={
              fraction * maximum >= redline * 0.87 ? 'hot-tick' : 'cool-tick'
            }
          >
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              strokeWidth={major ? 2 : 1.2}
            />
            {major && (
              <text x={label.x} y={label.y} dy=".33em">
                {((fraction * maximum) / 1000).toFixed(0)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

type InstrumentProps = {
  rpm: number;
  speed: number;
  gear: string;
  throttle: number;
  redline: number;
  gpsActive: boolean;
};

export function DriverInstruments({
  rpm,
  speed,
  gear,
  throttle,
  redline,
  gpsActive,
}: InstrumentProps) {
  const step = redline > 10000 ? 2000 : 1000;
  const maximum = Math.ceil(redline / step) * step;
  const progress = Math.min(1, Math.max(0, rpm / maximum));
  const needleStart = dialPoint(progress, 87);
  const needleEnd = dialPoint(progress, 115);
  const speedValue = Math.round(speed);
  return (
    <section
      className="instrument-panel"
      aria-label={gpsActive ? 'GPS 实时仪表' : '模拟驾驶仪表'}
    >
      <svg
        className="tachometer"
        viewBox="27 0 246 178"
        aria-labelledby="dial-title"
      >
        <title id="dial-title">{`时速 ${speedValue} 公里，转速 ${Math.round(rpm)} 转每分`}</title>
        <DialScale maximum={maximum} redline={redline} />
        <path
          className="dial-fill"
          d={arc(108)}
          pathLength="100"
          strokeDasharray={`${progress * 100} 100`}
        />
        <line
          className="dial-needle"
          x1={needleStart.x}
          y1={needleStart.y}
          x2={needleEnd.x}
          y2={needleEnd.y}
        />
        <text x="150" y="67" className="dial-unit">RPM × 1000</text>
        <text x="150" y="133" className="dial-speed">
          {speedValue}
        </text>
        <text x="150" y="154" className="dial-kmh">
          km/h
        </text>
      </svg>
      <div className="rev-strip" aria-hidden="true" style={{
        '--rpm': `${progress * 100}%`,
        '--limit': `${(redline / maximum) * 87}%`,
      } as CSSProperties} />
      <div className="mobile-speed">{speedValue}<small>km/h</small></div>
      <dl className="instrument-values">
        <div>
          <dt>转速</dt>
          <dd>
            {Math.round(rpm).toLocaleString('en-US')} <small>rpm</small>
          </dd>
        </div>
        <div>
          <dt>挡位</dt>
          <dd>{gear}</dd>
        </div>
        <div>
          <dt>油门</dt>
          <dd>
            {Math.round(throttle)} <small>%</small>
          </dd>
        </div>
      </dl>
    </section>
  );
}
