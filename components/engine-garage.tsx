import { memo, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  AudioLines,
  Check,
  Flag,
  LayoutGrid,
  LoaderCircle,
  Play,
  Search,
  X,
} from 'lucide-react';
import {
  engineCoverUrl,
  garageBrands,
  profiles,
  type EngineProfile,
} from '@/lib/engine-profiles';

type GarageProps = {
  activeId: string;
  pendingId: string | null;
  running: boolean;
  onChoose: (profile: EngineProfile) => void;
};

const filterOptions = [
  { label: '全部', value: 0 },
  { label: '四缸', value: 4 },
  { label: '六缸', value: 6 },
  { label: '八缸', value: 8 },
  { label: '十缸', value: 10 },
  { label: '转子', value: 2 },
];

function EngineCard({
  item,
  activeId,
  pendingId,
  running,
  onChoose,
}: GarageProps & { item: EngineProfile }) {
  const selected = item.id === activeId;
  const loading = item.id === pendingId;
  return (
    <button
      type="button"
      className={`engine-card${selected ? ' selected' : ''}`}
      onClick={() => onChoose(item)}
      aria-label={`试听 ${item.make} ${item.series}，${item.spec}`}
      title={item.subtitle}
      aria-pressed={selected}
      aria-busy={loading}
    >
      <span className="card-photo">
        <Image
          src={engineCoverUrl(item)}
          width={764}
          height={508}
          alt=""
          loading="lazy"
          unoptimized
        />
        <span
          className={`card-audition${loading ? ' spinning' : ''}`}
          aria-hidden="true"
        >
          {loading ? (
            <LoaderCircle />
          ) : selected ? (
            running ? (
              <AudioLines />
            ) : (
              <Check />
            )
          ) : (
            <Play />
          )}
        </span>
      </span>
      <span className="card-info">
        <span className="card-make">{item.make}</span>
        <strong>{item.series}</strong>
        <span className="card-spec">{item.spec}</span>
      </span>
    </button>
  );
}

type BrandSwitcherProps = GarageProps & {
  browsingProfile: EngineProfile;
  onBrand: (brand: (typeof garageBrands)[number]) => void;
};

export const BrandSwitcher = memo(function BrandSwitcher({
  activeId,
  pendingId,
  running,
  onChoose,
  browsingProfile,
  onBrand,
}: BrandSwitcherProps) {
  const browsingBrand = garageBrands.find((brand) => brand.models.includes(browsingProfile));
  const modelStrip = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    const strip = modelStrip.current;
    const item = strip?.querySelector<HTMLElement>('[data-current="true"]');
    if (!strip || !item) return;
    const revealModel = () => {
      const bounds = strip.getBoundingClientRect();
      const model = item.getBoundingClientRect();
      if (model.left < bounds.left) strip.scrollLeft += model.left - bounds.left;
      if (model.right > bounds.right) strip.scrollLeft += model.right - bounds.right;
    };
    revealModel();
    window.addEventListener('resize', revealModel);
    return () => window.removeEventListener('resize', revealModel);
  }, [browsingProfile]);

  return (
    <section className="brand-switcher" aria-labelledby="brand-heading">
      <div className="section-heading">
        <h2 id="brand-heading">快速换车</h2>
        {browsingBrand && browsingBrand.models.length > 1 && (
          <fieldset ref={modelStrip} className="model-switch" aria-label={`${browsingBrand.label}车型`}>
            {browsingBrand.models.map((item) => (
              <button
                key={item.id}
                type="button"
                data-current={item === browsingProfile}
                aria-pressed={item.id === activeId}
                aria-busy={item.id === pendingId}
                onClick={() => onChoose(item)}
              >
                {item.series}
              </button>
            ))}
          </fieldset>
        )}
        <a className="all-models" href="#garage" aria-label={`浏览全部 ${profiles.length} 款`}>
          全部 {profiles.length} 款 <ArrowRight />
        </a>
      </div>
      <div className="brand-track">
        {garageBrands.map((brand) => {
          const selected = brand === browsingBrand;
          const active = brand.models.some((item) => item.id === activeId);
          const pending = brand.models.some((item) => item.id === pendingId);
          return (
            <button
              className="brand-key"
              key={brand.id}
              type="button"
              aria-pressed={selected}
              aria-busy={pending}
              title={brand.models.map((item) => item.series).join(' / ')}
              onClick={() => onBrand(brand)}
            >
              <span className="brand-symbol" data-brand={brand.id} aria-hidden="true">
                {brand.logo ? (
                  <Image src={brand.logo} width={385} height={256} alt="" unoptimized />
                ) : (
                  <Flag />
                )}
              </span>
              <span>{brand.label}</span>
              {pending ? (
                <LoaderCircle className="brand-state spinner" />
              ) : active && (
                running ? <AudioLines className="brand-state" /> : <Check className="brand-state" />
              )}
            </button>
          );
        })}
        <a className="brand-key garage-shortcut" href="#garage" aria-label={`浏览全部 ${profiles.length} 款`}>
          <span className="brand-symbol"><LayoutGrid /></span>
          全部车型
        </a>
      </div>
    </section>
  );
});

export const EngineGarage = memo(function EngineGarage(props: GarageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(0);
  const words = query.trim().toLowerCase().split(/\s+/);
  const visible = profiles.filter((item) => {
    const terms = [
      item.make,
      item.series,
      item.name,
      item.spec,
      item.model,
      item.aliases,
      item.id,
    ]
      .join(' ')
      .toLowerCase();
    return (
      (!filter || item.cylinders === filter) &&
      words.every((word) => terms.includes(word))
    );
  });
  return (
    <section aria-labelledby="garage-heading" className="garage-view">
      <div className="page-heading">
        <h1 id="garage-heading">声浪车库</h1>
        <span className="collection-count">{profiles.length} 款引擎</span>
      </div>
      <div className="garage-tools">
        <fieldset className="filter-group" aria-label="筛选引擎类型">
          {filterOptions.map((option) => (
            <button
              type="button"
              key={option.value}
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
        <label className="garage-search">
          <Search />
          <input
            type="search"
            value={query}
            aria-label="搜索品牌或车型"
            placeholder="搜索品牌或车型"
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
            >
              <X />
            </button>
          )}
        </label>
      </div>
      {visible.length ? (
        <div className="collection-grid">
          {visible.map((item) => (
            <EngineCard key={item.id} item={item} {...props} />
          ))}
        </div>
      ) : (
        <div className="garage-empty">
          <Search />
          <h2>没有匹配的车型</h2>
          <button
            type="button"
            className="subtle-button"
            onClick={() => {
              setFilter(0);
              setQuery('');
            }}
          >
            显示全部车型
          </button>
        </div>
      )}
    </section>
  );
});
