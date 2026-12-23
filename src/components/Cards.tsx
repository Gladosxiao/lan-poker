import type { CSSProperties } from 'react'
import { Landmark } from 'lucide-react'
import type { PlayerState } from '../types/poker'
import { formatChips } from '../lib/format'

export function PlayingCard({ card, small = false, hidden = false }: { card?: string; small?: boolean; hidden?: boolean }) {
  if (hidden) return <div className={`playing-card card-back ${small ? 'small' : ''}`} aria-label="暗牌"><span>LP</span></div>
  if (!card) return <div className={`playing-card card-empty ${small ? 'small' : ''}`} aria-hidden="true" />
  const rank = card[0] === 'T' ? '10' : card[0]
  const suit = card[1]
  const symbols: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }
  const red = suit === 'h' || suit === 'd'
  return (
    <div className={`playing-card ${small ? 'small' : ''} ${red ? 'red' : ''}`} aria-label={`${rank}${symbols[suit]}`}>
      <span className="card-rank">{rank}</span>
      <span className="card-suit">{symbols[suit]}</span>
      <span className="card-suit card-suit-large">{symbols[suit]}</span>
    </div>
  )
}

const avatarColors = ['#386b5f', '#815849', '#465b7d', '#75643b', '#694c70', '#337079']

export function PlayerAvatar({ player, compact = false }: { player: PlayerState; compact?: boolean }) {
  const color = avatarColors[[...player.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % avatarColors.length]
  return (
    <div className={`player-avatar ${compact ? 'compact' : ''} ${!player.connected ? 'offline' : ''}`} style={{ '--avatar': color } as CSSProperties}>
      <span>{player.name.slice(0, 1).toUpperCase()}</span>
      {player.debt > 0 && (
        <span className="loan-badge" title={`银行贷款未还 ${formatChips(player.debt)}`} aria-label={`贷款未还 ${player.debt}`}>
          <Landmark size={compact ? 9 : 11} strokeWidth={2.5} />贷
        </span>
      )}
    </div>
  )
}
