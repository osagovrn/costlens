import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Globe2,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { buildHouseAnalysis, houseKey, houseMapAmount } from '../lib/houseAnalysis';
import {
  VISIBLE_CATEGORIES,
  COUNTRIES,
  citiesForCountry,
  countryName,
  flagEmoji,
  getCity,
} from '../lib/catalog';
import { addMapBase, type MapBaseHandle } from '../lib/mapTiles';
import type { CategoryId, LocationStatus, RecordItem } from '../types';

const PIN_SVG: Record<CategoryId, string> = {
  utilities:
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  fuel:
    '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  rent:
    '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  products:
    '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  apartments:
    '<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-8h6v8"/>',
};

function compactDate(iso: string | null | undefined): string | null {
  const match = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1].slice(2)}` : null;
}

interface MapPanelProps {
  records: RecordItem[];
  countryId: string;
  cityId: string;
  onCountryChange: (countryId: string) => void;
  onCityChange: (cityId: string) => void;
  onDetectLocation: () => void;
  locating: boolean;
  locationStatus: LocationStatus;
  category: CategoryId | 'all';
  onCategoryChange: (category: CategoryId | 'all') => void;
  query: string;
  onQueryChange: (query: string) => void;
  onResetFilters: () => void;
  onSelect: (id: string) => void;
  onAddRent: () => void;
  loading: boolean;
  activeId?: string | null;
}

export function MapPanel({
  records,
  countryId,
  cityId,
  onCountryChange,
  onCityChange,
  onDetectLocation,
  locating,
  locationStatus,
  category,
  onCategoryChange,
  query,
  onQueryChange,
  onResetFilters,
  onSelect,
  loading,
  activeId,
}: MapPanelProps) {
  const { t, formatUnitPrice, formatMoney, formatDate, locale } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseRef = useRef<MapBaseHandle | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [fullscreen, setFullscreen] = useState(false);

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
      scrollWheelZoom: true,
      worldCopyJump: true,
    });
    const initialView = preferredView(map, city);
    map.setView(initialView.center, initialView.zoom, { animate: false });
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
        map.setView(view.center, view.zoom, { animate: false });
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

  useEffect(() => {
    if (!fullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize({ animate: false });
    }, 80);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [fullscreen]);

  const markerData = useMemo(() => {
    // ЖКХ одного дома — один маркер: на карте не должно быть стопки одинаковых
    // значков с разными суммами. Подпись — общая сумма загруженных итогов.
    const groups: RecordItem[][] = [];
    const utilityGroups = new Map<string, RecordItem[]>();
    for (const record of records) {
      if (record.category === 'utilities') {
        const key = houseKey(record);
        let group = utilityGroups.get(key);
        if (!group) {
          group = [];
          utilityGroups.set(key, group);
          groups.push(group);
        }
        group.push(record);
      } else {
        groups.push([record]);
      }
    }
    return groups.map((group) => {
      const first = group[0];
      const house =
        first.category === 'utilities'
          ? buildHouseAnalysis(records, first.cityId, houseKey(first))
          : null;
      const record = house
        ? group.find((item) => item.subtype === 'utilities_total' && !item.source) ??
          group.find((item) => item.subtype === 'utilities_total') ??
          group.find((item) => !item.source) ??
          first
        : first;
      const mapAmount = houseMapAmount(house);
      const badgeDate = compactDate(house?.latestDate ?? record.latestDate ?? record.source?.date);
      const badge =
        mapAmount != null
          ? formatMoney(mapAmount, 0)
          : record.category === 'fuel' && !record.restricted && record.price != null
            ? formatUnitPrice(record.price, record.unit)
            : null;
      const priceLine = record.restricted
        ? t('map.hiddenUtilities')
        : badge ??
          (house
            ? record.amount != null
              ? formatMoney(record.amount, 0)
              : formatUnitPrice(record.price ?? 0, record.unit)
            : formatUnitPrice(record.price ?? 0, record.unit));
      const breakdown =
        house?.lines
          .filter(({ record: line }) => !line.restricted && line.amount != null)
          .map(({ subtype, record: line }) => ({
            label: t(`sub.${subtype}`),
            value: formatMoney(line.amount ?? 0, 0),
          })) ?? [];
      const stationParts =
        record.source?.scope === 'station' ? record.address.split(', г. ') : null;
      const stationName = stationParts && stationParts.length > 1 ? stationParts[0] : null;
      const streetAddress =
        stationParts && stationParts.length > 1 ? `г. ${stationParts[1]}` : record.address;
      const subtypeLine =
        house && house.receiptRecords.length > 0 && house.totalReceiptSum != null
          ? t('analysis.totalSum')
          : t(`sub.${record.subtype}`);
      return {
        record,
        ids: group.map((item) => item.id),
        priceLine,
        badge,
        badgeDate,
        stationName,
        streetAddress,
        breakdown,
        subtypeLine,
        categoryLine: t(`cat.${record.category}`),
        aria: `${stationName ? `${stationName}. ` : ''}${priceLine}${badgeDate ? `, ${badgeDate}` : ''}. ${subtypeLine}, ${streetAddress}${
          record.source
            ? `. ${t('record.source')}: ${record.source.name}${record.source.date ? `, ${formatDate(record.source.date)}` : ''}`
            : ''
        }`,
      };
    });
  }, [records, t, formatUnitPrice, formatMoney, formatDate]);

  useEffect(() => {
    const group = markersRef.current;
    if (!group) return;
    group.clearLayers();
    for (const { record, ids, priceLine, badge, badgeDate, stationName, streetAddress, breakdown, subtypeLine, categoryLine, aria } of markerData) {
      const isActive = activeId != null && ids.includes(activeId);
      // Значок компактный, сумма над ним — отдельная подпись; подробности в hover/focus.
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `map-pin cat-${record.category}${record.demo && !record.source ? ' is-demo' : ''}${record.source ? ' is-market' : ''}${record.restricted ? ' is-restricted' : ''}${isActive ? ' is-active' : ''}`;
      button.setAttribute('aria-label', aria);

      const icon = document.createElement('span');
      icon.className = 'pin-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${PIN_SVG[record.category]}</svg>`;
      button.append(icon);
      if (badge) {
        const badgeEl = document.createElement('span');
        badgeEl.className = 'pin-badge';
        badgeEl.setAttribute('aria-hidden', 'true');
        const valueEl = document.createElement('span');
        valueEl.className = 'pin-badge-value';
        valueEl.textContent = badge;
        badgeEl.append(valueEl);
        if (badgeDate) {
          const dateEl = document.createElement('span');
          dateEl.className = 'pin-badge-date';
          dateEl.textContent = badgeDate;
          badgeEl.append(dateEl);
        }
        button.append(badgeEl);
      }

      const tip = document.createElement('div');
      tip.className = 'map-tooltip-card';
      const tipTop = document.createElement('div');
      tipTop.className = 'tip-top';
      const tipCat = document.createElement('span');
      tipCat.className = 'tip-cat';
      tipCat.textContent = categoryLine;
      tipTop.append(tipCat);
      const tipName = document.createElement('strong');
      tipName.className = 'tip-name';
      tipName.textContent = stationName ?? '';
      const tipPrice = document.createElement('strong');
      tipPrice.className = 'tip-price';
      tipPrice.textContent = priceLine;
      const tipSub = document.createElement('span');
      tipSub.className = 'tip-sub';
      tipSub.textContent = subtypeLine;
      const tipAddress = document.createElement('span');
      tipAddress.className = 'tip-address';
      tipAddress.textContent = streetAddress;
      tip.append(tipTop);
      if (stationName) tip.append(tipName);
      tip.append(tipPrice, tipSub);
      for (const line of breakdown) {
        const row = document.createElement('span');
        row.className = 'tip-breakdown-line';
        row.textContent = `${line.label}: ${line.value}`;
        tip.append(row);
      }
      tip.append(tipAddress);
      if (record.source) {
        if (stationName && record.source.date) {
          const receiptLine = document.createElement('span');
          receiptLine.className = 'tip-receipt';
          receiptLine.textContent = `${t('record.lastReceiptDate')}: ${formatDate(record.source.date)}`;
          tip.append(receiptLine);
        }
        const sourceLine = document.createElement('span');
        sourceLine.className = 'tip-source-line';
        sourceLine.textContent = `${t('record.source')}: ${record.source.name}${
          !stationName && record.source.date ? ` · ${formatDate(record.source.date)}` : ''
        }`;
        tip.append(sourceLine);
      }
      if (record.restricted) {
        const need = document.createElement('span');
        need.className = 'tip-need';
        need.textContent = t('map.needMore', { n: record.needed });
        tip.append(need);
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
        zIndexOffset: isActive ? 800 : 0,
      });
      marker.bindTooltip(tip, {
        direction: 'top',
        offset: [0, badge ? (badgeDate ? -76 : -56) : -22],
        opacity: 1,
        className: 'costlens-tooltip',
        interactive: false,
      });
      marker.on('click', () => onSelectRef.current(record.id));
      marker.addTo(group);
      const markerButton = marker.getElement()?.querySelector<HTMLButtonElement>('button');
      if (markerButton) {
        markerButton.addEventListener('focus', () => marker.openTooltip());
        markerButton.addEventListener('blur', () => marker.closeTooltip());
      }
    }
  }, [markerData, activeId, t, formatDate]);

  const zoomIn = () => mapRef.current?.zoomIn();
  const zoomOut = () => mapRef.current?.zoomOut();
  const resetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const view = preferredView(map, city);
    map.setView(view.center, view.zoom, { animate: false });
  };

  return (
    <section
      className={`map-card${fullscreen ? ' is-fullscreen' : ''}`}
      aria-label={t('map.aria')}
      aria-busy={loading}
    >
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
        <div className="map-location">
          <label className="location-select location-select--country">
            <Globe2 size={15} aria-hidden="true" />
            <span className="sr-only">{t('location.country')}</span>
            <select
              aria-label={t('location.country')}
              value={countryId}
              onChange={(event) => onCountryChange(event.target.value)}
            >
              {COUNTRIES.map((country) => (
                <option key={country.id} value={country.id}>
                  {flagEmoji(country.code)} {countryName(country, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="location-select location-select--city">
            <MapPin size={15} aria-hidden="true" />
            <span className="sr-only">{t('select.city')}</span>
            <select
              aria-label={t('select.city')}
              value={cityId}
              onChange={(event) => onCityChange(event.target.value)}
            >
              {citiesForCountry(countryId).map((item) => (
                <option key={item.id} value={item.id}>
                  {t(`city.${item.id}`)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="map-detect-btn"
            onClick={onDetectLocation}
            disabled={locating}
            aria-label={t('location.detect')}
            title={t('location.detect')}
          >
            {locating ? (
              <LoaderCircle size={17} className="spin" aria-hidden="true" />
            ) : (
              <LocateFixed size={17} aria-hidden="true" />
            )}
          </button>
        </div>
        {locationStatus !== 'idle' && (
          <span className={`location-note location-note--${locationStatus}`} role="status">
            {t(`location.status.${locationStatus}`)}
          </span>
        )}
      </div>

      <div className="map-filters" role="group" aria-label={t('select.category')}>
        {(['all', ...VISIBLE_CATEGORIES.map((item) => item.id)] as const).map((id) => (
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
        <button
          type="button"
          className="map-fullscreen-btn"
          onClick={() => setFullscreen((value) => !value)}
          aria-label={t(fullscreen ? 'map.exitFullscreen' : 'map.fullscreen')}
          aria-pressed={fullscreen}
          title={t(fullscreen ? 'map.exitFullscreen' : 'map.fullscreen')}
          data-hint={t(fullscreen ? 'map.exitFullscreenHint' : 'map.fullscreenHint')}
        >
          {fullscreen ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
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
          <span className="map-hint">{t('map.tapHint')}</span>
        </div>
        <div className="map-caption-line map-caption-bottom">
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
