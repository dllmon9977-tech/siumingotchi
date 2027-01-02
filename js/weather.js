import { STORAGE_KEYS, WEATHER_CONFIG } from './config.js?v=20270102n1';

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


// Hong Kong is UTC+8 year-round (no DST), so HK wall-clock fields can be
// read by shifting the timestamp and using UTC getters.
function hkParts(nowMs) {
  const d = new Date(nowMs + 8 * 60 * 60 * 1000);
  return {
    hourBucket: Math.floor((nowMs + 8 * 60 * 60 * 1000) / 3600000),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    ms: d.getUTCMilliseconds(),
  };
}

// True when `weather` still shows a previous hour's HKO record even though
// this hour's record should already be out (clock is past HH:02 HK time).
export function isWeatherRecordStale(weather, nowMs = Date.now()) {
  if (!weather || weather.isFallback || !weather.updateTime) return true;
  const recordMs = Date.parse(weather.updateTime);
  if (!Number.isFinite(recordMs)) return true;
  const now = hkParts(nowMs);
  if (now.minute < WEATHER_CONFIG.hourlyRefreshMinute) return false;
  return hkParts(recordMs).hourBucket < now.hourBucket;
}

// Decision used by the app's 60-second check: force-fetch when there is no
// weather yet, it is a fallback, or it still shows a previous hour's record
// after this hour's record should be out (past HH:02 HK). A current-hour
// record returns false, so the minute check does not refetch needlessly.
export function shouldForceWeatherRefresh(weather, nowMs = Date.now()) {
  return isWeatherRecordStale(weather, nowMs);
}

// Milliseconds until the next HH:02:05 HK time, when the new hourly HKO
// record should be available. Used to schedule a proactive refetch;
// background timers may be suspended on iOS, so callers must also
// reschedule + force-refresh when the page returns to the foreground.
export function msUntilNextHourlyWeatherRefresh(nowMs = Date.now()) {
  const now = hkParts(nowMs);
  const targetMinute = WEATHER_CONFIG.hourlyRefreshMinute;
  let diffMs =
    (targetMinute - now.minute) * 60000 - now.second * 1000 - now.ms + 5000;
  if (diffMs <= 0) diffMs += 3600000;
  return diffMs;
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
    if (
      age >= 0 &&
      age < WEATHER_CONFIG.cacheTtlMs &&
      !isWeatherRecordStale(cached, nowMs)
    ) {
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
  retryAttempts = WEATHER_CONFIG.retryAttempts ?? 3,
  retryDelayMs = WEATHER_CONFIG.retryDelayMs ?? 1500,
  sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const cached = readWeatherCache(storage, nowMs);
  if (cached && !cached.stale && !force && !cached.isFallback) {
    return cached;
  }

  const attempts = Math.max(1, Math.floor(retryAttempts) || 1);
  let lastParsed = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      if (typeof fetchFn !== 'function') {
        throw new Error('fetch 不可用');
      }
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
      let res;
      try {
        // Cache-bust every attempt + no-store: iOS Safari may otherwise
        // serve a cached response and the plaque stays on the previous hour.
        const separator = WEATHER_CONFIG.endpoint.includes('?') ? '&' : '?';
        res = await fetchFn(
          `${WEATHER_CONFIG.endpoint}${separator}_=${Date.now()}-${attempt}`,
          {
            method: 'GET',
            cache: 'no-store',
            signal: controller ? controller.signal : undefined,
          }
        );
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const parsed = parseHkoRhrread(json, Date.now());
      lastParsed = parsed;
      // A successful response that still carries last hour's record (HKO
      // lag or an intermediary cache) is retried, not accepted silently.
      if (attempt < attempts && isWeatherRecordStale(parsed, nowMs)) {
        await sleepFn(retryDelayMs * attempt);
        continue;
      }
      try {
        storage.setItem(STORAGE_KEYS.WEATHER_CACHE, JSON.stringify(parsed));
      } catch {
        // ignore storage quota errors
      }
      return parsed;
    } catch {
      if (attempt < attempts) {
        await sleepFn(retryDelayMs * attempt);
        continue;
      }
      // All retries failed: stale cache if present, else local fallback.
      // Either way shouldForceWeatherRefresh() stays true, so the app's
      // 60-second check will force another fetch within a minute.
      if (lastParsed) return lastParsed;
      if (cached && cached.temp !== null) {
        return { ...cached, isFallback: true };
      }
      return createFallbackWeather(nowMs);
    }
  }
  return lastParsed || createFallbackWeather(nowMs);
}

export const SKY_LABELS = Object.freeze({
  sunny: '晴天',
  cloudy: '多雲',
  rainy: '落雨',
  night: '夜晚',
});
