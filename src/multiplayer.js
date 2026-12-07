import * as THREE from 'three';

export class Multiplayer {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.code = null;
    this.id = null;
    this.isHost = false;
    this.seed = null;
    this.mode = 'survival';
    this.players = new Map(); // id -> {id,name,x,y,z,yaw,pitch,mesh,nametag,target}
    this.pendingEdits = [];
    this.onStatus = null;
    this.onJoined = null;
    this.onError = null;
    this.onChat = null;
    this.onBlock = null;
    this.onPlayerCount = null;
    this._sendTimer = 0;
  }

  get playerCount() { return this.players.size + (this.connected ? 1 : 0); }

  serverUrl() {
    // Allow override via query ?server=ws://...
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    // If served from file:// or github pages static, default to localhost
    const host = location.hostname;
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${location.host}`;
    }
    // On GH pages or other static host, try same host first (won't work) - user must set
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  connect(url) {
    return new Promise((resolve, reject) => {
      try { if (this.ws) this.ws.close(); } catch {}
      let ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      this.ws = ws;
      let opened = false;
      const to = setTimeout(() => { if (!opened) { try{ws.close();}catch{} reject(new Error('Connection timed out')); } }, 6000);
      ws.addEventListener('open', () => { opened = true; clearTimeout(to); this.connected = true; resolve(); });
      ws.addEventListener('error', () => { if (!opened) { clearTimeout(to); reject(new Error('Could not connect to multiplayer server')); } });
      ws.addEventListener('close', () => {
        this.connected = false;
        this.onStatus?.('Disconnected from multiplayer server.');
      });
      ws.addEventListener('message', (ev) => this._onMessage(ev));
    });
  }

  getColor() {
    try { return localStorage.getItem('voxelcraft_skin_color') || '#3c8bd6'; } catch { return '#3c8bd6'; }
  }

  async host(serverUrl, name, seed, mode) {
    await this.connect(serverUrl);
    this._send({ type: 'host', name, seed, mode, color: this.getColor() });
  }

  async join(serverUrl, name, code) {
    await this.connect(serverUrl);
    this._send({ type: 'join', name, code, color: this.getColor() });
  }

  disconnect() {
    try { if (this.ws) this.ws.close(); } catch {}
    this.ws = null;
    this.connected = false;
    this.code = null;
    this.id = null;
    this.isHost = false;
    this.players.clear();
    this.pendingEdits = [];
  }

  _send(obj) {
    const ws = this.ws;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  sendState(player) {
    if (!this.connected) return;
    this._send({ type: 'state', x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, pitch: player.pitch, color: this.getColor() });
  }

  sendBlock(x, y, z, id) {
    if (!this.connected) return;
    this._send({ type: 'block', x, y, z, id });
  }

  sendChat(text) {
    if (!this.connected) return;
    this._send({ type: 'chat', text });
  }

  _onMessage(ev) {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'hosted') {
      this.code = msg.code;
      this.id = msg.id;
      this.isHost = true;
      this.seed = msg.seed;
      this.mode = msg.mode;
      this.players.clear();
      for (const p of (msg.players || [])) {
        if (p.id !== this.id) this.players.set(p.id, { ...p, target: new THREE.Vector3(p.x,p.y,p.z), lastYaw: p.yaw||0, lastPitch: p.pitch||0 });
      }
      this.onJoined?.({ code: this.code, id: this.id, seed: this.seed, mode: this.mode, host: true, edits: [] });
      this.onPlayerCount?.(this.playerCount);
      return;
    }

    if (msg.type === 'joined') {
      this.code = msg.code;
      this.id = msg.id;
      this.isHost = false;
      this.seed = msg.seed;
      this.mode = msg.mode;
      this.players.clear();
      for (const p of (msg.players || [])) {
        if (p.id !== this.id) this.players.set(p.id, { ...p, target: new THREE.Vector3(p.x,p.y,p.z), lastYaw: p.yaw||0, lastPitch: p.pitch||0 });
      }
      this.pendingEdits = Array.isArray(msg.edits) ? msg.edits : [];
      this.onJoined?.({ code: this.code, id: this.id, seed: this.seed, mode: this.mode, host: false, edits: this.pendingEdits });
      this.onPlayerCount?.(this.playerCount);
      return;
    }

    if (msg.type === 'error') {
      this.onError?.(msg.message || 'Multiplayer error');
      return;
    }

    if (msg.type === 'player_joined') {
      const p = msg.player;
      if (!p || p.id === this.id) return;
      this.players.set(p.id, { ...p, target: new THREE.Vector3(p.x,p.y,p.z), lastYaw: p.yaw||0, lastPitch: p.pitch||0 });
      this.onChat?.({ system: true, text: `${p.name} joined the room.` });
      this.onPlayerCount?.(this.playerCount);
      return;
    }

    if (msg.type === 'player_left') {
      const p = this.players.get(msg.id);
      if (p) {
        this.onChat?.({ system: true, text: `${p.name} left the room.` });
        this.players.delete(msg.id);
        this.onPlayerCount?.(this.playerCount);
      }
      return;
    }

    if (msg.type === 'host_changed') {
      this.isHost = msg.hostId === this.id;
      this.onChat?.({ system: true, text: this.isHost ? 'You are now the host.' : 'Host changed.' });
      return;
    }

    if (msg.type === 'state') {
      const p = this.players.get(msg.id);
      if (!p) return;
      p.target.set(msg.x, msg.y, msg.z);
      p.lastYaw = msg.yaw || 0;
      p.lastPitch = msg.pitch || 0;
      if (msg.color) p.color = msg.color;
      p.hasTarget = true;
      return;
    }

    if (msg.type === 'block') {
      this.onBlock?.(msg);
      return;
    }

    if (msg.type === 'chat') {
      this.onChat?.({ name: msg.name, text: msg.text, system: false });
      return;
    }
  }
}

// Simple remote player avatar (blocky)
export function createRemoteAvatar(name, color = '#3c8bd6') {
  const group = new THREE.Group();
  const matBody = new THREE.MeshLambertMaterial({ color: new THREE.Color(color) });
  const matLeg = new THREE.MeshLambertMaterial({ color: 0x2f4f7a });
  const matHead = new THREE.MeshLambertMaterial({ color: 0xd8b088 });
  const matHair = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });

  const legGeo = new THREE.BoxGeometry(0.35, 0.75, 0.35);
  const bodyGeo = new THREE.BoxGeometry(0.75, 0.75, 0.35);
  const headGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const armGeo = new THREE.BoxGeometry(0.25, 0.75, 0.25);

  const legL = new THREE.Mesh(legGeo, matLeg); legL.position.set(-0.18, 0.375, 0); group.add(legL);
  const legR = new THREE.Mesh(legGeo, matLeg); legR.position.set(0.18, 0.375, 0); group.add(legR);
  const body = new THREE.Mesh(bodyGeo, matBody); body.position.set(0, 1.125, 0); group.add(body);
  const armL = new THREE.Mesh(armGeo, matBody); armL.position.set(-0.5, 1.125, 0); group.add(armL);
  const armR = new THREE.Mesh(armGeo, matBody); armR.position.set(0.5, 1.125, 0); group.add(armR);
  const head = new THREE.Mesh(headGeo, matHead); head.position.set(0, 1.8, 0); group.add(head);
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 0.62), matHair); hair.position.set(0, 2.05, 0); group.add(hair);
  // face marker (eyes)
  const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
  const e1 = new THREE.Mesh(eyeGeo, eyeMat); e1.position.set(-0.12, 1.8, 0.31); group.add(e1);
  const e2 = new THREE.Mesh(eyeGeo, eyeMat); e2.position.set(0.12, 1.8, 0.31); group.add(e2);

  group.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
  group.userData.name = name;
  group.userData.head = head;
  return group;
}
