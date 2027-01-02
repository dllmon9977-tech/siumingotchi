import { GENDER_LABELS } from './config.js?v=20270102n1';
import { getSleepRemainingSeconds, isForcedSleepTime, isInNursery, getNurseryRemainingMs } from './simulation.js?v=20270102n1';
import { renderPetSpriteHtml } from './sprites.js?v=20270102n1';
import { SKY_LABELS } from './weather.js?v=20270102n1';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMmSs(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hours > 0) return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function sleepLineText(pet) {
  const sec = getSleepRemainingSeconds(pet);
  return isForcedSleepTime(Date.now())
    ? `${pet.name}：強制瞓覺中，距離朝早 8 點起身 ${formatMmSs(sec)}（精力 ${pet.stats.energy}/100）`
    : `${pet.name}：距離滿精力 ${formatMmSs(sec)}（${pet.stats.energy}/100）`;
}

export class RoomController {
  constructor(rootEl, { onSelectPet, onCleanPoop, onRestartClick } = {}) {
    this.rootEl = rootEl;
    this.onSelectPet = onSelectPet;
    this.onCleanPoop = onCleanPoop;
    this.onRestartClick = onRestartClick;

    // Smooth horizontal roam positions (percentage 16..84), no horizontal mirror flip
    this.positions = new Map();
    this.directions = new Map();
    this.lastRenderSignature = '';

    this.rootEl.addEventListener('click', (e) => {
      const petBtn = e.target.closest('[data-pet-select]');
      if (petBtn && this.onSelectPet) {
        this.onSelectPet(petBtn.getAttribute('data-pet-select'));
        return;
      }
      const poopBtn = e.target.closest('[data-poop-pet]');
      if (poopBtn && this.onCleanPoop) {
        this.onCleanPoop(poopBtn.getAttribute('data-poop-pet'));
        return;
      }
      const restartBtn = e.target.closest('[data-runaway-restart]');
      if (restartBtn && this.onRestartClick) {
        this.onRestartClick();
      }
    });
  }

  ensurePetMotionState(pets) {
    const isTwins = pets.length > 1;
    pets.forEach((pet, idx) => {
      if (!this.positions.has(pet.id)) {
        const startX = isTwins ? (idx === 0 ? 30 : 70) : 50;
        this.positions.set(pet.id, startX);
        this.directions.set(pet.id, idx === 0 ? 1 : -1);
      }
    });
  }

  /**
   * Advances gentle horizontal roaming for awake, healthy pets only.
   * Sleeping or sick pets stay completely stationary (瞓病停低).
   * Strictly no horizontal mirror flip.
   */
  stepMovement(save, deltaSec = 0.05) {
    if (!save || !Array.isArray(save.pets) || save.pets.length === 0) return;
    this.ensurePetMotionState(save.pets);
    const isTwins = save.pets.length > 1;

    save.pets.forEach((pet, idx) => {
      if (pet.isSleeping || pet.health?.isSick || pet.health?.hasRunAway) return;
      const minX = isTwins ? (idx === 0 ? 18 : 66) : 20;
      const maxX = isTwins ? (idx === 0 ? 34 : 82) : 80;
      const speed = 5.5; // % per second
      let x = this.positions.get(pet.id) ?? (minX + maxX) / 2;
      let dir = this.directions.get(pet.id) ?? 1;
      x += dir * speed * deltaSec;
      if (x >= maxX) {
        x = maxX;
        dir = -1;
      } else if (x <= minX) {
        x = minX;
        dir = 1;
      }
      this.positions.set(pet.id, x);
      this.directions.set(pet.id, dir);

      const el = this.rootEl.querySelector(`[data-pet-actor="${pet.id}"]`);
      if (el) {
        el.style.left = `${x.toFixed(2)}%`;
      }
    });
  }

  render(save, weather, { previewItemId = null } = {}) {
    const pets = save?.pets || [];
    this.ensurePetMotionState(pets);
    const isTwins = pets.length > 1;
    const activePets = pets.filter((p) => !p.health?.hasRunAway);
    const anySleeping = activePets.some((p) => p.isSleeping);
    const allRunaway = pets.length > 0 && activePets.length === 0;

    const sky = weather?.sky || 'cloudy';
    const tempText = weather && weather.temp !== null ? `${weather.temp}°C` : '--°C';
    const weatherBadge = weather
      ? `${weather.station || '黃大仙'} ${tempText} · ${SKY_LABELS[sky] || '多雲'} · ${weather.updateLabel || '--:--'}`
      : '黃大仙 天氣載入中…';

    const sleepingPets = activePets.filter((p) => p.isSleeping);
    const sleepCountdownHtml = sleepingPets.length > 0
      ? `
        <div class="sleep-plaque" role="status" aria-live="polite">
          <div class="sleep-plaque__title">${isForcedSleepTime(Date.now()) ? '🌙 強制瞓覺中（夜晚 11 點瞓、朝早 8 點起身）' : '🌙 瞓覺回復中（每 10 秒 +1 精力）'}</div>
          ${sleepingPets
            .map((p) => {
              return `<div class="sleep-plaque__line" data-sleep-line="${escapeHtml(p.id)}">${escapeHtml(sleepLineText(p))}</div>`;
            })
            .join('')}
        </div>
      `
      : '';

    // Cribs (1 for single, 2 side-by-side for twins). Sleeping pets tuck INSIDE their crib under pink/blue blanket!
    const cribsHtml = (pets.length > 0 ? pets : [{ id: 'empty', gender: 'girl', isSleeping: false }]).map((pet) => {
      const isSleepingHere = Boolean(pet.isSleeping && !pet.health?.hasRunAway);
      const isSelected = save?.selectedPetId === pet.id;
      const blanketClass = pet.gender === 'boy' ? 'crib-blanket--boy' : 'crib-blanket--girl';
      const spriteInCrib = isSleepingHere
        ? `
          <button
            type="button"
            class="crib-sleeper${isSelected ? ' crib-sleeper--selected' : ''}"
            data-pet-select="${escapeHtml(pet.id)}"
            aria-label="選擇瞓緊覺嘅${escapeHtml(pet.name)}"
          >
            ${renderPetSpriteHtml(pet, { previewItemId: isSelected ? previewItemId : null, compact: true })}
            <span class="crib-zzz">Zzz</span>
          </button>
          <div class="crib-blanket ${blanketClass}">
            <span class="crib-name">${escapeHtml(pet.name)}</span>
          </div>
        `
        : `<div class="crib-pillow"></div>`;

      return `
        <div class="bb-crib${isTwins ? ' bb-crib--twin' : ''}${isSleepingHere ? ' bb-crib--occupied' : ''}">
          <div class="crib-headboard"></div>
          <div class="crib-mattress">
            ${spriteInCrib}
          </div>
          <div class="crib-rails">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
        </div>
      `;
    }).join('');

    // Awake pets roam on the floor (never sleeping on floor!)
    const awakePetsHtml = activePets
      .filter((p) => !p.isSleeping)
      .map((pet) => {
        const isSelected = save?.selectedPetId === pet.id;
        const posX = this.positions.get(pet.id) ?? 50;
        const inNursery = isInNursery(pet, Date.now());
        const sickBadge = inNursery
          ? `<span class="actor-badge actor-badge--nursery" data-nursery-badge="${escapeHtml(pet.id)}">🏫 托兒所 ${formatMmSs(getNurseryRemainingMs(pet, Date.now()) / 1000)}</span>`
          : pet.health?.isSick ? '<span class="actor-badge actor-badge--sick">🤒 病緊</span>' : '';
        const genderDot = pet.gender === 'boy' ? 'name-plaque--boy' : 'name-plaque--girl';
        return `
          <button
            type="button"
            class="pet-actor${isTwins ? ' pet-actor--twin' : ''}${isSelected ? ' pet-actor--selected' : ''}${pet.health?.isSick ? ' pet-actor--still' : ''}"
            data-pet-actor="${escapeHtml(pet.id)}"
            data-pet-select="${escapeHtml(pet.id)}"
            style="left: ${posX.toFixed(2)}%;"
            aria-pressed="${isSelected ? 'true' : 'false'}"
            aria-label="選擇${escapeHtml(pet.name)}（${GENDER_LABELS[pet.gender]}）"
          >
            ${sickBadge}
            ${renderPetSpriteHtml(pet, { previewItemId: isSelected ? previewItemId : null, compact: isTwins })}
            <span class="name-plaque ${genderDot}">${escapeHtml(pet.name)}</span>
          </button>
        `;
      })
      .join('');

    // Poops on the floor
    const poopItems = [];
    activePets.forEach((pet, petIdx) => {
      const count = pet.poop?.count || 0;
      for (let i = 0; i < count; i++) {
        const leftPct = Math.min(88, 14 + ((petIdx * 37 + i * 15) % 72));
        poopItems.push(`
          <button
            type="button"
            class="floor-poop"
            style="left: ${leftPct}%;"
            data-poop-pet="${escapeHtml(pet.id)}"
            title="執便便"
            aria-label="執走${escapeHtml(pet.name)}嘅便便"
          >💩</button>
        `);
      }
    });

    const runawayBanner = allRunaway
      ? `
        <div class="runaway-overlay" role="alert">
          <div class="runaway-card">
            <div class="runaway-card__title">📮 房間空蕩蕩……</div>
            <p class="runaway-card__text">BB 因為長時間無人照顧已經離家出走咗。存檔依然完整保留，你可以隨時重新開始。</p>
            <button type="button" class="btn btn--primary" data-runaway-restart="1">重新開始新蛋</button>
          </div>
        </div>
      `
      : '';

    this.rootEl.innerHTML = `
      <div class="baby-room${anySleeping ? ' baby-room--dark' : ''}${isTwins ? ' baby-room--twins' : ''}">
        <div class="room-wall">
          <div class="room-bunting" aria-hidden="true">
            <span class="flag flag--1"></span>
            <span class="flag flag--2"></span>
            <span class="flag flag--3"></span>
            <span class="flag flag--4"></span>
            <span class="flag flag--5"></span>
            <span class="flag flag--6"></span>
            <span class="flag flag--7"></span>
          </div>

          <div class="arch-window arch-window--${escapeHtml(sky)}" aria-label="窗外天氣：${escapeHtml(weatherBadge)}">
            <div class="window-sky">
              ${sky === 'sunny' ? '<div class="sky-sun"></div><div class="sky-cloud sky-cloud--1"></div>' : ''}
              ${sky === 'cloudy' ? '<div class="sky-cloud sky-cloud--1"></div><div class="sky-cloud sky-cloud--2"></div>' : ''}
              ${sky === 'rainy' ? '<div class="sky-cloud sky-cloud--dark"></div><div class="sky-rain"><span></span><span></span><span></span><span></span></div>' : ''}
              ${sky === 'night' ? '<div class="sky-moon"></div><div class="sky-stars"><span></span><span></span><span></span></div>' : ''}
            </div>
            <div class="window-mullion-v"></div>
            <div class="window-mullion-h"></div>
            <div class="window-sill"></div>
          </div>

          <div class="weather-pill" data-weather-pill>
            ${escapeHtml(weatherBadge)}
          </div>

          ${sleepCountdownHtml}
        </div>

        <div class="room-floor">
          <div class="cribs-row${isTwins ? ' cribs-row--twins' : ''}">
            ${cribsHtml}
          </div>

          <img class="furn furn-tv" src="assets/room/tv.png" alt="" aria-hidden="true" />
          <img class="furn furn-sofa" src="assets/room/sofa.png" alt="" aria-hidden="true" />
          <img class="furn furn-fridge" src="assets/room/fridge.png" alt="" aria-hidden="true" />
          <img class="furn furn-rug" src="assets/room/rug.png" alt="" aria-hidden="true" />
          <img class="furn furn-dumbbells" src="assets/room/dumbbells.png" alt="" aria-hidden="true" />

          <div class="pet-stage">
            ${awakePetsHtml}
            ${poopItems.join('')}
          </div>
        </div>

        ${runawayBanner}
      </div>
    `;
  }

  /**
   * Lightweight 1-second update of sleep countdown lines without rebuilding the full room DOM.
   */
  updateSleepCountdowns(save) {
    if (!save || !Array.isArray(save.pets)) return;
    for (const pet of save.pets) {
      const badge = this.rootEl.querySelector(`[data-nursery-badge="${pet.id}"]`);
      if (badge && isInNursery(pet, Date.now())) {
        badge.textContent = `🏫 托兒所 ${formatMmSs(getNurseryRemainingMs(pet, Date.now()) / 1000)}`;
      }
      if (!pet.isSleeping) continue;
      const line = this.rootEl.querySelector(`[data-sleep-line="${pet.id}"]`);
      if (line) {
        line.textContent = sleepLineText(pet);
      }
    }
  }
}
