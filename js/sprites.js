import { BRANCH_META, GENDER_LABELS, RAINBOW_COLORS, RAINBOW_COLOR_LABELS, SHOP_ITEM_MAP, STAGE_LABELS } from './config.js';
import { getDisplayedBranch } from './simulation.js';

let manifestCache = { ready: [] };

export async function loadSpriteManifest(fetchFn = globalThis.fetch) {
  try {
    const res = await fetchFn('./assets/sprites/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && Array.isArray(data.ready)) {
      manifestCache = {
        ready: data.ready.filter((name) => typeof name === 'string'),
      };
    }
  } catch {
    manifestCache = { ready: [] };
  }
  return manifestCache;
}

export function getSpriteManifest() {
  return manifestCache;
}

export function setSpriteManifestForTest(manifest) {
  manifestCache = manifest && Array.isArray(manifest.ready)
    ? { ready: [...manifest.ready] }
    : { ready: [] };
}

export function getEggSpriteInfo(gender) {
  const g = gender === 'boy' ? 'boy' : 'girl';
  const filename = `egg_${g}.png`;
  return {
    filename,
    path: `./assets/sprites/${filename}`,
    ready: manifestCache.ready.includes(filename),
    label: `蛋・${GENDER_LABELS[g]}`,
    desc: g === 'girl' ? '淺粉紅圓蛋' : '淺藍圓蛋',
    shape: 'egg',
    bg: g === 'girl' ? '#ffdbe7' : '#d6ecff',
    border: g === 'girl' ? '#e79ab6' : '#8cbce8',
  };
}

export function getPetSpriteInfo(pet) {
  const branch = getDisplayedBranch(pet);
  const g = pet.gender === 'boy' ? 'boy' : 'girl';
  let filename = '';
  let label = '';
  let desc = '';
  let shape = 'round';
  let bg = g === 'girl' ? '#ffdce6' : '#d8eeff';
  let border = g === 'girl' ? '#e49bb4' : '#8ebde8';

  if (pet.stage === 'baby') {
    filename = `baby_${g}.png`;
    label = `嬰兒・${GENDER_LABELS[g]}`;
    desc = g === 'girl' ? '淺粉紅圓 BB' : '淺藍圓 BB';
    shape = 'baby';
  } else if (pet.stage === 'child') {
    if (branch && BRANCH_META[branch]) {
      filename = `child_${branch}.png`;
      label = `小朋友・${BRANCH_META[branch].shortName}`;
      desc = BRANCH_META[branch].childDesc;
      bg = BRANCH_META[branch].tint;
      border = BRANCH_META[branch].accent;
      shape = branch === 'bread' ? 'squircle' : 'round';
    } else {
      filename = `child_${g}.png`;
      label = `小朋友・${GENDER_LABELS[g]}`;
      desc = g === 'girl' ? '淺粉紅小朋友' : '淺藍小朋友';
      shape = 'round';
    }
  } else if (pet.stage === 'teen') {
    if (branch === 'rainbow') {
      // Rainbow teen is always the rainbow form; the antenna-baby colour
      // is only revealed (and rolled) at adult stage.
      filename = 'teen_rainbow.png';
      label = '青年・彩虹';
      desc = '彩虹青年（成人先開估顏色）';
      bg = BRANCH_META.rainbow.tint;
      border = BRANCH_META.rainbow.accent;
      shape = 'round';
    } else if (branch && BRANCH_META[branch]) {
      filename = `teen_${branch}.png`;
      label = `青年・${BRANCH_META[branch].shortName}`;
      desc = BRANCH_META[branch].teenDesc;
      bg = BRANCH_META[branch].tint;
      border = BRANCH_META[branch].accent;
      if (branch === 'egg') shape = 'oval';
      else if (branch === 'tea') shape = 'drop';
      else if (branch === 'bread' || branch === 'macaroni') shape = 'square';
    } else {
      filename = `teen_${g}.png`;
      label = `青年・${GENDER_LABELS[g]}`;
      desc = '青年期（餵分支食物決定形態）';
      shape = 'oval';
    }
  } else {
    const finalBranch = branch && BRANCH_META[branch] ? branch : 'egg';
    const meta = BRANCH_META[finalBranch];
    if (finalBranch === 'rainbow') {
      const color = RAINBOW_COLORS.includes(pet.branch?.rainbowColor) ? pet.branch.rainbowColor : 'purple';
      filename = `adult_rainbow_${color}.png`;
      label = `成人・${RAINBOW_COLOR_LABELS[color]}天線寶寶`;
    } else {
      filename = `adult_${finalBranch}.png`;
      label = `成人・${meta.name}`;
    }
    desc = meta.adultDesc;
    bg = meta.tint;
    border = meta.accent;
    if (finalBranch === 'bread') shape = 'square';
    else if (finalBranch === 'tea') shape = 'cup';
    else if (finalBranch === 'macaroni') shape = 'bowl';
    else shape = 'tart';
  }

  return {
    filename,
    path: `./assets/sprites/${filename}`,
    ready: manifestCache.ready.includes(filename),
    label,
    desc,
    shape,
    bg,
    border,
    stageLabel: STAGE_LABELS[pet.stage] || pet.stage,
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getEffectiveEquippedItems(pet, previewItemId = null) {
  const list = Array.isArray(pet.equippedItems) ? [...pet.equippedItems] : [];
  if (previewItemId && SHOP_ITEM_MAP[previewItemId]) {
    const previewSlot = SHOP_ITEM_MAP[previewItemId].slot;
    const filtered = list.filter((id) => {
      const it = SHOP_ITEM_MAP[id];
      return !it || it.slot !== previewSlot;
    });
    filtered.push(previewItemId);
    return filtered;
  }
  return list;
}

export function renderAccessoriesMarkup(equippedIds, previewItemId = null) {
  if (!equippedIds || equippedIds.length === 0) return '';
  return equippedIds
    .map((id) => {
      const item = SHOP_ITEM_MAP[id];
      if (!item) return '';
      const isPreview = id === previewItemId;
      return `<span class="acc-layer acc-layer--${id}${isPreview ? ' acc-layer--preview' : ''}" title="${escapeHtml(item.name)}" aria-label="${escapeHtml(item.name)}">${item.icon}</span>`;
    })
    .join('');
}

/**
 * Renders either the approved PNG sprite (when listed in manifest.ready)
 * or an annotated pastel placeholder frame (NO crude SVG, NO white eye dots,
 * NO animal ears/plants/headwear outside shop accessories, no horizontal mirror flip).
 */
export function renderPetSpriteHtml(pet, { previewItemId = null, compact = false } = {}) {
  const info = getPetSpriteInfo(pet);
  const items = getEffectiveEquippedItems(pet, previewItemId);
  const hasSparkle = items.includes('sparkle_eyes');
  const accHtml = renderAccessoriesMarkup(items, previewItemId);
  const sleepingClass = pet.isSleeping ? ' sprite-frame--sleeping' : '';
  const sickClass = pet.health?.isSick ? ' sprite-frame--sick' : '';
  const compactClass = compact ? ' sprite-frame--compact' : '';

  if (info.ready) {
    return `
      <div class="sprite-frame sprite-frame--png${sleepingClass}${sickClass}${compactClass}" data-sprite="${escapeHtml(info.filename)}">
        <img class="sprite-img" src="${escapeHtml(info.path)}" alt="${escapeHtml(pet.name)}（${escapeHtml(info.label)}）" draggable="false" />
        ${accHtml}
      </div>
    `;
  }

  // Annotated pastel placeholder frame (strictly solid black dot eyes without white specular dot, simple mouth)
  return `
    <div
      class="sprite-frame sprite-frame--placeholder sprite-shape--${info.shape}${sleepingClass}${sickClass}${compactClass}"
      style="--ph-bg:${info.bg};--ph-border:${info.border};"
      data-sprite="${escapeHtml(info.filename)}"
      title="${escapeHtml(info.filename)}：${escapeHtml(info.desc)}"
    >
      <div class="ph-body">
        <div class="ph-face${hasSparkle ? ' ph-face--sparkle' : ''}">
          <span class="ph-eye ph-eye--left"></span>
          <span class="ph-eye ph-eye--right"></span>
          <span class="ph-mouth"></span>
        </div>
        <div class="ph-tag">${escapeHtml(info.label)}</div>
        <div class="ph-file">${escapeHtml(info.filename)}</div>
      </div>
      ${accHtml}
    </div>
  `;
}

export function renderEggPlaceholderHtml(gender) {
  const info = getEggSpriteInfo(gender);
  if (info.ready) {
    return `
      <div class="egg-visual egg-visual--png">
        <img src="${escapeHtml(info.path)}" alt="${escapeHtml(info.label)}" draggable="false" />
      </div>
    `;
  }
  return `
    <div class="egg-visual egg-visual--placeholder" style="--ph-bg:${info.bg};--ph-border:${info.border};">
      <div class="egg-shell">
        <span class="egg-tag">${escapeHtml(info.label)}</span>
        <span class="egg-file">${escapeHtml(info.filename)}</span>
      </div>
    </div>
  `;
}
