import type { CSSProperties } from 'react'
import { Crown, Sparkles } from 'lucide-react'
import { formatChips } from '../lib/format'

const tiers: Record<string, string> = {
  同花顺: 'royal', 四条: 'elite', 葫芦: 'strong', 同花: 'strong', 顺子: 'strong',
}

export function WinCelebration({ name, handName, amount, handKey }: { name: string; handName: string; amount: number; handKey: string | number }) {
  const tier = tiers[handName] ?? 'classic'
  return (
    <div className={`win-celebration tier-${tier}`} key={handKey} role="status" aria-live="polite">
      <div className="win-flash" />
      <div className="win-particles" aria-hidden="true">{Array.from({ length: 30 }, (_, index) => {
        const angle = index / 30 * Math.PI * 2
        const distance = 95 + index % 6 * 27
        const style = {
          '--x': `${Math.cos(angle) * distance}px`,
          '--y': `${Math.sin(angle) * distance}px`,
          '--r': `${index * 47}deg`,
          '--delay': `${index % 6 * 45}ms`,
        } as CSSProperties
        return <i className={index % 3 === 0 ? 'spark-particle' : 'chip-particle'} style={style} key={index} />
      })}</div>
      <div className="win-banner">
        <span className="win-crown"><Crown size={28} /></span>
        <small>{tier === 'royal' ? 'ROYAL MOMENT' : tier === 'elite' ? 'POWER HAND' : 'WINNER'}</small>
        <h2>{name} 赢牌</h2>
        <div className="win-hand"><Sparkles size={17} />{handName}</div>
        <strong>+{formatChips(amount)}</strong>
      </div>
    </div>
  )
}
