// -----------------------------------------------------------------------------
// Inventory: 9 hotbar slots + 27 backpack slots, cursor stack logic.
// -----------------------------------------------------------------------------

import { MAX_STACK, APPLE_ID } from './config.js';
import { blockLabel } from './blocks.js';

export class Inventory {
  constructor() {
    this.slots = new Array(36).fill(null);
    this.selected = 0;
    this.cursor = null;
    this.version = 0;
  }

  touch() {
    this.version++;
  }

  getSlot(i) {
    return this.slots[i] || null;
  }

  selectedItem() {
    return this.slots[this.selected] || null;
  }

  addItem(id, count = 1) {
    let remaining = count;
    // Top up existing stacks first.
    for (let i = 0; i < 36 && remaining > 0; i++) {
      const s = this.slots[i];
      if (s && s.id === id && s.count < MAX_STACK) {
        const take = Math.min(MAX_STACK - s.count, remaining);
        s.count += take;
        remaining -= take;
      }
    }
    // Then fill empty slots, hotbar first.
    for (let i = 0; i < 36 && remaining > 0; i++) {
      if (!this.slots[i]) {
        const take = Math.min(MAX_STACK, remaining);
        this.slots[i] = { id, count: take };
        remaining -= take;
      }
    }
    if (remaining !== count) this.touch();
    return remaining;
  }

  countItem(id) {
    let n = 0;
    for (const s of this.slots) if (s && s.id === id) n += s.count;
    return n;
  }

  removeSelected(count = 1) {
    const s = this.slots[this.selected];
    if (!s) return 0;
    const take = Math.min(s.count, count);
    s.count -= take;
    if (s.count <= 0) this.slots[this.selected] = null;
    this.touch();
    return take;
  }

  consumeFromCursor(count = 1) {
    if (!this.cursor) return;
    this.cursor.count -= count;
    if (this.cursor.count <= 0) this.cursor = null;
    this.touch();
  }

  /** Handle a click on an inventory slot. Returns true when the UI changed. */
  clickSlot(index, button = 0, shift = false) {
    const slot = this.slots[index];
    const cursor = this.cursor;

    if (shift && !cursor && slot) {
      // Move a stack between hotbar and backpack.
      const targetRange = index < 9 ? [9, 36] : [0, 9];
      let remaining = slot.count;
      for (let i = targetRange[0]; i < targetRange[1] && remaining > 0; i++) {
        const t = this.slots[i];
        if (t && t.id === slot.id && t.count < MAX_STACK) {
          const take = Math.min(MAX_STACK - t.count, remaining);
          t.count += take;
          remaining -= take;
        }
      }
      for (let i = targetRange[0]; i < targetRange[1] && remaining > 0; i++) {
        if (!this.slots[i]) {
          this.slots[i] = { id: slot.id, count: remaining };
          remaining = 0;
        }
      }
      if (remaining !== slot.count) {
        if (remaining <= 0) this.slots[index] = null;
        else slot.count = remaining;
        this.touch();
        return true;
      }
      return false;
    }

    if (!cursor) {
      if (!slot) return false;
      if (button === 2) {
        const half = Math.ceil(slot.count / 2);
        this.cursor = { id: slot.id, count: half };
        slot.count -= half;
        if (slot.count <= 0) this.slots[index] = null;
      } else {
        this.cursor = slot;
        this.slots[index] = null;
      }
      this.touch();
      return true;
    }

    if (!slot) {
      if (button === 2) {
        this.slots[index] = { id: cursor.id, count: 1 };
        cursor.count -= 1;
        if (cursor.count <= 0) this.cursor = null;
      } else {
        this.slots[index] = cursor;
        this.cursor = null;
      }
      this.touch();
      return true;
    }

    if (slot.id === cursor.id) {
      if (button === 2) {
        if (slot.count < MAX_STACK) {
          slot.count++;
          cursor.count--;
          if (cursor.count <= 0) this.cursor = null;
        }
      } else {
        const take = Math.min(MAX_STACK - slot.count, cursor.count);
        slot.count += take;
        cursor.count -= take;
        if (cursor.count <= 0) this.cursor = null;
      }
      this.touch();
      return true;
    }

    // Different item: swap.
    this.slots[index] = cursor;
    this.cursor = slot;
    this.touch();
    return true;
  }

  serialize() {
    return {
      slots: this.slots.map((s) => (s ? { id: s.id, count: s.count } : null)),
      selected: this.selected,
    };
  }

  load(data) {
    if (!data || !Array.isArray(data.slots)) return;
    for (let i = 0; i < 36; i++) {
      const s = data.slots[i];
      this.slots[i] = s && typeof s.id === 'number' && s.count > 0
        ? { id: s.id, count: Math.min(MAX_STACK, s.count) }
        : null;
    }
    this.selected = Math.max(0, Math.min(8, data.selected | 0));
    this.cursor = null;
    this.touch();
  }
}

export function itemLabel(id) {
  if (id === APPLE_ID) return 'Apple';
  return blockLabel(id);
}

export function isFood(id) {
  return id === APPLE_ID;
}
