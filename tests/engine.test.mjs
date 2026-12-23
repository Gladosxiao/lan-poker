import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG, PokerEngine } from '../server/engine.js'

function createGame(count = 3, chips = 10000) {
  const game = new PokerEngine()
  game.updateConfig({ initialChips: chips })
  const names = ['玩家甲', '玩家乙', '玩家丙', '玩家丁']
  const players = Array.from({ length: count }, (_, index) => game.addPlayer(names[index]))
  return { game, players }
}

function totalChips(game) {
  return game.players.reduce((sum, player) => sum + player.stack, 0)
}

function installShowdown(game, { bets, folded = [], cards, board = ['2c', '7d', '9h', 'Jc', '3s'] }) {
  game.hand.phase = 'river'
  game.hand.board = board
  game.hand.currentTurn = null
  game.hand.players.forEach((participant, index) => {
    participant.holeCards = cards[index]
    participant.totalBet = bets[index]
    game.player(participant.id).stack = 1000 - bets[index]
    participant.bet = 0
    participant.folded = folded.includes(participant.id)
    participant.allIn = game.player(participant.id).stack === 0
  })
}

function settleWithFoldedTopContributor(game) {
  const [a, b, c] = game.hand.players
  a.holeCards = ['As', 'Ks']
  b.holeCards = ['Ah', 'Qh']
  c.holeCards = ['Ad', 'Jd']
  game.hand.players.forEach((participant, index) => {
    participant.totalBet = (index + 1) * 100
    game.player(participant.id).stack = 1000 - participant.totalBet
  })
  c.folded = true
  game.hand.phase = 'river'
  game.hand.board = ['2c', '7d', '9h', 'Jc', '3s']
}

test('uses 90-second turns and 36-second breaks by default', () => {
  assert.equal(DEFAULT_CONFIG.actionSeconds, 90)
  assert.equal(DEFAULT_CONFIG.nextHandSeconds, 36)
  const game = new PokerEngine()
  assert.equal(game.config.actionSeconds, 90)
  assert.equal(game.config.nextHandSeconds, 36)
})

test('normalizes names, rejects duplicates and enforces 15 seats', () => {
  const game = new PokerEngine()
  const player = game.addPlayer('  Alice   One  ')
  assert.equal(player.name, 'Alice One')
  assert.throws(() => game.addPlayer('alice one'), /已经在牌桌上/)
  assert.throws(() => game.addPlayer('x'), /2–12/)
  for (let index = 1; index < 15; index += 1) game.addPlayer(`P${index}`)
  assert.equal(game.players.length, 15)
  assert.throws(() => game.addPlayer('overflow'), /牌桌已满/)
})

test('preserves the big blind option in heads-up preflop', () => {
  const { game, players } = createGame(2)
  game.startHand()
  const dealer = game.player(game.hand.dealerId)
  const bigBlind = players.find((player) => player.id !== dealer.id)
  assert.equal(game.hand.dealerId, dealer.id)
  assert.equal(game.hand.smallBlindId, dealer.id)
  assert.equal(game.hand.bigBlindId, bigBlind.id)
  assert.equal(game.hand.currentTurn, dealer.id)
  game.act(dealer.id, 'call')
  assert.equal(game.hand.phase, 'preflop')
  assert.equal(game.hand.currentTurn, bigBlind.id)
  game.act(bigBlind.id, 'check')
  assert.equal(game.hand.phase, 'flop')
  assert.equal(game.hand.board.length, 3)
  assert.equal(game.hand.currentTurn, bigBlind.id)
  assert.equal(totalChips(game) + game.pot(), 20000)
})

test('uses correct dealer blind and action order for three players', () => {
  const { game, players } = createGame(3)
  game.startHand()
  const dealerIndex = players.findIndex((player) => player.id === game.hand.dealerId)
  const expectedSmall = players[(dealerIndex + 1) % 3]
  const expectedBig = players[(dealerIndex + 2) % 3]
  const expectedFirst = players[(dealerIndex + 3) % 3]
  assert.equal(game.hand.smallBlindId, expectedSmall.id)
  assert.equal(game.hand.bigBlindId, expectedBig.id)
  assert.equal(game.hand.currentTurn, expectedFirst.id)
})

test('reopens action and updates minRaise after a full raise', () => {
  const { game, players } = createGame(3)
  game.startHand()
  const first = game.hand.currentTurn
  game.act(first, 'raise', 300)
  assert.equal(game.hand.minRaise, 200)
  const second = game.hand.currentTurn
  game.act(second, 'call')
  const third = game.hand.currentTurn
  game.act(third, 'raise', 900)
  assert.equal(game.hand.minRaise, 600)
  assert.equal(game.hand.currentTurn, first)
  assert.equal(game.handPlayer(first).acted, false)
  assert.equal(game.legalActions(first).minRaiseTo, 1500)
  assert.ok(players.every((player) => game.handPlayer(player.id)))
})

test('keeps minRaise after a short all-in', () => {
  const { game, players } = createGame(3, 10000)
  game.startHand()
  const first = game.hand.currentTurn
  game.act(first, 'raise', 300)
  const second = game.hand.currentTurn
  const account = game.player(second)
  account.stack = 350
  const previousBet = game.handPlayer(second).bet
  game.act(second, 'allin')
  assert.equal(game.handPlayer(second).allIn, true)
  assert.equal(game.handPlayer(second).bet, previousBet + 350)
  assert.equal(game.hand.minRaise, 200)
  const third = game.hand.currentTurn
  game.act(third, 'call')
  game.act(first, 'call')
  assert.equal(game.hand.phase, 'flop')
  assert.ok(players.every((player) => Number.isInteger(player.stack)))
})

test('labels a short stack call as all-in', () => {
  const { game } = createGame(2)
  game.startHand()
  const smallBlind = game.hand.smallBlindId
  game.player(smallBlind).stack = 25
  game.act(smallBlind, 'call')
  assert.equal(game.handPlayer(smallBlind).allIn, true)
  assert.match(game.handPlayer(smallBlind).lastAction, /全下/)
  assert.equal(game.handPlayer(smallBlind).totalBet, 75)
})

test('runs out the board and conserves chips after all-ins', () => {
  const { game } = createGame(2)
  game.startHand()
  game.act(game.hand.currentTurn, 'allin')
  game.act(game.hand.currentTurn, 'allin')
  assert.equal(game.hand.phase, 'settled')
  assert.equal(game.hand.board.length, 5)
  assert.equal(game.hand.winners.length >= 1, true)
  assert.equal(totalChips(game), 20000)
  assert.equal(game.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), 20000)
})

test('awards all contributions after every opponent folds', () => {
  const { game, players } = createGame(3)
  game.startHand()
  game.act(game.hand.currentTurn, 'fold')
  game.act(game.hand.currentTurn, 'fold')
  assert.equal(game.hand.phase, 'settled')
  assert.equal(game.hand.winners.length, 1)
  assert.equal(game.hand.winners[0].amount, 150)
  assert.equal(totalChips(game), 30000)
  assert.ok(players.every((player) => Number.isSafeInteger(player.stack)))
})

test('conserves a side-pot layer whose only contributor folded', () => {
  const { game } = createGame(3, 1000)
  game.startHand()
  settleWithFoldedTopContributor(game)
  const before = totalChips(game)
  const pots = game.buildSidePots()
  assert.equal(pots.reduce((sum, pot) => sum + pot.amount, 0), game.pot())
  game.showdown()
  assert.equal(totalChips(game) - before, 600)
  assert.equal(totalChips(game), 3000)
  assert.equal(game.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), 600)
})

test('splits a played board and assigns odd chips from the dealer', () => {
  const { game, players } = createGame(3, 1000)
  game.startHand()
  const bets = [101, 101, 1]
  installShowdown(game, {
    bets,
    folded: [players[2].id],
    cards: [['Ah', 'Kd'], ['Qh', 'Jd'], ['8h', '7d']],
    board: ['2c', '3d', '4h', '5s', '6c'],
  })
  const before = totalChips(game)
  game.showdown()
  assert.equal(game.hand.winners.length, 2)
  assert.equal(game.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), 203)
  assert.equal(totalChips(game) - before, 203)
  assert.equal(totalChips(game), 3000)
  const dealerIndex = game.hand.players.findIndex((p) => p.id === game.hand.dealerId)
  const winnerIds = game.hand.winners.map((winner) => winner.id)
  const remainderWinner = Array.from({ length: 3 }, (_, index) => game.hand.players[(dealerIndex + index + 1) % 3].id)
    .find((id) => winnerIds.includes(id))
  assert.equal(game.hand.winners.find((winner) => winner.id === remainderWinner).amount, 102)
})

test('maps hand names and splits equal straight flushes', () => {
  const { game } = createGame(2)
  game.startHand()
  const bets = [100, 100]
  installShowdown(game, {
    bets,
    cards: [['2h', '3d'], ['4h', '5d']],
    board: ['As', 'Ks', 'Qs', 'Js', 'Ts'],
  })
  game.showdown()
  assert.equal(game.hand.winners[0].handName, '同花顺')
  assert.equal(game.hand.winners.length, 2)
})

test('applies configuration patches atomically', () => {
  const game = new PokerEngine()
  const before = { ...game.config }
  assert.throws(() => game.updateConfig({ smallBlind: 500, bigBlind: 100 }), /大盲/)
  assert.deepEqual(game.config, before)
  assert.throws(() => game.updateConfig({ actionSeconds: 9 }), /actionSeconds/)
  assert.deepEqual(game.config, before)
  assert.throws(() => game.updateConfig({ autoNext: 'false' }), /autoNext/)
  assert.deepEqual(game.config, before)
  game.updateConfig({ smallBlind: 75, bigBlind: 150, autoNext: false })
  assert.equal(game.config.smallBlind, 75)
  assert.equal(game.config.bigBlind, 150)
  assert.equal(game.config.autoNext, false)
})

test('rejects invalid actors phases and amounts without mutation', () => {
  const { game, players: [a, b] } = createGame(2)
  assert.throws(() => game.act(a.id, 'fold'), /不在下注阶段/)
  game.startHand()
  const current = game.hand.currentTurn
  const other = current === a.id ? b : a
  assert.throws(() => game.act(other.id, 'fold'), /还没轮到你/)
  const before = totalChips(game)
  assert.throws(() => game.act(current, 'raise', Number.POSITIVE_INFINITY), /金额无效/)
  assert.throws(() => game.act(current, 'check'), /跟注|让牌/)
  assert.equal(totalChips(game), before)
})

test('excludes offline and empty-stack players from a new hand', () => {
  const { game, players: [a, b] } = createGame(2)
  game.setConnected(a.id, false)
  assert.throws(() => game.startHand(), /至少需要/)
  game.setConnected(a.id, true)
  b.stack = 0
  assert.throws(() => game.startHand(), /至少需要/)
})

test('keeps loan and repayment accounting consistent', () => {
  const { game, players: [a, b] } = createGame(2)
  assert.throws(() => game.loan(a.id), /筹码归零/)
  a.stack = 0
  game.loan(a.id)
  assert.equal(a.stack, 5000)
  assert.equal(a.debt, 5000)
  assert.throws(() => game.repay(a.id, 5001), /超过/)
  game.repay(a.id, 1200)
  assert.equal(a.stack, 3800)
  assert.equal(a.debt, 3800)
  game.startHand()
  assert.throws(() => game.repay(a.id, 100), /结束后/)
  game.stop()
  assert.equal(totalChips(game), 13800)
  assert.equal(b.stack, 10000)
})

test('refunds a stopped hand without completing it', () => {
  const { game } = createGame(3)
  game.startHand()
  game.act(game.hand.currentTurn, 'raise', 600)
  game.act(game.hand.currentTurn, 'call')
  game.stop()
  assert.equal(totalChips(game), 30000)
  assert.equal(game.stats.completedHands, 0)
  assert.equal(game.hand.phase, 'idle')
  assert.equal(game.hand.pot, undefined)
  assert.equal(game.pot(), 0)
})

test('restores accounts and refunds an active hand exactly once', () => {
  const { game, players: [a] } = createGame(2)
  a.stack = 0
  game.loan(a.id)
  game.startHand()
  game.act(game.hand.currentTurn, 'raise', 500)
  const saved = game.toJSON()
  const restored = new PokerEngine(saved)
  assert.equal(restored.hand.phase, 'idle')
  assert.equal(restored.pot(), 0)
  assert.equal(restored.player(a.id).debt, 5000)
  assert.ok(restored.players.every((player) => !player.connected))
  const once = totalChips(restored)
  const twice = new PokerEngine(restored.toJSON())
  assert.equal(totalChips(twice), once)
})

test('rejects corrupt or unsupported saves instead of resetting accounts', () => {
  assert.throws(() => new PokerEngine({ version: 2, players: [] }), /版本/)
  assert.throws(() => new PokerEngine({ version: 1, players: [{ id: 'bad' }] }), /存档/)
  const { game } = createGame(2)
  const saved = game.toJSON()
  saved.players[0].stack = -100
  assert.throws(() => new PokerEngine(saved), /存档/)
})
