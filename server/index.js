import http from 'node:http';
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { PokerEngine } from './engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const stateFile = path.join(dataDir, 'game-state.json');
const hostFile = path.join(dataDir, 'host.json');
const port = Number(process.env.PORT || 3000);
fs.mkdirSync(dataDir, { recursive: true });

let saved = null;
if (fs.existsSync(stateFile)) {
  try {
    saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch (error) {
    console.error(`无法读取 ${stateFile}，服务已停止以避免覆盖账目。请先备份并修复该文件。`);
    throw error;
  }
}
const game = new PokerEngine(saved);
let hostCode = process.env.HOST_CODE;
if (!hostCode) {
  if (fs.existsSync(hostFile)) hostCode = JSON.parse(fs.readFileSync(hostFile, 'utf8')).code;
  else {
    hostCode = String(randomInt(100000, 1000000));
    fs.writeFileSync(hostFile, JSON.stringify({ code: hostCode }, null, 2));
  }
}
if (!/^\d{6}$/.test(hostCode)) throw new Error('HOST_CODE 必须是 6 位数字');

let savePending = false;
function persist() {
  if (savePending) return;
  savePending = true;
  setImmediate(() => {
    savePending = false;
    const temporary = `${stateFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(game.toJSON(), null, 2));
    fs.renameSync(temporary, stateFile);
  });
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: false },
  pingInterval: 10000,
  pingTimeout: 15000,
});
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use((request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

function networkUrls() {
  const addresses = [];
  Object.values(os.networkInterfaces()).flat().forEach((item) => {
    if (!item || item.internal || item.family !== 'IPv4') return;
    const privateAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address);
    if (privateAddress && !addresses.includes(item.address)) addresses.push(item.address);
  });
  return addresses.map((address) => `http://${address}:${port}`);
}

app.get('/api/health', (request, response) => {
  response.json({ ok: true, players: game.players.length, phase: game.hand.phase, uptime: process.uptime() });
});
app.get('/api/network', async (request, response) => {
  const urls = networkUrls();
  const joinUrl = urls[0] || `http://localhost:${port}`;
  response.json({
    urls,
    joinUrl,
    qrCode: await QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#132c27', light: '#f4f0e6' },
    }),
  });
});
app.use(express.static(path.join(root, 'dist'), { maxAge: '1h', etag: true }));
app.get('*', (request, response) => response.sendFile(path.join(root, 'dist', 'index.html')));

let turnTimer = null;
let nextTimer = null;
let turnVersion = 0;
let turnDeadline = null;
let turnKey = null;
let hostReveal = false;

function publicSnapshot(socket) {
  const revealAll = Boolean(socket.data.host && hostReveal);
  const snapshot = game.snapshot(socket.data.playerId ?? null, revealAll);
  snapshot.turnDeadline = turnDeadline;
  snapshot.hostAuthenticated = Boolean(socket.data.host);
  snapshot.hostReveal = revealAll;
  return snapshot;
}

function broadcast() {
  io.sockets.sockets.forEach((socket) => socket.emit('game:state', publicSnapshot(socket)));
}

function schedule() {
  clearTimeout(nextTimer);
  nextTimer = null;
  if (game.isActivePhase() && game.hand.currentTurn) {
    const playerId = game.hand.currentTurn;
    const key = `${game.hand.number}:${game.hand.turnId}:${playerId}:${game.config.actionSeconds}`;
    // 登录、断线、监管看牌等非行动广播不能给当前行动者续时。
    if (turnTimer && turnKey === key) return;
    clearTimeout(turnTimer);
    turnTimer = null;
    turnKey = null;
    turnDeadline = null;
    const version = ++turnVersion;
    turnKey = key;
    turnDeadline = Date.now() + game.config.actionSeconds * 1000;
    turnTimer = setTimeout(() => {
      if (version !== turnVersion || game.hand.currentTurn !== playerId || !game.isActivePhase()) return;
      turnTimer = null;
      try {
        const legal = game.legalActions(playerId);
        game.act(playerId, legal.callAmount === 0 ? 'check' : 'fold', 0, true);
        afterMutation();
      } catch (error) {
        console.error('自动操作失败', error);
      }
    }, game.config.actionSeconds * 1000);
    return;
  }
  clearTimeout(turnTimer);
  turnTimer = null;
  turnKey = null;
  turnDeadline = null;
  turnVersion += 1;
  if (game.hand.phase === 'settled' && game.running && game.config.autoNext) {
    const delay = Math.max(0, (game.hand.nextHandAt ?? Date.now()) - Date.now());
    nextTimer = setTimeout(() => {
      try {
        game.startHand();
      } catch (error) {
        game.running = false;
        game.hand.nextHandAt = null;
        game.log(`自动开局暂停：${error.message}`, 'system');
      }
      afterMutation();
    }, delay);
  }
}

function afterMutation() {
  if (hostReveal && !game.isActivePhase()) {
    hostReveal = false;
    game.log('本手结束，监管看牌已自动关闭', 'host');
  }
  persist();
  schedule();
  broadcast();
}

function handler(socket, callback, operation) {
  try {
    const result = operation();
    afterMutation();
    callback?.({ ok: true, ...result });
  } catch (error) {
    callback?.({ ok: false, error: error instanceof Error ? error.message : '操作失败' });
  }
}

io.on('connection', (socket) => {
  socket.data.playerId = null;
  socket.data.host = false;

  socket.on('display:join', () => {
    socket.emit('game:state', publicSnapshot(socket));
  });

  socket.on('player:login', (payload = {}, callback) => {
    handler(socket, callback, () => {
      let player = payload.token ? game.playerByToken(String(payload.token)) : null;
      if (!player) {
        if (payload.token && !payload.name) throw new Error('原会话已失效，请重新输入昵称');
        player = game.addPlayer(payload.name);
      }
      if (socket.data.playerId && socket.data.playerId !== player.id) {
        game.setConnected(socket.data.playerId, false);
      }
      const sockets = [...io.sockets.sockets.values()];
      const previous = sockets.find((item) => item.id !== socket.id && item.data.playerId === player.id);
      if (previous) {
        previous.data.playerId = null;
        previous.emit('session:replaced');
        previous.disconnect(true);
      }
      socket.data.playerId = player.id;
      game.setConnected(player.id, true);
      socket.emit('game:state', publicSnapshot(socket));
      return { playerId: player.id, token: player.token, name: player.name };
    });
  });

  socket.on('host:login', (payload = {}, callback) => {
    try {
      if (String(payload.code ?? '') !== hostCode) throw new Error('主机管理码不正确');
      socket.data.host = true;
      socket.emit('game:state', publicSnapshot(socket));
      callback?.({ ok: true });
      broadcast();
    } catch (error) {
      callback?.({ ok: false, error: error.message });
    }
  });

  socket.on('player:action', (payload = {}, callback) => {
    if (!socket.data.playerId) return callback?.({ ok: false, error: '请先登录' });
    handler(socket, callback, () => {
      game.act(socket.data.playerId, String(payload.type), payload.amount);
    });
  });

  socket.on('bank:loan', (callback) => {
    if (!socket.data.playerId) return callback?.({ ok: false, error: '请先登录' });
    handler(socket, callback, () => { game.loan(socket.data.playerId); });
  });

  socket.on('bank:repay', (payload = {}, callback) => {
    if (!socket.data.playerId) return callback?.({ ok: false, error: '请先登录' });
    handler(socket, callback, () => { game.repay(socket.data.playerId, payload.amount); });
  });

  socket.on('host:start', (callback) => {
    if (!socket.data.host) return callback?.({ ok: false, error: '需要主机权限' });
    handler(socket, callback, () => { game.startHand(); });
  });

  socket.on('host:stop', (callback) => {
    if (!socket.data.host) return callback?.({ ok: false, error: '需要主机权限' });
    handler(socket, callback, () => { game.stop(); });
  });

  socket.on('host:reveal', (payload = {}, callback) => {
    if (!socket.data.host) return callback?.({ ok: false, error: '需要主机权限' });
    handler(socket, callback, () => {
      const reveal = payload.reveal === true;
      if (reveal && !game.isActivePhase()) throw new Error('只能在进行中的手牌开启监管看牌');
      hostReveal = reveal;
      game.log(hostReveal ? '房主开启了监管看牌' : '房主关闭了监管看牌', 'host');
    });
  });

  socket.on('host:config', (payload = {}, callback) => {
    if (!socket.data.host) return callback?.({ ok: false, error: '需要主机权限' });
    handler(socket, callback, () => { game.updateConfig(payload); });
  });

  socket.on('disconnect', () => {
    let changed = false;
    if (socket.data.playerId) {
      game.setConnected(socket.data.playerId, false);
      changed = true;
    }
    if (socket.data.host) {
      const anotherHost = [...io.sockets.sockets.values()].some((item) => item.id !== socket.id && item.data.host);
      if (!anotherHost && hostReveal) {
        hostReveal = false;
        game.log('最后一位主机已断开，监管看牌已自动关闭', 'host');
        changed = true;
      }
    }
    if (changed) afterMutation();
  });
});

server.listen(port, '0.0.0.0', () => {
  const urls = networkUrls();
  console.log('\n  LAN 德扑俱乐部已启动');
  console.log(`  本机牌桌: http://localhost:${port}`);
  urls.forEach((url) => console.log(`  手机加入: ${url}`));
  console.log(`  主机后台: http://localhost:${port}/host`);
  console.log(`  主机管理码: ${hostCode}\n`);
});

function shutdown() {
  clearTimeout(turnTimer);
  clearTimeout(nextTimer);
  const temporary = `${stateFile}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(game.toJSON(), null, 2));
  fs.renameSync(temporary, stateFile);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
