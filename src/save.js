// -----------------------------------------------------------------------------
// LocalStorage persistence helpers with defensive error handling.
// -----------------------------------------------------------------------------

import { SAVE_KEY, SETTINGS_KEY, DEFAULT_RENDER_DISTANCE } from './config.js';

export const DEFAULT_SETTINGS = {
  renderDistance: DEFAULT_RENDER_DISTANCE,
  sensitivity: 1.0,
  volume: 0.55,
  fov: 72,
  showDebug: false,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Could not save settings', e);
  }
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.seed !== 'number') return null;
    return data;
  } catch (e) {
    console.warn('Save file is corrupt', e);
    return null;
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return { ok: true };
  } catch (e) {
    console.error('Save failed', e);
    return { ok: false, error: e };
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
    return true;
  } catch (e) {
    console.warn('Could not clear save', e);
    return false;
  }
}

export function saveSummary(save) {
  if (!save) return null;
  const date = save.savedAt ? new Date(save.savedAt) : null;
  const hours = date ? Math.max(0, Math.floor((Date.now() - date.getTime()) / 3600000)) : 0;
  let when = 'just now';
  if (date) {
    if (hours >= 24) when = `${Math.floor(hours / 24)}d ago`;
    else if (hours >= 1) when = `${hours}h ago`;
    else when = 'recently';
  }
  return {
    seed: save.seed,
    mode: save.mode || 'survival',
    when,
    edits: save.edits ? save.edits.length : 0,
    health: save.health,
  };
}
