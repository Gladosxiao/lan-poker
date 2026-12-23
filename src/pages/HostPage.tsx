import { useEffect, useState, type FormEvent } from 'react'
import { Activity, BarChart3, Check, ChevronRight, Copy, Coins, Eye, EyeOff, History, Landmark, LayoutDashboard, MonitorUp, Octagon, Pause, Play, Settings, Spade, Users, Wifi, WifiOff } from 'lucide-react'
import { usePoker } from '../hooks/usePoker'
import { useGameAudio } from '../hooks/useGameAudio'
import type { GameState } from '../types/poker'
import { PlayerAvatar, PlayingCard } from '../components/Cards'
import { formatChips } from '../lib/format'
import { copyText } from '../lib/clipboard'
import { Modal } from '../components/Modal'
import { AudioControls } from '../components/AudioControls'

function HostBrand() {
  return <div className="host-brand"><span><Spade size={20} fill="currentColor" /></span><div>LAN POKER<small>主机控制台</small></div></div>
}

function HostLogin({ poker }: { poker: ReturnType<typeof usePoker> }) {
  const [code, setCode] = useState('')
  const submit = (event: FormEvent) => { event.preventDefault(); poker.hostLogin(code) }
  return (
    <main className="host-login-page">
      <form className="host-login" onSubmit={submit}>
        <HostBrand />
        <div className="host-login-icon"><LayoutDashboard size={28} /></div>
        <h1>主机控制台</h1>
        <p>输入笔记本启动终端中显示的 6 位管理码。</p>
        <label htmlFor="host-code">主机管理码</label>
        <input id="host-code" className="code-input" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="••••••" autoFocus required />
        {poker.error && <div className="form-error" role="alert">{poker.error}</div>}
        <button className="primary-button full-button" disabled={poker.busy || code.length !== 6 || !poker.connected}>{poker.busy ? '验证中…' : '进入控制台'}<ChevronRight size={18} /></button>
        <a href="/">返回玩家牌桌</a>
      </form>
    </main>
  )
}

function NetworkPanel({ compact = false }: { compact?: boolean }) {
  const [network, setNetwork] = useState<{ joinUrl: string; qrCode: string; urls: string[] } | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  useEffect(() => { fetch('/api/network').then((response) => response.json()).then(setNetwork).catch(() => setNetwork(null)) }, [])
  const copy = async () => {
    if (!network) return
    try {
      const success = await copyText(network.joinUrl)
      if (!success) throw new Error('copy failed')
      setCopied(true)
      setCopyError(false)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopyError(true)
    }
  }
  return (
    <aside className={`network-panel ${compact ? 'compact' : ''}`}>
      <div className="panel-heading"><div><span>玩家入口</span><h3>手机扫码加入</h3></div><Wifi size={19} /></div>
      {network ? <>
        <div className="qr-frame"><img src={network.qrCode} alt="手机加入牌桌二维码" /></div>
        <p>手机与笔记本连接同一 Wi-Fi</p>
        <button className="copy-address" onClick={copy}><span>{network.joinUrl}</span>{copied ? <Check size={16} /> : <Copy size={16} />}</button>
        {copyError && <p className="copy-error" role="alert">自动复制失败，请长按或选中地址复制。</p>}
        <a className="projector-link" href="/projector" target="_blank" rel="noreferrer"><MonitorUp size={15} />打开投影仪全场总览<ChevronRight size={14} /></a>
      </> : <div className="network-loading">正在获取局域网地址…</div>}
    </aside>
  )
}

function StatCards({ state }: { state: GameState }) {
  const debt = state.players.reduce((sum, player) => sum + player.debt, 0)
  const cards = [
    { label: '在线玩家', value: `${state.stats.onlineCount} / ${state.config.maxPlayers}`, icon: Users, note: `共 ${state.stats.playerCount} 个座位` },
    { label: '已完成手牌', value: formatChips(state.stats.completedHands), icon: Activity, note: `第 ${state.hand.number} 手进行中` },
    { label: '累计底池', value: formatChips(state.stats.totalPot), icon: Coins, note: '全部已结算底池' },
    { label: '银行未还贷款', value: formatChips(debt), icon: Landmark, note: `累计放款 ${formatChips(state.stats.bankIssued)}` },
  ]
  return <div className="host-stat-grid">{cards.map(({ label, value, icon: Icon, note }) => <article className="host-stat" key={label}><div><span>{label}</span><Icon size={19} /></div><strong>{value}</strong><small>{note}</small></article>)}</div>
}

function LiveHand({ state, perform }: { state: GameState; perform: ReturnType<typeof usePoker>['perform'] }) {
  const current = state.players.find((player) => player.id === state.hand.currentTurn)
  const active = ['preflop', 'flop', 'turn', 'river'].includes(state.phase)
  const [confirmStop, setConfirmStop] = useState(false)
  const revealedPlayers = state.players.filter((player) => player.hand && player.holeCards.length === 2)
  return (
    <section className="host-panel live-hand-panel">
      <div className="panel-heading"><div><span>实时牌局</span><h3>第 {state.hand.number} 手 · {state.hand.message}</h3></div><i className={`live-dot ${active ? 'active' : ''}`} /></div>
      <div className="host-board">{[0, 1, 2, 3, 4].map((index) => <PlayingCard key={index} card={state.hand.board[index]} small />)}</div>
      <div className="host-hand-meta"><span>底池 <strong>{formatChips(state.hand.pot)}</strong></span><span>{current ? `等待 ${current.name} 行动` : state.phase === 'idle' ? '尚未开局' : '等待下一手'}</span></div>
      {state.hostReveal && active && <div className="host-reveal-area">
        <div className="reveal-warning"><Eye size={14} />监管看牌已开启，本次操作已写入日志</div>
        <div className="host-hole-grid">{revealedPlayers.map((player) => <div className={`host-hole-player ${player.hand?.folded ? 'folded' : ''}`} key={player.id}><span>{player.name}{player.hand?.folded ? '（已弃牌）' : ''}</span><div>{player.holeCards.map((card) => <PlayingCard key={card} card={card} small />)}</div></div>)}</div>
      </div>}
      <div className="host-game-actions">
        {!active && <button className="primary-button" onClick={() => perform('host:start', undefined, '牌局已开始')}><Play size={17} />{state.phase === 'settled' ? '立即开始下一手' : '开始牌局'}</button>}
        {active && <button className="secondary-button" onClick={() => perform('host:reveal', { reveal: !state.hostReveal }, state.hostReveal ? '已关闭监管看牌' : '监管看牌已开启并记录日志')}>{state.hostReveal ? <EyeOff size={17} /> : <Eye size={17} />}{state.hostReveal ? '关闭看牌' : '监管看牌'}</button>}
        {active && <button className="secondary-button danger-control" onClick={() => setConfirmStop(true)}><Octagon size={17} />结束本手</button>}
        {state.phase === 'settled' && state.running && <button className="secondary-button" onClick={() => perform('host:stop', undefined, '已暂停自动开局')}><Pause size={17} />暂停自动开局</button>}
      </div>
      {confirmStop && <Modal title="结束当前手牌" onClose={() => setConfirmStop(false)}>
        <p className="confirm-copy">将结束第 {state.hand.number} 手牌，并退回所有玩家在本手中的全部下注。此手不会计入已完成手牌数。</p>
        <div className="confirm-actions"><button className="secondary-button" onClick={() => setConfirmStop(false)}>取消</button><button className="primary-button danger-solid" onClick={async () => { if (await perform('host:stop', undefined, '本手已关闭，全部下注已退回')) setConfirmStop(false) }}><Octagon size={16} />确认结束并退款</button></div>
      </Modal>}
    </section>
  )
}

function Leaderboard({ state, full = false }: { state: GameState; full?: boolean }) {
  const players = [...state.players].sort((a, b) => b.net - a.net)
  return (
    <div className={`player-table-wrap ${full ? 'full' : ''}`}>
      <table className="player-table">
        <thead><tr><th>玩家</th><th>状态</th><th>筹码</th><th>净盈亏</th><th>贷款</th><th>入池率</th><th>胜率</th></tr></thead>
        <tbody>{players.map((player) => {
          const vpip = player.stats.hands ? Math.round(player.stats.voluntaryHands / player.stats.hands * 100) : 0
          const winRate = player.stats.hands ? Math.round(player.stats.wins / player.stats.hands * 100) : 0
          return <tr key={player.id}>
            <td><div className="table-player"><PlayerAvatar player={player} compact /><div><strong>{player.name}</strong><small>{player.stats.hands} 手牌</small></div></div></td>
            <td><span className={`status-pill ${player.connected ? 'online' : ''}`}>{player.connected ? '在线' : '离线'}</span></td>
            <td className="number-cell">{formatChips(player.stack)}</td>
            <td className={`number-cell ${player.net >= 0 ? 'positive' : 'negative'}`}>{player.net >= 0 ? '+' : ''}{formatChips(player.net)}</td>
            <td>{player.debt ? <span className="debt-pill"><Landmark size={12} />{formatChips(player.debt)}</span> : <span className="muted">—</span>}</td>
            <td>{vpip}%</td><td>{winRate}%</td>
          </tr>
        })}</tbody>
      </table>
      {!players.length && <div className="empty-players"><Users size={26} /><p>等待玩家扫码加入</p></div>}
    </div>
  )
}

function EventFeed({ state, full = false }: { state: GameState; full?: boolean }) {
  return <div className={`event-feed ${full ? 'full' : ''}`}>{state.events.map((event) => <div className="event-row" key={event.id}><span className={`event-type ${event.type}`} /><div><p>{event.text}</p><time>{new Date(event.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></div></div>)}{!state.events.length && <p className="muted">暂无牌局记录</p>}</div>
}

function SettingsPanel({ state, perform }: { state: GameState; perform: ReturnType<typeof usePoker>['perform'] }) {
  const [form, setForm] = useState(state.config)
  const active = ['preflop', 'flop', 'turn', 'river'].includes(state.phase)
  const change = (key: string, value: number | boolean) => setForm((current) => ({ ...current, [key]: value }))
  return (
    <form className="host-panel settings-form" onSubmit={(event) => { event.preventDefault(); perform('host:config', form, '牌桌设置已保存') }}>
      <div className="panel-heading"><div><span>牌桌参数</span><h3>新设置从下一手牌生效</h3></div><Settings size={20} /></div>
      {active && <p className="settings-warning">当前牌局结束后才能修改设置。</p>}
      <div className="settings-grid">
        <label>小盲注<input type="number" value={form.smallBlind} onChange={(event) => change('smallBlind', Number(event.target.value))} min={1} max={10000} /></label>
        <label>大盲注<input type="number" value={form.bigBlind} onChange={(event) => change('bigBlind', Number(event.target.value))} min={2} max={20000} /></label>
        <label>新玩家初始筹码<input type="number" value={form.initialChips} onChange={(event) => change('initialChips', Number(event.target.value))} min={100} max={1000000} /></label>
        <label>单次贷款额度<input type="number" value={form.loanAmount} onChange={(event) => change('loanAmount', Number(event.target.value))} min={100} max={1000000} /></label>
        <label>行动倒计时（秒）<input type="number" value={form.actionSeconds} onChange={(event) => change('actionSeconds', Number(event.target.value))} min={10} max={120} /></label>
        <label>局间间隔（秒）<input type="number" value={form.nextHandSeconds} onChange={(event) => change('nextHandSeconds', Number(event.target.value))} min={5} max={120} /></label>
      </div>
      <label className="toggle-row"><span><strong>自动开始下一手</strong><small>结算倒计时结束后，满 2 位有效玩家自动开局</small></span><input type="checkbox" checked={form.autoNext} onChange={(event) => change('autoNext', event.target.checked)} /></label>
      <button className="primary-button settings-save" disabled={active}><Check size={17} />保存设置</button>
    </form>
  )
}

export default function HostPage() {
  const poker = usePoker('host')
  const { state, hostAuthenticated, connected, error, notice, perform } = poker
  const audio = useGameAudio(state)
  const [tab, setTab] = useState<'overview' | 'players' | 'history' | 'settings'>('overview')
  if (!hostAuthenticated) return <HostLogin poker={poker} />
  if (!state) return <main className="loading-screen"><HostBrand /><div className="loader" /><p>正在读取牌桌数据…</p></main>
  const tabs = [
    { id: 'overview' as const, label: '总览', icon: LayoutDashboard },
    { id: 'players' as const, label: '玩家数据', icon: BarChart3 },
    { id: 'history' as const, label: '牌局记录', icon: History },
    { id: 'settings' as const, label: '牌桌设置', icon: Settings },
  ]
  return (
    <main className="host-page">
      <aside className="host-sidebar"><HostBrand /><nav aria-label="主机功能">{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={18} />{label}</button>)}</nav><div className="sidebar-bottom"><span className={`connection ${connected ? 'online' : ''}`}>{connected ? <Wifi size={14} /> : <WifiOff size={14} />}{connected ? '服务器正常' : '连接中断'}</span><a href="/">打开玩家牌桌<ChevronRight size={14} /></a></div></aside>
      <div className="host-content">
        <header className="host-topbar">
          <div><span>私人德州扑克</span><h1>{tabs.find((item) => item.id === tab)?.label}</h1></div>
          <div className="host-topbar-actions">
            <div className="host-mobile-nav">{tabs.map(({ id, label, icon: Icon }) => <button key={id} aria-label={label} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={19} /></button>)}</div>
            <AudioControls audio={audio} />
            <span className="host-date">{new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</span>
          </div>
        </header>
        <StatCards state={state} />
        {tab === 'overview' && <div className="dashboard-grid"><div className="dashboard-main"><LiveHand state={state} perform={perform} /><section className="host-panel leaderboard-panel"><div className="panel-heading"><div><span>实时排行</span><h3>玩家资产与战绩</h3></div><button className="text-button" onClick={() => setTab('players')}>查看全部<ChevronRight size={14} /></button></div><Leaderboard state={state} /></section></div><div className="dashboard-side"><NetworkPanel /><section className="host-panel activity-panel"><div className="panel-heading"><div><span>实时动态</span><h3>牌桌日志</h3></div><Activity size={18} /></div><EventFeed state={state} /></section></div></div>}
        {tab === 'players' && <section className="host-panel tab-panel"><div className="panel-heading"><div><span>所有座位</span><h3>筹码、负债与胜率</h3></div><Users size={20} /></div><Leaderboard state={state} full /></section>}
        {tab === 'history' && <section className="host-panel tab-panel"><div className="panel-heading"><div><span>最近 100 条</span><h3>牌局与银行流水</h3></div><History size={20} /></div><EventFeed state={state} full /></section>}
        {tab === 'settings' && <div className="settings-layout"><SettingsPanel state={state} perform={perform} /><NetworkPanel compact /></div>}
      </div>
      {error && <div className="toast error-toast" role="alert">{error}</div>}{notice && <div className="toast" role="status">{notice}</div>}
    </main>
  )
}
