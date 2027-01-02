export const APP_TITLE = 'Siumingotchi';
export const GAME_NAME = 'Siumingotchi';

export const STORAGE_KEYS = Object.freeze({
  SAVE: 'siumingotchi_save_v1',
  CORRUPT_BACKUP: 'siumingotchi_save_v1_corrupt_backup',
  WEATHER_CACHE: 'siumingotchi_weather_cache_v1',
});

export const SCHEMA_VERSION = 1;
export const MAX_LOGS = 80;
export const MAX_NAME_LENGTH = 12;
export const TWINS_PROBABILITY = 0.3;

export const HOUR_MS = 3600 * 1000;
export const MINUTE_MS = 60 * 1000;

export const STAGE_THRESHOLDS_MS = Object.freeze({
  baby: 0,
  child: 3 * HOUR_MS,      // 0–3h: baby (3h)
  teen: 15 * HOUR_MS,      // 3–15h: child (12h)
  adult: 27 * HOUR_MS,     // 15–27h: teen (12h), 27h+: adult
});

export const STAGE_ORDER = Object.freeze(['baby', 'child', 'teen', 'adult']);

export const STAGE_LABELS = Object.freeze({
  baby: '嬰兒',
  child: '小朋友',
  teen: '青年',
  adult: '成人',
});

export const GENDER_LABELS = Object.freeze({
  girl: '女',
  boy: '男',
});

export const BRANCH_IDS = Object.freeze(['egg', 'tea', 'bread', 'macaroni', 'rainbow']);
export const RAINBOW_COLORS = Object.freeze(['purple', 'green', 'yellow', 'red']);
export const RAINBOW_COLOR_LABELS = Object.freeze({ purple: '紫色', green: '綠色', yellow: '黃色', red: '紅色' });
export const TEEN_LOCK_FEED_COUNT = 5;

export const BRANCH_META = Object.freeze({
  egg: {
    id: 'egg',
    name: '港式蛋撻',
    shortName: '蛋撻',
    accent: '#f4c76b',
    tint: '#fff6dd',
    childDesc: '淺金黃圓（小朋友）',
    teenDesc: '金啡橢圓（青年）',
    adultDesc: '平滑平面光澤黃蛋撻、唔凸唔葡撻、有手腳',
  },
  tea: {
    id: 'tea',
    name: '港式奶茶',
    shortName: '奶茶',
    accent: '#c88d5d',
    tint: '#f8ede3',
    childDesc: '淺焦糖圓（小朋友）',
    teenDesc: '茶啡水滴（青年）',
    adultDesc: '圓陶瓷杯單橙線有柄淺焦糖、有手腳、唔要蓋碟珍珠',
  },
  bread: {
    id: 'bread',
    name: '西多士',
    shortName: '西多士',
    accent: '#e0a44f',
    tint: '#fdf2df',
    childDesc: '奶油方圓（小朋友）',
    teenDesc: '金黃方形（青年）',
    adultDesc: '方形金黃頂牛油、有手腳',
  },
  macaroni: {
    id: 'macaroni',
    name: '火腿通粉',
    shortName: '火腿通',
    accent: '#e895a0',
    tint: '#fdecef',
    childDesc: '奶油圓（小朋友）',
    teenDesc: '淺粉紅正方形火腿片面冇花紋（青年）',
    adultDesc: '白碗火腿通、唔要青豆、有手腳',
  },
  rainbow: {
    id: 'rainbow',
    name: '天線寶寶',
    shortName: '天線寶寶',
    accent: '#b388eb',
    tint: '#f3eaff',
    childDesc: '彩虹 mochi（小朋友）',
    teenDesc: '彩虹青年（成人先開估顏色）',
    adultDesc: 'Q版天線寶寶（紫／綠／黃／紅隨機一色）',
  },
});

export const FOODS = Object.freeze({
  milk: {
    id: 'milk',
    name: '奶樽',
    emoji: '🍼',
    stages: ['baby'],
    hunger: 26,
    happy: 6,
    energy: 4,
    branch: null,
    tag: '嬰兒專用',
  },
  rice: {
    id: 'rice',
    name: '白飯',
    emoji: '🍚',
    stages: ['child', 'adult'],
    hunger: 24,
    happy: 2,
    energy: 0,
    branch: null,
    tag: '+飽腹',
  },
  candy: {
    id: 'candy',
    name: '糖果',
    emoji: '🍬',
    stages: ['child', 'teen', 'adult'],
    hunger: 4,
    happy: 18,
    energy: 0,
    branch: null,
    tag: '+開心',
  },
  egg: {
    id: 'egg',
    name: '蛋',
    emoji: '🥚',
    stages: ['teen', 'adult'],
    hunger: 22,
    happy: 4,
    energy: 0,
    branch: 'egg',
    tag: '+飽腹・蛋撻分支',
  },
  tea: {
    id: 'tea',
    name: '茶',
    emoji: '🧋',
    stages: ['teen', 'adult'],
    hunger: 20,
    happy: 6,
    energy: 0,
    branch: 'tea',
    tag: '+飽腹・奶茶分支',
  },
  bread: {
    id: 'bread',
    name: '麵包',
    emoji: '🍞',
    stages: ['teen', 'adult'],
    hunger: 22,
    happy: 4,
    energy: 0,
    branch: 'bread',
    tag: '+飽腹・西多分支',
  },
  macaroni: {
    id: 'macaroni',
    name: '通粉',
    emoji: '🍲',
    stages: ['teen', 'adult'],
    hunger: 24,
    happy: 4,
    energy: 0,
    branch: 'macaroni',
    tag: '+飽腹・火腿通分支',
  },
  rainbow_candy: {
    id: 'rainbow_candy',
    name: '彩虹糖',
    emoji: '🌈',
    stages: ['teen', 'adult'],
    hunger: 20,
    happy: 20,
    energy: 0,
    branch: 'rainbow',
    tag: '+飽腹+開心・天線寶寶分支',
  },
  charsiu_rice: {
    id: 'charsiu_rice',
    name: '叉燒飯',
    emoji: '🍖',
    stages: ['adult'],
    hunger: 36,
    happy: 8,
    energy: 0,
    branch: null,
    tag: '+飽腹',
  },
  mcdonalds: {
    id: 'mcdonalds',
    name: '麥當勞快餐',
    emoji: '🍔',
    stages: ['adult'],
    hunger: 16,
    happy: 26,
    energy: 0,
    branch: null,
    tag: '+開心',
  },
  cannabis: {
    id: 'cannabis',
    name: '大麻',
    emoji: '🌿',
    stages: ['adult'],
    hunger: 0,
    happy: 32,
    energy: -4,
    branch: null,
    tag: '+開心',
  },
  beer: {
    id: 'beer',
    name: '啤酒',
    emoji: '🍺',
    stages: ['adult'],
    hunger: 5,
    happy: 28,
    energy: -2,
    branch: null,
    tag: '+開心',
  },
});

export const FOOD_ORDER_BY_STAGE = Object.freeze({
  baby: ['milk'],
  child: ['rice', 'candy'],
  teen: ['egg', 'tea', 'bread', 'macaroni', 'rainbow_candy', 'candy'],
  adult: ['rice', 'egg', 'tea', 'bread', 'macaroni', 'rainbow_candy', 'candy', 'charsiu_rice', 'mcdonalds', 'cannabis', 'beer'],
});

export const DECAY_INTERVALS_SEC = Object.freeze({
  hunger: 180,          // 180s -1 (awake & asleep)
  happy: 300,           // 300s -1 (awake & asleep)
  clean: 600,           // 600s -1 (base, accelerated by uncleaned poop)
  sleepEnergyGain: 10,  // 10s +1 when sleeping, auto-wake at 100
  awakeEnergyLoss: 480, // 480s -1 when awake
  poopBase: 7200,       // base 2h between poops; eating speeds it up
  poopFeedBoost: 1200,  // each feed pulls next poop 20m closer
  poopMinInterval: 900, // min 15m between poops
  sickTriggerSec: 3600, // sustained dirty/poop neglect triggers sickness
  runawaySec: 21600,    // 6h severe neglect -> runaway
});

export const MAX_POOP_COUNT = 6;

// Forced sleep schedule (Hong Kong time): 23:00 sleep, 08:00 wake.
export const SLEEP_SCHEDULE = Object.freeze({
  timeZone: 'Asia/Hong_Kong',
  forcedSleepHour: 23,
  forcedWakeHour: 8,
});

export const WORK_CONFIG = Object.freeze({
  cooldownMs: 15 * MINUTE_MS, // 15 minutes
  energyCost: 20,
  minReward: 1,
  maxReward: 1000,
  // Exact piecewise distribution:
  // $1-50 (60%, mean 25.5 -> 15.30)
  // $51-200 (34%, mean 125.5 -> 42.67)
  // $201-800 (5%, mean 500.5 -> 25.025)
  // $801-1000 (1%, mean 900.5 -> 9.005)
  // Total expected value = $92.00 exact
  tiers: Object.freeze([
    { maxProb: 0.60, min: 1, max: 50 },
    { maxProb: 0.94, min: 51, max: 200 },
    { maxProb: 0.99, min: 201, max: 800 },
    { maxProb: 1.00, min: 801, max: 1000 },
  ]),
});

// Nursery （托兒所）: free 12-hour care. Staff keep hunger/happy/clean at a
// healthy level, clear poop, and the pet cannot get sick or run away.
// Growth (stage by age) keeps counting while at nursery.
export const NURSERY_CONFIG = Object.freeze({
  durationMs: 12 * HOUR_MS,
  targetStat: 90,        // hunger/happy/clean are raised toward this, never drop
  recoverPerMinute: 1,   // +1 per minute toward targetStat
  energyFloor: 50,       // nap time: energy never falls below this at nursery
  cureAfterSec: 1800,    // staff medicine cures sickness after 30 minutes
});

export const IQ_CONFIG = Object.freeze({ min: 0, max: 100, defaultValue: 50, unlockStages: Object.freeze(['teen', 'adult']) });

export const ACTIVITY_CONFIG = Object.freeze({
  drama: Object.freeze({ id: 'drama', name: '睇短劇', emoji: '📱', happy: 15, iq: -5, energy: 0, desc: '心情 +15、智商 -5' }),
  school: Object.freeze({ id: 'school', name: '返學', emoji: '🎒', happy: -10, iq: 10, energy: -10, desc: '智商 +10、心情 -10、精力 -10' }),
});

export const SHOP_ITEMS = Object.freeze([
  {
    id: 'red_scarf',
    name: '紅圍巾',
    price: 250,
    slot: 'neck',
    icon: '🧣',
    desc: '暖笠笠紅圍巾',
  },
  {
    id: 'bow',
    name: '蝴蝶結',
    price: 300,
    slot: 'head',
    icon: '🎀',
    desc: '可愛粉紅蝴蝶結',
  },
  {
    id: 'crown',
    name: '小皇冠',
    price: 650,
    slot: 'head',
    icon: '👑',
    desc: '茶餐廳小霸王皇冠',
  },
  {
    id: 'sparkle_eyes',
    name: '閃閃眼',
    price: 800,
    slot: 'eyes',
    icon: '✨',
    desc: '眼睛戴上閃亮光效',
  },
  {
    id: 'star_halo',
    name: '星星光環',
    price: 1200,
    slot: 'aura',
    icon: '⭐',
    desc: '頭頂飄浮星星光環',
  },
]);

export const SHOP_ITEM_MAP = Object.freeze(
  Object.fromEntries(SHOP_ITEMS.map((item) => [item.id, item]))
);

export const WEATHER_CONFIG = Object.freeze({
  endpoint: 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=tc',
  targetStation: '黃大仙',
  // HKO temperature is an hourly record: keep the cache short and always
  // refetch once the clock passes HH:02, when the new hour's record lands.
  cacheTtlMs: 2 * MINUTE_MS,
  // Check every minute whether the plaque still shows last hour's record;
  // if so, force-fetch immediately instead of waiting for a 5-minute timer
  // or a foreground event (both unreliable on iOS Safari).
  checkIntervalMs: 1 * MINUTE_MS,
  refreshIntervalMs: 1 * MINUTE_MS,
  hourlyRefreshMinute: 2,
  retryAttempts: 3,
  retryDelayMs: 1500,
});
