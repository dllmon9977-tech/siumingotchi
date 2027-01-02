import {
  BRANCH_IDS,
  MAX_LOGS,
  RAINBOW_COLORS,
  SCHEMA_VERSION,
  STAGE_ORDER,
  STORAGE_KEYS,
} from './config.js?v=20270102n1';

const SAVE_CODE_PREFIX = 'SG1';

// --- CRC32 ---
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function crc32Hex(str) {
  const bytes = new TextEncoder().encode(str);
  return crc32Bytes(bytes).toString(16).padStart(8, '0');
}

// --- Base64URL ---
export function bytesToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(str) {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error('Base64URL 格式無效');
  }
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

// --- Byte-oriented LZW (UTF-8 safe, 12-bit packed codes) ---
const LZW_MAX_DICT = 4096;

export function lzwCompress(inputBytes) {
  if (!inputBytes || inputBytes.length === 0) return new Uint8Array(0);
  const dict = new Map();
  for (let i = 0; i < 256; i++) {
    dict.set(String.fromCharCode(i), i);
  }
  let nextCode = 256;
  let w = String.fromCharCode(inputBytes[0]);
  const codes = [];

  for (let i = 1; i < inputBytes.length; i++) {
    const c = String.fromCharCode(inputBytes[i]);
    const wc = w + c;
    if (dict.has(wc)) {
      w = wc;
    } else {
      codes.push(dict.get(w));
      if (nextCode < LZW_MAX_DICT) {
        dict.set(wc, nextCode++);
      }
      w = c;
    }
  }
  codes.push(dict.get(w));

  // Pack 12-bit codes tightly into bytes (with 1-byte header flag for odd trailing nibble)
  const pairCount = Math.floor(codes.length / 2);
  const hasOdd = codes.length % 2 === 1;
  const out = new Uint8Array(1 + pairCount * 3 + (hasOdd ? 2 : 0));
  out[0] = hasOdd ? 1 : 0;
  let pos = 1;
  for (let i = 0; i < pairCount * 2; i += 2) {
    const a = codes[i];
    const b = codes[i + 1];
    out[pos++] = (a >> 4) & 0xff;
    out[pos++] = ((a & 0x0f) << 4) | ((b >> 8) & 0x0f);
    out[pos++] = b & 0xff;
  }
  if (hasOdd) {
    const last = codes[codes.length - 1];
    out[pos++] = (last >> 4) & 0xff;
    out[pos++] = (last & 0x0f) << 4;
  }
  return out;
}

export function lzwDecompress(packedBytes) {
  if (!packedBytes || packedBytes.length === 0) return new Uint8Array(0);
  const hasOdd = packedBytes[0] === 1;
  if (packedBytes[0] !== 0 && packedBytes[0] !== 1) {
    throw new Error('LZW 標頭損壞');
  }
  const bodyLen = packedBytes.length - 1;
  const expectedTail = hasOdd ? 2 : 0;
  if (bodyLen < expectedTail || (bodyLen - expectedTail) % 3 !== 0) {
    throw new Error('LZW 資料長度異常');
  }

  const codes = [];
  const pairBytesEnd = 1 + bodyLen - expectedTail;
  for (let i = 1; i < pairBytesEnd; i += 3) {
    const b0 = packedBytes[i];
    const b1 = packedBytes[i + 1];
    const b2 = packedBytes[i + 2];
    codes.push((b0 << 4) | (b1 >> 4));
    codes.push(((b1 & 0x0f) << 8) | b2);
  }
  if (hasOdd) {
    const b0 = packedBytes[pairBytesEnd];
    const b1 = packedBytes[pairBytesEnd + 1];
    codes.push((b0 << 4) | (b1 >> 4));
  }
  if (codes.length === 0) return new Uint8Array(0);

  const dict = new Array(LZW_MAX_DICT);
  for (let i = 0; i < 256; i++) {
    dict[i] = [i];
  }
  let nextCode = 256;

  const firstCode = codes[0];
  if (firstCode >= 256 || !dict[firstCode]) {
    throw new Error('LZW 起始編碼無效');
  }
  let w = dict[firstCode];
  const output = [...w];

  for (let i = 1; i < codes.length; i++) {
    const k = codes[i];
    let entry;
    if (k < nextCode && dict[k]) {
      entry = dict[k];
    } else if (k === nextCode) {
      entry = [...w, w[0]];
    } else {
      throw new Error('LZW 編碼越界');
    }
    for (let j = 0; j < entry.length; j++) {
      output.push(entry[j]);
    }
    if (nextCode < LZW_MAX_DICT) {
      dict[nextCode++] = [...w, entry[0]];
    }
    w = entry;
  }

  return new Uint8Array(output);
}

// --- SG1 Save Code ---
export function encodeSaveCode(saveData) {
  const json = JSON.stringify(saveData);
  const utf8 = new TextEncoder().encode(json);
  const compressed = lzwCompress(utf8);
  const payload = bytesToBase64Url(compressed);
  const crc = crc32Hex(payload);
  return `${SAVE_CODE_PREFIX}.${payload}.${crc}`;
}

export function decodeSaveCode(codeStr) {
  if (typeof codeStr !== 'string') {
    throw new Error('存檔碼必須係文字');
  }
  const trimmed = codeStr.trim();
  const match = /^SG1\.([A-Za-z0-9_-]+)\.([0-9a-fA-F]{8})$/.exec(trimmed);
  if (!match) {
    throw new Error('存檔碼格式不正確（需為 SG1.<內容>.<校驗碼>）');
  }
  const [, payload, crc] = match;
  const expected = crc32Hex(payload);
  if (expected !== crc.toLowerCase()) {
    throw new Error('存檔碼 CRC 校驗失敗，可能有漏字或打錯字');
  }
  const compressed = base64UrlToBytes(payload);
  const utf8 = lzwDecompress(compressed);
  const json = new TextDecoder('utf-8', { fatal: true }).decode(utf8);
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('存檔碼內容格式無效');
  }
  return migrateSave(parsed);
}

// --- Save Migration & Defaults ---
function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function clampStat(val, fallback = 80) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function safeNonNegNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function createDefaultPet({
  id = 'pet_1',
  name = '',
  gender = 'girl',
  bornAt = Date.now(),
} = {}) {
  return {
    id,
    name,
    gender: gender === 'boy' ? 'boy' : 'girl',
    bornAt,
    stage: 'baby',
    stats: {
      hunger: 80,
      happy: 80,
      clean: 90,
      energy: 90,
      iq: 50,
    },
    decayTimers: {
      hungerSec: 0,
      happySec: 0,
      cleanSec: 0,
      energySec: 0,
      poopSec: 0,
      sickSec: 0,
      neglectSec: 0,
    },
    isSleeping: false,
    forcedSleep: false,
    sleepStartedAt: null,
    poop: {
      count: 0,
      feedBoostSec: 0,
    },
    health: {
      isSick: false,
      sickSince: null,
      hasRunAway: false,
      runawayAt: null,
    },
    branch: {
      current: null,
      locked: false,
      counts: { egg: 0, tea: 0, bread: 0, macaroni: 0, rainbow: 0 },
      rainbowColor: null,
      history: [],
    },
    equippedItems: [],
    nursery: null, // { startedAt, until } while at 托兒所， else null
    activities: { lastDramaAt: null, lastSchoolAt: null },
  };
}

export function migratePet(rawPet, index = 0, nowMs = Date.now()) {
  const src = isPlainObject(rawPet) ? rawPet : {};
  const defaults = createDefaultPet({
    id: typeof src.id === 'string' && src.id.trim() ? src.id : `pet_${index + 1}`,
    name: typeof src.name === 'string' ? src.name : '',
    gender: src.gender === 'boy' ? 'boy' : 'girl',
    bornAt: Number.isFinite(Number(src.bornAt)) ? Number(src.bornAt) : nowMs,
  });

  // Preserve unknown properties from src
  const merged = { ...src };
  merged.id = defaults.id;
  merged.name = typeof src.name === 'string' ? src.name : defaults.name;
  merged.gender = src.gender === 'boy' ? 'boy' : 'girl';
  merged.bornAt = defaults.bornAt;
  merged.stage = STAGE_ORDER.includes(src.stage) ? src.stage : defaults.stage;

  const rawStats = isPlainObject(src.stats) ? src.stats : {};
  merged.stats = {
    ...rawStats,
    hunger: clampStat(rawStats.hunger ?? src.hunger, defaults.stats.hunger),
    happy: clampStat(rawStats.happy ?? src.happy, defaults.stats.happy),
    clean: clampStat(rawStats.clean ?? src.clean, defaults.stats.clean),
    energy: clampStat(rawStats.energy ?? src.energy, defaults.stats.energy),
    iq: clampStat(rawStats.iq ?? src.iq, defaults.stats.iq),
  };

  const rawTimers = isPlainObject(src.decayTimers) ? src.decayTimers : {};
  merged.decayTimers = {
    ...rawTimers,
    hungerSec: safeNonNegNumber(rawTimers.hungerSec, 0),
    happySec: safeNonNegNumber(rawTimers.happySec, 0),
    cleanSec: safeNonNegNumber(rawTimers.cleanSec, 0),
    energySec: safeNonNegNumber(rawTimers.energySec, 0),
    poopSec: safeNonNegNumber(rawTimers.poopSec, 0),
    sickSec: safeNonNegNumber(rawTimers.sickSec, 0),
    neglectSec: safeNonNegNumber(rawTimers.neglectSec, 0),
  };

  merged.isSleeping = Boolean(src.isSleeping);
  merged.forcedSleep = Boolean(src.forcedSleep) && merged.isSleeping;
  merged.sleepStartedAt = merged.isSleeping
    ? (Number.isFinite(Number(src.sleepStartedAt)) ? Number(src.sleepStartedAt) : nowMs)
    : null;

  const rawPoop = isPlainObject(src.poop) ? src.poop : {};
  merged.poop = {
    ...rawPoop,
    count: Math.max(0, Math.floor(safeNonNegNumber(rawPoop.count ?? (typeof src.poop === 'number' ? src.poop : 0), 0))),
    feedBoostSec: safeNonNegNumber(rawPoop.feedBoostSec, 0),
  };

  const rawHealth = isPlainObject(src.health) ? src.health : {};
  merged.health = {
    ...rawHealth,
    isSick: Boolean(rawHealth.isSick ?? src.isSick),
    sickSince: rawHealth.isSick || src.isSick
      ? (Number.isFinite(Number(rawHealth.sickSince)) ? Number(rawHealth.sickSince) : nowMs)
      : null,
    hasRunAway: Boolean(rawHealth.hasRunAway ?? src.hasRunAway),
    runawayAt: rawHealth.hasRunAway || src.hasRunAway
      ? (Number.isFinite(Number(rawHealth.runawayAt)) ? Number(rawHealth.runawayAt) : nowMs)
      : null,
  };

  // Support both string legacy branch (e.g. branch: "egg") and structured branch object
  const rawBranch = isPlainObject(src.branch) ? src.branch : {};
  const legacyBranchStr = typeof src.branch === 'string' && BRANCH_IDS.includes(src.branch) ? src.branch : null;
  const rawCounts = isPlainObject(rawBranch.counts) ? rawBranch.counts : {};
  const counts = {
    ...rawCounts,
    egg: Math.max(0, Math.floor(safeNonNegNumber(rawCounts.egg, 0))),
    tea: Math.max(0, Math.floor(safeNonNegNumber(rawCounts.tea, 0))),
    bread: Math.max(0, Math.floor(safeNonNegNumber(rawCounts.bread, 0))),
    macaroni: Math.max(0, Math.floor(safeNonNegNumber(rawCounts.macaroni, 0))),
    rainbow: Math.max(0, Math.floor(safeNonNegNumber(rawCounts.rainbow, 0))),
  };
  const currentBranch = BRANCH_IDS.includes(rawBranch.current)
    ? rawBranch.current
    : legacyBranchStr;
  const history = Array.isArray(rawBranch.history)
    ? rawBranch.history.filter((b) => BRANCH_IDS.includes(b))
    : [];

  merged.branch = {
    ...rawBranch,
    current: currentBranch,
    locked: Boolean(rawBranch.locked ?? (legacyBranchStr !== null)),
    counts,
    history,
    // Rainbow colour is revealed at adult stage only. Clear any colour
    // rolled early by older versions while still baby/child/teen; keep an
    // adult's revealed colour. Old saves without the field stay null.
    rainbowColor: merged.stage === 'adult' && RAINBOW_COLORS.includes(rawBranch.rainbowColor)
      ? rawBranch.rainbowColor
      : null,
  };

  const rawActivities = isPlainObject(src.activities) ? src.activities : {};
  merged.activities = {
    ...rawActivities,
    lastDramaAt: Number.isFinite(Number(rawActivities.lastDramaAt)) && rawActivities.lastDramaAt !== null ? Number(rawActivities.lastDramaAt) : null,
    lastSchoolAt: Number.isFinite(Number(rawActivities.lastSchoolAt)) && rawActivities.lastSchoolAt !== null ? Number(rawActivities.lastSchoolAt) : null,
  };

  // Nursery: old saves have no field -> null (not at nursery), never reset.
  const rawNursery = isPlainObject(src.nursery) ? src.nursery : null;
  const nurseryUntil = rawNursery ? Number(rawNursery.until) : NaN;
  const nurseryStarted = rawNursery ? Number(rawNursery.startedAt) : NaN;
  merged.nursery = Number.isFinite(nurseryUntil) && nurseryUntil > 0
    ? { startedAt: Number.isFinite(nurseryStarted) ? nurseryStarted : nurseryUntil, until: nurseryUntil }
    : null;

  merged.equippedItems = Array.isArray(src.equippedItems)
    ? [...new Set(src.equippedItems.filter((x) => typeof x === 'string'))]
    : [];

  return merged;
}

export function createEmptySave(nowMs = Date.now()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: nowMs,
    updatedAt: nowMs,
    lastTickAt: nowMs,
    wallet: 0,
    selectedPetId: null,
    pendingHatch: null,
    pets: [],
    work: {
      lastCardboardAt: null,
      totalWorks: 0,
      totalEarned: 0,
    },
    shop: {
      ownedItems: [],
    },
    logs: [],
  };
}

/**
 * Migrates any older or partial save to schemaVersion 1.
 * - Never resets existing data
 * - Preserves unknown / custom fields
 * - Supports missing schemaVersion
 * - Supports legacy single `pet` field upgraded into `pets: [...]`
 */
export function migrateSave(raw, nowMs = Date.now()) {
  if (!isPlainObject(raw)) {
    throw new Error('無效嘅存檔資料');
  }

  // Keep all unknown top-level fields
  const save = { ...raw };

  save.schemaVersion = Math.max(SCHEMA_VERSION, Number(raw.schemaVersion) || SCHEMA_VERSION);
  save.createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : nowMs;
  save.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : nowMs;
  save.lastTickAt = Number.isFinite(Number(raw.lastTickAt)) ? Number(raw.lastTickAt) : save.updatedAt;
  save.wallet = Math.max(0, Math.floor(safeNonNegNumber(raw.wallet, 0)));

  // Upgrade single `pet` -> `pets: [pet]` if needed
  let rawPets = [];
  if (Array.isArray(raw.pets)) {
    rawPets = raw.pets;
  } else if (isPlainObject(raw.pet)) {
    rawPets = [raw.pet];
  }
  save.pets = rawPets.map((p, i) => migratePet(p, i, nowMs));

  if (save.pets.length > 0) {
    const validSelected = save.pets.some((p) => p.id === raw.selectedPetId);
    save.selectedPetId = validSelected ? raw.selectedPetId : save.pets[0].id;
  } else {
    save.selectedPetId = null;
  }

  if (isPlainObject(raw.pendingHatch) && Array.isArray(raw.pendingHatch.eggs)) {
    save.pendingHatch = {
      ...raw.pendingHatch,
      eggs: raw.pendingHatch.eggs.map((e, i) => ({
        ...e,
        id: typeof e?.id === 'string' ? e.id : `pet_${i + 1}`,
        gender: e?.gender === 'boy' ? 'boy' : 'girl',
      })),
    };
  } else {
    save.pendingHatch = null;
  }

  const rawWork = isPlainObject(raw.work) ? raw.work : {};
  save.work = {
    ...rawWork,
    lastCardboardAt: Number.isFinite(Number(rawWork.lastCardboardAt)) ? Number(rawWork.lastCardboardAt) : null,
    totalWorks: Math.max(0, Math.floor(safeNonNegNumber(rawWork.totalWorks, 0))),
    totalEarned: Math.max(0, Math.floor(safeNonNegNumber(rawWork.totalEarned, 0))),
  };

  const rawShop = isPlainObject(raw.shop) ? raw.shop : {};
  save.shop = {
    ...rawShop,
    ownedItems: Array.isArray(rawShop.ownedItems)
      ? [...new Set(rawShop.ownedItems.filter((x) => typeof x === 'string'))]
      : [],
  };

  if (Array.isArray(raw.logs)) {
    save.logs = raw.logs
      .filter((entry) => isPlainObject(entry) && typeof entry.text === 'string')
      .slice(-MAX_LOGS);
  } else {
    save.logs = [];
  }

  return save;
}

// --- Storage Read / Write with Corrupt Backup Protection ---
export function loadSaveFromStorage(storage = globalThis.localStorage, nowMs = Date.now()) {
  const raw = storage.getItem(STORAGE_KEYS.SAVE);

  // ONLY when raw === null do we start a brand new save
  if (raw === null) {
    return { status: 'empty', save: null, rawCorrupt: null };
  }

  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      throw new Error('存檔根節點並非物件');
    }
    const migrated = migrateSave(parsed, nowMs);
    return { status: 'ok', save: migrated, rawCorrupt: null };
  } catch (err) {
    // Preserve corrupt raw text verbatim; NEVER overwrite main save silently
    try {
      storage.setItem(STORAGE_KEYS.CORRUPT_BACKUP, raw);
    } catch {
      // ignore quota error during backup
    }
    return {
      status: 'corrupt',
      save: null,
      rawCorrupt: raw,
      error: err?.message || '存檔損壞',
    };
  }
}

export function writeSaveToStorage(save, storage = globalThis.localStorage) {
  if (!save) return false;
  try {
    save.updatedAt = Date.now();
    storage.setItem(STORAGE_KEYS.SAVE, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function appendLog(save, text, timeMs = Date.now()) {
  if (!save.logs) save.logs = [];
  save.logs.push({ time: timeMs, text });
  if (save.logs.length > MAX_LOGS) {
    save.logs = save.logs.slice(-MAX_LOGS);
  }
}
