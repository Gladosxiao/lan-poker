import type { CSSProperties } from 'react'
import { Coins, WifiOff } from 'lucide-react'
import type { GameState, PlayerState } from '../types/poker'
import { PlayerAvatar, PlayingCard } from './Cards'
import { formatChips } from '../lib/format'

const phaseNames: Record<string, string> = {
  idle: '等待开局', preflop: '翻牌前', flop: '翻牌圈', turn: '转牌圈', river: '河牌圈', settled: '本手结算',
}

function Seat({ player, state, index, total }: { player: PlayerState; state: GameState; index: number; total: number }) {
  const angle = total === 1 ? 270 : 160 + index * (220 / Math.max(1, total - 1))
  const radians = angle * Math.PI / 180
  const position = { left: `${50 + 45 * Math.cos(radians)}%`, top: `${46 + 40 * Math.sin(radians)}%` }
  const isTurn = state.hand.currentTurn === player.id
  const isDealer = state.hand.dealerId === player.id && state.hand.phase !== 'idle'
  const blind = state.hand.smallBlindId === player.id ? 'SB' : state.hand.bigBlindId === player.id ? 'BB' : ''
  const winner = state.hand.winners.find((item) => item.id === player.id)
  return (
    <article
      className={`seat ${isTurn ? 'is-turn' : ''} ${player.hand?.folded ? 'is-folded' : ''} ${winner ? 'is-winner' : ''}`}
      style={{ '--seat-left': position.left, '--seat-top': position.top } as CSSProperties}
      aria-label={`${player.name}，筹码 ${player.stack}${player.debt ? `，贷款未还 ${player.debt}` : ''}`}
    >
      <div className="seat-cards">
        {state.hand.phase !== 'idle' && player.hand && !player.hand.folded && (
          player.holeCards.length
            ? player.holeCards.map((card) => <PlayingCard key={card} card={card} small />)
            : <><PlayingCard hidden small /><PlayingCard hidden small /></>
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
        <span className="seat-bet"><Coins size={11} />{formatChips(player.hand.bet)}</span>
      )}
      {player.hand?.lastAction && <span className="seat-action">{player.hand.lastAction}</span>}
      {winner && <span className="seat-win">+{formatChips(winner.amount)}</span>}
    </article>
  )
}

export function PokerTable({ state, selfId }: { state: GameState; selfId?: string | null }) {
  const opponents = state.players.filter((player) => player.id !== selfId)
  return (
    <div className="table-stage">
      <div className="seat-ring">
        {opponents.map((player, index) => (
          <Seat key={player.id} player={player} state={state} index={index} total={opponents.length} />
        ))}
        {opponents.length === 0 && <div className="empty-table-note">分享加入地址，邀请朋友上桌</div>}
      </div>
      <div className="poker-felt">
        <div className="felt-watermark">LAN <span>POKER</span></div>
        <div className="pot-display"><Coins size={16} /><span>底池</span><strong>{formatChips(state.hand.pot)}</strong></div>
        <div className="community-cards">
          {[0, 1, 2, 3, 4].map((index) => <PlayingCard key={index} card={state.hand.board[index]} />)}
        </div>
        <div className="hand-message">
          <span className="phase-tag">{phaseNames[state.hand.phase]}</span>
          <span>{state.hand.message}</span>
        </div>
      </div>
    </div>
  )
}
