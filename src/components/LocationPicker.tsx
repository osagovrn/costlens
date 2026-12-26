import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Globe2, MapPin, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { COUNTRIES, citiesForCountry, countryName, flagEmoji, getCity } from '../lib/catalog';
import { addMapBase, type MapBaseHandle } from '../lib/mapTiles';
import { Modal } from './Modal';

interface LocationPickerProps {
  open: boolean;
  cityId: string;
  initial: { lat: number; lng: number } | null;
  onPick: (point: { lat: number; lng: number }, cityId: string) => void;
  onClose: () => void;
}

function PickerInner({ cityId, initial, onPick, onClose }: Omit<LocationPickerProps, 'open'>) {
  const { t, locale } = useI18n();
  const [selectedCity, setSelectedCity] = useState(cityId);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(initial);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const baseRef = useRef<MapBaseHandle | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const city = getCity(selectedCity);
    const map = L.map(containerRef.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
    }).setView([city.center.lat, city.center.lng], Math.max(10, city.zoom));
    L.control
      .zoom({ zoomInTitle: t('map.zoomIn'), zoomOutTitle: t('map.zoomOut') })
      .addTo(map);
    map.attributionControl.setPrefix(false);
    baseRef.current = addMapBase(map, selectedCity);
    map.on('click', (event: L.LeafletMouseEvent) => {
      setPoint({ lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) });
    });
    mapRef.current = map;
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 70);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      baseRef.current = null;
    };
    // Карта создаётся один раз, город меняется отдельным эффектом.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseRef.current?.setCity(selectedCity);
    const city = getCity(selectedCity);
    map.setView([city.center.lat, city.center.lng], Math.max(10, city.zoom), { animate: false });
    setPoint(null);
  }, [selectedCity]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }
    if (!point) return;
    const icon = L.divIcon({
      className: 'picker-div-icon',
      html: '<span class="picker-pin"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>',
      iconSize: [26, 30],
      iconAnchor: [13, 28],
    });
    markerRef.current = L.marker([point.lat, point.lng], { icon, keyboard: false }).addTo(map);
  }, [point]);

  return (
    <Modal onClose={onClose} labelledBy="picker-title" className="modal--wide">
      <div className="modal-head">
        <div>
          <h2 id="picker-title">{t('picker.title')}</h2>
          <p>{t('picker.subtitle')}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('action.close')} data-autofocus>
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <div className="picker-toolbar">
        <div className="picker-location">
          <label className="city-select city-select--wide">
            <Globe2 size={15} aria-hidden="true" />
            <span className="sr-only">{t('location.country')}</span>
            <select
              aria-label={t('location.country')}
              value={getCity(selectedCity).countryId}
              onChange={(event) => {
                const nextCities = citiesForCountry(event.target.value);
                if (nextCities[0]) setSelectedCity(nextCities[0].id);
              }}
            >
              {COUNTRIES.map((country) => (
                <option key={country.id} value={country.id}>
                  {flagEmoji(country.code)} {countryName(country, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="city-select city-select--wide">
            <MapPin size={15} aria-hidden="true" />
            <span className="sr-only">{t('picker.city')}</span>
            <select
              aria-label={t('picker.city')}
              value={selectedCity}
              onChange={(event) => setSelectedCity(event.target.value)}
            >
              {citiesForCountry(getCity(selectedCity).countryId).map((city) => (
                <option key={city.id} value={city.id}>
                  {t(`city.${city.id}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <span className="picker-hint">{t('picker.hint')}</span>
      </div>

      <div ref={containerRef} className="picker-map" aria-label={t('picker.title')} />

      <div className="modal-actions modal-actions--between">
        <span className={`picker-status${point ? ' is-selected' : ''}`} role="status">
          {point ? `${t('picker.selected')} · ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : t('review.locationUnset')}
        </span>
        <div className="button-row">
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            {t('picker.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={!point}
            onClick={() => point && onPick(point, selectedCity)}
          >
            {t('picker.use')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function LocationPicker(props: LocationPickerProps) {
  if (!props.open) return null;
  return <PickerInner {...props} />;
}
