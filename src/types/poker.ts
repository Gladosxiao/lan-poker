export type Phase = 'idle' | 'preflop' | 'flop' | 'turn' | 'river' | 'settled'

export interface PlayerStats {
  hands: number
  wins: number
  voluntaryHands: number
  folds: number
  raises: number
  totalWon: number
  totalWagered: number
  biggestPot: number
}

export interface PlayerState {
  id: string
  name: string
  stack: number
  debt: number
  loans: number
  connected: boolean
  joinedAt: string
  stats: PlayerStats
  net: number
  hand: null | {
    bet: number
    totalBet: number
    folded: boolean
    allIn: boolean
    lastAction: string
  }
  holeCards: string[]
}

export interface GameState {
  phase: Phase
  running: boolean
  config: {
    maxPlayers: number
    initialChips: number
    smallBlind: number
    bigBlind: number
    loanAmount: number
    actionSeconds: number
    nextHandSeconds: number
    autoNext: boolean
  }
  stats: {
    completedHands: number
    totalPot: number
    bankIssued: number
    bankRepaid: number
    startedAt: string
    playerCount: number
    onlineCount: number
  }
  players: PlayerState[]
  hand: {
    number: number
    phase: Phase
    board: string[]
    pot: number
    currentBet: number
    minRaise: number
    currentTurn: string | null
    dealerId: string | null
    smallBlindId: string | null
    bigBlindId: string | null
    winners: Array<{ id: string; amount: number; handName: string }>
    message: string
    nextHandAt: number | null
  }
  legal: null | {
    available: boolean
    callAmount: number
    canCheck?: boolean
    canRaise?: boolean
    minRaiseTo: number
    maxRaiseTo: number
    pot: number
  }
  events: Array<{ id: string; text: string; type: string; playerId: string | null; at: string }>
  serverTime: number
  turnDeadline: number | null
  hostAuthenticated: boolean
  hostReveal: boolean
}

export interface Session {
  playerId: string
  token: string
  name: string
}

export interface Ack {
  ok: boolean
  error?: string
  playerId?: string
  token?: string
  name?: string
}
