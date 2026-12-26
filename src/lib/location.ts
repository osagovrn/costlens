import type { Language } from '../types';
import {
  getCity,
  getCountry,
  isCountry,
  nearestCity,
  defaultLocationForLanguage,
} from './catalog';

const COUNTRY_KEY = 'costlens_country_v2';
const CITY_KEY = 'costlens_city_v2';
const MANUAL_KEY = 'costlens_location_manual_v1';

export interface ResolvedLocation {
  countryId: string;
  cityId: string;
  manual: boolean;
}

export function readStoredLocation(lang: Language): ResolvedLocation | null {
  try {
    const query = new URLSearchParams(window.location.search);
    const queryCountry = query.get('country');
    const queryCity = query.get('city');
    if (queryCountry && isCountry(queryCountry)) {
      const city = queryCity && getCity(queryCity).countryId === queryCountry ? getCity(queryCity) : getCity(getCountry(queryCountry).defaultCityId);
      return { countryId: queryCountry, cityId: city.id, manual: true };
    }
    const storedCountry = window.localStorage.getItem(COUNTRY_KEY);
    const storedCity = window.localStorage.getItem(CITY_KEY);
    if (storedCountry && isCountry(storedCountry)) {
      const country = getCountry(storedCountry);
      const city =
        storedCity && getCity(storedCity).countryId === storedCountry
          ? getCity(storedCity)
          : getCity(country.defaultCityId);
      return {
        countryId: storedCountry,
        cityId: city.id,
        manual: window.localStorage.getItem(MANUAL_KEY) === '1',
      };
    }
  } catch {
    // storage/query may be unavailable
  }
  const fallback = defaultLocationForLanguage(lang);
  return { ...fallback, manual: false };
}

export function resolveInitialLocation(lang: Language): ResolvedLocation {
  return readStoredLocation(lang) ?? { ...defaultLocationForLanguage(lang), manual: false };
}

export function persistLocation(countryId: string, cityId: string, manual: boolean): void {
  try {
    window.localStorage.setItem(COUNTRY_KEY, countryId);
    window.localStorage.setItem(CITY_KEY, cityId);
    window.localStorage.setItem(MANUAL_KEY, manual ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/** Локальный резерв автоопределения, когда API недоступен (статическое демо). */
export function locateNearestLocally(lat: number, lng: number) {
  const nearest = nearestCity(lat, lng);
  return {
    supported: nearest.distanceKm <= 250,
    exact: nearest.distanceKm <= 250,
    countryId: nearest.country.id,
    cityId: nearest.city.id,
    distanceKm: nearest.distanceKm,
    source: 'nearest' as const,
  };
}
