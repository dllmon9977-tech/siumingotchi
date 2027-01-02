import {
  APP_TITLE,
  BRANCH_IDS,
  BRANCH_META,
  GENDER_LABELS,
  MAX_NAME_LENGTH,
  SHOP_ITEMS,
  STAGE_LABELS,
  STORAGE_KEYS,
  TEEN_LOCK_FEED_COUNT,
  WORK_CONFIG,
  ACTIVITY_CONFIG,
  WEATHER_CONFIG,
} from './config.js?v=20270102n1';
import {
  decodeSaveCode,
  encodeSaveCode,
  loadSaveFromStorage,
  migrateSave,
  writeSaveToStorage,
} from './save.js?v=20270102n1';
import {
  bathPet,
  buyShopItem,
  cleanPoop,
  doActivity,
  getActivityCooldownRemainingMs,
  isIqUnlocked,
  createNewPendingSave,
  doCardboardWork,
  feedPet,
  getAvailableFoodsForPet,
  getNextEvolutionInfo,
  getTotalTeenBranchFeeds,
  getWorkCooldownRemainingMs,
  isForcedSleepTime,
  giveMedicine,
  hatchPendingEggs,
  isStageUnlockedForWorkAndShop,
  patPet,
  playWithPet,
  renamePet,
  simulateTo,
  toggleEquipShopItem,
  toggleSleepAll,
  sendToNursery,
  pickUpFromNursery,
  isInNursery,
  getNurseryRemainingMs,
} from './simulation.js?v=20270102n1';
import { loadSpriteManifest, renderEggPlaceholderHtml } from './sprites.js?v=20270102n1';
import { RoomController } from './room.js?v=20270102n1';
import {
  fetchHongKongWeather,
  isWeatherRecordStale,
  msUntilNextHourlyWeatherRefresh,
  shouldForceWeatherRefresh,
} from './weather.js?v=20270102n1';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDurationHms(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatLogTime(ms) {
  try {
    return new Intl.DateTimeFormat('zh-HK', {
      timeZone: 'Asia/Hong_Kong',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

class SiumingotchiApp {
  constructor() {
    this.save = null;
    this.weather = null;
    this.weatherRefreshPromise = null;
    this.weatherHourlyTimer = null;
    this.lastWeatherFetchAt = 0;
    this.lastWeatherCheckAt = 0;
    this.rawCorrupt = null;
    this.previewItemId = null;
    this.toastTimer = null;
    this.lastFrameAt = performance.now();

    this.el = {
      headerWallet: document.getElementById('header-wallet'),
      roomRoot: document.getElementById('room-root'),
      toastBar: document.getElementById('toast-bar'),
      hatchPanel: document.getElementById('hatch-panel'),
      hatchTitle: document.getElementById('hatch-title'),
      hatchSubtitle: document.getElementById('hatch-subtitle'),
      hatchEggs: document.getElementById('hatch-eggs'),
      hatchForm: document.getElementById('hatch-form'),
      hatchInputs: document.getElementById('hatch-inputs'),
      hatchError: document.getElementById('hatch-error'),
      gamePanels: document.getElementById('game-panels'),
      twinSwitcher: document.getElementById('twin-switcher'),
      petSummary: document.getElementById('pet-summary'),
      evoCountdown: document.getElementById('evolution-countdown'),
      statsGrid: document.getElementById('stats-grid'),
      btnSleep: document.getElementById('btn-sleep'),
      btnPoop: document.getElementById('btn-poop'),
      btnMedicine: document.getElementById('btn-medicine'),
      btnNursery: document.getElementById('btn-nursery'),
      nurseryBox: document.getElementById('nursery-box'),
      foodSection: document.getElementById('food-section'),
      foodStageBadge: document.getElementById('food-stage-badge'),
      foodList: document.getElementById('food-list'),
      branchBox: document.getElementById('branch-box'),
      panelWallet: document.getElementById('panel-wallet'),
      workShopLocked: document.getElementById('work-shop-locked'),
      workBox: document.getElementById('work-box'),
      activityBox: document.getElementById('activity-box'),
      shopBox: document.getElementById('shop-box'),
      renameForm: document.getElementById('rename-form'),
      renameInput: document.getElementById('rename-input'),
      renameError: document.getElementById('rename-error'),
      growthTimeline: document.getElementById('growth-timeline'),
      logsCount: document.getElementById('logs-count'),
      logsList: document.getElementById('logs-list'),
      saveCodeOutput: document.getElementById('save-code-output'),
      btnCopyCode: document.getElementById('btn-copy-code'),
      saveCodeInput: document.getElementById('save-code-input'),
      btnRestoreCode: document.getElementById('btn-restore-code'),
      restoreError: document.getElementById('restore-error'),
      btnDownloadJson: document.getElementById('btn-download-json'),
      inputImportJson: document.getElementById('input-import-json'),
      btnRestartGame: document.getElementById('btn-restart-game'),
      corruptModal: document.getElementById('corrupt-modal'),
      corruptSg1Input: document.getElementById('corrupt-sg1-input'),
      btnCorruptRestoreSg1: document.getElementById('btn-corrupt-restore-sg1'),
      corruptError: document.getElementById('corrupt-error'),
      inputCorruptJson: document.getElementById('input-corrupt-json'),
      btnDownloadCorrupt: document.getElementById('btn-download-corrupt'),
      btnCorruptNew: document.getElementById('btn-corrupt-new'),
    };

    this.room = new RoomController(this.el.roomRoot, {
      onSelectPet: (petId) => this.selectPet(petId),
      onCleanPoop: (petId) => this.handleAction('clean-poop', petId),
      onRestartClick: () => this.promptRestart(),
    });
  }

  async init() {
    document.title = APP_TITLE;
    this.bindEvents();
    this.bindAutosaveLifecycle();

    await loadSpriteManifest();

    const loaded = loadSaveFromStorage(window.localStorage, Date.now());
    if (loaded.status === 'corrupt') {
      this.rawCorrupt = loaded.rawCorrupt;
      this.el.corruptModal.hidden = false;
      this.room.render({ pets: [] }, this.weather);
    } else if (loaded.status === 'empty') {
      this.save = createNewPendingSave(Date.now());
      writeSaveToStorage(this.save);
      this.renderAll();
    } else {
      this.save = loaded.save;
      if (this.save.pets.length === 0 && !this.save.pendingHatch) {
        this.save = createNewPendingSave(Date.now());
      } else {
        simulateTo(this.save, Date.now());
      }
      writeSaveToStorage(this.save);
      this.renderAll();
    }

    // Fetch HKO weather asynchronously (never blocks boot). Timers are
    // suspended while iOS backgrounds the page, so foreground return
    // (visibilitychange/focus/pageshow/online) also force-refreshes.
    this.lastWeatherCheckAt = Date.now();
    this.refreshWeather(true);
    this.scheduleHourlyWeatherRefresh();
    // Every 60 seconds, check the record hour ourselves. Do not rely on a
    // 5-minute timer or foreground events: iOS suspends timers in the
    // background and focus/visibility events do not always fire on return,
    // which left the plaque showing 13:00 at 14:03.
    window.setInterval(
      () => this.checkWeatherFreshness(),
      WEATHER_CONFIG.checkIntervalMs ?? 60000
    );

    // 1-second simulation & countdown tick
    window.setInterval(() => this.onSecondTick(), 1000);
    // 15-second periodic auto-save
    window.setInterval(() => this.persist(), 15000);
    // Smooth room roam loop
    this.startMotionLoop();
  }

  // Called every 60s (and opportunistically from the 1s tick, gated to
  // once a minute). Force-fetch only when the plaque is stale: no weather,
  // fallback, or a previous hour's record past HH:02. A current-hour
  // record is left alone, so this does not refetch every minute all hour.
  checkWeatherFreshness(nowMs = Date.now()) {
    if (nowMs - this.lastWeatherCheckAt < 55000) return null;
    this.lastWeatherCheckAt = nowMs;
    if (shouldForceWeatherRefresh(this.weather, nowMs)) {
      return this.refreshWeather(true);
    }
    return null;
  }

  scheduleHourlyWeatherRefresh() {
    if (this.weatherHourlyTimer) window.clearTimeout(this.weatherHourlyTimer);
    this.weatherHourlyTimer = window.setTimeout(() => {
      this.refreshWeather(true);
      this.scheduleHourlyWeatherRefresh();
    }, msUntilNextHourlyWeatherRefresh());
  }

  async refreshWeather(force = false) {
    // Coalesce simultaneous triggers (visible + focus + pageshow).
    if (this.weatherRefreshPromise) return this.weatherRefreshPromise;
    // Throttle repeated force-refreshes, unless the plaque is still
    // showing a previous hour's record after HH:02.
    if (
      force &&
      Date.now() - this.lastWeatherFetchAt < 15000 &&
      !isWeatherRecordStale(this.weather)
    ) {
      return null;
    }
    this.lastWeatherFetchAt = Date.now();
    this.weatherRefreshPromise = (async () => {
      try {
        this.weather = await fetchHongKongWeather({ force });
        this.room.render(this.save || { pets: [] }, this.weather, {
          previewItemId: this.previewItemId,
        });
        return this.weather;
      } finally {
        this.weatherRefreshPromise = null;
      }
    })();
    return this.weatherRefreshPromise;
  }

  persist() {
    if (this.save && !this.rawCorrupt) {
      writeSaveToStorage(this.save);
    }
  }

  bindAutosaveLifecycle() {
    const flush = () => {
      if (this.save && !this.rawCorrupt) {
        simulateTo(this.save, Date.now());
        writeSaveToStorage(this.save);
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flush();
      } else {
        if (this.save && !this.rawCorrupt) {
          simulateTo(this.save, Date.now());
          this.renderAll();
        }
        // Back in foreground: background timers were suspended, so the
        // weather may be an hour old. Force a refetch + reschedule.
        this.refreshWeather(true);
        this.scheduleHourlyWeatherRefresh();
      }
    });
    window.addEventListener('focus', () => this.refreshWeather(true));
    window.addEventListener('pageshow', () => {
      this.refreshWeather(true);
      this.scheduleHourlyWeatherRefresh();
    });
    window.addEventListener('online', () => this.refreshWeather(true));
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
  }

  startMotionLoop() {
    const step = (now) => {
      const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      if (this.save && this.save.pets.length > 0) {
        this.room.stepMovement(this.save, dt);
      }
      window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  }

  onSecondTick() {
    this.checkWeatherFreshness();
    if (!this.save || this.save.pets.length === 0) return;
    const prevSnapshot = this.save.pets.map((p) => `${p.stage}|${p.isSleeping}|${p.health.isSick}|${p.health.hasRunAway}|${p.poop.count}|${p.nursery ? p.nursery.until : 0}`).join(';');
    simulateTo(this.save, Date.now());
    const nextSnapshot = this.save.pets.map((p) => `${p.stage}|${p.isSleeping}|${p.health.isSick}|${p.health.hasRunAway}|${p.poop.count}|${p.nursery ? p.nursery.until : 0}`).join(';');

    if (prevSnapshot !== nextSnapshot) {
      this.persist();
      this.renderAll();
    } else {
      this.room.updateSleepCountdowns(this.save);
      this.renderStatusDynamic();
      this.renderWorkBox();
    }
  }

  getSelectedPet() {
    if (!this.save || !this.save.pets.length) return null;
    return this.save.pets.find((p) => p.id === this.save.selectedPetId) || this.save.pets[0];
  }

  selectPet(petId) {
    if (!this.save) return;
    if (!this.save.pets.some((p) => p.id === petId)) return;
    this.save.selectedPetId = petId;
    this.previewItemId = null;
    this.persist();
    this.renderAll();
  }

  showToast(msg, isError = false) {
    this.el.toastBar.textContent = msg;
    this.el.toastBar.className = `toast-bar${isError ? ' toast-bar--error' : ''}`;
    this.el.toastBar.hidden = false;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toastBar.hidden = true;
    }, 3500);
  }

  bindEvents() {
    // Hatch submit
    this.el.hatchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.save?.pendingHatch) return;
      const inputs = [...this.el.hatchInputs.querySelectorAll('input[data-hatch-name]')];
      const names = inputs.map((el) => el.value);
      const res = hatchPendingEggs(this.save, names, Date.now());
      if (!res.ok) {
        this.el.hatchError.textContent = res.error;
        this.el.hatchError.hidden = false;
        return;
      }
      this.el.hatchError.hidden = true;
      this.persist();
      this.renderAll();
      this.showToast('孵化成功！歡迎嚟到 BB 房！');
    });

    // Care actions
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleAction(btn.getAttribute('data-action'));
      });
    });

    // Food click delegation
    this.el.foodList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-food-id]');
      if (!btn || !this.save) return;
      const foodId = btn.getAttribute('data-food-id');
      const pet = this.getSelectedPet();
      if (!pet) return;
      const res = feedPet(this.save, pet.id, foodId, Date.now());
      if (!res.ok) {
        this.showToast(res.error, true);
        return;
      }
      this.persist();
      this.renderAll();
      this.showToast(`餵咗「${pet.name}」食${res.food.name}！`);
    });

    // Work click delegation
    this.el.workBox.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-work-cardboard]');
      if (!btn || !this.save) return;
      const pet = this.getSelectedPet();
      if (!pet) return;
      const res = doCardboardWork(this.save, pet.id, Date.now());
      if (!res.ok) {
        this.showToast(res.error, true);
        return;
      }
      this.persist();
      this.renderAll();
      this.showToast(`執紙皮賺咗 $${res.earned}！（-${WORK_CONFIG.energyCost} 精力）`);
    });

    // Activity click delegation （睇短劇 / 返學）
    this.el.activityBox.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-activity]');
      if (!btn || !this.save) return;
      const pet = this.getSelectedPet();
      if (!pet) return;
      const res = doActivity(this.save, pet.id, btn.getAttribute('data-activity'), Date.now());
      if (!res.ok) { this.showToast(res.error, true); return; }
      this.persist(); this.renderAll();
      const lastLog = this.save.logs[this.save.logs.length - 1];
      if (lastLog) this.showToast(lastLog.text);
    });

    // Shop click delegation (buy / equip / preview)
    this.el.shopBox.addEventListener('click', (e) => {
      const previewBtn = e.target.closest('[data-shop-preview]');
      if (previewBtn && this.save) {
        const itemId = previewBtn.getAttribute('data-shop-preview');
        this.previewItemId = this.previewItemId === itemId ? null : itemId;
        this.room.render(this.save, this.weather, { previewItemId: this.previewItemId });
        this.renderShopBox();
        return;
      }

      const buyBtn = e.target.closest('[data-shop-buy]');
      if (buyBtn && this.save) {
        const itemId = buyBtn.getAttribute('data-shop-buy');
        const pet = this.getSelectedPet();
        if (!pet) return;
        const res = buyShopItem(this.save, pet.id, itemId, Date.now());
        if (!res.ok) {
          this.showToast(res.error, true);
          return;
        }
        this.previewItemId = null;
        this.persist();
        this.renderAll();
        this.showToast(`已購買「${res.item.name}」並即刻幫「${pet.name}」戴上！`);
        return;
      }

      const equipBtn = e.target.closest('[data-shop-equip]');
      if (equipBtn && this.save) {
        const itemId = equipBtn.getAttribute('data-shop-equip');
        const pet = this.getSelectedPet();
        if (!pet) return;
        const res = toggleEquipShopItem(this.save, pet.id, itemId, Date.now());
        if (!res.ok) {
          this.showToast(res.error, true);
          return;
        }
        this.previewItemId = null;
        this.persist();
        this.renderAll();
        this.showToast(res.equipped ? `「${pet.name}」已戴上飾物！` : `「${pet.name}」已除低飾物。`);
      }
    });

    // Twin switcher
    this.el.twinSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-switch-pet]');
      if (btn) {
        this.selectPet(btn.getAttribute('data-switch-pet'));
      }
    });

    // Rename form
    this.el.renameForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const pet = this.getSelectedPet();
      if (!pet || !this.save) return;
      const res = renamePet(this.save, pet.id, this.el.renameInput.value, Date.now());
      if (!res.ok) {
        this.el.renameError.textContent = res.error;
        this.el.renameError.hidden = false;
        return;
      }
      this.el.renameError.hidden = true;
      this.el.renameInput.value = '';
      this.persist();
      this.renderAll();
      this.showToast(`已改名為「${res.name}」！`);
    });

    // Copy SG1 code
    this.el.btnCopyCode.addEventListener('click', async () => {
      if (!this.save) return;
      const code = encodeSaveCode(this.save);
      this.el.saveCodeOutput.value = code;
      try {
        await navigator.clipboard.writeText(code);
        this.showToast('已複製 SG1 存檔碼！');
      } catch {
        this.el.saveCodeOutput.select();
        document.execCommand?.('copy');
        this.showToast('已選取 SG1 存檔碼，請複製保存！');
      }
    });

    // Restore SG1 code
    this.el.btnRestoreCode.addEventListener('click', () => {
      this.restoreFromSg1(this.el.saveCodeInput.value, this.el.restoreError);
    });

    // Download JSON
    this.el.btnDownloadJson.addEventListener('click', () => {
      if (!this.save) return;
      const blob = new Blob([JSON.stringify(this.save, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `siumingotchi-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.showToast('已下載 JSON 存檔備份！');
    });

    // Import JSON
    this.el.inputImportJson.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) this.importJsonFile(file, this.el.restoreError);
    });

    // Restart
    this.el.btnRestartGame.addEventListener('click', () => this.promptRestart());

    // Corrupt modal controls
    this.el.btnCorruptRestoreSg1.addEventListener('click', () => {
      const ok = this.restoreFromSg1(this.el.corruptSg1Input.value, this.el.corruptError);
      if (ok) {
        this.rawCorrupt = null;
        this.el.corruptModal.hidden = true;
      }
    });

    this.el.inputCorruptJson.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) {
        this.importJsonFile(file, this.el.corruptError, () => {
          this.rawCorrupt = null;
          this.el.corruptModal.hidden = true;
        });
      }
    });

    this.el.btnDownloadCorrupt.addEventListener('click', () => {
      const text = this.rawCorrupt ?? window.localStorage.getItem(STORAGE_KEYS.CORRUPT_BACKUP) ?? '';
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'siumingotchi-corrupt-backup.txt';
      a.click();
      URL.revokeObjectURL(url);
    });

    this.el.btnCorruptNew.addEventListener('click', () => {
      if (!window.confirm('確定放棄損壞舊檔並開一隻新蛋？（損壞原文仍會保留於 corrupt backup key）')) {
        return;
      }
      this.rawCorrupt = null;
      this.el.corruptModal.hidden = true;
      this.save = createNewPendingSave(Date.now());
      writeSaveToStorage(this.save);
      this.renderAll();
      this.showToast('已建立新蛋，請輸入名字孵化！');
    });
  }

  restoreFromSg1(codeStr, errorEl) {
    try {
      const restored = decodeSaveCode(codeStr);
      simulateTo(restored, Date.now());
      this.save = restored;
      this.previewItemId = null;
      this.rawCorrupt = null;
      writeSaveToStorage(this.save);
      errorEl.hidden = true;
      this.el.saveCodeInput.value = '';
      this.renderAll();
      this.showToast('成功以 SG1 存檔碼還原！');
      return true;
    } catch (err) {
      errorEl.textContent = err?.message || '存檔碼無效';
      errorEl.hidden = false;
      return false;
    }
  }

  async importJsonFile(file, errorEl, onSuccess) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const restored = migrateSave(parsed, Date.now());
      simulateTo(restored, Date.now());
      this.save = restored;
      this.previewItemId = null;
      this.rawCorrupt = null;
      writeSaveToStorage(this.save);
      errorEl.hidden = true;
      if (onSuccess) onSuccess();
      this.renderAll();
      this.showToast('成功匯入 JSON 存檔！');
    } catch (err) {
      errorEl.textContent = `JSON 匯入失敗：${err?.message || '格式錯誤'}`;
      errorEl.hidden = false;
    }
  }

  promptRestart() {
    if (!window.confirm('確定要重新開始一隻新蛋？建議先複製 SG1 存檔碼備份！')) {
      return;
    }
    this.previewItemId = null;
    this.save = createNewPendingSave(Date.now());
    this.persist();
    this.renderAll();
    this.showToast('已準備好新蛋，請為 BB 改名孵化！');
  }

  handleAction(action, explicitPetId) {
    if (!this.save) return;
    const pet = explicitPetId
      ? this.save.pets.find((p) => p.id === explicitPetId)
      : this.getSelectedPet();
    if (!pet) return;

    if (action === 'focus-food') {
      this.el.foodSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    let res;
    if (action === 'play') res = playWithPet(this.save, pet.id, Date.now());
    else if (action === 'sleep') res = toggleSleepAll(this.save, Date.now());
    else if (action === 'bath') res = bathPet(this.save, pet.id, Date.now());
    else if (action === 'pat') res = patPet(this.save, pet.id, Date.now());
    else if (action === 'clean-poop') res = cleanPoop(this.save, pet.id, Date.now());
    else if (action === 'medicine') res = giveMedicine(this.save, pet.id, Date.now());
    else if (action === 'nursery') res = isInNursery(pet, Date.now())
      ? pickUpFromNursery(this.save, pet.id, Date.now())
      : sendToNursery(this.save, pet.id, Date.now());

    if (!res) return;
    if (!res.ok) {
      this.showToast(res.error, true);
      return;
    }

    this.persist();
    this.renderAll();
    const lastLog = this.save.logs[this.save.logs.length - 1];
    if (lastLog) this.showToast(lastLog.text);
  }

  renderAll() {
    if (!this.save) return;
    this.el.headerWallet.textContent = `💰 $${this.save.wallet}`;

    const awaitingHatch = Boolean(this.save.pendingHatch && this.save.pets.length === 0);
    this.el.hatchPanel.hidden = !awaitingHatch;
    this.el.gamePanels.hidden = awaitingHatch;

    this.room.render(this.save, this.weather, {
      previewItemId: this.previewItemId,
    });

    if (awaitingHatch) {
      this.renderHatchPanel();
      return;
    }

    this.renderTwinSwitcher();
    this.renderStatusDynamic();
    this.renderFoodAndBranch();
    this.renderWorkAndShop();
    this.renderGrowthTimeline();
    this.renderLogs();
    this.renderBackupCode();
  }

  renderHatchPanel() {
    const eggs = this.save.pendingHatch?.eggs || [];
    const isTwins = eggs.length === 2;
    this.el.hatchTitle.textContent = isTwins ? '🎉 恭喜！係雙胞胎蛋！' : '🥚 獲得一隻新蛋！';
    this.el.hatchSubtitle.textContent = isTwins
      ? '請為兩隻 BB 分別改唔同嘅名字（最多 12 字，唔可以留空）先可以孵化：'
      : '請為你嘅 BB 改個名（最多 12 字，唔可以留空）先可以孵化：';

    this.el.hatchEggs.innerHTML = eggs.map((egg) => renderEggPlaceholderHtml(egg.gender)).join('');

    // Preserve any text user already typed if re-rendered
    const existingValues = [...this.el.hatchInputs.querySelectorAll('input[data-hatch-name]')].map((i) => i.value);
    if (existingValues.length !== eggs.length) {
      this.el.hatchInputs.innerHTML = eggs
        .map((egg, idx) => {
          const gLabel = GENDER_LABELS[egg.gender];
          return `
            <div class="field-group">
              <label class="field-label" for="hatch-name-${idx}">
                ${isTwins ? `第 ${idx + 1} 隻` : 'BB'}（${gLabel}・${egg.gender === 'girl' ? '淺粉紅' : '淺藍'}）名字
              </label>
              <input
                type="text"
                id="hatch-name-${idx}"
                data-hatch-name="${idx}"
                class="text-input"
                maxlength="${MAX_NAME_LENGTH}"
                value=""
                placeholder="請輸入名字（冇預設名，最多 ${MAX_NAME_LENGTH} 字）"
                autocomplete="off"
                required
              />
            </div>
          `;
        })
        .join('');
    }
  }

  renderTwinSwitcher() {
    const isTwins = this.save.pets.length > 1;
    this.el.twinSwitcher.hidden = !isTwins;
    if (!isTwins) return;
    this.el.twinSwitcher.innerHTML = this.save.pets
      .map((p) => {
        const active = p.id === this.save.selectedPetId;
        return `
          <button
            type="button"
            class="twin-pill${active ? ' twin-pill--active' : ''}"
            data-switch-pet="${escapeHtml(p.id)}"
          >${escapeHtml(p.name)}（${GENDER_LABELS[p.gender]}）</button>
        `;
      })
      .join('');
  }

  renderStatusDynamic() {
    const pet = this.getSelectedPet();
    if (!pet) return;

    const genderChipClass = pet.gender === 'boy' ? 'summary-chip--boy' : 'summary-chip--girl';
    const branchBadge = pet.branch?.locked && pet.branch.current
      ? `<span class="summary-chip">分支：${escapeHtml(BRANCH_META[pet.branch.current].name)}（已鎖定）</span>`
      : '';
    const inNursery = isInNursery(pet, Date.now());
    const nurseryChip = inNursery
      ? `<span class="summary-chip summary-chip--nursery">🏫 托兒所中，仲有 ${formatDurationHms(getNurseryRemainingMs(pet, Date.now()))}</span>`
      : '';
    // No care alerts while at nursery: staff are looking after the pet.
    const sickChip = !inNursery && pet.health.isSick ? '<span class="summary-chip summary-chip--alert">🤒 發燒中</span>' : '';
    const poopChip = !inNursery && pet.poop.count > 0 ? `<span class="summary-chip summary-chip--alert">💩 便便 ×${pet.poop.count}</span>` : '';
    const runawayChip = pet.health.hasRunAway ? '<span class="summary-chip summary-chip--alert">📮 已離家出走</span>' : '';

    this.el.petSummary.innerHTML = `
      <span class="summary-chip ${genderChipClass}">${escapeHtml(pet.name)}（${GENDER_LABELS[pet.gender]}）</span>
      <span class="summary-chip">${STAGE_LABELS[pet.stage]}</span>
      ${branchBadge}
      ${nurseryChip}
      ${sickChip}
      ${poopChip}
      ${runawayChip}
    `;

    const evo = getNextEvolutionInfo(pet, Date.now());
    this.el.evoCountdown.textContent = evo.nextStage
      ? `⏳ 進化倒數：距離${STAGE_LABELS[evo.nextStage]}仲有 ${formatDurationHms(evo.remainingMs)}`
      : '🌟 已進化至完全體（成人）';

    const statDefs = [
      { key: 'hunger', label: '🍚 飽腹', val: pet.stats.hunger },
      { key: 'happy', label: '💖 開心', val: pet.stats.happy },
      { key: 'clean', label: '🫧 清潔', val: pet.stats.clean },
      { key: 'energy', label: '⚡ 精力', val: pet.stats.energy },
    ];
    if (isIqUnlocked(pet.stage)) {
      statDefs.push({ key: 'iq', label: '🧠 智商', val: pet.stats.iq ?? 50 });
    }

    this.el.statsGrid.innerHTML = statDefs
      .map(
        (s) => `
          <div class="stat-item">
            <div class="stat-top">
              <span>${s.label}</span>
              <span>${s.val}/100</span>
            </div>
            <div class="stat-bar">
              <div class="stat-fill stat-fill--${s.key}" style="width:${s.val}%"></div>
            </div>
          </div>
        `
      )
      .join('');

    const anySleeping = this.save.pets.some((p) => p.isSleeping && !p.health.hasRunAway);
    const forcedSleep = isForcedSleepTime(Date.now());
    this.el.btnSleep.textContent = forcedSleep ? '🌙 強制瞓覺中（8點起身）' : anySleeping ? '☀️ 叫醒' : '🌙 瞓覺';
    this.el.btnSleep.disabled = forcedSleep;

    const totalPoops = this.save.pets.reduce((sum, p) => sum + (p.poop?.count || 0), 0);
    this.el.btnPoop.disabled = totalPoops === 0 || inNursery;
    this.el.btnMedicine.disabled = !pet.health.isSick || inNursery;
    if (this.el.btnNursery) {
      this.el.btnNursery.textContent = inNursery ? '🏠 提早接返' : '🏫 送托兒所（12小時）';
      this.el.btnNursery.disabled = pet.health.hasRunAway;
    }
    if (this.el.nurseryBox) {
      this.el.nurseryBox.hidden = !inNursery;
      if (inNursery) {
        this.el.nurseryBox.innerHTML = `🏫 <strong>「${escapeHtml(pet.name)}」喺托兒所</strong>，仲有 <strong>${formatDurationHms(getNurseryRemainingMs(pet, Date.now()))}</strong>。姑娘會照顧飽腹、心情同清潔，唔會病、唔會離家出走，便便自動清，成長照計，唔使你照顧。撳「提早接返」可以即刻接返屋企。`;
      }
    }
    // Care buttons pause while this pet is at nursery (pickup stays available).
    document.querySelectorAll('[data-action]').forEach((btn) => {
      const a = btn.getAttribute('data-action');
      if (!['nursery','sleep','clean-poop','medicine'].includes(a)) btn.disabled = inNursery || pet.health.hasRunAway;
    });
  }

  renderFoodAndBranch() {
    const pet = this.getSelectedPet();
    if (!pet) return;
    this.el.foodStageBadge.textContent = `${STAGE_LABELS[pet.stage]}餐單`;

    const foods = getAvailableFoodsForPet(pet);
    this.el.foodList.innerHTML = foods
      .map(
        (f) => `
          <button type="button" class="food-btn" data-food-id="${escapeHtml(f.id)}" ${isInNursery(pet, Date.now()) ? 'disabled' : ''}>
            <span class="food-btn__name">${f.emoji} ${escapeHtml(f.name)}</span>
            <span class="food-btn__tag">${escapeHtml(f.tag)}</span>
          </button>
        `
      )
      .join('');

    const totalTeenFeeds = getTotalTeenBranchFeeds(pet);
    let branchHint = '';
    if (pet.stage === 'baby' || pet.stage === 'child') {
      branchHint = '小朋友唔計分支；升到青年期後餵「蛋／茶／麵包／通粉／彩虹糖」滿 5 次即鎖定多數分支！';
    } else if (pet.branch.locked && pet.branch.current) {
      branchHint = `已鎖定分支：<strong>${escapeHtml(BRANCH_META[pet.branch.current].name)}</strong>（${escapeHtml(BRANCH_META[pet.branch.current].adultDesc)}）`;
    } else {
      branchHint = `青年分岐進度：<strong>${totalTeenFeeds}/${TEEN_LOCK_FEED_COUNT}</strong>（滿 5 次鎖定多數；唔夠 5 次升成人跟多數，平手跟最後一次，0 次隨機）`;
    }

    this.el.branchBox.innerHTML = `
      <div>${branchHint}</div>
      <div class="branch-counts">
        ${BRANCH_IDS.map((id) => {
          const isLockedThis = pet.branch.locked && pet.branch.current === id;
          return `<div class="branch-pill${isLockedThis ? ' branch-pill--locked' : ''}">${BRANCH_META[id].shortName}：${pet.branch.counts[id] || 0}</div>`;
        }).join('')}
      </div>
    `;
  }

  renderWorkAndShop() {
    const pet = this.getSelectedPet();
    if (!pet) return;
    this.el.panelWallet.textContent = `共用銀包：$${this.save.wallet}`;

    const unlocked = isStageUnlockedForWorkAndShop(pet.stage);
    this.el.workShopLocked.hidden = unlocked;
    this.renderActivityBox();
    this.renderWorkBox();
    this.renderShopBox();
  }

  renderActivityBox() {
    const pet = this.getSelectedPet();
    if (!pet || !this.save || !this.el.activityBox) return;
    const unlocked = isIqUnlocked(pet.stage);
    const rows = Object.values(ACTIVITY_CONFIG).map((cfg) => {
      const disabled = !unlocked || pet.isSleeping || pet.health.isSick || pet.health.hasRunAway || isInNursery(pet, Date.now()) || (cfg.energy < 0 && pet.stats.energy < -cfg.energy);
      const label = !unlocked ? '🔒 青年期解鎖' : `${cfg.emoji} ${cfg.name}`;
      return `<div class="activity-row"><span><strong>${cfg.emoji} ${cfg.name}</strong> <span class="activity-info">${cfg.desc}</span></span><button type="button" class="btn btn--primary btn--sm" data-activity="${cfg.id}" ${disabled ? 'disabled' : ''}>${label}</button></div>`;
    }).join('');
    this.el.activityBox.innerHTML = `<strong>🎯 活動</strong>${unlocked ? `<span class="activity-info"> 目前智商 ${pet.stats.iq ?? 50}/100</span>` : '<span class="activity-info"> 青年期解鎖</span>'}${rows}`;
  }

  renderWorkBox() {
    const pet = this.getSelectedPet();
    if (!pet || !this.save) return;
    const unlocked = isStageUnlockedForWorkAndShop(pet.stage);
    const cdMs = getWorkCooldownRemainingMs(this.save, Date.now());
    const disabled = !unlocked || cdMs > 0 || pet.stats.energy < WORK_CONFIG.energyCost || pet.isSleeping || pet.health.isSick || pet.health.hasRunAway || isInNursery(pet, Date.now());

    const btnLabel = !unlocked
      ? '🔒 青年期解鎖'
      : cdMs > 0
        ? `⏳ 冷卻中 ${formatDurationHms(cdMs).slice(3)}`
        : `📦 去執紙皮（-${WORK_CONFIG.energyCost} 精力）`;

    this.el.workBox.innerHTML = `
      <div class="work-row">
        <strong>📦 執紙皮打工</strong>
        <button type="button" class="btn btn--primary btn--sm" data-work-cardboard="1" ${disabled ? 'disabled' : ''}>
          ${btnLabel}
        </button>
      </div>
      <div class="work-info">
        每次扣 ${WORK_CONFIG.energyCost} 精力、冷卻 15 分鐘，收入 $1–$1000（共用銀包）。已打工 ${this.save.work.totalWorks} 次，累積賺取 $${this.save.work.totalEarned}。
      </div>
    `;
  }

  renderShopBox() {
    const pet = this.getSelectedPet();
    if (!pet || !this.save) return;
    const unlocked = isStageUnlockedForWorkAndShop(pet.stage);
    const ownedSet = new Set(this.save.shop.ownedItems);
    const equippedSet = new Set(pet.equippedItems);

    this.el.shopBox.innerHTML = `
      <div class="shop-list">
        ${SHOP_ITEMS.map((item) => {
          const owned = ownedSet.has(item.id);
          const equipped = equippedSet.has(item.id);
          const previewing = this.previewItemId === item.id;
          const canAfford = this.save.wallet >= item.price;

          let actionButtons = '';
          if (!unlocked) {
            actionButtons = `<button type="button" class="btn btn--secondary btn--sm" disabled>🔒 青年期解鎖</button>`;
          } else if (owned) {
            actionButtons = `
              <button type="button" class="btn ${equipped ? 'btn--secondary' : 'btn--primary'} btn--sm" data-shop-equip="${item.id}">
                ${equipped ? '除低' : '戴上'}
              </button>
            `;
          } else {
            actionButtons = `
              <button type="button" class="btn btn--secondary btn--sm" data-shop-preview="${item.id}">
                ${previewing ? '結束預覽' : '預覽'}
              </button>
              <button type="button" class="btn btn--primary btn--sm" data-shop-buy="${item.id}" ${canAfford ? '' : 'disabled'}>
                買 $${item.price}
              </button>
            `;
          }

          return `
            <div class="shop-item">
              <div class="shop-item__meta">
                <div class="shop-item__title">${item.icon} ${escapeHtml(item.name)} · $${item.price}${owned ? '（已擁有・共用）' : ''}</div>
                <div class="shop-item__sub">${escapeHtml(item.desc)}${equipped ? ` · 「${escapeHtml(pet.name)}」戴緊` : ''}</div>
              </div>
              <div class="shop-item__actions">${actionButtons}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderGrowthTimeline() {
    const pet = this.getSelectedPet();
    if (!pet) return;
    const steps = [
      { id: 'baby', label: '嬰兒', range: '0–3h' },
      { id: 'child', label: '小朋友', range: '3–15h' },
      { id: 'teen', label: '青年', range: '15–27h' },
      { id: 'adult', label: '成人', range: '27h+' },
    ];
    this.el.growthTimeline.innerHTML = steps
      .map(
        (s) => `
          <div class="growth-step${pet.stage === s.id ? ' growth-step--active' : ''}">
            ${s.label}
            <span class="growth-step__time">${s.range}</span>
          </div>
        `
      )
      .join('');
  }

  renderLogs() {
    const logs = this.save.logs || [];
    this.el.logsCount.textContent = `${logs.length}/80 條`;
    if (logs.length === 0) {
      this.el.logsList.innerHTML = '<li class="log-entry">暫時未有紀錄</li>';
      return;
    }
    this.el.logsList.innerHTML = [...logs]
      .reverse()
      .map(
        (entry) => `
          <li class="log-entry">
            <span class="log-time">${escapeHtml(formatLogTime(entry.time))}</span>
            <span>${escapeHtml(entry.text)}</span>
          </li>
        `
      )
      .join('');
  }

  renderBackupCode() {
    try {
      this.el.saveCodeOutput.value = encodeSaveCode(this.save);
    } catch {
      this.el.saveCodeOutput.value = '';
    }
  }
}

const app = new SiumingotchiApp();
app.init();
