import { API_BASE } from './api';
import L from 'leaflet';

/**
 * Основная подложка — CARTO Positron (light_all): светлый стиль под тему,
 * отдаётся с быстрого CDN, хорошо кэшируется браузером и прокси.
 * Резерв — стандартные тайлы OSM: включаются, только если CARTO не загрузил
 * ни одного тайла в статическом превью.
 */
export const CARTO_TILE_URL = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png';
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const TILE_URL = API_BASE ? `${API_BASE}/tiles/{z}/{x}/{y}.png` : CARTO_TILE_URL;
const ATTRIBUTION = '© OpenStreetMap contributors © CARTO';

export interface MapBaseHandle {
  setCity: (cityId: string) => void;
  remove: () => void;
}

function tileOptions(extra: L.TileLayerOptions = {}): L.TileLayerOptions {
  return {
    minZoom: 3,
    maxZoom: 19,
    subdomains: 'abcd',
    // Новые тайлы запрашиваются сразу после окончания анимации зума, без
    // промежуточных уровней; буфер держит соседние тайлы при сдвиге карты.
    updateWhenIdle: false,
    updateWhenZooming: false,
    keepBuffer: 3,
    detectRetina: false,
    attribution: ATTRIBUTION,
    ...extra,
  };
}

export function addMapBase(map: L.Map, _cityId: string): MapBaseHandle {
  let layer: L.TileLayer;
  let fallbackUsed = false;

  if (API_BASE) {
    // Полный режим: тайлы идут через наш /api/tiles (CARTO → при сбое OSM).
    layer = L.tileLayer(TILE_URL, tileOptions()).addTo(map);
  } else {
    let loaded = 0;
    let errors = 0;
    layer = L.tileLayer(CARTO_TILE_URL, tileOptions()).addTo(map);
    layer.on('tileload', () => {
      loaded += 1;
    });
    layer.on('tileerror', () => {
      errors += 1;
      if (fallbackUsed || loaded > 0 || errors < 3) return;
      fallbackUsed = true;
      map.removeLayer(layer);
      layer = L.tileLayer(
        OSM_TILE_URL,
        tileOptions({ subdomains: 'abc', className: 'osm-fallback-tile' }),
      ).addTo(map);
    });
  }

  return {
    // Подложка едина для всех городов: при смене города меняется только центр.
    setCity: () => {},
    remove: () => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    },
  };
}
