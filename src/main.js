// -----------------------------------------------------------------------------
// Voxelcraft â€” game bootstrap, state machine and main loop.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { DAY_LENGTH, APPLE_ID } from './config.js';
import { createWorldMaterials } from './materials.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Inventory } from './inventory.js';
import { B } from './blocks.js';
import { Interaction } from './interaction.js';
import { EntityManager } from './entities.js';
import { SkySystem } from './sky.js';
import { AudioManager } from './audio.js';
import { Particles } from './particles.js';
import { UI } from './ui.js';
import {
  loadSettings, saveSettings, loadSave, writeSave, clearSave, DEFAULT_SETTINGS,
} from './save.js';

import { Multiplayer, createRemoteAvatar } from './multiplayer.js';
import { clamp } from './utils.js';

const $ = (id) => document.getElementById(id);

// ---- Global singletons ------------------------------------------------------

const canvas = $('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
} catch (err) {
  console.error('WebGL unavailable', err);
  const status = $('loading-status');
  if (status) status.textContent = 'WebGL is not available in this browser.';
  const tagline = document.querySelector('.tagline');
  if (tagline) {
    tagline.textContent = 'WebGL is unavailable â€” try a different browser or enable hardware acceleration.';
    tagline.style.color = '#7a1f1f';
  }
  for (const id of ['btn-create', 'btn-continue']) {
    const button = $(id);
    if (button) button.disabled = true;
  }
}

const materials = createWorldMaterials();
const atlas = materials.atlas;

const audio = new AudioManager();
const settings = loadSettings();

const mp = new Multiplayer();
let mpMode = false; // true when playing in a multiplayer room
let mpSendAccum = 0;
const remoteAvatars = new Map(); // id -> group

const inventory = new Inventory();
inventory.mode = 'survival';

const ui = new UI({
  atlas,
  inventory,
  onSlotClick: (index, button, shift, inHotbar) => {
    const inv = ui.inventory;
    if (!inv) return;
    inv.clickSlot(index, button, shift, inHotbar);
    audio.click();
  },
  onCreativePick: (id) => {
    const inv = ui.inventory;
    if (!inv || inv.mode !== 'creative') return;
    inv.cursor = { id, count: id === APPLE_ID ? 16 : 64 };
    inv.touch();
    audio.click();
  },
  onSelectSlot: () => {
    audio.click();
  },
});
ui.syncSettings(settings);
ui.setMode('survival');
ui.setDebugVisible(settings.showDebug);
audio.setVolume(settings.volume);

// ---- Game state -------------------------------------------------------------

const input = {
  wish: new THREE.Vector3(),
  jump: false,
  sprint: false,
  flyUp: false,
  flyDown: false,
  left: false,
  right: false,
};

const keys = new Set();

let state = 'start'; // start | loading | playing | paused | inventory | settings | dead
let settingsReturn = 'start';
let world = null;
let player = null;
let interaction = null;
let entities = null;
let sky = null;
let particles = null;
let scene = null;
let camera = null;
let timeOfDay = 0.3;
let pointerLocked = false;
let pendingSave = loadSave();
let currentMode = 'survival';
let currentSeed = 0;
let lastSpaceTap = 0;
let footstepTimer = 0;
let autoSaveTimer = 0;
let waterHintShown = false;
let deathCause = '';

// A reusable camera and scene for the title screen (empty but valid).
scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd2ff);
camera = new THREE.PerspectiveCamera(settings.fov || 72, window.innerWidth / window.innerHeight, 0.05, 1200);
camera.rotation.order = 'YXZ';

// ---- Start screen -----------------------------------------------------------

function seedFromInput(raw) {
  const t = String(raw || '').trim();
  if (!t) return (Math.random() * 2147483647) | 0;
  if (/^-?\d+$/.test(t)) {
    const n = parseInt(t, 10);
    return Number.isFinite(n) ? n | 0 : 1;
  }
  let h = 2166136261 >>> 0;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function chooseMode(mode) {
  currentMode = mode === 'creative' ? 'creative' : 'survival';
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === currentMode);
  });
}

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    chooseMode(btn.dataset.mode);
    audio.ensure();
    audio.click();
  });
});

function refreshContinueButton() {
  const cont = $('btn-continue');
  if (!pendingSave) {
    cont.classList.add('hidden');
    ui.showSaveInfo(null);
    return;
  }
  cont.classList.remove('hidden');
  ui.showSaveInfo(pendingSave);
  const date = pendingSave.savedAt ? new Date(pendingSave.savedAt) : null;
  if (date) {
    const mins = Math.floor((Date.now() - date.getTime()) / 60000);
    let when = 'just now';
    if (mins >= 1440) when = `${Math.floor(mins / 1440)}d ago`;
    else if (mins >= 60) when = `${Math.floor(mins / 60)}h ago`;
    else if (mins >= 1) when = `${mins}m ago`;
    cont.textContent = `Continue World Â· ${pendingSave.mode === 'creative' ? 'Creative' : 'Survival'} Â· ${when}`;
  } else {
    cont.textContent = 'Continue Saved World';
  }
}

refreshContinueButton();

$('btn-create').addEventListener('click', () => {
  audio.ensure();
  audio.click();
  if (pendingSave && !window.confirm('Start a new world? Your saved world will be replaced.')) return;
  const seed = seedFromInput($('seed-input').value);
  startWorld({ seed, mode: currentMode });
});

$('btn-continue').addEventListener('click', () => {
  audio.ensure();
  audio.click();
  if (pendingSave) {
    startWorld({ seed: pendingSave.seed, mode: pendingSave.mode || 'survival', save: pendingSave });
  }
});

// ---- Multiplayer ------------------------------------------------------------
function mpName() {
  const v = (document.getElementById('mp-name')?.value || '').trim() || 'Player';
  try { localStorage.setItem('voxelcraft_mp_name', v); } catch {}
  return v;
}
try {
  const saved = localStorage.getItem('voxelcraft_mp_name');
  if (saved && document.getElementById('mp-name')) document.getElementById('mp-name').value = saved;
} catch {}
// Prefill server URL when on localhost
try {
  const srv = document.getElementById('mp-server');
  if (srv && !srv.value) {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      srv.value = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
    } else {
      srv.placeholder = 'wss://YOUR-SERVER.example.com (run server.mjs)';
    }
  }
} catch {}
function mpServer() {
  const v = (document.getElementById('mp-server')?.value || '').trim();
  if (v) return v;
  const host = location.hostname;
  if (!host || location.protocol === 'file:') return 'ws://127.0.0.1:8080';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

mp.onError = (msg) => { mpSetStatus(msg, true); ui.toast(msg, 'danger'); };
mp.onStatus = (msg) => { mpSetStatus(msg, false); };
mp.onChat = (m) => {
  if (m.system) mpLog(`* ${m.text}`);
  else mpLog(`${m.name}: ${m.text}`);
};
mp.onPlayerCount = () => { mpUpdateHUD(); };
mp.onBlock = (msg) => {
  if (!mpMode || !world) return;
  if (typeof msg.x !== 'number') return;
  world.setBlock(msg.x|0, msg.y|0, msg.z|0, msg.id|0, true);
};
mp.onJoined = (info) => {
  mp.name = mpName();
  mpSetStatus(info.host ? `Room created: ${info.code}` : `Joined room: ${info.code}`, false);
  startWorld({ seed: info.seed, mode: info.mode || 'survival', multiplayer: true, mpEdits: info.edits || [] });
};

document.getElementById('btn-host-room')?.addEventListener('click', async () => {
  audio.ensure(); audio.click();
  try {
    mpSetStatus('Connecting...');
    await mp.host(mpServer(), mpName(), seedFromInput($('seed-input').value), currentMode);
  } catch (e) {
    mpSetStatus(e.message || 'Could not connect.', true);
    ui.toast(e.message || 'Could not connect to multiplayer server.', 'danger');
  }
});

document.getElementById('btn-join-room')?.addEventListener('click', async () => {
  audio.ensure(); audio.click();
  const code = (document.getElementById('mp-code')?.value || '').trim().toUpperCase();
  if (!code) { mpSetStatus('Enter a room code.', true); return; }
  try {
    mpSetStatus('Connecting...');
    await mp.join(mpServer(), mpName(), code);
  } catch (e) {
    mpSetStatus(e.message || 'Could not connect.', true);
    ui.toast(e.message || 'Could not connect to multiplayer server.', 'danger');
  }
});

document.getElementById('btn-support')?.addEventListener('click', () => {
  audio.ensure(); audio.click();
  const url = localStorage.getItem('voxelcraft_support_url') || 'https://github.com/whovswho802-lang/voxelcraft';
  window.open(url, '_blank', 'noopener');
});

// skin color
try {
  const savedColor = localStorage.getItem('voxelcraft_skin_color');
  if (savedColor && document.getElementById('mp-color')) document.getElementById('mp-color').value = savedColor;
  document.getElementById('mp-color')?.addEventListener('input', (e) => {
    try { localStorage.setItem('voxelcraft_skin_color', e.target.value); } catch {}
  });
} catch {}

$('btn-start-settings').addEventListener('click', () => {
  settingsReturn = 'start';
  state = 'settings';
  ui.showSettings(true);
  audio.click();
});

$('btn-settings-close').addEventListener('click', closeSettings);
$('btn-settings-done').addEventListener('click', closeSettings);

function closeSettings() {
  ui.showSettings(false);
  audio.click();
  if (settingsReturn === 'pause') {
    state = 'paused';
    ui.showPause(true);
  } else {
    state = 'start';
  }
}

// ---- Settings ---------------------------------------------------------------

ui.bindSettings(settings, (key, value) => {
  if (key === 'renderDistance') {
    if (world) world.setRenderDistance(value);
    if (sky) sky.setRenderDistance(value);
  } else if (key === 'volume') {
    audio.setVolume(value);
  } else if (key === 'fov') {
    if (camera) {
      camera.fov = value;
      camera.updateProjectionMatrix();
    }
  } else if (key === 'showDebug') {
    ui.setDebugVisible(value);
  }
  saveSettings(settings);
});

// ---- World lifecycle --------------------------------------------------------

function mpSetStatus(text, isError = false) {
  const el = document.getElementById('mp-status');
  if (el) { el.textContent = text || ''; el.style.color = isError ? '#ff9b9b' : '#cfe8ff'; }
}

function mpLog(text) {
  const el = document.getElementById('mp-chat-log');
  if (!el) return;
  const line = document.createElement('div');
  line.textContent = text;
  el.appendChild(line);
  while (el.childNodes.length > 60) el.removeChild(el.firstChild);
  el.scrollTop = el.scrollHeight;
}

function mpUpdateHUD() {
  const hud = document.getElementById('mp-hud');
  if (!hud) return;
  if (!mpMode || !mp.code) { hud.classList.add('hidden'); return; }
  hud.classList.remove('hidden');
  const code = document.getElementById('mp-room-code');
  const count = document.getElementById('mp-player-count');
  if (code) code.textContent = mp.code;
  if (count) count.textContent = ` (${mp.playerCount} player${mp.playerCount === 1 ? '' : 's'})`;
}

function ensureRemoteAvatar(id) {
  let p = mp.players.get(id);
  if (!p) return null;
  if (remoteAvatars.has(id)) return remoteAvatars.get(id);
  const g = createRemoteAvatar(p.name || 'Player', p.color || '#3c8bd6');
  g.position.set(p.x, p.y, p.z);
  g.userData.target = new THREE.Vector3(p.x, p.y, p.z);
  g.userData.yaw = p.yaw || 0;
  g.userData.pitch = 0;
  scene.add(g);
  remoteAvatars.set(id, g);
  return g;
}

function removeRemoteAvatar(id) {
  const g = remoteAvatars.get(id);
  if (!g) return;
  if (scene) scene.remove(g);
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); });
  remoteAvatars.delete(id);
}

function syncRemoteAvatars(dt) {
  if (!mpMode) return;
  // add/update
  for (const [id, p] of mp.players) {
    const g = ensureRemoteAvatar(id);
    if (!g) continue;
    const target = p.target || g.userData.target;
    g.position.lerp(target, Math.min(1, dt * 12));
    // yaw smooth
    const yaw = p.lastYaw || 0;
    g.rotation.y = yaw;
    // simple walk bob
    const dx = target.x - g.position.x;
    const dz = target.z - g.position.z;
    const moving = (dx*dx+dz*dz) > 0.0005;
    g.userData.walk = (g.userData.walk || 0) + (moving ? dt * 8 : -dt * 8);
    g.userData.walk = Math.max(0, Math.min(1, g.userData.walk));
    const bob = Math.sin(performance.now() * 0.01) * 0.03 * g.userData.walk;
    g.position.y = g.position.y + bob * 0.1;
  }
  // remove stale
  for (const id of Array.from(remoteAvatars.keys())) {
    if (!mp.players.has(id)) removeRemoteAvatar(id);
  }
  mpUpdateHUD();
}

function disposeGame() {
  // remove remote avatars from scene (meshes disposed below by scene reset context)
  for (const [id, g] of remoteAvatars) {
    if (scene) scene.remove(g);
    g.traverse(o => { if (o.geometry) o.geometry.dispose?.(); if (o.material && o.material.dispose) { try{o.material.dispose();}catch{} } });
  }
  remoteAvatars.clear();

  if (interaction) {
    interaction.setEnabled(false);
    scene.remove(interaction.selection);
    scene.remove(interaction.crack);
    interaction.selection.geometry.dispose();
    interaction.crack.geometry.dispose();
  }
  if (entities) entities.dispose();
  if (particles) particles.dispose();
  if (world) world.dispose();
  if (sky) sky.dispose();
  scene = null;
  world = null;
  player = null;
  interaction = null;
  entities = null;
  sky = null;
  particles = null;
  input.left = false;
  input.right = false;
}

async function startWorld(opts) {
  if (state === 'loading') return;
  if (!renderer) return;
  state = 'loading';
  disposeGame();
  ui.showStart(false);
  ui.hideDeath();
  ui.showPause(false);
  ui.showInventory(false);
  ui.showSettings(false);
  ui.showHUD(false);
  ui.showLoading(true);
  ui._tipSet = false;
  ui.setLoading(0, 'Preparing worldâ€¦');

  const save = opts.save || null;
  mpMode = !!opts.multiplayer;
  currentMode = opts.mode === 'creative' ? 'creative' : 'survival';
  currentSeed = (opts.seed | 0) || 1;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd2ff);
  camera = new THREE.PerspectiveCamera(settings.fov || 72, window.innerWidth / window.innerHeight, 0.05, 1200);
  camera.rotation.order = 'YXZ';

  // Fresh per-world inventory (loaded from save afterwards).
  const inv = new Inventory();
  inv.mode = currentMode;
  if (save && save.inventory) {
    inv.load(save.inventory);
  } else if (currentMode === 'survival') {
    // A small starter kit so a fresh survival world is immediately playable.
    inv.addItem(B.PLANKS, 24);
    inv.addItem(B.COBBLE, 16);
    inv.addItem(B.GLASS, 8);
    inv.addItem(APPLE_ID, 3);
  }
  ui.inventory = inv;
  ui.inventory.mode = currentMode;

  world = new World(scene, materials, currentSeed, settings);
  world.ingestEdits(save ? save.edits : null);
  if (mpMode && Array.isArray(opts.mpEdits) && opts.mpEdits.length) {
    world.ingestEdits(opts.mpEdits);
  }

  // Seed spawn point before generating so we only load chunks near it.
  let spawn;
  if (save && save.player && typeof save.player.x === 'number') {
    spawn = { x: save.player.x, y: save.player.y, z: save.player.z, h: Math.floor(save.player.y) };
  } else {
    spawn = world.generator.findSpawn(8, 8);
  }

  player = new Player(spawn, currentMode);
  if (save && save.player) player.load(save.player);
  player.callbacks.onDamage = (amount, cause) => {
    audio.hurt();
    ui.setDamageFlash(Math.min(0.65, 0.22 + amount * 0.06));
    if (cause === 'fall') ui.toast(`Ouch! Took ${amount} fall damage`, 'danger');
  };
  player.callbacks.onDeath = (cause) => onDeath(cause);
  player.callbacks.onSplash = () => audio.splash();
  player.callbacks.onLand = () => audio.jump();

  sky = new SkySystem(scene, materials, settings.renderDistance);
  particles = new Particles(scene, 110);
  entities = new EntityManager(scene, world, audio);
  interaction = new Interaction({
    scene, world, player, inventory: inv, materials, ui, audio, particles,
    onBlockChange: (x, y, z, id) => { if (mpMode) mp.sendBlock(x, y, z, id); },
  });
  timeOfDay = typeof save?.timeOfDay === 'number' ? save.timeOfDay : 0.3;

  try {
    const cx = Math.floor(spawn.x / 16);
    const cz = Math.floor(spawn.z / 16);
    const radius = Math.min(4, Math.max(2, settings.renderDistance));
    await world.generateInitial(cx, cz, radius, (p, status) => ui.setLoading(p, status));
    ui.setLoading(0.98, 'Spawningâ€¦');

    // Snap the player onto solid ground now that we have real blocks.
    if (!save || !save.player) {
      const ground = world.findGround(spawn.x, spawn.z);
      if (ground > 0) {
        player.pos.set(spawn.x, ground + 1.05, spawn.z);
        player.spawnPoint.copy(player.pos);
      }
    }
    if (player.pos.y < 2) player.pos.y = 30;
    player.fallStart = player.pos.y;

    entities.populate(player.pos, 8);
    sky.setUnderwater(false);
    updateCamera(0);

    ui.setLoading(1, 'Ready');
    await new Promise((r) => setTimeout(r, 180));
  } catch (err) {
    console.error('World generation failed', err);
    ui.setLoading(0.15, 'Could not generate world â€” see console');
    state = 'start';
    ui.showLoading(false);
    ui.showStart(true);
    return;
  }

  ui.setLoading(0, '');
  $('loading-tip').textContent = '';
  ui._tipSet = false;
  ui.showLoading(false);
  ui.showHUD(true);
  ui.setMode(currentMode);
  ui.setTime(timeOfDay);
  ui.refresh(true);
  ui.setLookHint(!touchMode, touchMode ? '' : 'Click to play');
  ui.setCrosshair(false);

  state = 'playing';
  autoSaveTimer = 0;
  footstepTimer = 0;
  waterHintShown = false;
  updateHUDStatic();
  if (!mpMode) saveGame(true);
  if (currentMode === 'creative') ui.toast('Creative mode: F to fly, E opens block palette', 'info');
  if (mpMode) {
    mpUpdateHUD();
    mpLog(`Joined room ${mp.code}.`);
    ui.toast(`Multiplayer room: ${mp.code}`, 'success');
    mp.sendState(player);
  } else {
    mpUpdateHUD();
  }
  requestLock();
}

// ---- Saving -----------------------------------------------------------------

function buildSaveData() {
  if (!world || !player) return null;
  return {
    version: 1,
    seed: currentSeed,
    mode: currentMode,
    savedAt: Date.now(),
    timeOfDay,
    player: player.serialize(),
    inventory: ui.inventory.serialize(),
    edits: world.exportEdits(),
  };
}

function saveGame(silent = false) {
  if (!world || !player) return false;
  if (mpMode) return false;
  const data = buildSaveData();
  if (!data) return false;
  const result = writeSave(data);
  if (result.ok) {
    pendingSave = data;
    if (!silent) ui.toast('World saved', 'success');
    refreshContinueButton();
  } else {
    ui.toast('Could not save â€” storage is full', 'danger');
  }
  return result.ok;
}

setInterval(() => {
  if (state === 'playing' || state === 'paused' || state === 'inventory') {
    saveGame(true);
  }
}, 25000);

window.addEventListener('beforeunload', () => {
  if (world && player) saveGame(true);
});

// ---- Pause / resume ---------------------------------------------------------

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  input.left = false;
  input.right = false;
  keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  saveGame(true);
  const info = world.getSnapshotStats();
  ui.setPauseSub(`Seed ${currentSeed} Â· ${currentMode === 'creative' ? 'Creative' : 'Survival'} Â· ${info.edits} blocks changed`);
  ui.showPause(true);
  ui.setLookHint(false);
  ui.setCrosshair(false);
  document.body.classList.add('paused');
}

function resumeGame() {
  if (state !== 'paused' && state !== 'inventory') return;
  ui.showPause(false);
  ui.showInventory(false);
  ui.showSettings(false);
  ui.hideDeath();
  state = 'playing';
  ui.setLookHint(!touchMode, touchMode ? '' : 'Click to play');
  document.body.classList.remove('paused');
  requestLock();
}

$('btn-resume').addEventListener('click', () => {
  audio.ensure();
  audio.click();
  resumeGame();
});

$('btn-save').addEventListener('click', () => {
  audio.click();
  saveGame(false);
});

$('btn-pause-settings').addEventListener('click', () => {
  settingsReturn = 'pause';
  state = 'settings';
  ui.showPause(false);
  ui.showSettings(true);
  audio.click();
});

$('btn-quit').addEventListener('click', () => {
  audio.click();
  saveGame(true);
  quitToTitle();
});

$('btn-reset').addEventListener('click', () => {
  audio.click();
  const ok = window.confirm('Reset this world? All your builds and items will be lost.');
  if (!ok) return;
  clearSave();
  pendingSave = null;
  quitToTitle(true);
  ui.toast('World reset', 'info');
});

function quitToTitle(fromReset = false) {
  if (!fromReset) saveGame(true);
  if (mpMode) { mp.disconnect(); mpMode = false; mpUpdateHUD(); mpSetStatus('Disconnected.'); }
  state = 'start';
  if (document.pointerLockElement) document.exitPointerLock();
  disposeGame();
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd2ff);
  camera = new THREE.PerspectiveCamera(settings.fov || 72, window.innerWidth / window.innerHeight, 0.05, 1200);
  ui.showHUD(false);
  ui.showPause(false);
  ui.showInventory(false);
  ui.showSettings(false);
  ui.hideDeath();
  ui.showLoading(false);
  ui.showStart(true);
  if (!fromReset) pendingSave = loadSave();
  refreshContinueButton();
  document.body.classList.remove('paused');
}

// ---- Inventory --------------------------------------------------------------

function openInventory() {
  if (state !== 'playing' && state !== 'paused') return;
  state = 'inventory';
  input.left = false;
  input.right = false;
  keys.clear();
  ui.showPause(false);
  ui.inventory.mode = currentMode;
  ui.showInventory(true);
  ui.setLookHint(false);
  ui.setCrosshair(false);
  if (document.pointerLockElement) document.exitPointerLock();
  document.body.classList.add('paused');
}

function closeInventory() {
  const inv = ui.inventory;
  if (inv.cursor) {
    const left = inv.addItem(inv.cursor.id, inv.cursor.count);
    if (left > 0) ui.toast('Inventory full â€” some items were lost', 'danger');
    inv.cursor = null;
    inv.touch();
  }
  ui.showInventory(false);
  ui.setItemTooltip('');
  document.body.classList.remove('paused');
  state = 'playing';
  ui.setLookHint(!touchMode, touchMode ? '' : 'Click to play');
  requestLock();
}

$('btn-inv-close').addEventListener('click', closeInventory);
$('btn-inv-done').addEventListener('click', closeInventory);

// ---- Death ------------------------------------------------------------------

function onDeath(cause) {
  deathCause = cause || 'hurt';
  state = 'dead';
  input.left = false;
  input.right = false;
  keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  audio.death();
  ui.setCrosshair(false);
  ui.setLookHint(false);
  ui.showDeath(deathCause);
  saveGame(true);
}

$('btn-respawn').addEventListener('click', () => {
  audio.ensure();
  audio.click();
  ui.hideDeath();
  if (!player) return;
  const spawn = player.spawnPoint.clone();
  // Make sure the spawn chunk exists and the player lands on the surface.
  world.ensureChunkAt(spawn.x, spawn.z);
  const ground = world.findGround(spawn.x, spawn.z);
  if (ground > 0) spawn.y = ground + 1.05;
  player.respawn(spawn);
  state = 'playing';
  ui.setLookHint(!touchMode, touchMode ? '' : 'Click to play');
  requestLock();
});

$('btn-death-quit').addEventListener('click', () => {
  audio.click();
  saveGame(true);
  quitToTitle();
});

// ---- Pointer lock -----------------------------------------------------------

const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
let touchMode = isTouch;
window.addEventListener('touchstart', () => { if (!touchMode) { touchMode = true; const el=document.getElementById('touch-controls'); if(el&&state==='playing') el.classList.add('active'); } }, { passive: true });

function setTouchControlsVisible(on) {
  const el = document.getElementById('touch-controls');
  if (!el) return;
  el.classList.toggle('active', !!on);
}

function requestLock() {
  if (state !== 'playing') return;
  if (touchMode) {
    ui.setLookHint(false);
    ui.setCrosshair(true);
    return;
  }
  if (document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock?.();
    if (p && p.catch) p.catch(() => {});
  } catch {
    // Pointer lock can be refused (permissions, unsupported context). The
    // "Click to play" hint stays visible and the user can try again.
  }
}

canvas.addEventListener('click', () => {
  audio.ensure();
  if (state === 'playing' && !pointerLocked) requestLock();
});

// Touch: tap to start when paused/playing but not locked
canvas.addEventListener('touchstart', (e) => {
  if (!touchMode) return;
  if (state === 'playing') { audio.ensure(); ui.setLookHint(false); ui.setCrosshair(true); }
}, { passive: true });

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) {
    if (state === 'playing') {
      ui.setLookHint(false);
      ui.setCrosshair(true);
    }
  } else {
    input.left = false;
    input.right = false;
    input.jump = false;
    if (state === 'playing') {
      if (touchMode) {
        // no pointer lock on touch; keep playing
        ui.setCrosshair(true);
        ui.setLookHint(false);
      } else {
        pauseGame();
      }
    } else if (state !== 'loading') {
      ui.setCrosshair(false);
    }
  }
});

document.addEventListener('pointerlockerror', () => {
  if (state === 'playing') ui.setLookHint(true, 'Click to play');
});

// ---- Input ------------------------------------------------------------------

const BLOCK_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight',
  'KeyE', 'KeyF', 'KeyQ', 'F3', 'Escape',
]);

document.addEventListener('keydown', (e) => {
  if (e.code === 'F3') e.preventDefault();
  if (state === 'start' || state === 'loading') return;

  if (e.repeat) {
    if (BLOCK_KEYS.has(e.code)) e.preventDefault();
    return;
  }

  if (state === 'inventory') {
    if (e.code === 'Escape' || e.code === 'KeyE') {
      e.preventDefault();
      closeInventory();
    }
    return;
  }

  if (state === 'settings') {
    if (e.code === 'Escape') {
      e.preventDefault();
      closeSettings();
    }
    return;
  }

  if (state === 'dead') return;

  if (state === 'paused') {
    if (e.code === 'Escape') {
      e.preventDefault();
      resumeGame();
    }
    return;
  }

  if (state !== 'playing') return;

  if (e.code === 'KeyE') {
    e.preventDefault();
    openInventory();
    return;
  }
  if (e.code === 'Escape') {
    e.preventDefault();
    pauseGame();
    return;
  }
  if (e.code === 'F3') {
    e.preventDefault();
    settings.showDebug = !settings.showDebug;
    saveSettings(settings);
    ui.setDebugVisible(settings.showDebug);
    return;
  }
  if (e.code === 'KeyF') {
    if (currentMode === 'creative' && player) {
      const flying = player.toggleFly();
      ui.toast(flying ? 'Flight enabled' : 'Flight disabled', 'info');
      audio.click();
    }
    return;
  }
  if (e.code.startsWith('Digit')) {
    const n = parseInt(e.code.slice(5), 10);
    if (n >= 1 && n <= 9) {
      ui.selectSlot(n - 1);
      return;
    }
  }
  if (e.code === 'Space') {
    if (currentMode === 'creative' && player && !document.pointerLockElement) {
      // handled once locked; still record tap
    }
    const now = performance.now();
    if (currentMode === 'creative' && player && now - lastSpaceTap < 280 && !player.flying) {
      player.toggleFly();
      ui.toast('Flight enabled', 'info');
    }
    lastSpaceTap = now;
  }

  keys.add(e.code);
  if (BLOCK_KEYS.has(e.code) && document.pointerLockElement) e.preventDefault();
});

document.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') input.jump = false;
});

window.addEventListener('blur', () => {
  keys.clear();
  input.left = false;
  input.right = false;
});

document.addEventListener('mousedown', (e) => {
  if (state !== 'playing' || !pointerLocked) return;
  if (e.button === 0) {
    input.left = true;
  } else if (e.button === 2) {
    input.right = true;
    interaction.onMouseDown(2);
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 0) input.left = false;
  else if (e.button === 2) input.right = false;
});

document.addEventListener('mousemove', (e) => {
  if (state !== 'playing' || !pointerLocked || !player) return;
  const sens = (settings.sensitivity || 1) * 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch -= e.movementY * sens;
  const lim = Math.PI / 2 - 0.015;
  player.pitch = clamp(player.pitch, -lim, lim);
});

document.addEventListener('wheel', (e) => {
  if (state !== 'playing' || !pointerLocked) return;
  e.preventDefault();
  ui.cycleSlot(e.deltaY > 0 ? 1 : -1);
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (state === 'playing') e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => {
  if (state === 'playing') e.preventDefault();
});

// ---- Camera / HUD helpers ---------------------------------------------------

function updateCamera(dt) {
  if (!player) return;
  const eye = player.getEyePosition();
  camera.position.copy(eye);
  camera.rotation.set(player.pitch, player.yaw, player.bobRoll);
  void dt;
}

function updateHUDStatic() {
  if (!player) return;
  ui.setMode(currentMode);
  ui.setTime(timeOfDay);
  ui.updateVitals(player);
  ui.refresh();
}

// ---- Main loop --------------------------------------------------------------

let lastFrame = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
let fps = 60;
let debugAccum = 0;

// ---- Touch / Gamepad state --------------------------------------------------
const touchState = { moveX: 0, moveY: 0, lookDx: 0, lookDy: 0, jump: false, mine: false, place: false };
let gamepadLookX = 0, gamepadLookY = 0;

function updateInput() {
  if (!player) return;
  const gp = getGamepad();

  input.jump = keys.has('Space') || touchState.jump || !!(gp && gp.buttons[0]?.pressed);
  input.sprint = ((keys.has('ShiftLeft') || keys.has('ShiftRight')) && !player.flying) || !!(gp && (gp.buttons[10]?.pressed || (gp.axes[2]*gp.axes[2]+gp.axes[3]*gp.axes[3]) < 0 && false));
  input.flyUp = keys.has('Space') || touchState.jump || !!(gp && gp.buttons[0]?.pressed);
  input.flyDown = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('ControlLeft') || !!(gp && gp.buttons[1]?.pressed);

  let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  let r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  // touch joystick: moveY negative = forward
  f += -touchState.moveY;
  r += touchState.moveX;
  // gamepad left stick
  if (gp) {
    const ax = Math.abs(gp.axes[0]) > 0.18 ? gp.axes[0] : 0;
    const ay = Math.abs(gp.axes[1]) > 0.18 ? gp.axes[1] : 0;
    r += ax;
    f += -ay;
    // right stick look
    const rx = Math.abs(gp.axes[2]) > 0.18 ? gp.axes[2] : 0;
    const ry = Math.abs(gp.axes[3]) > 0.18 ? gp.axes[3] : 0;
    const lookSpeed = 2.2 * (1/60);
    player.yaw -= rx * lookSpeed;
    player.pitch -= ry * lookSpeed;
    const lim = Math.PI / 2 - 0.015;
    player.pitch = clamp(player.pitch, -lim, lim);
    // triggers/buttons
    if (gp.buttons[7] && gp.buttons[7].value > 0.3) input.left = true;
    if (gp.buttons[6] && gp.buttons[6].value > 0.3) { if (!input.right) interaction.onMouseDown(2); input.right = true; }
  }

  input.wish.set(0, 0, 0);
  if (Math.abs(f) > 0.001 || Math.abs(r) > 0.001) {
    const sin = Math.sin(player.yaw);
    const cos = Math.cos(player.yaw);
    // forward = (-sin, 0, -cos), right = (cos, 0, -sin)
    input.wish.x = -sin * f + cos * r;
    input.wish.z = -cos * f - sin * r;
    const len = input.wish.length();
    if (len > 1) input.wish.multiplyScalar(1 / len);
  }
}

function getGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) { if (p) return p; }
  return null;
}

function tick(dt) {
  const playing = state === 'playing';
  const inWorld = world && player;

  if (playing && inWorld) {
    updateInput();

    // Touch look
    if (touchMode && player && (touchState.lookDx || touchState.lookDy)) {
      const sens = (settings.sensitivity || 1) * 0.0042;
      player.yaw -= touchState.lookDx * sens;
      player.pitch -= touchState.lookDy * sens;
      const lim = Math.PI / 2 - 0.015;
      player.pitch = clamp(player.pitch, -lim, lim);
      touchState.lookDx = 0;
      touchState.lookDy = 0;
    }
    // Touch mine/place
    if (touchMode) {
      if (touchState.mine) { input.left = true; }
      if (touchState.place && !input.right) { interaction.onMouseDown(2); input.right = true; }
      if (!touchState.place && ! (getGamepad() && getGamepad().buttons[6] && getGamepad().buttons[6].value > 0.3)) {
        // only clear right if touch released it (and no gamepad)
        if (!keys.has('MouseRight')) { /* managed below */ }
      }
    }

    // Safety: never let the player fall out of streamed chunks.
    const pcx = Math.floor(player.pos.x) >> 4;
    const pcz = Math.floor(player.pos.z) >> 4;
    if (!world.getChunk(pcx, pcz)) world.ensureChunkAt(player.pos.x, player.pos.z);

    player.update(dt, world, input);
    updateCamera(dt);

    world.update(dt, player.pos);
    const locked = document.pointerLockElement === canvas;
    interaction.update(dt, locked, input);
    entities.update(dt, player.pos, true);
    particles.update(dt);

    // Multiplayer sync
    if (mpMode) {
      syncRemoteAvatars(dt);
      mpSendAccum += dt;
      if (mpSendAccum >= 0.08) {
        mpSendAccum = 0;
        mp.sendState(player);
      }
    }

    sky.setUnderwater(player.headInWater);
    ui.setUnderwater(player.headInWater);

    if (player.headInWater && !waterHintShown) {
      waterHintShown = true;
      ui.toast('Underwater â€” swim up with Space', 'info');
    }
    if (!player.headInWater) waterHintShown = false;

    // Footsteps
    if (player.onGround && player.walkSpeed > 1.1 && !player.inWater) {
      footstepTimer -= dt * (player.walkSpeed / 4.4);
      if (footstepTimer <= 0) {
        footstepTimer = 0.42;
        audio.step();
        interaction.footstep(world, player);
      }
    } else {
      footstepTimer = Math.min(footstepTimer, 0.12);
    }

    timeOfDay = (timeOfDay + dt / DAY_LENGTH) % 1;
    sky.update(dt, timeOfDay, camera.position, player.pos);
    ui.setTime(timeOfDay);
    ui.updateVitals(player);
    ui.refresh();

    // Auto-save timer (also handled by interval; this keeps it game-time based).
    autoSaveTimer += dt;
    if (autoSaveTimer > 25) {
      autoSaveTimer = 0;
      saveGame(true);
    }

    // Debug overlay
    debugAccum += dt;
    if (settings.showDebug && debugAccum > 0.18) {
      debugAccum = 0;
      const c = world.getChunk(pcx, pcz);
      const stats = world.getSnapshotStats();
      const py = player.pos;
      ui.setDebug(
        `Voxelcraft ${fps.toFixed(0)} fps\n`
        + `XYZ  ${py.x.toFixed(1)} / ${py.y.toFixed(1)} / ${py.z.toFixed(1)}\n`
        + `Chunk ${pcx}, ${pcz}${c ? '' : ' (unloaded!)'}\n`
        + `Chunks ${stats.chunks}  Â·  Tris ${(stats.triangles / 1000).toFixed(1)}k\n`
        + `Edits ${stats.edits}  Â·  Animals ${entities.animals.length}\n`
        + `Time ${(timeOfDay * 24).toFixed(1)}h  Â·  Mode ${currentMode}${player.flying ? ' Â· flying' : ''}\n`
        + `Draws ${renderer.info.render.calls}`,
      );
    }

    if (touchMode) {
      ui.setLookHint(false);
      ui.setCrosshair(true);
    } else if (document.pointerLockElement !== canvas) {
      ui.setLookHint(!touchMode, touchMode ? '' : 'Click to play');
      ui.setCrosshair(false);
    } else {
      ui.setLookHint(false);
      ui.setCrosshair(true);
    }
  } else if (world && player) {
    // Freeze the world but keep visuals consistent.
    updateCamera(dt);
  }

  if (renderer) renderer.render(scene, camera);
}

function animate(now) {
  requestAnimationFrame(animate);
  const dtRaw = (now - lastFrame) / 1000;
  lastFrame = now;
  const dt = Math.min(0.05, Math.max(0.0001, dtRaw));

  fpsAccum += dtRaw;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    fps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
  }

  try {
    tick(dt);
  } catch (err) {
    console.error('Frame error', err);
  }
}

// ---- Resize -----------------------------------------------------------------

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
  }
  if (camera) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

window.addEventListener('resize', onResize);

// ---- Touch controls wiring -------------------------------------------------
function initTouchControls() {
  const controls = document.getElementById('touch-controls');
  const joyZone = document.getElementById('joy-zone');
  const joyStick = document.getElementById('joy-stick');
  const look = document.getElementById('touch-look');
  if (!controls) return;

  function showForState() {
    const show = touchMode && (state === 'playing');
    controls.classList.toggle('active', show);
  }
  setInterval(showForState, 250);

  // Joystick
  let joyId = null; let joyCx = 0; let joyCy = 0;
  function joyReset() {
    joyId = null; touchState.moveX = 0; touchState.moveY = 0;
    if (joyStick) joyStick.style.transform = 'translate(0px,0px)';
  }
  if (joyZone) {
    joyZone.addEventListener('pointerdown', (e) => {
      if (!touchMode || state !== 'playing') return;
      joyId = e.pointerId; joyZone.setPointerCapture(e.pointerId);
      const r = joyZone.getBoundingClientRect();
      joyCx = r.left + r.width/2; joyCy = r.top + r.height/2;
      e.preventDefault();
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      const dx = e.clientX - joyCx;
      const dy = e.clientY - joyCy;
      const max = 48;
      const len = Math.hypot(dx,dy) || 1;
      const cl = Math.min(len, max);
      const nx = dx/len*cl, ny = dy/len*cl;
      if (joyStick) joyStick.style.transform = `translate(${nx}px,${ny}px)`;
      touchState.moveX = nx / max;
      touchState.moveY = ny / max;
      e.preventDefault();
    });
    const joyEnd = (e) => { if (e.pointerId === joyId) joyReset(); };
    joyZone.addEventListener('pointerup', joyEnd);
    joyZone.addEventListener('pointercancel', joyEnd);
  }

  // Look drag
  let lookId = null; let lastLX = 0; let lastLY = 0;
  if (look) {
    look.addEventListener('pointerdown', (e) => {
      if (!touchMode || state !== 'playing') return;
      // ignore if on buttons area
      lookId = e.pointerId; lastLX = e.clientX; lastLY = e.clientY;
      look.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      touchState.lookDx += (e.clientX - lastLX);
      touchState.lookDy += (e.clientY - lastLY);
      lastLX = e.clientX; lastLY = e.clientY;
      e.preventDefault();
    });
    const lookEnd = (e) => { if (e.pointerId === lookId) { lookId = null; } };
    look.addEventListener('pointerup', lookEnd);
    look.addEventListener('pointercancel', lookEnd);
  }

  function bindHold(id, onDown, onUp) {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('active'); onDown(); };
    const up = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('active'); onUp(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  bindHold('tbtn-jump', () => { touchState.jump = true; }, () => { touchState.jump = false; });
  bindHold('tbtn-mine', () => { touchState.mine = true; input.left = true; }, () => { touchState.mine = false; input.left = false; });
  bindHold('tbtn-place', () => { touchState.place = true; }, () => { touchState.place = false; input.right = false; });

  document.getElementById('tbtn-fly')?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (currentMode === 'creative' && player) { player.toggleFly(); ui.toast(player.flying ? 'Flight enabled' : 'Flight disabled', 'info'); }
  });
  document.getElementById('tbtn-inv')?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (state === 'playing') openInventory(); else if (state === 'inventory') closeInventory();
  });
  document.getElementById('tbtn-pause')?.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame();
  });
}

// ---- Boot -------------------------------------------------------------------

chooseMode('survival');
ui.showHUD(false);
ui.setCrosshair(false);
initTouchControls();
requestAnimationFrame(animate);

// Friendly keyboard shortcut on the start screen: Enter creates a world.
document.addEventListener('keydown', (e) => {
  if (state === 'start' && e.code === 'Enter' && document.activeElement?.tagName !== 'INPUT') {
    $('btn-create').click();
  }
});

// Expose a tiny debug handle for the console / automated checks.
window.voxelcraft = {
  get state() { return state; },
  get world() { return world; },
  get player() { return player; },
  get inventory() { return ui.inventory; },
  get interaction() { return interaction; },
  get entities() { return entities; },
  get camera() { return camera; },
  get renderer() { return renderer; },
  get sky() { return sky; },
  get settings() { return settings; },
  get timeOfDay() { return timeOfDay; },
  setTime: (t) => {
    timeOfDay = ((Number(t) || 0) % 1 + 1) % 1;
    if (ui) ui.setTime(timeOfDay);
  },
  save: () => saveGame(false),
  start: (seed = 12345, mode = 'survival') => startWorld({ seed, mode }),
  resume: resumeGame,
  pause: pauseGame,
};
