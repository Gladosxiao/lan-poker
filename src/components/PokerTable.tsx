import type { CSSProperties } from 'react'
import { WifiOff } from 'lucide-react'
import type { GameState, PlayerState } from '../types/poker'
import { PlayerAvatar, PlayingCard } from './Cards'
import { PokerChip } from './PokerChip'
import { formatChips } from '../lib/format'

const phaseNames: Record<string, string> = {
  idle: '等待开局', preflop: '翻牌前', flop: '翻牌圈', turn: '转牌圈', river: '河牌圈', settled: '本手结算',
}

function Seat({ player, state, index, total }: { player: PlayerState; state: GameState; index: number; total: number }) {
  const angle = total === 1 ? 270 : 270 + index * (360 / total)
  const radians = angle * Math.PI / 180
  const radiusY = total > 9 ? 36 : 40
  const position = { left: `${50 + 45 * Math.cos(radians)}%`, top: `${50 + radiusY * Math.sin(radians)}%` }
  const isTurn = state.hand.currentTurn === player.id
  const isDealer = state.hand.dealerId === player.id && state.hand.phase !== 'idle'
  const blind = state.hand.smallBlindId === player.id ? 'SB' : state.hand.bigBlindId === player.id ? 'BB' : ''
  const winner = state.hand.winners.find((item) => item.id === player.id)
  const style = {
    '--seat-left': position.left,
    '--seat-top': position.top,
    '--seat-index': index,
    '--flight-x': `${-495 * Math.cos(radians)}px`,
    '--flight-y': `${-radiusY * 5.1 * Math.sin(radians)}px`,
  } as CSSProperties
  return (
    <article
      className={`seat ${isTurn ? 'is-turn' : ''} ${player.hand?.folded ? 'is-folded' : ''} ${player.hand?.allIn ? 'is-all-in' : ''} ${winner ? 'is-winner' : ''}`}
      style={style}
      aria-label={`${player.name}，筹码 ${player.stack}${player.debt ? `，贷款未还 ${player.debt}` : ''}`}
    >
      <div className="seat-cards">
        {state.hand.phase !== 'idle' && player.hand && !player.hand.folded && (
          player.holeCards.length
            ? player.holeCards.map((card, cardIndex) => <PlayingCard key={`${state.hand.number}-${card}`} card={card} small dealIndex={cardIndex} className={winner ? 'card-winner' : ''} />)
            : <><PlayingCard hidden small dealIndex={0} /><PlayingCard hidden small dealIndex={1} /></>
        )}
      </div>
      <div className="seat-avatar-wrap">
        <PlayerAvatar player={player} compact />
        {isDealer && <span className="dealer-button">D</span>}
        {!player.connected && <span className="offline-icon"><WifiOff size={11} /></span>}
      </div>
      <div className="seat-info">
        <div className="seat-name"><span>{player.name}</span>{blind && <b>{blind}</b>}</div>
        <strong>{formatChips(player.stack)}</strong>
        {player.debt > 0 && <span className="seat-debt">负债 {formatChips(player.debt)}</span>}
      </div>
      {player.hand && player.hand.bet > 0 && !player.hand.folded && (
        <span className="seat-bet" key={`${state.hand.number}-${player.hand.bet}`}>
          <span className="bet-chip-stream" aria-hidden="true"><PokerChip size={15} /><PokerChip size={15} tone="red" /><PokerChip size={15} tone="green" /></span>
          <PokerChip size={15} />{formatChips(player.hand.bet)}
        </span>
      )}
      {player.hand?.lastAction && <span className={`seat-action ${player.hand.lastAction.includes('全下') ? 'all-in' : ''}`}>{player.hand.lastAction}</span>}
      {winner && <span className="seat-win">+{formatChips(winner.amount)}</span>}
    </article>
  )
}

export function PokerTable({ state, selfId }: { state: GameState; selfId?: string | null }) {
  const opponents = state.players.filter((player) => player.id !== selfId)
  return (
    <div className={`table-stage phase-${state.hand.phase}`}>
      <div className={`seat-ring ${opponents.length > 9 ? 'is-crowded' : ''}`}>
        {opponents.map((player, index) => (
          <Seat key={player.id} player={player} state={state} index={index} total={opponents.length} />
        ))}
        {opponents.length === 0 && <div className="empty-table-note">分享加入地址，邀请朋友上桌</div>}
      </div>
      <div className="poker-felt">
        <div className="felt-watermark">LAN <span>POKER</span></div>
        <div className={`pot-display ${state.hand.pot ? 'has-chips' : 'is-empty'}`}>
          <span className="pot-chip-stack" key={`stack-${state.hand.number}-${state.hand.pot}`} aria-hidden="true"><PokerChip size={20} /><PokerChip size={20} tone="red" /><PokerChip size={20} tone="green" /></span>
          <span>底池</span><strong className="pot-value" key={`${state.hand.number}-${state.hand.pot}`}>{formatChips(state.hand.pot)}</strong>
        </div>
        <div className="community-cards">
          {[0, 1, 2, 3, 4].map((index) => {
            const card = state.hand.board[index]
            return <PlayingCard key={`${state.hand.number}-${index}-${card ?? 'empty'}`} card={card} dealIndex={card ? index : undefined} />
          })}
        </div>
        <div className="hand-message">
          <span className="phase-tag">{phaseNames[state.hand.phase]}</span>
          <span>{state.hand.message}</span>
        </div>
      </div>
    </div>
  )
}
