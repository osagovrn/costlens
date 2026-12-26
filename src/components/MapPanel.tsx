import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import {
  Building2,
  Fuel,
  KeyRound,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBasket,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { CATEGORIES, CITIES, getCity } from '../lib/catalog';
import { addMapBase, type MapBaseHandle } from '../lib/mapTiles';
import type { CategoryId, RecordItem } from '../types';

const PIN_SVG: Record<CategoryId, string> = {
  utilities:
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  fuel:
    '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  rent:
    '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  products:
    '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
};

interface MapPanelProps {
  records: RecordItem[];
  cityId: string;
  onCityChange: (cityId: string) => void;
  category: CategoryId | 'all';
  onCategoryChange: (category: CategoryId | 'all') => void;
  query: string;
  onQueryChange: (query: string) => void;
  onResetFilters: () => void;
  onSelect: (id: string) => void;
  onAddRent: () => void;
  loading: boolean;
  hasDemo: boolean;
  activeId?: string | null;
}

export function MapPanel({
  records,
  cityId,
  onCityChange,
  category,
  onCategoryChange,
  query,
  onQueryChange,
  onResetFilters,
  onAddRent,
  onSelect,
  loading,
  hasDemo,
  activeId,
}: MapPanelProps) {
  const { t, formatUnitPrice, locale } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseRef = useRef<MapBaseHandle | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const city = getCity(cityId);
  const cityRef = useRef(city);
  cityRef.current = city;
  const narrowRef = useRef<boolean | null>(null);

  const preferredView = (map: L.Map, target: typeof city) => {
    const width = map.getSize().x;
    return {
      center: [
        target.center.lat,
        target.center.lng - (width < 500 ? 0.0045 : 0),
      ] as [number, number],
      zoom: width < 700 ? Math.max(3, target.zoom - 1) : target.zoom,
    };
  };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 4,
      maxZoom: 19,
      scrollWheelZoom: false,
      worldCopyJump: true,
    });
    map.setView(preferredView(map, city).center, preferredView(map, city).zoom, {
      animate: false,
    });
    narrowRef.current = map.getSize().x < 700;
    baseRef.current = addMapBase(map, city.id);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resize = () => {
      map.invalidateSize({ animate: false });
      const narrow = map.getSize().x < 700;
      if (narrowRef.current !== null && narrowRef.current !== narrow) {
        narrowRef.current = narrow;
        const target = cityRef.current;
        const view = preferredView(map, target);
        map.setView(view.center, view.zoom, {
          animate: false,
        });
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(containerRef.current);
    window.addEventListener('resize', resize);
    window.setTimeout(resize, 80);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
      baseRef.current = null;
    };
    // Карта создаётся один раз; смена города обрабатывается отдельным эффектом.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseRef.current?.setCity(city.id);
    const view = preferredView(map, city);
    map.setView(view.center, view.zoom, { animate: false });
  }, [city.id, city.center.lat, city.center.lng, city.zoom]);

  const markerData = useMemo(
    () =>
      records.map((record) => ({
        record,
        priceLine: record.restricted
          ? t('map.hiddenUtilities')
          : formatUnitPrice(record.price ?? 0, record.unit),
        subLine: record.restricted
          ? `${t(`sub.${record.subtype}`)} · ${t('map.needMore', { n: record.needed })}`
          : record.address,
        aria: `${record.restricted ? t('map.hiddenUtilities') : formatUnitPrice(record.price ?? 0, record.unit)}. ${t(`sub.${record.subtype}`)}, ${record.address}${record.demo ? `. ${t('action.demo')}` : ''}`,
      })),
    [records, t, formatUnitPrice],
  );

  useEffect(() => {
    const group = markersRef.current;
    if (!group) return;
    group.clearLayers();
    for (const { record, priceLine, subLine, aria } of markerData) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `map-pin cat-${record.category}${record.demo ? ' is-demo' : ''}${record.restricted ? ' is-restricted' : ''}${record.id === activeId ? ' is-active' : ''}`;
      button.setAttribute('aria-label', aria);
      button.title = aria;

      const icon = document.createElement('span');
      icon.className = 'pin-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${PIN_SVG[record.category]}</svg>`;

      const body = document.createElement('span');
      body.className = 'pin-body';
      const price = document.createElement('span');
      price.className = 'pin-price';
      price.textContent = priceLine;
      const sub = document.createElement('span');
      sub.className = 'pin-sub';
      sub.textContent = subLine;
      body.append(price, sub);

      button.append(icon, body);
      if (record.demo) {
        const flag = document.createElement('span');
        flag.className = 'pin-flag';
        flag.setAttribute('aria-hidden', 'true');
        flag.textContent = 'D';
        button.append(flag);
      }
      if (record.restricted) {
        const lock = document.createElement('span');
        lock.className = 'pin-lock';
        lock.setAttribute('aria-hidden', 'true');
        lock.textContent = '•••';
        button.append(lock);
      }
      const marker = L.marker([record.lat, record.lng], {
        icon: L.divIcon({
          className: 'costlens-div-icon',
          html: button.outerHTML,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
        keyboard: true,
        riseOnHover: true,
        zIndexOffset: record.id === activeId ? 800 : 0,
      });
      marker.on('click', () => onSelectRef.current(record.id));
      marker.addTo(group);
    }
  }, [markerData, activeId]);

  const zoomIn = () => mapRef.current?.zoomIn();
  const zoomOut = () => mapRef.current?.zoomOut();
  const resetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const view = preferredView(map, city);
    map.setView(view.center, view.zoom, { animate: false });
  };

  return (
    <section className="map-card" aria-label={t('map.aria')} aria-busy={loading}>
      <div ref={containerRef} className="leaflet-host" aria-label={t('map.aria')} />
      <div className="map-shade" aria-hidden="true" />

      <div className="map-tools">
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">{t('map.searchAria')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t('map.searchPlaceholder')}
            aria-label={t('map.searchAria')}
            autoComplete="off"
          />
        </label>
        <label className="city-select">
          <MapPin size={15} aria-hidden="true" />
          <span className="sr-only">{t('select.city')}</span>
          <select
            aria-label={t('select.city')}
            value={cityId}
            onChange={(event) => onCityChange(event.target.value)}
          >
            {CITIES.map((item) => (
              <option key={item.id} value={item.id}>
                {t(`city.${item.id}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="map-filters" role="group" aria-label={t('select.category')}>
        {(['all', ...CATEGORIES.map((item) => item.id)] as const).map((id) => (
          <button
            key={id}
            type="button"
            className={`filter-pill${category === id ? ' is-active' : ''}`}
            aria-pressed={category === id}
            onClick={() => onCategoryChange(id)}
          >
            {t(`cat.${id}`)}
          </button>
        ))}
      </div>

      <div className="map-zoom" role="group" aria-label={t('map.aria')}>
        <button type="button" onClick={zoomIn} aria-label={t('map.zoomIn')} title={t('map.zoomIn')}>
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={zoomOut} aria-label={t('map.zoomOut')} title={t('map.zoomOut')}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={resetView} aria-label={t('map.resetView')} title={t('map.resetView')}>
          <LocateFixed size={17} aria-hidden="true" />
        </button>
      </div>

      {!loading && records.length === 0 && (
        <div className="map-empty" role="status">
          <strong>{t('map.noResultsTitle')}</strong>
          <p>{t('map.noResultsText')}</p>
          <button type="button" className="btn btn-outline btn-small" onClick={onResetFilters}>
            {t('map.resetFilters')}
          </button>
        </div>
      )}

      <div className="map-caption">
        <div className="map-caption-line">
          <span>{t('map.results', { count: records.length })}</span>
          {hasDemo && <span className="tiny-flag">{t('action.demo')}</span>}
          <span className="map-hint">{t('map.tapHint')}</span>
          <button type="button" className="text-btn map-rent-action" onClick={onAddRent}>
            {t('action.addRent')}
          </button>
        </div>
        <div className="map-caption-line map-caption-bottom">
          {hasDemo && <span>{t('map.demoNotice')}</span>}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer noopener"
            className="map-attribution"
          >
            {t('map.attribution')}
          </a>
        </div>
      </div>
    </section>
  );
}
