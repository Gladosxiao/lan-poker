import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BookOpen, ChevronRight, Clock3, Coins, Landmark, ShieldCheck, Spade, Users, Wifi, WifiOff } from 'lucide-react'
import { usePoker } from '../hooks/usePoker'
import { useGameAudio } from '../hooks/useGameAudio'
import type { GameState } from '../types/poker'
import { PlayerAvatar, PlayingCard } from '../components/Cards'
import { formatChips } from '../lib/format'
import { Modal } from '../components/Modal'
import { PokerTable } from '../components/PokerTable'
import { PokerChip } from '../components/PokerChip'
import { WinCelebration } from '../components/WinCelebration'
import { AudioControls } from '../components/AudioControls'

function Brand() {
  return <div className="brand"><span className="brand-mark"><Spade size={19} fill="currentColor" /></span><span>LAN <b>POKER</b></span></div>
}

function Connection({ connected }: { connected: boolean }) {
  return <span className={`connection ${connected ? 'online' : ''}`}>{connected ? <Wifi size={14} /> : <WifiOff size={14} />}{connected ? '已连接' : '连接中'}</span>
}

function JoinScreen({ connected, busy, error, login }: ReturnType<typeof usePoker> extends infer T ? T extends { login: infer L } ? { connected: boolean; busy: boolean; error: string; login: L } : never : never) {
  const [name, setName] = useState('')
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) login(name) }
  return (
    <main className="join-page">
      <section className="join-hero">
        <Brand />
        <div className="hero-copy">
          <span className="hero-kicker">PRIVATE TABLE · 15 SEATS</span>
          <h1>今晚，<em>上桌。</em></h1>
          <p>一副牌，一群朋友。笔记本做主机，手机就是你的私人牌桌。</p>
        </div>
        <div className="hero-cards" aria-hidden="true">
          <div className="hero-card hero-card-one"><PlayingCard card="As" /></div>
          <div className="hero-card hero-card-two"><PlayingCard card="Kh" /></div>
          <PokerChip className="hero-chip chip-one" value={100} size={44} /><PokerChip className="hero-chip chip-two" value={50} size={44} tone="red" />
        </div>
        <div className="hero-meta"><span><ShieldCheck size={15} />家庭局域网专用</span><span><Users size={15} />最多 15 位玩家</span></div>
      </section>
      <section className="join-form-wrap">
        <form className="join-form" onSubmit={submit}>
          <Connection connected={connected} />
          <h2>加入私人牌局</h2>
          <p>输入昵称即可入座，筹码和战绩会保存在主机。</p>
          <label htmlFor="nickname">你的昵称</label>
          <input id="nickname" value={name} onChange={(event) => setName(event.target.value)} placeholder="2–12 个字符" minLength={2} maxLength={12} autoComplete="nickname" autoFocus required />
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button join-button" disabled={!connected || busy || name.trim().length < 2}>
            {busy ? '正在入座…' : '进入牌桌'}<ChevronRight size={19} />
          </button>
          <div className="join-promises"><span>无需注册</span><span>断线重连</span><span>免费娱乐</span></div>
        </form>
        <a className="host-entry" href="/host">我是房主，打开主机面板<ChevronRight size={15} /></a>
      </section>
    </main>
  )
}

function BankModal({ state, selfId, close, perform }: { state: GameState; selfId: string; close: () => void; perform: ReturnType<typeof usePoker>['perform'] }) {
  const self = state.players.find((player) => player.id === selfId)!
  const [repay, setRepay] = useState(Math.min(self.stack, self.debt))
  const betweenHands = state.phase === 'idle' || state.phase === 'settled'
  const canLoan = betweenHands && self.stack === 0
  return (
    <Modal title="银行贷款" onClose={close}>
      <div className="bank-balance">
        <span>可用筹码<strong>{formatChips(self.stack)}</strong></span>
        <span>未还贷款<strong>{formatChips(self.debt)}</strong></span>
      </div>
      <div className="loan-notice"><Landmark size={20} /><p>每次可借 <strong>{formatChips(state.config.loanAmount)}</strong>，无利息。贷款后头像会显示“贷”标记，直至全部归还。</p></div>
      <button className="primary-button full-button" disabled={!canLoan} onClick={async () => { if (await perform('bank:loan', undefined, '贷款已到账')) close() }}>
        借款 {formatChips(state.config.loanAmount)}
      </button>
      {!betweenHands && <p className="field-hint">本手牌结束后可办理贷款和还贷。</p>}
      {betweenHands && self.stack > 0 && <p className="field-hint">筹码归零后才能再次贷款。</p>}
      {self.debt > 0 && (
        <div className="repay-section">
          <label htmlFor="repay">归还贷款</label>
          <div className="repay-row">
            <input id="repay" type="number" min={1} max={Math.min(self.stack, self.debt)} value={repay} onChange={(event) => setRepay(Number(event.target.value))} />
            <button className="secondary-button" disabled={!betweenHands || repay <= 0 || repay > Math.min(self.stack, self.debt)} onClick={async () => { if (await perform('bank:repay', { amount: repay }, '还款成功')) close() }}>确认还贷</button>
          </div>
          <button className="text-button" onClick={() => setRepay(Math.min(self.stack, self.debt))}>填入当前可还上限</button>
        </div>
      )}
    </Modal>
  )
}

const handRankings = [
  ['同花顺', '10♠ J♠ Q♠ K♠ A♠', '同一花色的连续五张'],
  ['四条', '9♠ 9♥ 9♦ 9♣ A♠', '四张同点数'],
  ['葫芦', 'K♠ K♥ K♦ 4♣ 4♠', '三条加一对'],
  ['同花', 'A♥ J♥ 8♥ 5♥ 2♥', '五张同一花色'],
  ['顺子', '10♠ 9♥ 8♦ 7♣ 6♠', '五张连续点数'],
  ['三条', 'Q♠ Q♥ Q♦ 9♣ 4♠', '三张同点数'],
  ['两对', 'J♠ J♥ 8♦ 8♣ A♠', '两个不同对子'],
  ['一对', 'A♠ A♥ K♦ 8♣ 4♠', '两张同点数'],
  ['高牌', 'A♠ Q♥ 9♦ 6♣ 3♠', '以上牌型都没有'],
]

function RulesModal({ close, bigBlind }: { close: () => void; bigBlind: number }) {
  return (
    <Modal title="玩法速览" onClose={close}>
      <div className="rules-content">
        <section><b>01</b><div><h3>两张底牌，五张公共牌</h3><p>用任意五张组成最佳牌型。经过翻牌前、翻牌、转牌、河牌四轮下注，最后比牌。</p></div></section>
        <section><b>02</b><div><h3>轮到你时行动</h3><p>可让牌、跟注、加注或全下；有下注时也可弃牌。倒计时结束会自动让牌或弃牌。</p></div></section>
        <section><b>03</b><div><h3>筹码归零可贷款</h3><p>局间向银行借款继续游戏，头像会显示“贷”。赢牌后可在银行面板归还，负债会保留。</p></div></section>
        <div className="tutorial-heading"><span>牌型教程</span><h3>从强到弱，取最佳五张</h3></div>
        <div className="tutorial-hands">{handRankings.map(([name, example, description], index) => <div className="tutorial-hand" key={name}><b>{String(index + 1).padStart(2, '0')}</b><div><strong>{name}</strong><span>{description}</span></div><code>{example}</code></div>)}</div>
        <div className="tie-rules"><h3>同牌型怎么分胜负？</h3><p>先比较牌型的关键点数，再依次比较踢脚。例如一对先比对子点数，再比剩下的三张单牌。</p><p>花色影响能否组成同花或同花顺，但<strong>花色之间不分大小</strong>。如果两人的最佳五张牌点数完全相同，即使花色不同也平分底池。</p></div>
        <p className="rules-note">当前大盲 {formatChips(bigBlind)} · 仅作朋友间娱乐，不涉及真实货币。</p>
      </div>
    </Modal>
  )
}

function ActionPanel({ state, busy, perform }: { state: GameState; busy: boolean; perform: ReturnType<typeof usePoker>['perform'] }) {
  const legal = state.legal
  const [raiseTo, setRaiseTo] = useState(legal?.minRaiseTo || state.config.bigBlind)
  if (!legal?.available) return null
  const act = (type: string, amount?: number) => perform('player:action', { type, amount })
  const preset = (ratio: number) => {
    const participant = state.players.find((player) => player.id === state.hand.currentTurn)
    const target = (participant?.hand?.bet || 0) + legal.callAmount + Math.round((state.hand.pot + legal.callAmount) * ratio)
    setRaiseTo(Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, target)))
  }
  return (
    <div className="action-panel">
      {legal.canRaise && (
        <div className="raise-controls">
          <div className="raise-heading"><span>加注到</span><input aria-label="加注到的金额" type="number" step={state.config.smallBlind} value={raiseTo} min={legal.minRaiseTo} max={legal.maxRaiseTo} onChange={(event) => setRaiseTo(Number(event.target.value))} /></div>
          <input className="raise-slider" aria-label="调整加注金额" type="range" min={legal.minRaiseTo} max={legal.maxRaiseTo} step={state.config.smallBlind} value={raiseTo} onChange={(event) => setRaiseTo(Number(event.target.value))} />
          <div className="raise-presets"><button onClick={() => setRaiseTo(legal.minRaiseTo)}>最小</button><button onClick={() => preset(0.5)}>1/2 池</button><button onClick={() => preset(0.75)}>3/4 池</button><button onClick={() => preset(1)}>满池</button></div>
        </div>
      )}
      <div className="action-buttons">
        <button className="fold-button" disabled={busy} onClick={() => act('fold')}>弃牌</button>
        <button className="call-button" disabled={busy} onClick={() => act(legal.callAmount ? 'call' : 'check')}>{legal.callAmount ? `跟注 ${formatChips(legal.callAmount)}` : '让牌'}</button>
        {legal.canRaise && <button className="raise-button" disabled={busy || !Number.isSafeInteger(raiseTo) || raiseTo < legal.minRaiseTo || raiseTo > legal.maxRaiseTo} onClick={() => act(state.hand.currentBet ? 'raise' : 'bet', raiseTo)}>{state.hand.currentBet ? '加注' : '下注'} {formatChips(raiseTo)}</button>}
        {legal.canRaise && <button className="allin-button" disabled={busy} onClick={() => act('allin')}>全下</button>}
      </div>
    </div>
  )
}

export default function PlayerPage() {
  const poker = usePoker('player')
  const { state, session, connected, error, notice, busy, perform, serverOffset } = poker
  const audio = useGameAudio(state, session?.playerId)
  const [bankOpen, setBankOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [session])
  const self = useMemo(() => state?.players.find((player) => player.id === session?.playerId), [state, session])
  if (!session) return <JoinScreen {...poker} />
  if (!state || !self) return <main className="loading-screen"><Brand /><div className="loader" /><p>正在回到你的座位…</p>{error && <span role="alert">{error}</span>}</main>

  const currentPlayer = state.players.find((player) => player.id === state.hand.currentTurn)
  const myTurn = state.hand.currentTurn === self.id
  const clockNow = now ? now + serverOffset : state.serverTime
  const turnSeconds = state.turnDeadline ? Math.max(0, Math.ceil((state.turnDeadline - clockNow) / 1000)) : 0
  const nextSeconds = state.hand.nextHandAt ? Math.max(0, Math.ceil((state.hand.nextHandAt - clockNow) / 1000)) : 0
  const winner = state.hand.winners.find((item) => item.id === self.id)

  return (
    <main className="game-page">
      <header className="game-header">
        <Brand />
        <div className="game-header-meta"><span className="hand-number">第 {state.hand.number} 手</span><Connection connected={connected} /></div>
        <nav aria-label="牌桌工具">
          <AudioControls audio={audio} />
          <button className="header-button" onClick={() => setRulesOpen(true)}><BookOpen size={18} /><span>玩法</span></button>
          <button className={`header-button bank-button ${self.debt ? 'has-debt' : ''}`} onClick={() => setBankOpen(true)}><Landmark size={18} /><span>银行</span>{self.debt > 0 && <i />}</button>
        </nav>
      </header>

      <section className="game-status" aria-live="polite">
        <span className={myTurn ? 'your-turn' : ''}>{myTurn ? '轮到你行动' : state.hand.phase === 'settled' ? state.hand.message : state.hand.phase === 'idle' ? '等待房主开局' : currentPlayer ? `等待 ${currentPlayer.name} 行动` : '正在发牌'}</span>
        {state.turnDeadline && <b className={turnSeconds <= 8 ? 'urgent' : ''}><Clock3 size={14} />{turnSeconds}s</b>}
        {state.phase === 'settled' && state.running && state.config.autoNext && <b>{nextSeconds}s 后下一手</b>}
      </section>

      <PokerTable state={state} selfId={self.id} />

      <section className={`self-panel ${myTurn ? 'is-active' : ''}`}>
        <div className="self-summary">
          <div className="self-player"><PlayerAvatar player={self} /><div><span className="self-name">{self.name}<em>你</em></span><strong><Coins size={15} />{formatChips(self.stack)}</strong>{self.debt > 0 && <span className="self-debt">银行贷款 · 未还 {formatChips(self.debt)}</span>}</div></div>
          <div className="self-hand-info">
            {winner && <span className="winner-label">{winner.handName} · 赢 {formatChips(winner.amount)}</span>}
            {!winner && self.hand?.allIn && <span>已全下</span>}
            {!winner && self.hand?.folded && <span>已弃牌</span>}
            {!self.hand && <span>等待下一手</span>}
          </div>
        </div>
        <div className="hole-cards">
          {self.holeCards.length ? self.holeCards.map((card, index) => <PlayingCard key={`${state.hand.number}-${card}`} card={card} dealIndex={index} className={winner ? 'card-winner' : ''} />) : <><PlayingCard /><PlayingCard /></>}
        </div>
        {self.stack === 0 && (state.phase === 'idle' || state.phase === 'settled') && <button className="loan-callout" onClick={() => setBankOpen(true)}><Landmark size={17} />筹码已用完，向银行贷款<ChevronRight size={17} /></button>}
      </section>

      <ActionPanel key={`${state.hand.currentTurn}-${state.hand.phase}`} state={state} busy={busy} perform={perform} />
      {winner && <WinCelebration key={`${state.hand.number}-${winner.id}`} handKey={state.hand.number} name="你" handName={winner.handName} amount={winner.amount} />}
      {error && <div className="toast error-toast" role="alert">{error}</div>}
      {notice && <div className="toast" role="status">{notice}</div>}
      {bankOpen && <BankModal state={state} selfId={self.id} close={() => setBankOpen(false)} perform={perform} />}
      {rulesOpen && <RulesModal close={() => setRulesOpen(false)} bigBlind={state.config.bigBlind} />}
    </main>
  )
}
