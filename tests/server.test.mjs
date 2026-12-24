import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { io } from 'socket.io-client'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const hostCode = '246810'

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => { body += chunk })
      response.on('end', () => resolve({ status: response.statusCode, body }))
    }).on('error', reject)
  })
}

async function freePort() {
  const listener = net.createServer()
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))
  return port
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Server exited before becoming ready')
    try {
      const response = await get(`${url}/api/health`)
      if (response.status === 200) return JSON.parse(response.body)
    } catch { /* Retry until the listener is ready. */ }
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
  throw new Error('Server readiness timed out')
}

function acknowledge(socket, event, payload) {
  return new Promise((resolve) => {
    const callback = (error, response) => resolve(error ? { ok: false, error: error.message } : response)
    if (payload === undefined) socket.timeout(2000).emit(event, callback)
    else socket.timeout(2000).emit(event, payload, callback)
  })
}

async function connect(url) {
  const socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false })
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve)
    socket.once('connect_error', reject)
  })
  socket.latestState = null
  socket.on('game:state', (state) => { socket.latestState = state })
  return socket
}

function waitForState(socket, predicate) {
  if (socket.latestState && predicate(socket.latestState)) return Promise.resolve(socket.latestState)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('game:state', listener); reject(new Error('State update timed out')) }, 2500)
    const listener = (state) => {
      if (!predicate(state)) return
      clearTimeout(timer)
      socket.off('game:state', listener)
      resolve(state)
    }
    socket.on('game:state', listener)
  })
}

test('authoritative HTTP and Socket.IO integration', async (t) => {
  await fs.mkdir(path.join(root, '.test-data'), { recursive: true })
  const dataDir = await fs.mkdtemp(path.join(root, '.test-data', 'server-'))
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST_CODE: hostCode },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  child.stdout.on('data', (chunk) => { serverOutput += chunk })
  child.stderr.on('data', (chunk) => { serverOutput += chunk })
  const sockets = []
  const open = async () => { const socket = await connect(url); sockets.push(socket); return socket }
  try {
    await waitForServer(url, child)
    const [alice, bob, host, projector] = await Promise.all([open(), open(), open(), open()])

    await t.test('serves health and a private-network join QR code', async () => {
      const health = JSON.parse((await get(`${url}/api/health`)).body)
      assert.equal(health.ok, true)
      assert.equal(health.players, 0)
      const network = JSON.parse((await get(`${url}/api/network`)).body)
      assert.match(network.joinUrl, /^http:\/\//)
      assert.match(network.qrCode, /^data:image\/png;base64,/)
    })

    await t.test('authenticates host commands and uses acknowledgements without placeholder payloads', async () => {
      assert.equal((await acknowledge(host, 'host:start')).ok, false)
      assert.equal((await acknowledge(host, 'host:login', { code: '000000' })).ok, false)
      assert.deepEqual(await acknowledge(host, 'host:login', { code: hostCode }), { ok: true })
      await waitForState(host, (state) => state.hostAuthenticated)
      const config = (await acknowledge(host, 'host:config', { actionSeconds: 90, nextHandSeconds: 36 }))
      assert.equal(config.ok, true)
    })

    await t.test('restores one seat per player and keeps private cards scoped to the owner', async () => {
      const first = await acknowledge(alice, 'player:login', { name: 'Alice' })
      const second = await acknowledge(bob, 'player:login', { name: 'Bob' })
      assert.equal(first.ok, true)
      assert.equal(second.ok, true)
      alice.session = first
      bob.session = second
      projector.emit('display:join')
      await waitForState(projector, (state) => state.players.length === 2)
      assert.equal((await acknowledge(host, 'host:start')).ok, true)
      const [aliceState, bobState, hostState, publicState] = await Promise.all([
        waitForState(alice, (state) => state.phase === 'preflop'),
        waitForState(bob, (state) => state.phase === 'preflop'),
        waitForState(host, (state) => state.phase === 'preflop'),
        waitForState(projector, (state) => state.phase === 'preflop'),
      ])
      assert.equal(aliceState.players.find((player) => player.id === first.playerId).holeCards.length, 2)
      assert.equal(aliceState.players.find((player) => player.id === second.playerId).holeCards.length, 0)
      assert.equal(bobState.players.find((player) => player.id === second.playerId).holeCards.length, 2)
      assert.ok(hostState.players.every((player) => player.holeCards.length === 0))
      assert.ok(publicState.players.every((player) => player.holeCards.length === 0))
      assert.equal(aliceState.turnDeadline - aliceState.serverTime, 90000)
    })

    await t.test('rejects out-of-turn actions, preserves the turn clock and closes reveal mode at settlement', async () => {
      const current = alice.latestState.hand.currentTurn
      const actor = current === alice.session.playerId ? alice : bob
      const observer = actor === alice ? bob : alice
      assert.equal((await acknowledge(observer, 'player:action', { type: 'fold' })).ok, false)
      const deadlineBefore = actor.latestState.turnDeadline
      assert.ok(Number.isFinite(deadlineBefore))
      await new Promise((resolve) => setTimeout(resolve, 25))
      assert.equal((await acknowledge(host, 'host:reveal', { reveal: true })).ok, true)
      const hostRevealed = await waitForState(host, (state) => state.hostReveal && state.players.every((player) => player.holeCards.length === 2))
      assert.equal(hostRevealed.turnDeadline, deadlineBefore)
      const actorRevealed = await waitForState(actor, (state) => state.events[0]?.text.includes('监管看牌') === true)
      assert.equal(actorRevealed.turnDeadline, deadlineBefore)
      await new Promise((resolve) => setTimeout(resolve, 30))
      assert.ok(projector.latestState.players.every((player) => player.holeCards.length === 0))
      assert.equal((await acknowledge(projector, 'host:stop')).ok, false)
      const before = actor.latestState.players.reduce((sum, player) => sum + player.stack + player.hand.totalBet, 0)
      assert.equal((await acknowledge(actor, 'player:action', { type: 'fold' })).ok, true)
      const settled = await waitForState(host, (state) => state.phase === 'settled')
      assert.equal(settled.hostReveal, false)
      assert.equal(settled.players.reduce((sum, player) => sum + player.stack, 0), before)
      assert.equal(settled.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), settled.hand.pot)
      assert.ok(settled.events.some((event) => event.text.includes('监管看牌已自动关闭')))
    })

    await t.test('does not carry reveal mode into the next hand, rejects invalid config atomically and starts a fresh clock for a new turn', async () => {
      assert.equal((await acknowledge(host, 'host:reveal', { reveal: true })).ok, false)
      assert.equal((await acknowledge(host, 'host:config', { smallBlind: 500, bigBlind: 100 })).ok, false)
      await new Promise((resolve) => setTimeout(resolve, 30))
      assert.equal(host.latestState.config.smallBlind, 50)
      assert.equal(host.latestState.config.bigBlind, 100)
      assert.equal((await acknowledge(host, 'host:start')).ok, true)
      await waitForState(host, (state) => state.phase === 'preflop')
      assert.equal(host.latestState.hostReveal, false)
      assert.ok(host.latestState.players.every((player) => player.holeCards.length === 0))
      const current = host.latestState.hand.currentTurn
      const actor = current === alice.session.playerId ? alice : bob
      const actorState = await waitForState(actor, (state) => state.phase === 'preflop' && state.hand.currentTurn === current)
      const previousDeadline = host.latestState.turnDeadline
      await new Promise((resolve) => setTimeout(resolve, 25))
      const type = actorState.legal.callAmount ? 'call' : 'check'
      assert.equal((await acknowledge(actor, 'player:action', { type })).ok, true)
      const advanced = await waitForState(host, (state) => state.phase === 'preflop' && state.hand.currentTurn !== current)
      assert.ok(Number.isFinite(advanced.turnDeadline))
      assert.ok(advanced.turnDeadline > previousDeadline)
      assert.equal((await acknowledge(host, 'host:stop')).ok, true)
      await waitForState(host, (state) => state.phase === 'idle')
    })

    await t.test('enforces bank constraints over the wire', async () => {
      assert.equal((await acknowledge(alice, 'bank:loan')).ok, false)
      assert.equal((await acknowledge(alice, 'bank:repay', { amount: 999999999 })).ok, false)
      assert.equal((await acknowledge(alice, 'bank:repay', { amount: Number.NaN })).ok, false)
    })

    await t.test('replaces a duplicate session and clears old presence when the socket switches seats', async () => {
      const replacement = await open()
      const replaced = new Promise((resolve) => alice.once('session:replaced', resolve))
      const login = await acknowledge(replacement, 'player:login', { token: alice.session.token })
      assert.equal(login.ok, true)
      await replaced
      await waitForState(replacement, (state) => state.players.find((player) => player.id === login.playerId)?.connected)
      assert.equal(replacement.latestState.players.length, 2)
      assert.equal(alice.connected, false)
      const switched = await acknowledge(replacement, 'player:login', { token: bob.session.token })
      assert.equal(switched.ok, true)
      const switchedState = await waitForState(
        replacement,
        (state) => state.players.find((player) => player.id === alice.session.playerId)?.connected === false,
      )
      assert.equal(switchedState.players.find((player) => player.id === switched.playerId)?.connected, true)
      assert.equal(switchedState.players.length, 2)
      assert.equal(bob.connected, false)
      replacement.disconnect()
    })

    await t.test('supports 15 occupied seats and rejects the 16th player', async () => {
      const extras = await Promise.all(Array.from({ length: 13 }, () => open()))
      for (let index = 0; index < extras.length; index += 1) {
        const response = await acknowledge(extras[index], 'player:login', { name: `Player${String(index + 3).padStart(2, '0')}` })
        assert.equal(response.ok, true)
      }
      const full = await waitForState(projector, (state) => state.players.length === 15)
      assert.equal(full.config.maxPlayers, 15)
      assert.equal(full.stats.playerCount, 15)
      const overflow = await open()
      const rejected = await acknowledge(overflow, 'player:login', { name: 'Player16' })
      assert.equal(rejected.ok, false)
      assert.match(rejected.error, /15/)
      assert.equal(projector.latestState.players.length, 15)
      assert.equal(new Set(projector.latestState.players.map((player) => player.id)).size, 15)
    })

    await t.test('persists player accounts and the 90/36-second timing configuration', async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
      const saved = JSON.parse(await fs.readFile(path.join(dataDir, 'game-state.json'), 'utf8'))
      assert.equal(saved.players.length, 15)
      assert.equal(saved.config.actionSeconds, 90)
      assert.equal(saved.config.nextHandSeconds, 36)
      assert.equal(saved.hand.phase, 'idle')
    })
  } catch (error) {
    assert.fail(`${error.stack}\n${serverOutput}`)
  } finally {
    sockets.forEach((socket) => socket.disconnect())
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve))
      child.kill('SIGTERM')
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 2000))])
    }
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})
