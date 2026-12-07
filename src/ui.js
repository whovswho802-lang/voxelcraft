// -----------------------------------------------------------------------------
// All DOM-driven UI: HUD vitals, hotbar, inventory, creative palette, toasts,
// pause / settings / death screens and small visual flourishes.
// -----------------------------------------------------------------------------

import { makeBlockIcon, makeHudSprites, makeAppleIcon, makeHudCursor } from './textures.js';
import { BLOCKS, CREATIVE_BLOCKS, blockDef, blockLabel } from './blocks.js';
import { APPLE_ID, MAX_STACK } from './config.js';
import { itemLabel } from './inventory.js';

const $ = (id) => document.getElementById(id);

function show(el, on = true) {
  if (!el) return;
  el.classList.toggle('hidden', !on);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class UI {
  constructor(opts) {
    this.atlas = opts.atlas;
    this.inventory = opts.inventory;
    this.onSlotClick = opts.onSlotClick || (() => {});
    this.onCreativePick = opts.onCreativePick || (() => {});
    this.onSelectSlot = opts.onSelectSlot || (() => {});

    this.icons = new Map();
    this.hud = makeHudSprites();
    this._lastInvVersion = -1;
    this._lastHealth = -1;
    this._lastHunger = -1;
    this._lastAir = -1;
    this._toastTimer = null;
    this._hotbarFlash = 0;
    this._mouseX = 0;
    this._mouseY = 0;

    this.dom = {
      start: $('start-screen'),
      loading: $('loading-screen'),
      loadingFill: $('loading-fill'),
      loadingStatus: $('loading-status'),
      loadingTip: $('loading-tip'),
      hud: $('hud'),
      pause: $('pause-screen'),
      inventory: $('inventory-screen'),
      settings: $('settings-screen'),
      death: $('death-screen'),
      toast: $('toast'),
      crosshair: $('crosshair'),
      lookHint: $('look-hint'),
      modeChip: $('mode-chip'),
      clockText: $('clock-text'),
      clockIcon: $('clock-icon'),
      debug: $('debug'),
      health: $('health'),
      hunger: $('hunger'),
      air: $('air'),
      hotbar: $('hotbar'),
      cursorStack: $('cursor-stack'),
      cursorIcon: $('cursor-stack-icon'),
      cursorCount: $('cursor-stack-count'),
      damageOverlay: $('damage-overlay'),
      waterOverlay: $('water-overlay'),
      saveInfo: $('save-info'),
      appleCounter: $('apple-counter'),
      appleCount: $('apple-count'),
      appleIcon: $('apple-icon'),
      invGrid: $('inventory-grid'),
      invHotbar: $('inventory-hotbar'),
      creativeGrid: $('creative-grid'),
      creativeSection: $('creative-section'),
      pauseSub: $('pause-sub'),
      deathCause: $('death-cause'),
    };

    this._buildIcons();
    this._buildHotbar();
    this._buildInventory();
    this._buildCreative();
    this._buildVitals();
    this._bindCursor();

    if (this.dom.appleIcon) this.dom.appleIcon.src = this.iconFor(APPLE_ID);
    this._vitalsCache = { health: null, hunger: null, air: null };
  }

  // ---- Icons ----------------------------------------------------------------

  _buildIcons() {
    for (const def of BLOCKS) {
      if (!def.id) continue;
      const canvas = makeBlockIcon(def, this.atlas.tiles);
      this.icons.set(def.id, canvas.toDataURL());
    }
    this.icons.set(APPLE_ID, makeAppleIcon().toDataURL());
    this.icons.set(-1, makeHudCursor());
  }

  iconFor(id) {
    return this.icons.get(id) || this.icons.get(-1);
  }

  // ---- Hotbar ---------------------------------------------------------------

  _buildHotbar() {
    const bar = this.dom.hotbar;
    bar.innerHTML = '';
    this.hotbarSlots = [];
    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('button');
      slot.className = 'hotbar-slot';
      slot.type = 'button';
      slot.dataset.index = String(i);
      slot.setAttribute('aria-label', `Hotbar slot ${i + 1}`);
      slot.innerHTML = `
        <span class="slot-key">${i + 1}</span>
        <img class="slot-icon" alt="" draggable="false" />
        <span class="slot-count"></span>
        <span class="slot-durability"></span>
      `;
      slot.addEventListener('click', () => {
        this.inventory.selected = i;
        this.onSelectSlot(i);
        this.refresh(true);
      });
      bar.appendChild(slot);
      this.hotbarSlots.push(slot);
    }
  }

  _makeSlot(index, inHotbar) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'inv-slot';
    el.dataset.index = String(index);
    el.innerHTML = `
      <img class="slot-icon" alt="" draggable="false" />
      <span class="slot-count"></span>
    `;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onSlotClick(index, e.button, e.shiftKey, inHotbar);
      this.refresh();
    });
    el.addEventListener('mouseenter', () => {
      const s = this.inventory.getSlot(index);
      if (s) this.setItemTooltip(itemLabel(s.id));
    });
    el.addEventListener('mouseleave', () => this.setItemTooltip(''));
    return el;
  }

  _buildInventory() {
    const grid = this.dom.invGrid;
    const hot = this.dom.invHotbar;
    grid.innerHTML = '';
    hot.innerHTML = '';
    this.invSlots = [];
    for (let i = 9; i < 36; i++) {
      const el = this._makeSlot(i, false);
      grid.appendChild(el);
      this.invSlots[i] = el;
    }
    for (let i = 0; i < 9; i++) {
      const el = this._makeSlot(i, true);
      hot.appendChild(el);
      this.invSlots[i] = el;
    }
  }

  _buildCreative() {
    const grid = this.dom.creativeGrid;
    grid.innerHTML = '';
    this.creativeSlots = [];
    for (const id of CREATIVE_BLOCKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'creative-slot';
      btn.title = blockLabel(id);
      btn.innerHTML = `<img src="${this.iconFor(id)}" alt="${blockLabel(id)}" draggable="false" />`;
      btn.addEventListener('click', () => {
        this.onCreativePick(id);
        this.refresh();
      });
      grid.appendChild(btn);
      this.creativeSlots.push(btn);
    }
  }

  _buildVitals() {
    const make = (container, count, base, alt) => {
      container.innerHTML = '';
      const els = [];
      for (let i = 0; i < count; i++) {
        const img = document.createElement('img');
        img.className = 'status-icon';
        img.alt = '';
        img.draggable = false;
        img.src = this.hud[base];
        img.dataset.base = base;
        img.dataset.alt = alt || '';
        container.appendChild(img);
        els.push(img);
      }
      return els;
    };
    this.healthEls = make(this.dom.health, 10, 'heartFull', 'heartHalf');
    this.hungerEls = make(this.dom.hunger, 10, 'drumFull', 'drumHalf');
    this.airEls = make(this.dom.air, 10, 'bubble', '');
  }

  // ---- Cursor stack ---------------------------------------------------------

  _bindCursor() {
    window.addEventListener('mousemove', (e) => {
      this._mouseX = e.clientX;
      this._mouseY = e.clientY;
      if (this.dom.cursorStack && !this.dom.cursorStack.classList.contains('hidden')) {
        this.dom.cursorStack.style.transform = `translate(${e.clientX + 10}px, ${e.clientY + 8}px)`;
      }
    });
  }

  // ---- Refresh --------------------------------------------------------------

  refresh(force = false) {
    if (this._lastInvVersion === this.inventory.version && !force) return;
    this._lastInvVersion = this.inventory.version;
    const inv = this.inventory;

    for (let i = 0; i < 9; i++) {
      const slot = this.hotbarSlots[i];
      const item = inv.slots[i];
      const img = slot.querySelector('.slot-icon');
      const count = slot.querySelector('.slot-count');
      if (item) {
        img.src = this.iconFor(item.id);
        img.style.visibility = 'visible';
        count.textContent = item.count > 1 ? String(item.count) : '';
      } else {
        img.style.visibility = 'hidden';
        count.textContent = '';
      }
      slot.classList.toggle('selected', i === inv.selected);
    }

    if (this.invSlots) {
      for (let i = 0; i < 36; i++) {
        const slot = this.invSlots[i];
        if (!slot) continue;
        const item = inv.slots[i];
        const img = slot.querySelector('.slot-icon');
        const count = slot.querySelector('.slot-count');
        if (item) {
          img.src = this.iconFor(item.id);
          img.style.visibility = 'visible';
          count.textContent = item.count > 1 ? String(item.count) : '';
          slot.title = itemLabel(item.id);
        } else {
          img.style.visibility = 'hidden';
          count.textContent = '';
          slot.title = '';
        }
      }
    }

    const cursor = inv.cursor;
    if (cursor) {
      this.dom.cursorStack.classList.remove('hidden');
      this.dom.cursorIcon.src = this.iconFor(cursor.id);
      this.dom.cursorCount.textContent = cursor.count > 1 ? String(cursor.count) : '';
      this.dom.cursorStack.style.transform = `translate(${this._mouseX + 10}px, ${this._mouseY + 8}px)`;
    } else {
      this.dom.cursorStack.classList.add('hidden');
    }
  }

  markInventoryDirty() {
    this.inventory.touch();
  }

  flashHotbar() {
    this.dom.hotbar.classList.remove('flash');
    void this.dom.hotbar.offsetWidth;
    this.dom.hotbar.classList.add('flash');
    clearTimeout(this._hotbarFlash);
    this._hotbarFlash = setTimeout(() => this.dom.hotbar.classList.remove('flash'), 380);
  }

  selectSlot(i) {
    this.inventory.selected = Math.max(0, Math.min(8, i));
    this.onSelectSlot(this.inventory.selected);
    this.refresh(true);
  }

  cycleSlot(dir) {
    const inv = this.inventory;
    inv.selected = (inv.selected + dir + 9) % 9;
    this.onSelectSlot(inv.selected);
    this.refresh(true);
  }

  // ---- Vitals ---------------------------------------------------------------

  updateVitals(player) {
    const hp = Math.ceil(player.health);
    if (hp !== this._lastHealth) {
      this._lastHealth = hp;
      for (let i = 0; i < 10; i++) {
        const v = hp - i * 2;
        const img = this.healthEls[i];
        if (v >= 2) {
          img.src = this.hud.heartFull;
          img.style.opacity = 1;
        } else if (v === 1) {
          img.src = this.hud.heartHalf;
          img.style.opacity = 1;
        } else {
          img.src = this.hud.heartEmpty;
          img.style.opacity = 0.85;
        }
      }
      this.dom.health.classList.toggle('danger', hp <= 4);
    }

    const hunger = Math.ceil(player.hunger);
    if (hunger !== this._lastHunger) {
      this._lastHunger = hunger;
      for (let i = 0; i < 10; i++) {
        const v = hunger - i * 2;
        const img = this.hungerEls[i];
        if (v >= 2) {
          img.src = this.hud.drumFull;
          img.style.opacity = 1;
        } else if (v === 1) {
          img.src = this.hud.drumHalf;
          img.style.opacity = 1;
        } else {
          img.src = this.hud.drumEmpty;
          img.style.opacity = 0.85;
        }
      }
      this.dom.hunger.classList.toggle('danger', hunger <= 4);
    }

    const air = Math.ceil(player.air);
    if (air !== this._lastAir) {
      this._lastAir = air;
      const showAir = player.headInWater || player.air < 9.9;
      show(this.dom.air, showAir);
      for (let i = 0; i < 10; i++) {
        this.airEls[i].style.opacity = i < air ? 1 : 0.18;
      }
    }

    const apples = this.inventory.countItem(APPLE_ID);
    if (this.dom.appleCounter) {
      show(this.dom.appleCounter, apples > 0);
      this.dom.appleCount.textContent = String(apples);
    }
  }

  // ---- Top HUD --------------------------------------------------------------

  setMode(mode) {
    this.dom.modeChip.textContent = mode === 'creative' ? 'CREATIVE' : 'SURVIVAL';
    this.dom.modeChip.classList.toggle('creative', mode === 'creative');
  }

  setTime(timeOfDay) {
    const hours = (timeOfDay * 24) % 24;
    const h = Math.floor(hours);
    const m = Math.floor((hours - h) * 60);
    this.dom.clockText.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const night = timeOfDay < 0.23 || timeOfDay > 0.77;
    this.dom.clockIcon.textContent = night ? '☾' : '☀';
    this.dom.clockIcon.classList.toggle('night', night);
  }

  setLookHint(visible, text = 'Click to play') {
    show(this.dom.lookHint, visible);
    if (text) this.dom.lookHint.textContent = text;
  }

  setCrosshair(visible) {
    show(this.dom.crosshair, visible);
  }

  setUnderwater(on) {
    this.dom.waterOverlay.classList.toggle('active', on);
  }

  setDamageFlash(strength = 0.5) {
    this.dom.damageOverlay.style.opacity = String(strength);
    clearTimeout(this._damageTimer);
    this._damageTimer = setTimeout(() => {
      this.dom.damageOverlay.style.opacity = '0';
    }, 90);
  }

  setDebug(text) {
    this.dom.debug.innerText = text;
  }

  setDebugVisible(on) {
    show(this.dom.debug, on);
  }

  setItemTooltip(text) {
    const el = document.getElementById('item-tooltip');
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = text;
    el.classList.remove('hidden');
    el.style.left = `${this._mouseX + 18}px`;
    el.style.top = `${this._mouseY + 18}px`;
  }

  // ---- Toasts ---------------------------------------------------------------

  toast(message, kind = 'info') {
    const el = this.dom.toast;
    el.textContent = message;
    el.className = `toast ${kind}`;
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.classList.add('hidden'), 240);
    }, 2400);
  }

  // ---- Screens --------------------------------------------------------------

  showStart(on = true) {
    show(this.dom.start, on);
  }

  showLoading(on = true) {
    show(this.dom.loading, on);
  }

  setLoading(progress, status) {
    if (this.dom.loadingFill) this.dom.loadingFill.style.width = `${Math.round(clamp01(progress) * 100)}%`;
    if (status && this.dom.loadingStatus) this.dom.loadingStatus.textContent = status;
    if (this.dom.loadingTip && !this._tipSet) {
      const tips = [
        'Tip: Hold left click to mine — some blocks take longer than others.',
        'Tip: Double-tap Space in Creative mode to start flying.',
        'Tip: Punch leaves for a chance to find apples.',
        'Tip: Press E for your inventory, 1–9 or the wheel for your hotbar.',
        'Tip: Sprint with Shift. Watch your hunger.',
        'Tip: Place blocks in water to make a bridge.',
      ];
      this.dom.loadingTip.textContent = tips[Math.floor(Math.random() * tips.length)];
      this._tipSet = true;
    }
  }

  showHUD(on = true) {
    show(this.dom.hud, on);
  }

  showPause(on = true) {
    show(this.dom.pause, on);
  }

  showInventory(on = true) {
    show(this.dom.inventory, on);
    if (on) {
      this.refresh(true);
      show(this.dom.creativeSection, this.inventory.mode === 'creative');
    }
  }

  showSettings(on = true) {
    show(this.dom.settings, on);
  }

  showDeath(cause = '') {
    const reasons = {
      fall: 'You fell from a great height.',
      drown: 'You drowned.',
      starve: 'You starved to death.',
      hurt: 'You took too much damage.',
      cactus: 'Those spikes were sharp.',
    };
    this.dom.deathCause.textContent = reasons[cause] || 'Better luck next time.';
    show(this.dom.death, true);
  }

  hideDeath() {
    show(this.dom.death, false);
  }

  setPauseSub(text) {
    if (this.dom.pauseSub) this.dom.pauseSub.textContent = text;
  }

  setInventoryMode(mode) {
    this.inventory.mode = mode;
  }

  showSaveInfo(save) {
    const el = this.dom.saveInfo;
    if (!el) return;
    if (!save) {
      el.classList.add('hidden');
      return;
    }
    const date = save.savedAt ? new Date(save.savedAt) : null;
    let when = 'recently';
    if (date) {
      const mins = Math.floor((Date.now() - date.getTime()) / 60000);
      if (mins < 1) when = 'just now';
      else if (mins < 60) when = `${mins}m ago`;
      else if (mins < 1440) when = `${Math.floor(mins / 60)}h ago`;
      else when = `${Math.floor(mins / 1440)}d ago`;
    }
    el.innerHTML = `
      <div class="save-line"><span>MODE</span><b>${save.mode === 'creative' ? 'Creative' : 'Survival'}</b></div>
      <div class="save-line"><span>SEED</span><b>${save.seed}</b></div>
      <div class="save-line"><span>LAST PLAYED</span><b>${when}</b></div>
      <div class="save-line"><span>BLOCKS CHANGED</span><b>${(save.edits || []).length}</b></div>
    `;
    el.classList.remove('hidden');
  }

  // ---- Settings -------------------------------------------------------------

  syncSettings(settings) {
    const set = (id, value) => {
      const el = $(id);
      if (el) el.value = value;
    };
    set('rd-slider', settings.renderDistance);
    set('sens-slider', settings.sensitivity);
    set('vol-slider', settings.volume);
    set('fov-slider', settings.fov);
    const dbg = $('debug-check');
    if (dbg) dbg.checked = !!settings.showDebug;
    this.updateSettingLabels(settings);
  }

  updateSettingLabels(settings) {
    const out = (id, text) => {
      const el = $(id);
      if (el) el.textContent = text;
    };
    out('rd-val', String(settings.renderDistance));
    out('sens-val', `${Number(settings.sensitivity).toFixed(1)}×`);
    out('vol-val', `${Math.round(settings.volume * 100)}%`);
    out('fov-val', `${Math.round(settings.fov)}°`);
  }

  bindSettings(settings, onChange) {
    const bind = (id, key, transform, labelId, labelFn) => {
      const el = $(id);
      if (!el) return;
      el.value = settings[key];
      el.addEventListener('input', () => {
        const raw = parseFloat(el.value);
        settings[key] = transform ? transform(raw) : raw;
        if (labelId && labelFn) {
          const out = $(labelId);
          if (out) out.textContent = labelFn(settings[key]);
        }
        onChange(key, settings[key]);
      });
    };
    bind('rd-slider', 'renderDistance', (v) => Math.round(v), 'rd-val', (v) => String(v));
    bind('sens-slider', 'sensitivity', (v) => v, 'sens-val', (v) => `${v.toFixed(1)}×`);
    bind('vol-slider', 'volume', (v) => v, 'vol-val', (v) => `${Math.round(v * 100)}%`);
    bind('fov-slider', 'fov', (v) => Math.round(v), 'fov-val', (v) => `${v}°`);
    const dbg = $('debug-check');
    if (dbg) {
      dbg.checked = !!settings.showDebug;
      dbg.addEventListener('change', () => {
        settings.showDebug = dbg.checked;
        onChange('showDebug', dbg.checked);
      });
    }
  }
}
