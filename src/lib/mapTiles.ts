import { API_BASE } from './api';

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * При наличии API тайлы идут через собственный прокси: так браузер не светит
 * IP перед OSM, а сервер соблюдает их User-Agent и кэширует ответы.
 * В статическом демо на GitHub Pages используется прямая загрузка OSM.
 */
export const TILE_URL = API_BASE ? `${API_BASE}/tiles/{z}/{x}/{y}.png` : OSM_TILE_URL;
