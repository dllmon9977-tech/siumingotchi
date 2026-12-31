import { STORAGE_KEYS, WEATHER_CONFIG } from './config.js';

// HKO rhrread icon code classification
// 50-54: sunny / bright intervals
// 60-61: cloudy / overcast
// 62-65: rain / showers / thunderstorm
// 70-77: night clear / cloudy
const RAIN_ICONS = new Set([62, 63, 64, 65]);
const SUNNY_ICONS = new Set([50, 51, 52, 53, 54]);
const NIGHT_ICONS = new Set([70, 71, 72, 73, 74, 75, 76, 77]);

export function getHongKongHour(nowMs = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hong_Kong',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const hourPart = parts.find((p) => p.type === 'hour');
    const h = Number(hourPart?.value);
    if (Number.isFinite(h)) return h % 24;
  } catch {
    // fallback UTC+8
  }
  return (new Date(nowMs).getUTCHours() + 8) % 24;
}

export function classifyWeatherSky(iconCodes, nowMs = Date.now()) {
  const icons = Array.isArray(iconCodes) ? iconCodes.map(Number) : [];
  const hkHour = getHongKongHour(nowMs);
  const isNightHour = hkHour >= 19 || hkHour < 6;

  if (icons.some((c) => RAIN_ICONS.has(c))) return 'rainy';
  if (icons.some((c) => NIGHT_ICONS.has(c)) || isNightHour) return 'night';
  if (icons.some((c) => SUNNY_ICONS.has(c))) return 'sunny';
  return 'cloudy';
}

export function formatHkUpdateTime(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return '--:--';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '--:--';
  try {
    return new Intl.DateTimeFormat('zh-HK', {
      timeZone: 'Asia/Hong_Kong',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return isoStr.slice(11, 16) || '--:--';
  }
}

export function parseHkoRhrread(data, nowMs = Date.now()) {
  const list = Array.isArray(data?.temperature?.data) ? data.temperature.data : [];
  const wts =
    list.find((item) => typeof item?.place === 'string' && item.place.includes(WEATHER_CONFIG.targetStation)) ||
    list.find((item) => typeof item?.place === 'string' && item.place.includes('香港天文台')) ||
    list[0] ||
    null;

  const temp = Number.isFinite(Number(wts?.value)) ? Number(wts.value) : null;
  const station = wts?.place || WEATHER_CONFIG.targetStation;
  const updateTime = data?.temperature?.recordTime || data?.updateTime || null;
  const sky = classifyWeatherSky(data?.icon, nowMs);

  return {
    station,
    temp,
    sky,
    updateTime,
    updateLabel: formatHkUpdateTime(updateTime),
    fetchedAt: nowMs,
    isFallback: false,
  };
}

export function createFallbackWeather(nowMs = Date.now()) {
  const hkHour = getHongKongHour(nowMs);
  const sky = hkHour >= 19 || hkHour < 6 ? 'night' : 'cloudy';
  return {
    station: WEATHER_CONFIG.targetStation,
    temp: null,
    sky,
    updateTime: null,
    updateLabel: '離線天色',
    fetchedAt: nowMs,
    isFallback: true,
  };
}

export function readWeatherCache(storage = globalThis.localStorage, nowMs = Date.now()) {
  try {
    const raw = storage.getItem(STORAGE_KEYS.WEATHER_CACHE);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached !== 'object' || !Number.isFinite(cached.fetchedAt)) {
      return null;
    }
    const age = nowMs - cached.fetchedAt;
    if (age >= 0 && age < WEATHER_CONFIG.cacheTtlMs) {
      return cached;
    }
    return { ...cached, stale: true };
  } catch {
    return null;
  }
}

export async function fetchHongKongWeather({
  fetchFn = globalThis.fetch,
  storage = globalThis.localStorage,
  nowMs = Date.now(),
  force = false,
} = {}) {
  const cached = readWeatherCache(storage, nowMs);
  if (cached && !cached.stale && !force && !cached.isFallback) {
    return cached;
  }

  try {
    if (typeof fetchFn !== 'function') {
      throw new Error('fetch 不可用');
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
    const res = await fetchFn(WEATHER_CONFIG.endpoint, {
      method: 'GET',
      signal: controller ? controller.signal : undefined,
    });
    if (timer) clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const parsed = parseHkoRhrread(json, nowMs);
    try {
      storage.setItem(STORAGE_KEYS.WEATHER_CACHE, JSON.stringify(parsed));
    } catch {
      // ignore storage quota errors
    }
    return parsed;
  } catch {
    // Graceful fallback: stale cache if present, otherwise local HK time sky fallback
    if (cached && cached.temp !== null) {
      return { ...cached, isFallback: true };
    }
    return createFallbackWeather(nowMs);
  }
}

export const SKY_LABELS = Object.freeze({
  sunny: '晴天',
  cloudy: '多雲',
  rainy: '落雨',
  night: '夜晚',
});
