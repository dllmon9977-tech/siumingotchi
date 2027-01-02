import {
  BRANCH_IDS,
  BRANCH_META,
  DECAY_INTERVALS_SEC,
  FOODS,
  FOOD_ORDER_BY_STAGE,
  GENDER_LABELS,
  MAX_NAME_LENGTH,
  RAINBOW_COLORS,
  MAX_POOP_COUNT,
  SHOP_ITEM_MAP,
  STAGE_LABELS,
  STAGE_THRESHOLDS_MS,
  TEEN_LOCK_FEED_COUNT,
  TWINS_PROBABILITY,
  WORK_CONFIG,
  ACTIVITY_CONFIG,
  IQ_CONFIG,
  SLEEP_SCHEDULE,
  NURSERY_CONFIG,
} from './config.js?v=20270102n1';
import { appendLog, createDefaultPet, createEmptySave } from './save.js?v=20270102n1';

export function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

export function getCharLength(str) {
  return Array.from(str).length;
}

// --- Litter & Naming ---
export function rollLitter(rng = Math.random) {
  const isTwins = rng() < TWINS_PROBABILITY;
  const count = isTwins ? 2 : 1;
  const eggs = [];
  for (let i = 0; i < count; i++) {
    eggs.push({
      id: `pet_${i + 1}`,
      gender: rng() < 0.5 ? 'girl' : 'boy',
    });
  }
  return { isTwins, eggs };
}

export function createNewPendingSave(nowMs = Date.now(), rng = Math.random) {
  const save = createEmptySave(nowMs);
  save.pendingHatch = rollLitter(rng);
  return save;
}

export function validatePetNames(rawNames) {
  if (!Array.isArray(rawNames) || rawNames.length === 0) {
    return { ok: false, error: '請輸入名字' };
  }
  const cleaned = rawNames.map((n) => (typeof n === 'string' ? n.trim() : ''));
  for (let i = 0; i < cleaned.length; i++) {
    if (!cleaned[i]) {
      return {
        ok: false,
        error: cleaned.length > 1 ? `請輸入第 ${i + 1} 隻 BB 嘅名字（唔可以留空）` : '請輸入 BB 嘅名字（唔可以留空）',
      };
    }
    if (getCharLength(cleaned[i]) > MAX_NAME_LENGTH) {
      return {
        ok: false,
        error: `名字最多 ${MAX_NAME_LENGTH} 字`,
      };
    }
  }
  if (cleaned.length > 1) {
    const seen = new Set();
    for (const n of cleaned) {
      const key = n.toLowerCase();
      if (seen.has(key)) {
        return { ok: false, error: '雙胞胎唔可以改同一個名呀！' };
      }
      seen.add(key);
    }
  }
  return { ok: true, names: cleaned };
}

export function hatchPendingEggs(save, rawNames, nowMs = Date.now()) {
  if (!save.pendingHatch || !Array.isArray(save.pendingHatch.eggs) || save.pendingHatch.eggs.length === 0) {
    return { ok: false, error: '目前冇待孵化嘅蛋' };
  }
  if (rawNames.length !== save.pendingHatch.eggs.length) {
    return { ok: false, error: '名字數量唔符' };
  }
  const validation = validatePetNames(rawNames);
  if (!validation.ok) return validation;

  save.pets = save.pendingHatch.eggs.map((egg, idx) =>
    createDefaultPet({
      id: egg.id || `pet_${idx + 1}`,
      name: validation.names[idx],
      gender: egg.gender,
      bornAt: nowMs,
    })
  );
  save.selectedPetId = save.pets[0].id;
  save.pendingHatch = null;
  save.lastTickAt = nowMs;
  enforceForcedSleep(save, nowMs, { log: false });

  if (save.pets.length === 2) {
    const [a, b] = save.pets;
    appendLog(
      save,
      `雙胞胎「${a.name}」（${GENDER_LABELS[a.gender]}）同「${b.name}」（${GENDER_LABELS[b.gender]}）孵化喇！`,
      nowMs
    );
  } else {
    const p = save.pets[0];
    appendLog(save, `「${p.name}」（${GENDER_LABELS[p.gender]}）破殼而出喇！`, nowMs);
  }
  return { ok: true };
}

export function renamePet(save, petId, newRawName, nowMs = Date.now()) {
  const pet = save.pets.find((p) => p.id === petId);
  if (!pet) return { ok: false, error: '搵唔到呢隻寵物' };
  const trimmed = typeof newRawName === 'string' ? newRawName.trim() : '';
  if (!trimmed) return { ok: false, error: '名字唔可以留空' };
  if (getCharLength(trimmed) > MAX_NAME_LENGTH) {
    return { ok: false, error: `名字最多 ${MAX_NAME_LENGTH} 字` };
  }
  const conflict = save.pets.some(
    (other) => other.id !== pet.id && other.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  if (conflict) {
    return { ok: false, error: '雙胞胎唔可以改同一個名呀！' };
  }
  const oldName = pet.name;
  pet.name = trimmed;
  if (oldName !== trimmed) {
    appendLog(save, `「${oldName}」改咗名叫「${trimmed}」`, nowMs);
  }
  return { ok: true, name: trimmed };
}

// --- Stage & Branch Logic ---
export function getStageForAgeMs(ageMs) {
  const safeAge = Math.max(0, ageMs);
  if (safeAge >= STAGE_THRESHOLDS_MS.adult) return 'adult';
  if (safeAge >= STAGE_THRESHOLDS_MS.teen) return 'teen';
  if (safeAge >= STAGE_THRESHOLDS_MS.child) return 'child';
  return 'baby';
}

export function getNextEvolutionInfo(pet, nowMs = Date.now()) {
  const ageMs = Math.max(0, nowMs - pet.bornAt);
  const stage = getStageForAgeMs(ageMs);
  if (stage === 'baby') {
    return { nextStage: 'child', remainingMs: Math.max(0, STAGE_THRESHOLDS_MS.child - ageMs) };
  }
  if (stage === 'child') {
    return { nextStage: 'teen', remainingMs: Math.max(0, STAGE_THRESHOLDS_MS.teen - ageMs) };
  }
  if (stage === 'teen') {
    return { nextStage: 'adult', remainingMs: Math.max(0, STAGE_THRESHOLDS_MS.adult - ageMs) };
  }
  return { nextStage: null, remainingMs: 0 };
}

export function getTotalTeenBranchFeeds(pet) {
  const c = pet.branch?.counts || {};
  return BRANCH_IDS.reduce((sum, id) => sum + (c[id] || 0), 0);
}

// Lock branch only. Rainbow colour is NOT rolled here: teen stays the
// rainbow form and the colour is revealed when the pet becomes adult.
export function lockBranch(pet, chosen) {
  pet.branch.current = chosen;
  pet.branch.locked = true;
  if (chosen === 'rainbow' && pet.stage !== 'adult') {
    pet.branch.rainbowColor = null;
  }
  return null;
}

// Roll the rainbow adult colour ONCE, at adult stage, and store it.
export function ensureRainbowColor(pet, rng = Math.random) {
  if (pet.stage !== 'adult' || pet.branch?.current !== 'rainbow') return null;
  if (!RAINBOW_COLORS.includes(pet.branch.rainbowColor)) {
    pet.branch.rainbowColor = RAINBOW_COLORS[Math.floor(rng() * RAINBOW_COLORS.length) % RAINBOW_COLORS.length];
  }
  return pet.branch.rainbowColor;
}

/**
 * Resolves the leading or final evolution branch:
 * - Highest count among egg/tea/bread/macaroni wins
 * - Tie among top branches: most recently fed branch among the tied top leaders wins
 * - 0 feeds: random branch
 */
export function resolveBranchDecision(branchObj, rng = Math.random) {
  const counts = branchObj?.counts || {};
  const history = Array.isArray(branchObj?.history) ? branchObj.history : [];
  let maxCount = 0;
  for (const id of BRANCH_IDS) {
    const val = counts[id] || 0;
    if (val > maxCount) maxCount = val;
  }
  if (maxCount === 0) {
    const idx = Math.floor(rng() * BRANCH_IDS.length) % BRANCH_IDS.length;
    return BRANCH_IDS[idx];
  }
  const leaders = BRANCH_IDS.filter((id) => (counts[id] || 0) === maxCount);
  if (leaders.length === 1) return leaders[0];

  // Tie: follow the last fed among the tied leaders
  for (let i = history.length - 1; i >= 0; i--) {
    if (leaders.includes(history[i])) {
      return history[i];
    }
  }
  return leaders[0];
}

export function getDisplayedBranch(pet) {
  // Teen form follows the leading branch food: whichever branch is ahead
  // is the teen form shown (e.g. rainbow candy leading = rainbow teen).
  // 5 branch feeds lock the branch, after which the form no longer changes
  // with feeding; the rainbow colour is still only revealed as an adult.
  if (pet.branch?.locked && pet.branch.current) {
    return pet.branch.current;
  }
  if (pet.stage === 'teen' && getTotalTeenBranchFeeds(pet) > 0) {
    // Leading branch; ties follow the most recently fed tied branch.
    return resolveBranchDecision(pet.branch, () => 0);
  }
  if (pet.stage === 'adult' && pet.branch?.current) {
    return pet.branch.current;
  }
  return null;
}

export function getAvailableFoodsForPet(pet) {
  const ids = FOOD_ORDER_BY_STAGE[pet.stage] || [];
  return ids.map((id) => FOODS[id]).filter(Boolean);
}

export function isStageUnlockedForWorkAndShop(stage) {
  return stage === 'teen' || stage === 'adult';
}

export function isIqUnlocked(stage) {
  return IQ_CONFIG.unlockStages.includes(stage);
}

export function getActivityCooldownRemainingMs() { return 0; } // activities have no cooldown

export function doActivity(save, petId, activityId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  const cfg = ACTIVITY_CONFIG[activityId];
  if (!cfg) return { ok: false, error: '冇呢個活動' };
  if (!isIqUnlocked(pet.stage)) return { ok: false, error: '青年期解鎖：青年／成人先可以睇短劇同返學！' };
  if (pet.isSleeping) return { ok: false, error: `「${pet.name}」瞓緊覺` };
  if (pet.health.isSick) return { ok: false, error: `「${pet.name}」病緊，休息先啦` };
  if (cfg.energy < 0 && pet.stats.energy < -cfg.energy) {
    return { ok: false, error: `精力不足（需要 ${-cfg.energy} 精力，目前 ${pet.stats.energy}）` };
  }
  pet.stats.iq = clamp((pet.stats.iq ?? IQ_CONFIG.defaultValue) + cfg.iq, IQ_CONFIG.min, IQ_CONFIG.max);
  pet.stats.happy = clamp(pet.stats.happy + cfg.happy);
  pet.stats.energy = clamp(pet.stats.energy + cfg.energy);
  if (!pet.activities) pet.activities = { lastDramaAt: null, lastSchoolAt: null };
  if (activityId === 'drama') pet.activities.lastDramaAt = nowMs; else pet.activities.lastSchoolAt = nowMs;
  const note = activityId === 'drama' ? '心情 +15、智商 -5，睇到停唔到！' : '智商 +10、心情 -10、精力 -10，學到嘢但好攰！';
  appendLog(save, `「${pet.name}」去${cfg.name}：${note}（智商 ${pet.stats.iq}/100）`, nowMs);
  return { ok: true, activity: cfg, iq: pet.stats.iq };
}


// --- Forced sleep schedule (Asia/Hong_Kong 23:00-08:00) ---
const hkFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: SLEEP_SCHEDULE.timeZone,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
});

export function getHongKongParts(ms) {
  const parts = {};
  for (const part of hkFormatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  if (parts.hour === 24) parts.hour = 0;
  return parts;
}

export function isForcedSleepTime(ms = Date.now()) {
  const { hour } = getHongKongParts(ms);
  return hour >= SLEEP_SCHEDULE.forcedSleepHour || hour < SLEEP_SCHEDULE.forcedWakeHour;
}

// Next 08:00 HKT strictly after ms (08:00 HKT = 00:00 UTC, HKT is UTC+8 year-round).
export function getNextForcedWakeMs(ms = Date.now()) {
  const { year, month, day } = getHongKongParts(ms);
  let wakeMs = Date.UTC(year, month - 1, day, SLEEP_SCHEDULE.forcedWakeHour - 8, 0, 0);
  if (wakeMs <= ms) wakeMs += 24 * 3600 * 1000;
  return wakeMs;
}

// Next 23:00 or 08:00 HKT boundary strictly after ms.
export function getNextSleepBoundaryMs(ms = Date.now()) {
  const { year, month, day } = getHongKongParts(ms);
  const candidates = [];
  for (const addDays of [0, 1]) {
    candidates.push(Date.UTC(year, month - 1, day + addDays, SLEEP_SCHEDULE.forcedWakeHour - 8, 0, 0));
    candidates.push(Date.UTC(year, month - 1, day + addDays, SLEEP_SCHEDULE.forcedSleepHour - 8, 0, 0));
  }
  return Math.min(...candidates.filter((t) => t > ms));
}

export function getForcedSleepRemainingSeconds(ms = Date.now()) {
  if (!isForcedSleepTime(ms)) return 0;
  return Math.max(0, Math.ceil((getNextForcedWakeMs(ms) - ms) / 1000));
}

/**
 * Applies the forced schedule at instant ms:
 * 23:00-08:00 HKT every active pet sleeps in bed; at/after 08:00 a pet
 * still asleep from the forced period wakes. Manual daytime naps that
 * started before 23:00 and never filled energy also end at 08:00.
 * Returns true if any pet changed state.
 */
export function enforceForcedSleep(save, ms = Date.now(), { log = true } = {}) {
  if (!save || !Array.isArray(save.pets)) return false;
  const forced = isForcedSleepTime(ms);
  let changed = false;
  for (const pet of save.pets) {
    if (pet.health?.hasRunAway) continue;
    if (forced && !pet.isSleeping) {
      pet.isSleeping = true;
      pet.sleepStartedAt = ms;
      pet.decayTimers.energySec = 0;
      changed = true;
      if (log) appendLog(save, `夜晚 11 點喇，「${pet.name}」強制上床瞓覺，朝早 8 點先起身。`, ms);
    } else if (!forced && pet.isSleeping && pet.forcedSleep) {
      pet.isSleeping = false;
      pet.sleepStartedAt = null;
      pet.decayTimers.energySec = 0;
      changed = true;
      if (log) appendLog(save, `朝早 8 點喇，「${pet.name}」強制起身！`, ms);
    }
    pet.forcedSleep = forced && pet.isSleeping;
  }
  return changed;
}

export function getSleepRemainingSeconds(pet, nowMs = Date.now()) {
  if (!pet.isSleeping) return 0;
  const forcedRemaining = getForcedSleepRemainingSeconds(nowMs);
  if (forcedRemaining > 0) return forcedRemaining;
  if (pet.stats.energy >= 100) return 0;
  const missingPoints = 100 - pet.stats.energy;
  const elapsedInCurrentTick = pet.decayTimers?.energySec || 0;
  return Math.max(0, Math.ceil(missingPoints * DECAY_INTERVALS_SEC.sleepEnergyGain - elapsedInCurrentTick));
}

// --- Nursery （托兒所） ---
export function isInNursery(pet, nowMs = Date.now()) {
  return Boolean(pet?.nursery && Number.isFinite(pet.nursery.until) && nowMs < pet.nursery.until);
}
export function getNurseryRemainingMs(pet, nowMs = Date.now()) {
  return isInNursery(pet, nowMs) ? pet.nursery.until - nowMs : 0;
}
function nurseryBlock(pet, nowMs) {
  return isInNursery(pet, nowMs)
    ? { ok: false, error: `「${pet.name}」喺托兒所，提早接返先啦！` }
    : null;
}
export function sendToNursery(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  if (isInNursery(pet, nowMs)) return { ok: false, error: `「${pet.name}」已經喺托兒所喇` };
  pet.nursery = { startedAt: nowMs, until: nowMs + NURSERY_CONFIG.durationMs };
  pet.poop.count = 0;
  pet.decayTimers.poopSec = 0;
  pet.decayTimers.neglectSec = 0;
  appendLog(save, `送咗「${pet.name}」去托兒所（12 小時，免費），姑娘會照顧飽腹、心情同清潔，唔使擔心！`, nowMs);
  return { ok: true, until: pet.nursery.until };
}
export function pickUpFromNursery(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  if (!pet.nursery) return { ok: false, error: `「${pet.name}」唔喺托兒所` };
  const early = nowMs < pet.nursery.until;
  pet.nursery = null;
  appendLog(save, early ? `提早接咗「${pet.name}」返屋企！` : `「${pet.name}」托兒所時間到，接返屋企喇！`, nowMs);
  return { ok: true, early };
}
// Expire finished nursery stays (exact until time). Returns true if changed.
export function expireNursery(save, nowMs = Date.now()) {
  if (!save || !Array.isArray(save.pets)) return false;
  let changed = false;
  for (const pet of save.pets) {
    if (pet.nursery && nowMs >= pet.nursery.until) {
      const until = pet.nursery.until;
      pet.nursery = null;
      changed = true;
      if (!pet.health?.hasRunAway) {
        appendLog(save, `「${pet.name}」托兒所 12 小時夠鐘，返到屋企喇！`, until);
      }
    }
  }
  return changed;
}

// --- Simulation Tick (with exact offline catch-up) ---
function stepPetBySeconds(save, pet, deltaSec, currentTimeMs, rng) {
  if (deltaSec <= 0 || pet.health.hasRunAway) return;

  // 1. Evolution check
  const newStage = getStageForAgeMs(currentTimeMs - pet.bornAt);
  if (newStage !== pet.stage) {
    const prevStage = pet.stage;
    pet.stage = newStage;
    appendLog(save, `「${pet.name}」由${STAGE_LABELS[prevStage]}進化成${STAGE_LABELS[newStage]}！`, currentTimeMs);

    if (newStage === 'adult' && !pet.branch.locked) {
      const chosen = resolveBranchDecision(pet.branch, rng);
      lockBranch(pet, chosen);
      appendLog(save, `「${pet.name}」進化分支確定為【${BRANCH_META[chosen].name}】！`, currentTimeMs);
    }
    if (newStage === 'adult') {
      // Adult reveal: roll rainbow colour now (locked earlier or just now).
      ensureRainbowColor(pet, rng);
    }
  }

  // 1b. Nursery care: stats recover toward healthy level and never drop,
  // poop is cleared, no sickness, no runaway. Growth above still counts.
  if (pet.nursery && currentTimeMs <= pet.nursery.until) {
    pet.decayTimers.hungerSec += deltaSec;
    const gain = Math.floor(pet.decayTimers.hungerSec / 60) * NURSERY_CONFIG.recoverPerMinute;
    pet.decayTimers.hungerSec -= Math.floor(pet.decayTimers.hungerSec / 60) * 60;
    for (const key of ['hunger', 'happy', 'clean']) {
      if (pet.stats[key] < NURSERY_CONFIG.targetStat) {
        pet.stats[key] = Math.min(NURSERY_CONFIG.targetStat, pet.stats[key] + gain);
      }
    }
    pet.decayTimers.happySec = 0;
    pet.decayTimers.cleanSec = 0;
    pet.poop.count = 0;
    pet.poop.feedBoostSec = 0;
    pet.decayTimers.poopSec = 0;
    pet.decayTimers.neglectSec = 0;
    if (pet.health.isSick) {
      pet.decayTimers.sickSec += deltaSec;
      if (pet.decayTimers.sickSec >= NURSERY_CONFIG.cureAfterSec) {
        pet.health.isSick = false;
        pet.health.sickSince = null;
        pet.decayTimers.sickSec = 0;
        appendLog(save, `托兒所姑娘餵咗藥「${pet.name}」食，好返晒喇！`, currentTimeMs);
      }
    } else {
      pet.decayTimers.sickSec = 0;
    }
    // Energy: normal sleep recovery; awake energy never falls below floor.
    if (pet.isSleeping) {
      pet.decayTimers.energySec += deltaSec;
      if (pet.decayTimers.energySec >= DECAY_INTERVALS_SEC.sleepEnergyGain) {
        const egain = Math.floor(pet.decayTimers.energySec / DECAY_INTERVALS_SEC.sleepEnergyGain);
        pet.decayTimers.energySec -= egain * DECAY_INTERVALS_SEC.sleepEnergyGain;
        pet.stats.energy = clamp(pet.stats.energy + egain);
      }
      if (pet.stats.energy >= 100 && !isForcedSleepTime(currentTimeMs)) {
        pet.isSleeping = false;
        pet.forcedSleep = false;
        pet.sleepStartedAt = null;
        pet.decayTimers.energySec = 0;
      }
    } else {
      pet.stats.energy = Math.max(NURSERY_CONFIG.energyFloor, pet.stats.energy);
      pet.decayTimers.energySec = 0;
    }
    return;
  }

  // 2. Hunger decay (180s -1, awake & asleep)
  pet.decayTimers.hungerSec += deltaSec;
  if (pet.decayTimers.hungerSec >= DECAY_INTERVALS_SEC.hunger) {
    const loss = Math.floor(pet.decayTimers.hungerSec / DECAY_INTERVALS_SEC.hunger);
    pet.decayTimers.hungerSec -= loss * DECAY_INTERVALS_SEC.hunger;
    pet.stats.hunger = clamp(pet.stats.hunger - loss);
  }

  // 3. Happy decay (300s -1, awake & asleep; sick speeds slightly)
  const happyFactor = pet.health.isSick ? 1.25 : 1;
  pet.decayTimers.happySec += deltaSec * happyFactor;
  if (pet.decayTimers.happySec >= DECAY_INTERVALS_SEC.happy) {
    const loss = Math.floor(pet.decayTimers.happySec / DECAY_INTERVALS_SEC.happy);
    pet.decayTimers.happySec -= loss * DECAY_INTERVALS_SEC.happy;
    pet.stats.happy = clamp(pet.stats.happy - loss);
  }

  // 4. Clean decay (600s -1 base; uncleaned poops accelerate)
  const poopMultiplier = 1 + pet.poop.count * 0.5;
  pet.decayTimers.cleanSec += deltaSec * poopMultiplier;
  if (pet.decayTimers.cleanSec >= DECAY_INTERVALS_SEC.clean) {
    const loss = Math.floor(pet.decayTimers.cleanSec / DECAY_INTERVALS_SEC.clean);
    pet.decayTimers.cleanSec -= loss * DECAY_INTERVALS_SEC.clean;
    pet.stats.clean = clamp(pet.stats.clean - loss);
  }

  // 5. Energy (sleeping: 10s +1 and auto-wake at 100; awake: 480s -1)
  if (pet.isSleeping) {
    pet.decayTimers.energySec += deltaSec;
    if (pet.decayTimers.energySec >= DECAY_INTERVALS_SEC.sleepEnergyGain) {
      const gain = Math.floor(pet.decayTimers.energySec / DECAY_INTERVALS_SEC.sleepEnergyGain);
      pet.decayTimers.energySec -= gain * DECAY_INTERVALS_SEC.sleepEnergyGain;
      pet.stats.energy = clamp(pet.stats.energy + gain);
    }
    if (pet.stats.energy >= 100) {
      pet.stats.energy = 100;
      if (!isForcedSleepTime(currentTimeMs)) {
        pet.isSleeping = false;
        pet.forcedSleep = false;
        pet.sleepStartedAt = null;
        pet.decayTimers.energySec = 0;
        appendLog(save, `「${pet.name}」瞓飽覺自動醒咗（精力 100）！`, currentTimeMs);
      }
    }
  } else {
    pet.decayTimers.energySec += deltaSec;
    if (pet.decayTimers.energySec >= DECAY_INTERVALS_SEC.awakeEnergyLoss) {
      const loss = Math.floor(pet.decayTimers.energySec / DECAY_INTERVALS_SEC.awakeEnergyLoss);
      pet.decayTimers.energySec -= loss * DECAY_INTERVALS_SEC.awakeEnergyLoss;
      pet.stats.energy = clamp(pet.stats.energy - loss);
    }
  }

  // 6. Poop accumulation (periodic + eating makes it more frequent)
  if (pet.poop.count < MAX_POOP_COUNT) {
    const effectiveInterval = Math.max(
      DECAY_INTERVALS_SEC.poopMinInterval,
      DECAY_INTERVALS_SEC.poopBase - pet.poop.feedBoostSec
    );
    pet.decayTimers.poopSec += deltaSec;
    if (pet.decayTimers.poopSec >= effectiveInterval) {
      pet.decayTimers.poopSec -= effectiveInterval;
      pet.poop.count = Math.min(MAX_POOP_COUNT, pet.poop.count + 1);
      // Consume part of the feed boost after pooping
      pet.poop.feedBoostSec = Math.max(0, pet.poop.feedBoostSec - DECAY_INTERVALS_SEC.poopFeedBoost);
      appendLog(save, `「${pet.name}」屙咗嚿便便，記得執呀！`, currentTimeMs);
    }
  }

  // 7. Sickness from uncleaned poop / dirty state
  if (!pet.health.isSick) {
    const dirtyRisk = pet.poop.count >= 2 || pet.stats.clean <= 20;
    if (dirtyRisk) {
      const riskRate = pet.poop.count >= 3 ? 2 : 1;
      pet.decayTimers.sickSec += deltaSec * riskRate;
      if (pet.decayTimers.sickSec >= DECAY_INTERVALS_SEC.sickTriggerSec) {
        pet.health.isSick = true;
        pet.health.sickSince = currentTimeMs;
        pet.decayTimers.sickSec = 0;
        appendLog(save, `「${pet.name}」因為太污糟病咗，快啲俾藥佢食！`, currentTimeMs);
      }
    } else {
      pet.decayTimers.sickSec = Math.max(0, pet.decayTimers.sickSec - deltaSec * 0.5);
    }
  }

  // 8. Severe neglect -> runaway (save is NEVER auto-deleted)
  const severeNeglect =
    pet.stats.hunger === 0 && (pet.stats.happy === 0 || pet.stats.clean === 0 || pet.health.isSick);
  if (severeNeglect) {
    pet.decayTimers.neglectSec += deltaSec;
    if (pet.decayTimers.neglectSec >= DECAY_INTERVALS_SEC.runawaySec) {
      pet.health.hasRunAway = true;
      pet.health.runawayAt = currentTimeMs;
      pet.isSleeping = false;
      pet.forcedSleep = false;
      pet.sleepStartedAt = null;
      appendLog(save, `「${pet.name}」因為長時間無人照顧離家出走咗……你可以選擇重新開始。`, currentTimeMs);
    }
  } else {
    pet.decayTimers.neglectSec = Math.max(0, pet.decayTimers.neglectSec - deltaSec * 0.25);
  }
}

/**
 * Advances simulation from save.lastTickAt to nowMs in bounded steps
 * so offline evolution, sleep auto-wake, poop, sickness, and neglect
 * all resolve in chronological order with exact timer remainders.
 */
export function simulateTo(save, nowMs = Date.now(), rng = Math.random) {
  // Old adult rainbow saves without a colour: roll it once on load.
  if (save && Array.isArray(save.pets)) {
    for (const pet of save.pets) ensureRainbowColor(pet, rng);
  }
  if (!save || !Array.isArray(save.pets) || save.pets.length === 0) {
    if (save) save.lastTickAt = nowMs;
    return save;
  }
  const startMs = Number.isFinite(save.lastTickAt) ? save.lastTickAt : nowMs;
  const totalElapsedSec = Math.max(0, (nowMs - startMs) / 1000);
  if (totalElapsedSec <= 0) {
    // Still check immediate stage alignment if bornAt was edited
    expireNursery(save, nowMs);
    for (const pet of save.pets) {
      stepPetBySeconds(save, pet, 0, nowMs, rng);
    }
    enforceForcedSleep(save, nowMs);
    save.lastTickAt = nowMs;
    return save;
  }

  // Cap single catch-up span to 14 days to keep CPU bounded on huge clock jumps
  const cappedElapsedSec = Math.min(totalElapsedSec, 14 * 24 * 3600);
  let remaining = cappedElapsedSec;
  let cursorMs = nowMs - cappedElapsedSec * 1000;

  // Offline catch-up follows the clock: align state at the start instant,
  // then never step over a 23:00/08:00 boundary so forced sleep/wake
  // lands exactly on time even after days offline.
  enforceForcedSleep(save, cursorMs, { log: false });
  while (remaining > 0) {
    const anySleeping = save.pets.some((p) => p.isSleeping && !p.health.hasRunAway);
    const maxStep = anySleeping ? 10 : 60;
    const boundaryStep = Math.max(0.001, (getNextSleepBoundaryMs(cursorMs) - cursorMs) / 1000);
    // Never step over a nursery expiry: care applies up to `until`,
    // normal decay resumes only after it (offline catch-up included).
    let nurseryStep = Infinity;
    for (const p of save.pets) {
      if (p.nursery && p.nursery.until > cursorMs) {
        nurseryStep = Math.min(nurseryStep, (p.nursery.until - cursorMs) / 1000);
      }
    }
    const step = Math.min(remaining, maxStep, boundaryStep, nurseryStep);
    cursorMs += step * 1000;
    for (const pet of save.pets) {
      stepPetBySeconds(save, pet, step, cursorMs, rng);
    }
    expireNursery(save, cursorMs);
    enforceForcedSleep(save, cursorMs);
    remaining -= step;
  }

  expireNursery(save, nowMs);
  enforceForcedSleep(save, nowMs);
  save.lastTickAt = nowMs;
  return save;
}

// --- Care Actions ---
function getActivePet(save, petId) {
  const pet = save.pets.find((p) => p.id === (petId || save.selectedPetId));
  if (!pet) return { error: '搵唔到寵物' };
  if (pet.health.hasRunAway) return { error: `「${pet.name}」已經離家出走咗` };
  return { pet };
}

export function feedPet(save, petId, foodId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (pet.isSleeping) return { ok: false, error: isForcedSleepTime(nowMs) ? `「${pet.name}」強制瞓覺中，朝早 8 點起身先食嘢啦！` : `「${pet.name}」瞓緊覺，叫醒佢先食嘢啦！` };

  const food = FOODS[foodId];
  if (!food) return { ok: false, error: '冇呢款食物' };
  if (!food.stages.includes(pet.stage)) {
    return { ok: false, error: `${STAGE_LABELS[pet.stage]}階段未可以食${food.name}` };
  }

  pet.stats.hunger = clamp(pet.stats.hunger + (food.hunger || 0));
  pet.stats.happy = clamp(pet.stats.happy + (food.happy || 0));
  pet.stats.energy = clamp(pet.stats.energy + (food.energy || 0));

  // Eating increases poop frequency
  pet.poop.feedBoostSec = Math.min(
    DECAY_INTERVALS_SEC.poopBase - DECAY_INTERVALS_SEC.poopMinInterval,
    pet.poop.feedBoostSec + DECAY_INTERVALS_SEC.poopFeedBoost
  );

  let lockMessage = '';
  // ONLY teen stage counts toward evolution branch (child stage NEVER counts)
  if (pet.stage === 'teen' && food.branch && !pet.branch.locked) {
    pet.branch.counts[food.branch] = (pet.branch.counts[food.branch] || 0) + 1;
    pet.branch.history.push(food.branch);
    const total = getTotalTeenBranchFeeds(pet);
    if (total >= TEEN_LOCK_FEED_COUNT) {
      const decided = resolveBranchDecision(pet.branch, Math.random);
      lockBranch(pet, decided);
      lockMessage = `（青年分支已滿 ${TEEN_LOCK_FEED_COUNT} 次，鎖定為【${BRANCH_META[decided].name}】！）`;
    } else {
      pet.branch.current = resolveBranchDecision(pet.branch, () => 0);
    }
  }

  appendLog(save, `餵咗「${pet.name}」食${food.name}${lockMessage}`, nowMs);
  return { ok: true, food, lockedBranch: pet.branch.locked ? pet.branch.current : null };
}

export function playWithPet(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (pet.isSleeping) return { ok: false, error: `「${pet.name}」瞓緊覺` };
  if (pet.health.isSick) return { ok: false, error: `「${pet.name}」病緊，食藥先再玩啦` };
  if (pet.stats.energy < 10) return { ok: false, error: `「${pet.name}」太攰喇，去瞓覺先啦` };

  pet.stats.happy = clamp(pet.stats.happy + 20);
  pet.stats.energy = clamp(pet.stats.energy - 10);
  pet.stats.hunger = clamp(pet.stats.hunger - 4);
  appendLog(save, `同「${pet.name}」玩咗一陣，開心 +20！`, nowMs);
  return { ok: true };
}

export function toggleSleepAll(save, nowMs = Date.now()) {
  const activePets = save.pets.filter((p) => !p.health.hasRunAway && !isInNursery(p, nowMs));
  if (activePets.length === 0 && save.pets.some((p) => isInNursery(p, nowMs))) {
    return { ok: false, error: '喺托兒所姑娘會安排瞓覺，唔使操心！' };
  }
  if (activePets.length === 0) return { ok: false, error: '目前冇寵物喺房入面' };
  if (isForcedSleepTime(nowMs)) {
    enforceForcedSleep(save, nowMs);
    return { ok: false, error: '夜晚 11 點至朝早 8 點強制瞓覺，唔可以叫醒，8 點自動起身！' };
  }

  const anySleeping = activePets.some((p) => p.isSleeping);
  if (anySleeping) {
    for (const p of activePets) {
      if (p.isSleeping) {
        p.isSleeping = false;
        p.forcedSleep = false;
        p.sleepStartedAt = null;
        p.decayTimers.energySec = 0;
      }
    }
    const names = activePets.map((p) => `「${p.name}」`).join('、');
    appendLog(save, `叫醒咗${names}！`, nowMs);
    return { ok: true, sleeping: false };
  }

  const allFull = activePets.every((p) => p.stats.energy >= 100);
  if (allFull) {
    return { ok: false, error: '精力已經 100 滿晒，唔使瞓住呀！' };
  }

  for (const p of activePets) {
    if (p.stats.energy < 100) {
      p.isSleeping = true;
      p.forcedSleep = false;
      p.sleepStartedAt = nowMs;
      p.decayTimers.energySec = 0;
    }
  }
  const names = activePets.filter((p) => p.isSleeping).map((p) => `「${p.name}」`).join('、');
  appendLog(save, `${names}上咗 BB 床冚被瞓覺覺。`, nowMs);
  return { ok: true, sleeping: true };
}

export function bathPet(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (pet.isSleeping) return { ok: false, error: `「${pet.name}」瞓緊覺` };

  pet.stats.clean = clamp(pet.stats.clean + 45);
  pet.stats.happy = clamp(pet.stats.happy + 6);
  pet.decayTimers.sickSec = 0;
  appendLog(save, `幫「${pet.name}」沖咗個香噴噴涼！`, nowMs);
  return { ok: true };
}

export function patPet(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (pet.isSleeping) return { ok: false, error: `「${pet.name}」瞓緊覺，唔好整醒佢` };

  pet.stats.happy = clamp(pet.stats.happy + 12);
  appendLog(save, `摸咗「${pet.name}」個頭，佢好冧！`, nowMs);
  return { ok: true };
}

export function cleanPoop(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;

  const totalPoops = save.pets.reduce((sum, p) => sum + (p.poop?.count || 0), 0);
  if (pet.poop.count === 0 && totalPoops === 0) {
    return { ok: false, error: '房間乾乾淨淨，冇便便要執！' };
  }
  const target = pet.poop.count > 0 ? pet : save.pets.find((p) => p.poop.count > 0);
  const removed = target.poop.count;
  target.poop.count = 0;
  target.stats.clean = clamp(target.stats.clean + 12);
  target.stats.happy = clamp(target.stats.happy + 5);
  appendLog(save, `幫「${target.name}」執走咗 ${removed} 嚿便便！`, nowMs);
  return { ok: true, removed };
}

export function giveMedicine(save, petId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (!pet.health.isSick) return { ok: false, error: `「${pet.name}」好健康，唔使食藥` };

  pet.health.isSick = false;
  pet.health.sickSince = null;
  pet.decayTimers.sickSec = 0;
  pet.stats.energy = clamp(pet.stats.energy + 10);
  appendLog(save, `俾咗藥「${pet.name}」食，好返晒喇！`, nowMs);
  return { ok: true };
}

// --- Work (執紙皮) ---
export function rollCardboardReward(rng = Math.random) {
  const r = rng();
  for (const tier of WORK_CONFIG.tiers) {
    if (r < tier.maxProb) {
      const span = tier.max - tier.min + 1;
      return tier.min + Math.floor(rng() * span);
    }
  }
  return WORK_CONFIG.maxReward;
}

export function getWorkCooldownRemainingMs(save, nowMs = Date.now()) {
  if (!save.work?.lastCardboardAt) return 0;
  return Math.max(0, save.work.lastCardboardAt + WORK_CONFIG.cooldownMs - nowMs);
}

export function doCardboardWork(save, petId, nowMs = Date.now(), rng = Math.random) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (!isStageUnlockedForWorkAndShop(pet.stage)) {
    return { ok: false, error: '青年期解鎖：嬰兒同小朋友唔可以去執紙皮！' };
  }
  if (pet.isSleeping) return { ok: false, error: `「${pet.name}」瞓緊覺，唔可以打工` };
  if (pet.health.isSick) return { ok: false, error: `「${pet.name}」病緊，食藥休息先啦` };

  const cdMs = getWorkCooldownRemainingMs(save, nowMs);
  if (cdMs > 0) {
    const mins = Math.ceil(cdMs / 60000);
    return { ok: false, error: `執紙皮冷卻中，仲要等約 ${mins} 分鐘`, cooldownMs: cdMs };
  }
  if (pet.stats.energy < WORK_CONFIG.energyCost) {
    return { ok: false, error: `精力不足（需要 ${WORK_CONFIG.energyCost} 精力，目前 ${pet.stats.energy}）` };
  }

  const earned = rollCardboardReward(rng);
  pet.stats.energy = clamp(pet.stats.energy - WORK_CONFIG.energyCost);
  save.wallet += earned;
  save.work.lastCardboardAt = nowMs;
  save.work.totalWorks += 1;
  save.work.totalEarned += earned;

  const bonusNote = earned >= 801 ? ' 執到罕見靚紙皮大賺一筆！' : earned <= 50 ? ' 辛苦錢慢慢儲！' : '';
  appendLog(save, `「${pet.name}」去執紙皮賺咗 $${earned}（-${WORK_CONFIG.energyCost} 精力）！${bonusNote}`, nowMs);
  return { ok: true, earned };
}

// --- Shop (共用庫存、各自戴除、買完即戴) ---
export function buyShopItem(save, petId, itemId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (!isStageUnlockedForWorkAndShop(pet.stage)) {
    return { ok: false, error: '青年期解鎖：青年／成人先可以用商店！' };
  }
  const item = SHOP_ITEM_MAP[itemId];
  if (!item) return { ok: false, error: '搵唔到呢件商品' };
  if (save.shop.ownedItems.includes(itemId)) {
    return { ok: false, error: `已經買咗「${item.name}」（共用庫存）` };
  }
  if (save.wallet < item.price) {
    return { ok: false, error: `銀包唔夠錢（需要 $${item.price}，目前 $${save.wallet}）` };
  }

  save.wallet -= item.price;
  save.shop.ownedItems.push(itemId);

  // 買完即戴 (equip immediately on selected pet, replacing same slot if any)
  equipItemOnPet(pet, itemId);
  appendLog(save, `花咗 $${item.price} 買咗「${item.name}」，「${pet.name}」即刻戴上！`, nowMs);
  return { ok: true, item };
}

export function equipItemOnPet(pet, itemId) {
  const item = SHOP_ITEM_MAP[itemId];
  if (!item) return false;
  // Remove conflicting item in same slot
  pet.equippedItems = pet.equippedItems.filter((id) => {
    const existing = SHOP_ITEM_MAP[id];
    return !existing || existing.slot !== item.slot;
  });
  pet.equippedItems.push(itemId);
  return true;
}

export function toggleEquipShopItem(save, petId, itemId, nowMs = Date.now()) {
  const { pet, error } = getActivePet(save, petId);
  if (error) return { ok: false, error };
  const nb = nurseryBlock(pet, nowMs); if (nb) return nb;
  if (!isStageUnlockedForWorkAndShop(pet.stage)) {
    return { ok: false, error: '青年期解鎖：青年／成人先可以戴飾物！' };
  }
  const item = SHOP_ITEM_MAP[itemId];
  if (!item) return { ok: false, error: '搵唔到呢件飾物' };
  if (!save.shop.ownedItems.includes(itemId)) {
    return { ok: false, error: '未擁有呢件飾物' };
  }

  const currentlyEquipped = pet.equippedItems.includes(itemId);
  if (currentlyEquipped) {
    pet.equippedItems = pet.equippedItems.filter((id) => id !== itemId);
    appendLog(save, `「${pet.name}」除低咗「${item.name}」。`, nowMs);
    return { ok: true, equipped: false };
  }
  equipItemOnPet(pet, itemId);
  appendLog(save, `「${pet.name}」戴上咗「${item.name}」！`, nowMs);
  return { ok: true, equipped: true };
}
