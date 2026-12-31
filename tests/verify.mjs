import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  APP_TITLE,
  BRANCH_IDS,
  FOOD_ORDER_BY_STAGE,
  HOUR_MS,
  SHOP_ITEM_MAP,
  STORAGE_KEYS,
  WORK_CONFIG,
} from '../js/config.js';
import {
  decodeSaveCode,
  encodeSaveCode,
  loadSaveFromStorage,
  migrateSave,
} from '../js/save.js';
import {
  buyShopItem,
  createNewPendingSave,
  doCardboardWork,
  feedPet,
  getAvailableFoodsForPet,
  getStageForAgeMs,
  hatchPendingEggs,
  rollCardboardReward,
  rollLitter,
  simulateTo,
  toggleEquipShopItem,
  toggleSleepAll,
  validatePetNames,
} from '../js/simulation.js';
import {
  classifyWeatherSky,
  fetchHongKongWeather,
  parseHkoRhrread,
} from '../js/weather.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else out.push(full);
  }
  return out;
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. Repo-wide hygiene checks
await test('Zero forbidden legacy name, zero scaleX(-1), zero forbidden hint, unified title', () => {
  const forbiddenWord = Buffer.from('VGFtYWdvdGNoaQ==', 'base64').toString('utf8');
  const forbiddenRegex = new RegExp(forbiddenWord, 'i');
  const forbiddenHint = '直接撳照顧按鈕照顧';
  const files = collectFiles(ROOT);

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(forbiddenRegex.test(content), false, `Forbidden legacy name found in ${rel}`);
    if (file !== __filename) {
      assert.equal(content.includes('scaleX(-1)'), false, `Forbidden scaleX(-1) found in ${rel}`);
      assert.equal(content.includes(forbiddenHint), false, `Forbidden UI hint found in ${rel}`);
    }
  }

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.equal(APP_TITLE, '小明冇錢買Siumingotchi');
  assert.ok(indexHtml.includes(`<title>${APP_TITLE}</title>`));
  assert.ok(indexHtml.includes(`./css/style.css`));
  assert.ok(indexHtml.includes(`./js/app.js`));
  assert.ok(readme.includes(APP_TITLE));
});

// 2. Save migration & corrupt backup protection
await test('Legacy save migration preserves data and unknown fields without resetting', () => {
  const legacyRaw = {
    // intentionally no schemaVersion, legacy single `pet` object, plus custom unknown fields
    wallet: 540,
    customTopLevel: 'keep-me',
    pet: {
      id: 'legacy_pet',
      name: '奶茶仔',
      gender: 'boy',
      bornAt: 1700000000000,
      stage: 'teen',
      hunger: 66,
      happy: 77,
      clean: 88,
      energy: 55,
      branch: 'tea',
      customPetField: 12345,
    },
    logs: [{ time: 1700000001000, text: '舊紀錄保留' }],
  };

  const migrated = migrateSave(legacyRaw, 1700000100000);
  assert.equal(migrated.schemaVersion, 1);
  assert.equal(migrated.wallet, 540);
  assert.equal(migrated.customTopLevel, 'keep-me');
  assert.equal(migrated.pets.length, 1);
  assert.equal(migrated.pets[0].name, '奶茶仔');
  assert.equal(migrated.pets[0].gender, 'boy');
  assert.equal(migrated.pets[0].stats.hunger, 66);
  assert.equal(migrated.pets[0].stats.happy, 77);
  assert.equal(migrated.pets[0].stats.clean, 88);
  assert.equal(migrated.pets[0].stats.energy, 55);
  assert.equal(migrated.pets[0].branch.current, 'tea');
  assert.equal(migrated.pets[0].branch.locked, true);
  assert.equal(migrated.pets[0].customPetField, 12345);
  assert.equal(migrated.logs[0].text, '舊紀錄保留');
});

await test('Corrupt JSON backs up verbatim to corrupt key and never overwrites main save', () => {
  const storage = makeMemoryStorage();

  // Empty only when raw === null
  const emptyRes = loadSaveFromStorage(storage);
  assert.equal(emptyRes.status, 'empty');

  const brokenJson = '{"schemaVersion":1,"pets":[{"name":"小明"';
  storage.setItem(STORAGE_KEYS.SAVE, brokenJson);
  const corruptRes = loadSaveFromStorage(storage);
  assert.equal(corruptRes.status, 'corrupt');
  assert.equal(storage.getItem(STORAGE_KEYS.CORRUPT_BACKUP), brokenJson);
  assert.equal(storage.getItem(STORAGE_KEYS.SAVE), brokenJson);
});

// 3. SG1 Chinese twins round-trip & 1-char CRC rejection
await test('SG1 save code round-trips Chinese twins and rejects 1-char mutation via CRC32', () => {
  const now = 1735600000000;
  const save = createNewPendingSave(now, () => 0.1); // twins (<0.3)
  save.pendingHatch.eggs = [
    { id: 'pet_1', gender: 'girl' },
    { id: 'pet_2', gender: 'boy' },
  ];
  assert.equal(hatchPendingEggs(save, ['港式蛋撻妹', '絲襪奶茶仔'], now).ok, true);
  save.wallet = 1888;
  save.shop.ownedItems = ['bow', 'red_scarf'];
  save.pets[0].equippedItems = ['bow'];
  save.pets[1].equippedItems = ['red_scarf'];

  const code = encodeSaveCode(save);
  assert.match(code, /^SG1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);

  const decoded = decodeSaveCode(code);
  assert.equal(decoded.pets.length, 2);
  assert.equal(decoded.pets[0].name, '港式蛋撻妹');
  assert.equal(decoded.pets[1].name, '絲襪奶茶仔');
  assert.equal(decoded.wallet, 1888);
  assert.deepEqual(decoded.shop.ownedItems, ['bow', 'red_scarf']);
  assert.deepEqual(decoded.pets[0].equippedItems, ['bow']);
  assert.deepEqual(decoded.pets[1].equippedItems, ['red_scarf']);

  // Mutate 1 character in payload
  const parts = code.split('.');
  const p = parts[1];
  const flippedChar = p[5] === 'A' ? 'B' : 'A';
  const badPayloadCode = `${parts[0]}.${p.slice(0, 5)}${flippedChar}${p.slice(6)}.${parts[2]}`;
  assert.throws(() => decodeSaveCode(badPayloadCode), /CRC/);

  // Mutate 1 character in CRC
  const c = parts[2];
  const badCrcChar = c[0] === '0' ? '1' : '0';
  const badCrcCode = `${parts[0]}.${parts[1]}.${badCrcChar}${c.slice(1)}`;
  assert.throws(() => decodeSaveCode(badCrcCode), /CRC/);
});

// 4. Naming rules & twin/gender probability distribution
await test('Naming blocks empty/duplicate/>12 chars; litter ~30% twins & independent gender', () => {
  assert.equal(validatePetNames(['']).ok, false);
  assert.equal(validatePetNames(['   ']).ok, false);
  assert.equal(validatePetNames(['一二三四五六七八九十甲乙丙']).ok, false); // 13 chars
  assert.equal(validatePetNames(['一二三四五六七八九十甲乙']).ok, true);  // 12 chars
  assert.equal(validatePetNames(['阿明', '阿明']).ok, false);
  assert.equal(validatePetNames(['Ming', 'ming']).ok, false);
  assert.equal(validatePetNames(['大明', '細明']).ok, true);

  let twinCount = 0;
  let girlFirst = 0;
  let boySecondGivenGirlFirst = 0;
  const trials = 50000;
  for (let i = 0; i < trials; i++) {
    const res = rollLitter();
    if (res.isTwins) {
      twinCount++;
      if (res.eggs[0].gender === 'girl') {
        girlFirst++;
        if (res.eggs[1].gender === 'boy') boySecondGivenGirlFirst++;
      }
    }
  }
  const twinRate = twinCount / trials;
  assert.ok(twinRate > 0.285 && twinRate < 0.315, `Twin rate out of range: ${twinRate}`);
  const indepRate = boySecondGivenGirlFirst / girlFirst;
  assert.ok(indepRate > 0.47 && indepRate < 0.53, `Twin gender independence off: ${indepRate}`);
});

// 5. Exact decay speeds, sleep auto-wake, and evolution timing (3h/12h/12h/27h)
await test('Exact stat decay (180s/300s/600s), sleep (10s +1 auto-wake), and evolution (3h/15h/27h)', () => {
  const t0 = 1735600000000;
  const save = createNewPendingSave(t0, () => 0.8); // single
  assert.equal(hatchPendingEggs(save, ['小蛋'], t0).ok, true);
  const pet = save.pets[0];
  pet.stats = { hunger: 80, happy: 80, clean: 80, energy: 80 };

  // 180s -> hunger -1
  simulateTo(save, t0 + 180 * 1000);
  assert.equal(pet.stats.hunger, 79);
  assert.equal(pet.stats.happy, 80);
  assert.equal(pet.stats.clean, 80);

  // Reach 300s -> happy -1
  simulateTo(save, t0 + 300 * 1000);
  assert.equal(pet.stats.happy, 79);

  // Reach 600s (0 poop) -> clean -1
  simulateTo(save, t0 + 600 * 1000);
  assert.equal(pet.stats.clean, 79);

  // Sleep test: energy 95 -> 50s later energy 100 and auto-awake!
  pet.stats.energy = 95;
  const tSleep = t0 + 600 * 1000;
  assert.equal(toggleSleepAll(save, tSleep).ok, true);
  assert.equal(pet.isSleeping, true);

  simulateTo(save, tSleep + 30 * 1000);
  assert.equal(pet.stats.energy, 98);
  assert.equal(pet.isSleeping, true);

  simulateTo(save, tSleep + 50 * 1000);
  assert.equal(pet.stats.energy, 100);
  assert.equal(pet.isSleeping, false);

  // Evolution thresholds: 0-3h baby, 3-15h child, 15-27h teen, 27h+ adult
  assert.equal(getStageForAgeMs(0), 'baby');
  assert.equal(getStageForAgeMs(3 * HOUR_MS - 1), 'baby');
  assert.equal(getStageForAgeMs(3 * HOUR_MS), 'child');
  assert.equal(getStageForAgeMs(15 * HOUR_MS - 1), 'child');
  assert.equal(getStageForAgeMs(15 * HOUR_MS), 'teen');
  assert.equal(getStageForAgeMs(27 * HOUR_MS - 1), 'teen');
  assert.equal(getStageForAgeMs(27 * HOUR_MS), 'adult');
});

// 6. Branch logic: child ignored, teen 5-feed lock, <5 majority, tie -> last fed, 0 -> random
await test('Branch rules: child ignored, teen 5-feed lock, tie follows last fed, 0 feeds random', () => {
  const t0 = 1735600000000;

  // Case A: Child does NOT count toward branch
  const sChild = createNewPendingSave(t0, () => 0.9);
  hatchPendingEggs(sChild, ['細佬'], t0);
  sChild.pets[0].stage = 'child';
  assert.equal(feedPet(sChild, sChild.pets[0].id, 'rice', t0).ok, true);
  assert.equal(feedPet(sChild, sChild.pets[0].id, 'candy', t0).ok, true);
  assert.equal(feedPet(sChild, sChild.pets[0].id, 'egg', t0).ok, false); // blocked in child stage
  assert.deepEqual(sChild.pets[0].branch.counts, { egg: 0, tea: 0, bread: 0, macaroni: 0 });
  assert.equal(sChild.pets[0].branch.locked, false);

  // Case B: Teen 5 feeds locks majority immediately
  const sLock = createNewPendingSave(t0, () => 0.9);
  hatchPendingEggs(sLock, ['青年仔'], t0);
  const pLock = sLock.pets[0];
  pLock.stage = 'teen';
  feedPet(sLock, pLock.id, 'egg', t0);
  feedPet(sLock, pLock.id, 'tea', t0);
  feedPet(sLock, pLock.id, 'tea', t0);
  feedPet(sLock, pLock.id, 'bread', t0);
  assert.equal(pLock.branch.locked, false);
  feedPet(sLock, pLock.id, 'tea', t0); // 5th feed -> tea:3 wins & locks!
  assert.equal(pLock.branch.locked, true);
  assert.equal(pLock.branch.current, 'tea');
  // Further feeds do not alter locked branch
  feedPet(sLock, pLock.id, 'egg', t0);
  feedPet(sLock, pLock.id, 'egg', t0);
  feedPet(sLock, pLock.id, 'egg', t0);
  assert.equal(pLock.branch.current, 'tea');

  // Case C: Tie (<5 feeds) -> follows last fed among tied leaders on evolution to adult
  const sTie = createNewPendingSave(t0, () => 0.9);
  hatchPendingEggs(sTie, ['平手仔'], t0);
  const pTie = sTie.pets[0];
  pTie.bornAt = t0 - 26 * HOUR_MS;
  pTie.stage = 'teen';
  sTie.lastTickAt = t0;
  feedPet(sTie, pTie.id, 'bread', t0);
  feedPet(sTie, pTie.id, 'macaroni', t0);
  feedPet(sTie, pTie.id, 'bread', t0);
  feedPet(sTie, pTie.id, 'macaroni', t0); // bread:2, macaroni:2, last = macaroni
  assert.equal(pTie.branch.locked, false);
  simulateTo(sTie, t0 + 2 * HOUR_MS); // crosses 27h -> adult
  assert.equal(pTie.stage, 'adult');
  assert.equal(pTie.branch.locked, true);
  assert.equal(pTie.branch.current, 'macaroni');

  // Case D: 0 feeds in teen -> random branch on adult evolution
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const sZero = createNewPendingSave(t0, () => 0.9);
    hatchPendingEggs(sZero, ['隨機仔'], t0);
    const pZero = sZero.pets[0];
    pZero.bornAt = t0 - 26 * HOUR_MS;
    pZero.stage = 'teen';
    sZero.lastTickAt = t0;
    const fixedRng = () => (i + 0.1) / 4;
    simulateTo(sZero, t0 + 2 * HOUR_MS, fixedRng);
    assert.equal(pZero.stage, 'adult');
    assert.equal(pZero.branch.locked, true);
    seen.add(pZero.branch.current);
  }
  assert.deepEqual([...seen].sort(), [...BRANCH_IDS].sort());
});

// 7. Food lists by stage
await test('Stage food lists match specification', () => {
  assert.deepEqual(FOOD_ORDER_BY_STAGE.baby, ['milk']);
  assert.deepEqual(FOOD_ORDER_BY_STAGE.child, ['rice', 'candy']);
  assert.deepEqual(FOOD_ORDER_BY_STAGE.teen, ['egg', 'tea', 'bread', 'macaroni', 'candy']);
  assert.deepEqual(FOOD_ORDER_BY_STAGE.adult, [
    'rice',
    'egg',
    'tea',
    'bread',
    'macaroni',
    'candy',
    'charsiu_rice',
    'mcdonalds',
    'cannabis',
    'beer',
  ]);
  assert.equal(getAvailableFoodsForPet({ stage: 'adult' }).length, 10);
});

// 8. Cardboard work: 200,000 Monte Carlo distribution, cooldown, energy -20, teen+ lock
await test('Cardboard work 200k simulation ($1-50 ~60%, $801-1000 ~1%, avg ~$92), cooldown & -20 energy', () => {
  const N = 200000;
  let sum = 0;
  let lowBucket = 0;
  let highBucket = 0;
  for (let i = 0; i < N; i++) {
    const v = rollCardboardReward();
    assert.ok(v >= 1 && v <= 1000 && Number.isInteger(v));
    sum += v;
    if (v <= 50) lowBucket++;
    if (v >= 801) highBucket++;
  }
  const avg = sum / N;
  const lowPct = lowBucket / N;
  const highPct = highBucket / N;
  console.log(`  [200k cardboard stats] avg=$${avg.toFixed(2)}, $1-50=${(lowPct * 100).toFixed(2)}%, $801-1000=${(highPct * 100).toFixed(2)}%`);
  assert.ok(lowPct > 0.59 && lowPct < 0.61, `Low bucket off: ${lowPct}`);
  assert.ok(highPct > 0.0085 && highPct < 0.0115, `High bucket off: ${highPct}`);
  assert.ok(avg > 90 && avg < 94, `Average off: ${avg}`);

  const t0 = 1735600000000;
  const save = createNewPendingSave(t0, () => 0.9);
  hatchPendingEggs(save, ['打工仔'], t0);
  const pet = save.pets[0];

  // Baby & child locked
  assert.equal(doCardboardWork(save, pet.id, t0).ok, false);
  pet.stage = 'child';
  assert.equal(doCardboardWork(save, pet.id, t0).ok, false);

  // Teen unlocked, deducts 20 energy, enforces 15m cooldown
  pet.stage = 'teen';
  pet.stats.energy = 50;
  const w1 = doCardboardWork(save, pet.id, t0);
  assert.equal(w1.ok, true);
  assert.equal(pet.stats.energy, 30);
  assert.equal(save.wallet, w1.earned);

  // Immediate retry blocked by cooldown
  assert.equal(doCardboardWork(save, pet.id, t0 + 1000).ok, false);

  // After 15 min cooldown, allowed again
  const w2 = doCardboardWork(save, pet.id, t0 + WORK_CONFIG.cooldownMs);
  assert.equal(w2.ok, true);
  assert.equal(pet.stats.energy, 10);

  // Energy < 20 blocked
  const w3 = doCardboardWork(save, pet.id, t0 + WORK_CONFIG.cooldownMs * 2);
  assert.equal(w3.ok, false);
});

// 9. Shop shared inventory, auto-equip on buy, independent twin equip/unequip
await test('Shop prices, teen unlock, shared twin inventory, auto-equip on buy, independent wear/remove', () => {
  assert.equal(SHOP_ITEM_MAP.sparkle_eyes.price, 800);
  assert.equal(SHOP_ITEM_MAP.bow.price, 300);
  assert.equal(SHOP_ITEM_MAP.crown.price, 650);
  assert.equal(SHOP_ITEM_MAP.star_halo.price, 1200);
  assert.equal(SHOP_ITEM_MAP.red_scarf.price, 250);

  const t0 = 1735600000000;
  const save = createNewPendingSave(t0, () => 0.1);
  save.pendingHatch.eggs = [
    { id: 'pet_1', gender: 'girl' },
    { id: 'pet_2', gender: 'boy' },
  ];
  hatchPendingEggs(save, ['大寶', '細寶'], t0);
  save.wallet = 2000;

  // Locked for baby
  assert.equal(buyShopItem(save, 'pet_1', 'bow', t0).ok, false);

  // Unlock at teen
  save.pets[0].stage = 'teen';
  save.pets[1].stage = 'teen';

  // Buy once -> auto-equipped on pet_1
  const buy = buyShopItem(save, 'pet_1', 'bow', t0);
  assert.equal(buy.ok, true);
  assert.equal(save.wallet, 1700);
  assert.deepEqual(save.shop.ownedItems, ['bow']);
  assert.deepEqual(save.pets[0].equippedItems, ['bow']);
  assert.deepEqual(save.pets[1].equippedItems, []);

  // Twin pet_2 equips from shared inventory without paying again
  const eq2 = toggleEquipShopItem(save, 'pet_2', 'bow', t0);
  assert.equal(eq2.ok, true);
  assert.equal(eq2.equipped, true);
  assert.equal(save.wallet, 1700);
  assert.deepEqual(save.pets[0].equippedItems, ['bow']);
  assert.deepEqual(save.pets[1].equippedItems, ['bow']);

  // pet_1 removes independently while pet_2 still wears it
  const unEq1 = toggleEquipShopItem(save, 'pet_1', 'bow', t0);
  assert.equal(unEq1.ok, true);
  assert.equal(unEq1.equipped, false);
  assert.deepEqual(save.pets[0].equippedItems, []);
  assert.deepEqual(save.pets[1].equippedItems, ['bow']);
});

// 10. HKO Weather parser, 10-min cache & offline fallback
await test('HKO weather parses Wong Tai Sin, caches 10 min, and falls back gracefully offline', async () => {
  const sampleHko = {
    icon: [50],
    updateTime: '2026-12-31T14:00:00+08:00',
    temperature: {
      recordTime: '2026-12-31T14:00:00+08:00',
      data: [
        { place: '京士柏', value: 21, unit: 'C' },
        { place: '黃大仙', value: 23, unit: 'C' },
      ],
    },
  };
  const daytimeMs = Date.parse('2026-12-31T06:00:00Z'); // 14:00 HKT
  const parsed = parseHkoRhrread(sampleHko, daytimeMs);
  assert.equal(parsed.station, '黃大仙');
  assert.equal(parsed.temp, 23);
  assert.equal(parsed.sky, 'sunny');
  assert.equal(classifyWeatherSky([63], daytimeMs), 'rainy');

  const storage = makeMemoryStorage();
  let fetchCalls = 0;
  const okFetch = async () => {
    fetchCalls++;
    return { ok: true, json: async () => sampleHko };
  };
  const w1 = await fetchHongKongWeather({ fetchFn: okFetch, storage, nowMs: daytimeMs });
  assert.equal(w1.temp, 23);
  assert.equal(fetchCalls, 1);

  // Within 10 minutes -> served from cache without refetch
  const w2 = await fetchHongKongWeather({ fetchFn: okFetch, storage, nowMs: daytimeMs + 5 * 60 * 1000 });
  assert.equal(w2.temp, 23);
  assert.equal(fetchCalls, 1);

  // Network failure with empty cache -> graceful offline fallback
  const emptyStorage = makeMemoryStorage();
  const failFetch = async () => {
    throw new Error('offline');
  };
  const fallback = await fetchHongKongWeather({ fetchFn: failFetch, storage: emptyStorage, nowMs: daytimeMs });
  assert.equal(fallback.isFallback, true);
  assert.equal(fallback.station, '黃大仙');
});

console.log(`\nALL ${passed} VERIFICATION SUITES PASSED!`);
