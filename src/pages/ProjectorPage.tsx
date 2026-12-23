import { useEffect, useState } from 'react'
import { Activity, Coins, Crown, Landmark, QrCode, Spade, Users, Wifi, WifiOff } from 'lucide-react'
import { usePoker } from '../hooks/usePoker'
import { useGameAudio } from '../hooks/useGameAudio'
import { PokerTable } from '../components/PokerTable'
import { PlayerAvatar } from '../components/Cards'
import { WinCelebration } from '../components/WinCelebration'
import { AudioControls } from '../components/AudioControls'
import { formatChips } from '../lib/format'

const phaseNames = { idle: '等待开局', preflop: '翻牌前', flop: '翻牌圈', turn: '转牌圈', river: '河牌圈', settled: '本手结算' }

export default function ProjectorPage() {
  const { state, connected } = usePoker('projector')
  const audio = useGameAudio(state)
  const [network, setNetwork] = useState<{ joinUrl: string; qrCode: string } | null>(null)
  useEffect(() => { fetch('/api/network').then((response) => response.json()).then(setNetwork).catch(() => setNetwork(null)) }, [])
  if (!state) return <main className="projector-loading"><Spade size={34} /><div className="loader" /><p>正在连接全场牌局…</p></main>

  const leaders = [...state.players].sort((a, b) => b.net - a.net || b.stack - a.stack)
  const current = state.players.find((player) => player.id === state.hand.currentTurn)
  const debt = state.players.reduce((sum, player) => sum + player.debt, 0)
  const winners = state.hand.winners.map((winner) => ({ ...winner, name: state.players.find((player) => player.id === winner.id)?.name ?? '玩家' }))
  const winnerNames = winners.length > 3 ? `${winners.slice(0, 3).map((winner) => winner.name).join(' · ')} 等 ${winners.length} 位玩家` : winners.map((winner) => winner.name).join(' · ')
  const totalPayout = winners.reduce((sum, winner) => sum + winner.amount, 0)
  return (
    <main className="projector-page">
      <header className="projector-header">
        <div className="projector-brand"><span><Spade size={25} fill="currentColor" /></span><div>LAN <b>POKER</b><small>全场总览 · LIVE TABLE</small></div></div>
        <div className="projector-title"><span>{phaseNames[state.hand.phase]}</span><h1>{state.hand.number ? `第 ${state.hand.number} 手牌` : '私人德州扑克之夜'}</h1></div>
        <div className="projector-live"><span className={connected ? 'online' : ''}>{connected ? <Wifi size={16} /> : <WifiOff size={16} />}{connected ? '实时同步' : '连接中断'}</span><strong>{state.config.smallBlind} / {state.config.bigBlind}</strong><small>小盲 / 大盲</small></div>
      </header>

      <div className="projector-layout">
        <section className="projector-table-zone" aria-label="全场牌桌">
          <div className="projector-table-meta"><span><Users size={15} />{state.stats.onlineCount} 位在线</span><strong><Coins size={17} />底池 {formatChips(state.hand.pot)}</strong><span>{current ? `${current.name} 行动中` : state.hand.message}</span><AudioControls audio={audio} /></div>
          <PokerTable state={state} />
          <div className="projector-ticker"><Activity size={15} /><span>{state.events[0]?.text ?? '等待玩家扫码加入，房主即将开局'}</span></div>
          <div className="projector-rules" aria-label="牌型和平局规则">
            <div><span>牌力由强到弱</span><strong>同花顺 <i>›</i> 四条 <i>›</i> 葫芦 <i>›</i> 同花 <i>›</i> 顺子 <i>›</i> 三条 <i>›</i> 两对 <i>›</i> 一对 <i>›</i> 高牌</strong></div>
            <p><b>平局规则</b>同牌型先比点数，再比踢脚；最佳五张完全相同则平分。花色影响组成同花，<strong>花色之间不分大小</strong></p>
          </div>
        </section>

        <aside className="projector-ranking">
          <div className="projector-ranking-heading"><div><Crown size={20} /><span>实时榜单</span></div><small>净盈亏</small></div>
          <div className="projector-leaders">{leaders.slice(0, 8).map((player, index) => <div className={`projector-leader ${state.hand.currentTurn === player.id ? 'acting' : ''}`} key={player.id}>
            <span className={`rank-number rank-${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>
            <PlayerAvatar player={player} compact />
            <div className="leader-name"><strong>{player.name}</strong><span>{formatChips(player.stack)} 筹码{player.debt ? ` · 贷 ${formatChips(player.debt)}` : ''}</span></div>
            <b className={player.net >= 0 ? 'positive' : 'negative'}>{player.net >= 0 ? '+' : ''}{formatChips(player.net)}</b>
          </div>)}{!leaders.length && <div className="projector-empty"><Users size={28} /><p>榜单虚位以待</p></div>}</div>
          <details className="projector-join">
            <summary><QrCode size={17} /><span>玩家加入</span><small>点击显示二维码</small></summary>
            <div className="projector-qr-content">
              {network && <img src={network.qrCode} alt="玩家扫码加入二维码" />}
              <div><span>手机扫码上桌</span><strong>最多 15 位玩家</strong><small>{network?.joinUrl ?? '正在获取加入地址'}</small></div>
            </div>
          </details>
        </aside>
      </div>

      {winners.length > 0 && <WinCelebration key={state.hand.number} handKey={state.hand.number} name={winnerNames} handName={winners[0].handName} amount={totalPayout} split={winners.length > 1} />}
      <footer className="projector-footer">
        <div><span>已完成手牌</span><strong>{formatChips(state.stats.completedHands)}</strong></div>
        <div><span>累计底池</span><strong>{formatChips(state.stats.totalPot)}</strong></div>
        <div><span><Landmark size={13} />银行未还</span><strong>{formatChips(debt)}</strong></div>
        <p>LAN POKER · 与朋友共享的每一手牌</p>
      </footer>
    </main>
  )
}
