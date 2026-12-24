import { randomInt, randomUUID } from 'node:crypto';
import evaluator from 'poker-evaluator';

const PokerEvaluator = evaluator;
const PHASES = ['idle', 'preflop', 'flop', 'turn', 'river', 'settled'];
const HAND_NAMES = {
  'high card': '高牌',
  'one pair': '一对',
  'two pair': '两对',
  'three of a kind': '三条',
  straight: '顺子',
  flush: '同花',
  'full house': '葫芦',
  'four of a kind': '四条',
  'straight flush': '同花顺',
};

export const DEFAULT_CONFIG = {
  maxPlayers: 15,
  initialChips: 10000,
  smallBlind: 50,
  bigBlind: 100,
  loanAmount: 5000,
  actionSeconds: 90,
  nextHandSeconds: 36,
  autoNext: true,
};

function emptyHand() {
  return {
    number: 0,
    phase: 'idle',
    board: [],
    players: [],
    currentBet: 0,
    minRaise: DEFAULT_CONFIG.bigBlind,
    currentTurn: null,
    dealerId: null,
    smallBlindId: null,
    bigBlindId: null,
    winners: [],
    message: '等待房主开局',
    nextHandAt: null,
    turnId: 0,
  };
}

function createDeck() {
  const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
  const suits = ['c', 'd', 'h', 's'];
  const deck = suits.flatMap((suit) => ranks.map((rank) => `${rank}${suit}`));
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const target = randomInt(index + 1);
    [deck[index], deck[target]] = [deck[target], deck[index]];
  }
  return deck;
}

function validatedConfig(patch, base = DEFAULT_CONFIG) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('配置格式无效');
  const next = { ...base };
  const numeric = ['initialChips', 'smallBlind', 'bigBlind', 'loanAmount', 'actionSeconds', 'nextHandSeconds'];
  numeric.forEach((key) => {
    if (patch[key] !== undefined) {
      const value = Math.floor(Number(patch[key]));
      const limits = {
        initialChips: [100, 1000000], smallBlind: [1, 10000], bigBlind: [2, 20000],
        loanAmount: [100, 1000000], actionSeconds: [10, 120], nextHandSeconds: [5, 120],
      }[key];
      if (!Number.isFinite(value) || value < limits[0] || value > limits[1]) throw new Error(`${key} 设置无效`);
      next[key] = value;
    }
  });
  if (patch.maxPlayers !== undefined && patch.maxPlayers !== DEFAULT_CONFIG.maxPlayers) throw new Error('maxPlayers 设置无效');
  if (patch.autoNext !== undefined) {
    if (typeof patch.autoNext !== 'boolean') throw new Error('autoNext 设置无效');
    next.autoNext = patch.autoNext;
  }
  if (next.bigBlind < next.smallBlind * 2) throw new Error('大盲至少应是小盲的 2 倍');
  return next;
}

function validatedSavedConfig(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('牌局存档格式无效');
  if (saved.version !== 1) throw new Error('牌局存档版本不受支持');
  if (!Array.isArray(saved.players) || !saved.hand || !Array.isArray(saved.hand.players)
    || !Array.isArray(saved.hand.board) || !Array.isArray(saved.deck ?? [])
    || !saved.stats || !Array.isArray(saved.events ?? [])) throw new Error('牌局存档结构无效');
  const ids = new Set();
  const tokens = new Set();
  saved.players.forEach((player) => {
    const valid = player && typeof player.id === 'string' && player.id
      && typeof player.token === 'string' && player.token
      && typeof player.name === 'string' && player.name
      && Number.isSafeInteger(player.stack) && player.stack >= 0
      && Number.isSafeInteger(player.debt) && player.debt >= 0
      && Number.isSafeInteger(player.loans) && player.loans >= 0
      && player.stats && ['hands', 'wins', 'voluntaryHands', 'folds', 'raises', 'totalWon', 'totalWagered', 'biggestPot']
        .every((key) => Number.isSafeInteger(player.stats[key]) && player.stats[key] >= 0);
    if (!valid || ids.has(player.id) || tokens.has(player.token)) throw new Error('牌局存档中的玩家账目无效');
    ids.add(player.id);
    tokens.add(player.token);
  });
  const handIds = new Set();
  const invalidHand = !isValidPhase(saved.hand.phase)
    || saved.hand.players.length > saved.players.length
    || saved.hand.players.some((player) => {
      const valid = player && ids.has(player.id) && !handIds.has(player.id)
        && Number.isSafeInteger(player.totalBet) && player.totalBet >= 0;
      if (valid) handIds.add(player.id);
      return !valid;
    });
  if (!Number.isSafeInteger(saved.handNumber) || saved.handNumber < 0
    || invalidHand
    || ['completedHands', 'totalPot', 'bankIssued', 'bankRepaid']
      .some((key) => !Number.isSafeInteger(saved.stats[key]) || saved.stats[key] < 0)) {
    throw new Error('牌局存档中的手牌或统计无效');
  }
  return validatedConfig({ ...DEFAULT_CONFIG, ...saved.config });
}

function nextItem(items, fromId, predicate = () => true) {
  if (!items.length) return null;
  const start = Math.max(-1, items.findIndex((item) => item.id === fromId));
  for (let offset = 1; offset <= items.length; offset += 1) {
    const item = items[(start + offset) % items.length];
    if (predicate(item)) return item;
  }
  return null;
}

function orderedFromDealer(players, dealerId) {
  const first = nextItem(players, dealerId);
  if (!first) return players;
  const start = players.findIndex((player) => player.id === first.id);
  return [...players.slice(start), ...players.slice(0, start)];
}

export class PokerEngine {
  constructor(saved = null) {
    this.config = { ...DEFAULT_CONFIG };
    this.players = [];
    this.hand = emptyHand();
    this.deck = [];
    this.dealerId = null;
    this.handNumber = 0;
    this.running = false;
    this.stats = {
      completedHands: 0,
      totalPot: 0,
      bankIssued: 0,
      bankRepaid: 0,
      startedAt: new Date().toISOString(),
    };
    this.events = [];
    if (saved) this.restore(saved);
  }

  addPlayer(name) {
    if (this.players.length >= this.config.maxPlayers) throw new Error('牌桌已满（15 人）');
    const normalized = String(name ?? '').trim().replace(/\s+/g, ' ');
    if (normalized.length < 2 || normalized.length > 12) throw new Error('昵称需要 2–12 个字符');
    if (this.players.some((player) => player.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
      throw new Error('这个昵称已经在牌桌上');
    }
    const player = {
      id: randomUUID(),
      token: randomUUID() + randomUUID(),
      name: normalized,
      stack: this.config.initialChips,
      debt: 0,
      loans: 0,
      connected: true,
      joinedAt: new Date().toISOString(),
      stats: {
        hands: 0,
        wins: 0,
        voluntaryHands: 0,
        folds: 0,
        raises: 0,
        totalWon: 0,
        totalWagered: 0,
        biggestPot: 0,
      },
    };
    this.players.push(player);
    this.log(`${player.name} 加入了牌桌`, 'join', player.id);
    return player;
  }

  player(id) {
    return this.players.find((player) => player.id === id);
  }

  playerByToken(token) {
    return this.players.find((player) => player.token === token);
  }

  setConnected(id, connected) {
    const player = this.player(id);
    if (player) player.connected = connected;
  }

  handPlayer(id) {
    return this.hand.players.find((player) => player.id === id);
  }

  activeHandPlayers() {
    return this.hand.players.filter((player) => !player.folded);
  }

  actionablePlayers() {
    return this.hand.players.filter((player) => !player.folded && !player.allIn);
  }

  pot() {
    return this.hand.players.reduce((sum, player) => sum + player.totalBet, 0);
  }

  isActivePhase() {
    return ['preflop', 'flop', 'turn', 'river'].includes(this.hand.phase);
  }

  startHand() {
    if (this.isActivePhase()) throw new Error('当前牌局尚未结束');
    const eligible = this.players.filter((player) => player.connected && player.stack > 0);
    if (eligible.length < 2) throw new Error('至少需要 2 位在线且有筹码的玩家');
    this.running = true;
    this.handNumber += 1;
    const dealer = this.dealerId
      ? nextItem(eligible, this.dealerId)
      : eligible[randomInt(eligible.length)];
    this.dealerId = dealer.id;
    this.deck = createDeck();
    this.hand = {
      ...emptyHand(),
      number: this.handNumber,
      phase: 'preflop',
      dealerId: dealer.id,
      minRaise: this.config.bigBlind,
      players: eligible.map((player) => ({
        id: player.id,
        holeCards: [this.deck.pop(), this.deck.pop()],
        bet: 0,
        totalBet: 0,
        folded: false,
        allIn: false,
        acted: false,
        actedAtBet: null,
        voluntary: false,
        lastAction: '',
      })),
      message: `第 ${this.handNumber} 手牌 · 翻牌前`,
    };
    eligible.forEach((player) => { player.stats.hands += 1; });

    const headsUp = eligible.length === 2;
    const smallBlind = headsUp ? dealer : nextItem(eligible, dealer.id);
    const bigBlind = nextItem(eligible, smallBlind.id);
    this.hand.smallBlindId = smallBlind.id;
    this.hand.bigBlindId = bigBlind.id;
    this.commit(smallBlind.id, this.config.smallBlind, '小盲');
    this.commit(bigBlind.id, this.config.bigBlind, '大盲');
    // 短码大盲全下不会降低翻牌前的跟注底线，仍须补足完整大盲。
    this.hand.currentBet = this.config.bigBlind;
    const first = headsUp ? smallBlind : nextItem(eligible, bigBlind.id);
    this.hand.currentTurn = first && !this.handPlayer(first.id)?.allIn
      ? first.id
      : this.nextTurn(first.id);
    this.hand.turnId += 1;
    this.log(`第 ${this.handNumber} 手牌开始，${dealer.name} 坐庄`, 'hand');
    if (!this.hand.currentTurn) this.advanceStreet();
    return this.snapshot();
  }

  nextTurn(fromId) {
    const next = nextItem(this.hand.players, fromId, (player) => !player.folded && !player.allIn);
    return next?.id ?? null;
  }

  commit(playerId, requested, label = '') {
    const account = this.player(playerId);
    const participant = this.handPlayer(playerId);
    const amount = Math.max(0, Math.min(Math.floor(requested), account.stack));
    account.stack -= amount;
    account.stats.totalWagered += amount;
    participant.bet += amount;
    participant.totalBet += amount;
    if (account.stack === 0) participant.allIn = true;
    if (label) participant.lastAction = `${label} ${amount}`;
    return amount;
  }

  legalActions(playerId) {
    const participant = this.handPlayer(playerId);
    const account = this.player(playerId);
    if (!participant || !account || this.hand.currentTurn !== playerId || !this.isActivePhase()) {
      return { available: false, callAmount: 0, minRaiseTo: 0, maxRaiseTo: 0 };
    }
    const callAmount = Math.min(Math.max(0, this.hand.currentBet - participant.bet), account.stack);
    const maxRaiseTo = participant.bet + account.stack;
    const canRaise = maxRaiseTo > this.hand.currentBet
      && (participant.actedAtBet == null
        || this.hand.currentBet - participant.actedAtBet >= this.hand.minRaise);
    return {
      available: true,
      callAmount,
      canCheck: this.hand.currentBet === participant.bet,
      canRaise,
      minRaiseTo: Math.min(maxRaiseTo, this.hand.currentBet === 0
        ? this.config.bigBlind
        : this.hand.currentBet + this.hand.minRaise),
      maxRaiseTo,
      pot: this.pot(),
    };
  }

  act(playerId, type, rawAmount = 0, automatic = false) {
    if (!this.isActivePhase()) throw new Error('当前不在下注阶段');
    if (this.hand.currentTurn !== playerId) throw new Error('还没轮到你');
    const participant = this.handPlayer(playerId);
    const account = this.player(playerId);
    const legal = this.legalActions(playerId);
    const callAmount = legal.callAmount;
    let message = '';

    if (type === 'fold') {
      participant.folded = true;
      participant.lastAction = automatic ? '超时弃牌' : '弃牌';
      account.stats.folds += 1;
      message = `${account.name} ${participant.lastAction}`;
    } else if (type === 'check') {
      if (callAmount !== 0) throw new Error('当前需要跟注，不能让牌');
      participant.lastAction = '让牌';
      message = `${account.name} 让牌`;
    } else if (type === 'call') {
      const paid = this.commit(playerId, callAmount);
      participant.lastAction = participant.allIn ? `全下跟注 ${paid}` : `跟注 ${paid}`;
      message = `${account.name} ${participant.lastAction}`;
    } else if (['bet', 'raise', 'allin'].includes(type)) {
      const maxRaiseTo = participant.bet + account.stack;
      const target = type === 'allin' ? maxRaiseTo : Math.floor(Number(rawAmount));
      if (!Number.isFinite(target) || target <= participant.bet || target > maxRaiseTo) {
        throw new Error('下注金额无效');
      }
      if (target <= this.hand.currentBet) {
        if (target !== maxRaiseTo) throw new Error('加注必须高于当前注额');
        const paid = this.commit(playerId, account.stack);
        participant.lastAction = `全下跟注 ${paid}`;
      } else {
        if (this.hand.currentBet === 0 && target < this.config.bigBlind && target !== maxRaiseTo) {
          throw new Error(`最小下注为 ${this.config.bigBlind}`);
        }
        const minimum = this.hand.currentBet === 0 ? this.config.bigBlind : this.hand.currentBet + this.hand.minRaise;
        if (target < minimum && target !== maxRaiseTo) throw new Error(`最小加注到 ${minimum}`);
        if (!legal.canRaise) throw new Error('本轮不能再次加注：未面对完整加注，只能跟注或弃牌');
        const previousBet = this.hand.currentBet;
        const paid = this.commit(playerId, target - participant.bet);
        const increase = participant.bet - previousBet;
        if (increase >= this.hand.minRaise) this.hand.minRaise = increase;
        this.hand.currentBet = participant.bet;
        participant.lastAction = `${participant.allIn ? '全下' : previousBet ? '加注到' : '下注'} ${participant.bet}`;
        account.stats.raises += 1;
        this.hand.players.forEach((player) => {
          if (player.id !== playerId && !player.folded && !player.allIn) player.acted = false;
        });
      }
      message = `${account.name} ${participant.lastAction}`;
    } else {
      throw new Error('不支持的操作');
    }

    participant.acted = true;
    participant.actedAtBet = this.hand.currentBet;
    if (this.hand.phase === 'preflop' && ['call', 'bet', 'raise', 'allin'].includes(type) && !participant.voluntary) {
      participant.voluntary = true;
      account.stats.voluntaryHands += 1;
    }
    this.log(message, automatic ? 'timeout' : 'action', playerId);

    if (this.activeHandPlayers().length === 1) this.settleByFold();
    else if (this.roundComplete()) this.advanceStreet();
    else {
      this.hand.currentTurn = this.nextTurn(playerId);
      this.hand.turnId += 1;
    }
    return this.snapshot();
  }

  roundComplete() {
    const actionable = this.actionablePlayers();
    return actionable.every((player) => player.acted && player.bet === this.hand.currentBet);
  }

  dealBoard(count) {
    this.deck.pop();
    for (let index = 0; index < count; index += 1) this.hand.board.push(this.deck.pop());
  }

  advanceStreet() {
    if (this.activeHandPlayers().length === 1) return this.settleByFold();
    const actionable = this.actionablePlayers();
    if (actionable.length <= 1) {
      while (this.hand.board.length < 5) {
        this.dealBoard(this.hand.board.length === 0 ? 3 : 1);
      }
      return this.showdown();
    }
    if (this.hand.phase === 'river') return this.showdown();
    const nextPhase = { preflop: 'flop', flop: 'turn', turn: 'river' }[this.hand.phase];
    this.hand.phase = nextPhase;
    this.dealBoard(nextPhase === 'flop' ? 3 : 1);
    this.hand.currentBet = 0;
    this.hand.minRaise = this.config.bigBlind;
    this.hand.players.forEach((player) => {
      player.bet = 0;
      player.acted = false;
      player.actedAtBet = null;
      if (!player.folded && !player.allIn) player.lastAction = '';
    });
    const labels = { flop: '翻牌圈', turn: '转牌圈', river: '河牌圈' };
    this.hand.message = `第 ${this.hand.number} 手牌 · ${labels[nextPhase]}`;
    const firstToAct = nextItem(
      this.hand.players,
      this.hand.dealerId,
      (player) => !player.folded && !player.allIn,
    );
    this.hand.currentTurn = firstToAct?.id ?? null;
    this.hand.turnId += 1;
    return null;
  }

  returnUncalledBet() {
    const contributors = this.hand.players
      .filter((player) => player.totalBet > 0)
      .sort((left, right) => right.totalBet - left.totalBet);
    if (contributors.length < 2) return 0;
    const [top, runnerUp] = contributors;
    if (top.folded || top.totalBet <= runnerUp.totalBet) return 0;
    const excess = top.totalBet - runnerUp.totalBet;
    const account = this.player(top.id);
    if (!account) return 0;
    top.totalBet -= excess;
    top.bet = Math.max(0, top.bet - excess);
    account.stack += excess;
    account.stats.totalWagered -= excess;
    return excess;
  }

  buildSidePots() {
    const levels = [...new Set(this.hand.players.map((player) => player.totalBet).filter(Boolean))].sort((a, b) => a - b);
    const pots = [];
    let previous = 0;
    let unassigned = 0;
    levels.forEach((level) => {
      const contributors = this.hand.players.filter((player) => player.totalBet >= level);
      const amount = (level - previous) * contributors.length;
      const eligible = contributors.filter((player) => !player.folded).map((player) => player.id);
      previous = level;
      if (eligible.length) {
        pots.push({ amount: amount + unassigned, eligible });
        unassigned = 0;
      } else {
        unassigned += amount;
      }
    });
    if (unassigned && pots.length) pots[pots.length - 1].amount += unassigned;
    return pots;
  }

  showdown() {
    const evaluations = new Map();
    this.activeHandPlayers().forEach((participant) => {
      evaluations.set(participant.id, PokerEvaluator.evalHand([...participant.holeCards, ...this.hand.board]));
    });
    this.settle(evaluations);
  }

  settleByFold() {
    const winner = this.activeHandPlayers()[0];
    this.settle(new Map(), winner?.id);
  }

  settle(evaluations, foldWinnerId = null) {
    const payout = new Map();
    const handNames = new Map();
    if (!foldWinnerId) this.returnUncalledBet();
    const pots = foldWinnerId
      ? [{ amount: this.pot(), eligible: [foldWinnerId] }]
      : this.buildSidePots();
    const seatOrder = orderedFromDealer(this.hand.players, this.hand.dealerId).map((player) => player.id);

    pots.forEach((pot) => {
      let winners = pot.eligible;
      if (!foldWinnerId && winners.length > 1) {
        const best = Math.max(...winners.map((id) => evaluations.get(id).value));
        winners = winners.filter((id) => evaluations.get(id).value === best);
      }
      const share = Math.floor(pot.amount / winners.length);
      let remainder = pot.amount - share * winners.length;
      const remainderOrder = seatOrder.filter((id) => winners.includes(id));
      winners.forEach((id) => {
        const extra = remainderOrder.indexOf(id) < remainder ? 1 : 0;
        payout.set(id, (payout.get(id) ?? 0) + share + extra);
        handNames.set(id, evaluations.get(id)?.handName ?? null);
      });
      remainder = 0;
    });

    payout.forEach((amount, id) => {
      const account = this.player(id);
      account.stack += amount;
      account.stats.wins += 1;
      account.stats.totalWon += amount;
      account.stats.biggestPot = Math.max(account.stats.biggestPot, amount);
    });
    this.hand.winners = [...payout.entries()].map(([id, amount]) => ({
      id,
      amount,
      handName: HAND_NAMES[handNames.get(id)] ?? '其他玩家弃牌',
    }));
    this.hand.phase = 'settled';
    this.hand.currentTurn = null;
    this.hand.message = this.hand.winners.map((winner) => `${this.player(winner.id).name} +${winner.amount}`).join(' · ');
    this.hand.nextHandAt = Date.now() + this.config.nextHandSeconds * 1000;
    this.stats.completedHands += 1;
    this.stats.totalPot += this.pot();
    this.log(`第 ${this.hand.number} 手牌结算：${this.hand.message}`, 'settle');
  }

  loan(playerId) {
    if (!['idle', 'settled'].includes(this.hand.phase)) throw new Error('请在本手牌结束后贷款');
    const player = this.player(playerId);
    if (!player) throw new Error('玩家不存在');
    if (player.stack !== 0) throw new Error('筹码归零后才能贷款');
    player.stack = this.config.loanAmount;
    player.debt += this.config.loanAmount;
    player.loans += 1;
    this.stats.bankIssued += this.config.loanAmount;
    this.log(`${player.name} 向银行贷款 ${this.config.loanAmount}，累计负债 ${player.debt}`, 'loan', playerId);
    return player;
  }

  repay(playerId, rawAmount) {
    if (!['idle', 'settled'].includes(this.hand.phase)) throw new Error('请在本手牌结束后还贷');
    const player = this.player(playerId);
    const amount = Math.floor(Number(rawAmount));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('还贷金额必须大于 0');
    if (amount > player.stack || amount > player.debt) throw new Error('还贷金额超过筹码或负债');
    player.stack -= amount;
    player.debt -= amount;
    this.stats.bankRepaid += amount;
    this.log(`${player.name} 归还银行贷款 ${amount}，剩余负债 ${player.debt}`, 'loan', playerId);
    return player;
  }

  updateConfig(patch) {
    if (this.isActivePhase()) throw new Error('牌局结束后才能修改设置');
    this.config = validatedConfig(patch, this.config);
    this.log('房主更新了牌桌设置', 'host');
  }

  stop() {
    if (this.isActivePhase()) {
      this.hand.players.forEach((participant) => {
        const account = this.player(participant.id);
        if (account) account.stack += participant.totalBet;
      });
      this.log(`房主终止第 ${this.hand.number} 手牌，已退回全部下注`, 'host');
      this.hand = { ...emptyHand(), number: this.handNumber, message: '牌局已由房主关闭' };
      this.deck = [];
    } else {
      this.hand.nextHandAt = null;
      this.log('房主暂停了自动开局', 'host');
    }
    this.running = false;
  }

  log(text, type = 'info', playerId = null) {
    this.events.unshift({ id: randomUUID(), text, type, playerId, at: new Date().toISOString() });
    this.events = this.events.slice(0, 100);
  }

  publicPlayer(player, viewerId, revealAll = false) {
    const participant = this.handPlayer(player.id);
    const reveal = revealAll || (this.hand.phase === 'settled' && participant && !participant.folded);
    return {
      id: player.id,
      name: player.name,
      stack: player.stack,
      debt: player.debt,
      loans: player.loans,
      connected: player.connected,
      joinedAt: player.joinedAt,
      stats: player.stats,
      net: player.stack - player.debt - this.config.initialChips,
      hand: participant ? {
        bet: participant.bet,
        totalBet: participant.totalBet,
        folded: participant.folded,
        allIn: participant.allIn,
        lastAction: participant.lastAction,
      } : null,
      holeCards: player.id === viewerId || reveal ? participant?.holeCards ?? [] : [],
    };
  }

  snapshot(viewerId = null, revealAll = false) {
    return {
      phase: this.hand.phase,
      running: this.running,
      config: { ...this.config },
      stats: { ...this.stats, playerCount: this.players.length, onlineCount: this.players.filter((player) => player.connected).length },
      players: this.players.map((player) => this.publicPlayer(player, viewerId, revealAll)),
      hand: {
        number: this.hand.number,
        phase: this.hand.phase,
        board: this.hand.board,
        pot: this.pot(),
        currentBet: this.hand.currentBet,
        minRaise: this.hand.minRaise,
        currentTurn: this.hand.currentTurn,
        dealerId: this.hand.dealerId,
        smallBlindId: this.hand.smallBlindId,
        bigBlindId: this.hand.bigBlindId,
        winners: this.hand.winners,
        message: this.hand.message,
        nextHandAt: this.hand.nextHandAt,
      },
      legal: viewerId ? this.legalActions(viewerId) : null,
      events: this.events.slice(0, 30),
      serverTime: Date.now(),
    };
  }

  toJSON() {
    return {
      version: 1,
      config: this.config,
      players: this.players,
      hand: this.hand,
      deck: this.deck,
      dealerId: this.dealerId,
      handNumber: this.handNumber,
      running: this.running,
      stats: this.stats,
      events: this.events,
    };
  }

  restore(saved) {
    this.config = validatedSavedConfig(saved);
    this.players = saved.players;
    this.hand = saved.hand ?? emptyHand();
    this.deck = saved.deck ?? [];
    this.dealerId = saved.dealerId ?? null;
    this.handNumber = saved.handNumber ?? 0;
    this.running = false;
    this.stats = { ...this.stats, ...saved.stats };
    this.events = saved.events ?? [];
    this.players.forEach((player) => { player.connected = false; });
    if (this.isActivePhase()) {
      this.hand.players.forEach((participant) => {
        const account = this.player(participant.id);
        if (account) account.stack += participant.totalBet;
      });
      this.hand = emptyHand();
      this.deck = [];
      this.log('服务器重启，未完成的牌局已退回全部下注', 'system');
    }
  }
}

export function isValidPhase(phase) {
  return PHASES.includes(phase);
}
