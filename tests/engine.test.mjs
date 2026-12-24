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

function playUncalledBetShowdown(shortStackWins) {
  const { game, players: [a, b] } = createGame(2, 1000)
  a.stack = 5000
  b.stack = 100
  game.dealerId = b.id
  game.startHand()
  assert.equal(game.hand.dealerId, a.id)
  assert.equal(game.hand.currentTurn, a.id)
  game.handPlayer(a.id).holeCards = shortStackWins ? ['Kh', 'Qd'] : ['As', 'Ac']
  game.handPlayer(b.id).holeCards = shortStackWins ? ['9s', '8d'] : ['Kh', 'Qd']
  // dealBoard 会先烧牌；按 pop 顺序反向放入，得到 2c 7d 9h Jc 3s。
  game.deck = ['3s', '6h', 'Jc', '5d', '9h', '7d', '2c', '4c']
  game.act(a.id, 'raise', 1000)
  assert.equal(game.hand.phase, 'settled')
  assert.deepEqual(game.hand.board, ['2c', '7d', '9h', 'Jc', '3s'])
  return { game, a, b }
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

test('keeps the full big blind as the bring-in when the big blind is short', () => {
  const { game, players } = createGame(3, 1000)
  players[2].stack = 30
  const totalBefore = totalChips(game)
  game.dealerId = players[2].id
  game.startHand()
  assert.equal(game.hand.dealerId, players[0].id)
  assert.equal(game.hand.smallBlindId, players[1].id)
  assert.equal(game.hand.bigBlindId, players[2].id)
  assert.equal(game.handPlayer(players[2].id).bet, 30)
  assert.equal(game.handPlayer(players[2].id).allIn, true)
  assert.equal(game.hand.currentBet, 100)
  assert.equal(game.hand.currentTurn, players[0].id)
  assert.equal(game.legalActions(players[0].id).callAmount, 100)
  assert.equal(game.legalActions(players[0].id).minRaiseTo, 200)

  game.act(players[0].id, 'call')
  assert.equal(game.hand.currentTurn, players[1].id)
  assert.equal(game.legalActions(players[1].id).callAmount, 50)
  game.act(players[1].id, 'call')
  assert.equal(game.hand.phase, 'flop')
  assert.equal(game.hand.board.length, 3)
  assert.equal(game.pot(), 230)
  assert.equal(totalChips(game) + game.pot(), totalBefore)
  while (game.hand.phase !== 'settled') game.act(game.hand.currentTurn, 'check')
  assert.equal(game.hand.board.length, 5)
  assert.equal(totalChips(game), totalBefore)
  assert.equal(game.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), 230)
})

test('does not reopen raising after a short all-in unless a full raise is faced', () => {
  const { game, players } = createGame(3, 1000)
  const [dealer, smallBlind, bigBlind] = players
  dealer.stack = 240
  game.dealerId = bigBlind.id
  game.startHand()
  assert.equal(game.hand.dealerId, dealer.id)
  game.act(dealer.id, 'call')
  game.act(smallBlind.id, 'call')
  game.act(bigBlind.id, 'check')
  assert.equal(game.hand.phase, 'flop')
  assert.equal(game.hand.currentTurn, smallBlind.id)

  game.act(smallBlind.id, 'bet', 100)
  game.act(bigBlind.id, 'call')
  assert.equal(game.hand.currentTurn, dealer.id)
  game.act(dealer.id, 'allin')
  assert.equal(game.hand.currentBet, 140)
  assert.equal(game.hand.minRaise, 100)
  assert.equal(game.hand.currentTurn, smallBlind.id)

  const legal = game.legalActions(smallBlind.id)
  assert.equal(legal.available, true)
  assert.equal(legal.callAmount, 40)
  assert.equal(legal.canRaise, false)
  const stackBefore = game.player(smallBlind.id).stack
  const potBefore = game.pot()
  assert.throws(() => game.act(smallBlind.id, 'raise', 240), /不能再次加注|加注权/)
  assert.throws(() => game.act(smallBlind.id, 'allin'), /不能再次加注|加注权/)
  assert.equal(game.player(smallBlind.id).stack, stackBefore)
  assert.equal(game.pot(), potBefore)
  assert.equal(game.hand.currentTurn, smallBlind.id)

  game.act(smallBlind.id, 'call')
  assert.equal(game.legalActions(bigBlind.id).canRaise, false)
  game.act(bigBlind.id, 'call')
  assert.equal(game.hand.phase, 'turn')
  assert.equal(game.hand.board.length, 4)
  assert.equal(game.legalActions(game.hand.currentTurn).canRaise, true)
  assert.equal(totalChips(game) + game.pot(), 2240)
})

test('reopens raising when cumulative short all-ins add up to a full raise', () => {
  const { game, players } = createGame(4, 1000)
  const [dealer, smallBlind, bigBlind, underTheGun] = players
  dealer.stack = 300
  underTheGun.stack = 250
  game.dealerId = underTheGun.id
  game.startHand()
  assert.equal(game.hand.dealerId, dealer.id)
  game.act(underTheGun.id, 'call')
  game.act(dealer.id, 'call')
  game.act(smallBlind.id, 'call')
  game.act(bigBlind.id, 'check')
  assert.equal(game.hand.phase, 'flop')
  assert.equal(game.hand.currentTurn, smallBlind.id)

  game.act(smallBlind.id, 'bet', 100)
  game.act(bigBlind.id, 'call')
  game.act(underTheGun.id, 'allin')
  assert.equal(game.hand.currentBet, 150)
  assert.equal(game.hand.minRaise, 100)
  assert.equal(game.hand.currentTurn, dealer.id)
  game.act(dealer.id, 'allin')
  assert.equal(game.hand.currentBet, 200)
  assert.equal(game.hand.minRaise, 100)
  assert.equal(game.hand.currentTurn, smallBlind.id)

  const reopened = game.legalActions(smallBlind.id)
  assert.equal(reopened.callAmount, 100)
  assert.equal(reopened.canRaise, true)
  assert.equal(reopened.minRaiseTo, 300)
  game.act(smallBlind.id, 'call')
  assert.equal(game.hand.currentTurn, bigBlind.id)
  assert.equal(game.legalActions(bigBlind.id).canRaise, true)
  game.act(bigBlind.id, 'call')
  assert.equal(game.hand.phase, 'turn')
  assert.equal(totalChips(game) + game.pot(), 2550)
})

test('counts voluntary preflop participation without treating limps or postflop bets as blinds', () => {
  const { game, players } = createGame(3, 1000)
  const [dealer, smallBlind, bigBlind] = players
  game.dealerId = bigBlind.id
  game.startHand()
  game.act(dealer.id, 'call')
  game.act(smallBlind.id, 'call')
  game.act(bigBlind.id, 'check')

  assert.equal(game.player(dealer.id).stats.voluntaryHands, 1)
  assert.equal(game.player(smallBlind.id).stats.voluntaryHands, 1)
  assert.equal(game.player(bigBlind.id).stats.voluntaryHands, 0)
  assert.equal(game.hand.phase, 'flop')
  game.act(smallBlind.id, 'bet', 100)
  game.act(bigBlind.id, 'call')
  assert.equal(game.player(bigBlind.id).stats.voluntaryHands, 0)
  assert.equal(game.player(dealer.id).stats.voluntaryHands, 1)
})

test('rejects saved hands with duplicate participants or unknown phases before refunding', () => {
  const { game } = createGame(2, 1000)
  game.startHand()
  game.act(game.hand.currentTurn, 'raise', 300)
  const duplicate = game.toJSON()
  duplicate.hand.players.push({ ...duplicate.hand.players[0] })
  assert.throws(() => new PokerEngine(duplicate), /存档/)
  const unknownPhase = game.toJSON()
  unknownPhase.hand.phase = 'rebuy'
  assert.throws(() => new PokerEngine(unknownPhase), /存档/)
})

test('refunds an uncalled bet and does not count a losing overbettor as a winner', () => {
  const { game, a, b } = playUncalledBetShowdown(true)
  assert.equal(game.pot(), 200)
  assert.equal(totalChips(game), 5100)
  assert.equal(a.stack, 4900)
  assert.equal(b.stack, 200)
  assert.equal(game.handPlayer(a.id).totalBet, 100)
  assert.equal(game.handPlayer(a.id).bet, 100)
  assert.equal(game.handPlayer(a.id).allIn, false)
  assert.deepEqual(game.hand.winners, [{ id: b.id, amount: 200, handName: '一对' }])
  assert.equal(game.hand.message, `${b.name} +200`)
  assert.equal(game.stats.totalPot, 200)
  assert.equal(a.stats.wins, 0)
  assert.equal(a.stats.totalWon, 0)
  assert.equal(a.stats.biggestPot, 0)
  assert.equal(a.stats.totalWagered, 100)
  assert.equal(b.stats.wins, 1)
  assert.equal(b.stats.totalWon, 200)
  assert.equal(b.stats.biggestPot, 200)
  assert.equal(b.stats.totalWagered, 100)
})

test('credits a winning overbettor only with the contested pot, not the returned excess', () => {
  const { game, a, b } = playUncalledBetShowdown(false)
  assert.equal(game.pot(), 200)
  assert.equal(totalChips(game), 5100)
  assert.equal(a.stack, 5100)
  assert.equal(b.stack, 0)
  assert.deepEqual(game.hand.winners, [{ id: a.id, amount: 200, handName: '一对' }])
  assert.equal(game.stats.totalPot, 200)
  assert.equal(a.stats.wins, 1)
  assert.equal(a.stats.totalWon, 200)
  assert.equal(a.stats.biggestPot, 200)
  assert.equal(a.stats.totalWagered, 100)
  assert.equal(b.stats.wins, 0)
  assert.equal(b.stats.totalWon, 0)
  assert.equal(b.stats.totalWagered, 100)
})

test('conserves chips and contested-pot payouts across deterministic randomized legal play', () => {
  let state = 0x1a2b3c4d
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  let hands = 0
  let actions = 0
  for (let trial = 0; trial < 60; trial += 1) {
    const game = new PokerEngine()
    const count = 2 + Math.floor(random() * 5)
    for (let index = 0; index < count; index += 1) game.addPlayer(`Fuzz${index}`)
    game.players.forEach((player) => { player.stack = 100 + Math.floor(random() * 2400) })
    const totalBefore = totalChips(game)
    game.dealerId = game.players[Math.floor(random() * count)].id
    for (let handIndex = 0; handIndex < 4; handIndex += 1) {
      if (game.players.filter((player) => player.connected && player.stack > 0).length < 2) break
      game.startHand()
      hands += 1
      let guard = 0
      while (game.isActivePhase()) {
        guard += 1
        assert.ok(guard < 500, `action guard at trial ${trial} hand ${handIndex}`)
        const legal = game.legalActions(game.hand.currentTurn)
        assert.equal(legal.available, true)
        const roll = random()
        let type
        let amount
        if (roll < 0.08) type = 'fold'
        else if (roll < 0.62) type = legal.callAmount === 0 ? 'check' : 'call'
        else if (roll < 0.82 && legal.canRaise) type = 'allin'
        else if (legal.canRaise) {
          type = game.hand.currentBet === 0 ? 'bet' : 'raise'
          amount = legal.minRaiseTo + Math.floor(random() * (legal.maxRaiseTo - legal.minRaiseTo + 1))
        } else type = legal.callAmount === 0 ? 'check' : 'call'
        game.act(game.hand.currentTurn, type, amount)
        actions += 1
        if (game.isActivePhase()) assert.equal(totalChips(game) + game.pot(), totalBefore)
      }
      assert.equal(game.hand.phase, 'settled')
      assert.equal(totalChips(game), totalBefore)
      assert.equal(game.pot(), game.hand.players.reduce((sum, player) => sum + player.totalBet, 0))
      assert.equal(game.hand.winners.reduce((sum, winner) => sum + winner.amount, 0), game.pot())
      assert.ok(game.hand.winners.length >= 1)
      game.hand.winners.forEach((winner) => {
        assert.ok(winner.amount > 0)
        assert.equal(game.handPlayer(winner.id).folded, false)
      })
      assert.ok(game.hand.players.every((player) => player.totalBet >= 0 && player.bet >= 0))
    }
  }
  assert.ok(hands > 150)
  assert.ok(actions > 500)
})
