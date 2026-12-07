import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent((urlPath || '/').split('?')[0]);
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const full = normalize(join(ROOT, rel));
  if (!full.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null;
  return full;
}

const server = createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  const file = safePath(req.url || '/');
  if (!file) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  let stat;
  try {
    stat = statSync(file);
    if (stat.isDirectory()) throw new Error('directory');
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });
  createReadStream(file).pipe(res);
});

// ------------------- multiplayer rooms -------------------
const rooms = new Map(); // code -> room
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  for (let i = 0; i < 20; i++) {
    let code = '';
    for (let j = 0; j < 5; j++) code += ID_CHARS[randomInt(0, ID_CHARS.length)];
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-5);
}

function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

function broadcast(room, obj, exceptId = null) {
  const msg = JSON.stringify(obj);
  for (const [id, p] of room.players) {
    if (id === exceptId) continue;
    const ws = p.ws;
    if (ws && ws.readyState === ws.OPEN) ws.send(msg);
  }
}

function roomSnapshot(room) {
  const players = [];
  for (const [id, p] of room.players) {
    players.push({ id, name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, mode: p.mode, color: p.color || '#3c8bd6' });
  }
  return players;
}

function safeName(name) {
  const s = String(name || '').replace(/[^\w \-'.!?]/g, '').trim().slice(0, 18);
  return s || 'Player';
}

function cleanupRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  if (room.players.size === 0) rooms.delete(code);
}

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws._roomCode = null;
  ws._playerId = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'host') {
      const code = makeCode();
      const id = makeId();
      const name = safeName(msg.name);
      const seed = (Number(msg.seed) | 0) || 1;
      const mode = msg.mode === 'creative' ? 'creative' : 'survival';
      const color = typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color) ? msg.color : '#3c8bd6';
      const player = { id, name, ws, x: 0, y: 80, z: 0, yaw: 0, pitch: 0, mode, color };
      const room = { code, hostId: id, seed, mode, players: new Map([[id, player]]), edits: [], createdAt: Date.now() };
      rooms.set(code, room);
      ws._roomCode = code;
      ws._playerId = id;
      send(ws, { type: 'hosted', code, id, seed, mode, players: roomSnapshot(room) });
      return;
    }

    if (msg.type === 'join') {
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      const room = rooms.get(code);
      if (!room) { send(ws, { type: 'error', message: 'Room not found. Check the code.' }); return; }
      if (room.players.size >= 8) { send(ws, { type: 'error', message: 'Room is full (max 8 players).' }); return; }
      const id = makeId();
      const name = safeName(msg.name);
      const color = typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color) ? msg.color : '#3c8bd6';
      const player = { id, name, ws, x: 0, y: 80, z: 0, yaw: 0, pitch: 0, mode: room.mode, color };
      room.players.set(id, player);
      ws._roomCode = code;
      ws._playerId = id;
      send(ws, { type: 'joined', code, id, seed: room.seed, mode: room.mode, hostId: room.hostId, players: roomSnapshot(room), edits: room.edits.slice(-50000) });
      broadcast(room, { type: 'player_joined', player: { id, name, x: player.x, y: player.y, z: player.z, yaw: 0, pitch: 0, mode: player.mode, color: player.color } }, id);
      return;
    }

    // rest require membership
    const room = rooms.get(ws._roomCode);
    const id = ws._playerId;
    if (!room || !id || !room.players.has(id)) return;
    const me = room.players.get(id);

    if (msg.type === 'state') {
      if (typeof msg.x === 'number') me.x = msg.x;
      if (typeof msg.y === 'number') me.y = msg.y;
      if (typeof msg.z === 'number') me.z = msg.z;
      if (typeof msg.yaw === 'number') me.yaw = msg.yaw;
      if (typeof msg.pitch === 'number') me.pitch = msg.pitch;
      if (typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)) me.color = msg.color;
      broadcast(room, { type: 'state', id, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, color: me.color || '#3c8bd6' }, id);
      return;
    }

    if (msg.type === 'block') {
      const x = msg.x|0, y = msg.y|0, z = msg.z|0, b = msg.id|0;
      if (y < 0 || y > 256) return;
      room.edits.push([x, y, z, b]);
      if (room.edits.length > 100000) room.edits.splice(0, room.edits.length - 100000);
      broadcast(room, { type: 'block', x, y, z, id: b, from: id }, id);
      return;
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').slice(0, 200).trim();
      if (!text) return;
      broadcast(room, { type: 'chat', id, name: me.name, text });
      return;
    }

    if (msg.type === 'ping') {
      send(ws, { type: 'pong', t: msg.t || 0 });
      return;
    }
  });

  ws.on('close', () => {
    const code = ws._roomCode;
    const id = ws._playerId;
    const room = rooms.get(code);
    if (!room || !id) return;
    room.players.delete(id);
    broadcast(room, { type: 'player_left', id });
    if (room.hostId === id) {
      // promote next player
      const next = room.players.keys().next().value;
      if (next) {
        room.hostId = next;
        broadcast(room, { type: 'host_changed', hostId: next });
      }
    }
    cleanupRoom(code);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Voxelcraft server running at http://${HOST}:${PORT}`);
  console.log(`Multiplayer WebSocket ready on ws://${HOST}:${PORT}`);
});
