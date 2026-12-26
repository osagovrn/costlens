import { API_BASE } from './api';
import L from 'leaflet';
import demoMapsRaw from '../data/demo-maps.json';

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

interface DemoMap {
  file: string;
  bounds: [[number, number], [number, number]];
}

const DEMO_MAPS = demoMapsRaw as unknown as Record<string, DemoMap>;

/**
 * При наличии API тайлы идут через собственный прокси: так браузер не светит
 * IP перед OSM, а сервер соблюдает их User-Agent и кэширует ответы.
 * В статическом демо на GitHub Pages используется заранее собранная
 * офлайн-подложка из тайлов OSM (public/demo-map-*.webp).
 */
export const TILE_URL = API_BASE ? `${API_BASE}/tiles/{z}/{x}/{y}.png` : OSM_TILE_URL;

export interface MapBaseHandle {
  setCity: (cityId: string) => void;
  remove: () => void;
}

export function addMapBase(map: L.Map, cityId: string): MapBaseHandle {
  if (API_BASE) {
    const layer = L.tileLayer(TILE_URL, {
      maxZoom: 19,
      updateWhenIdle: true,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);
    return {
      setCity: () => {},
      remove: () => {
        map.removeLayer(layer);
      },
    };
  }

  let layer: L.ImageOverlay | L.TileLayer | null = null;
  const setCity = (id: string) => {
    if (layer) map.removeLayer(layer);
    const data = DEMO_MAPS[id];
    if (data) {
      layer = L.imageOverlay(
        `${import.meta.env.BASE_URL}${data.file}`,
        data.bounds as L.LatLngBoundsExpression,
        {
          className: 'demo-map-image',
          interactive: false,
          attribution: '© OpenStreetMap contributors',
        },
      ).addTo(map);
    } else {
      // В статическом демо для городов без вшитой подложки остаётся прямой OSM.
      layer = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      }).addTo(map);
    }
  };
  setCity(cityId);
  return {
    setCity,
    remove: () => {
      if (layer) map.removeLayer(layer);
      layer = null;
    },
  };
}
