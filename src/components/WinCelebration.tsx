import { useEffect, useState, type CSSProperties } from 'react'
import { Crown, Sparkles, Users } from 'lucide-react'
import { formatChips } from '../lib/format'
import { PokerChip } from './PokerChip'

const tiers: Record<string, string> = {
  同花顺: 'signature', 四条: 'elite', 葫芦: 'strong', 同花: 'strong', 顺子: 'strong',
}

const labels: Record<string, string> = {
  signature: 'STRAIGHT FLUSH', elite: 'POWER HAND', strong: 'BIG HAND', classic: 'WINNER',
}

export function WinCelebration({ name, handName, amount, handKey, split = false }: { name: string; handName: string; amount: number; handKey: string | number; split?: boolean }) {
  const [visible, setVisible] = useState(true)
  const tier = tiers[handName] ?? 'classic'
  const particleCount = tier === 'signature' ? 42 : tier === 'elite' ? 36 : 28
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setVisible(false), reducedMotion ? 2600 : 6400)
    return () => window.clearTimeout(timer)
  }, [handKey])
  if (!visible) return null
  return (
    <div className={`win-celebration tier-${tier} ${split ? 'is-split' : ''}`} role="status" aria-live="polite" aria-atomic="true">
      <div className="win-flash" aria-hidden="true" />
      <div className="win-rays" aria-hidden="true" />
      <div className="win-rings" aria-hidden="true"><i /><i /></div>
      <div className="win-particles" aria-hidden="true">{Array.from({ length: particleCount }, (_, index) => {
        const angle = index / particleCount * Math.PI * 2
        const distance = 100 + index % 7 * 25
        const style = {
          '--x': `${Math.cos(angle) * distance}px`,
          '--y': `${Math.sin(angle) * distance}px`,
          '--r': `${index * 47}deg`,
          '--delay': `${index % 7 * 45}ms`,
        } as CSSProperties
        if (index % 3 === 0) return <i className="spark-particle" style={style} key={index} />
        const tone = tier === 'elite' && index % 2 ? 'red' : tier === 'strong' && index % 2 ? 'green' : 'gold'
        return <PokerChip className="win-chip-particle" size={index % 2 ? 18 : 21} tone={tone} style={style} key={index} />
      })}</div>
      <div className="win-banner">
        <span className="win-crown"><Crown size={28} /></span>
        <small>{split ? 'SHARED POT' : labels[tier]}</small>
        <h2>{name} {split ? '共同赢牌' : '赢牌'}</h2>
        <div className="win-hand">{split ? <Users size={17} /> : <Sparkles size={17} />}{split ? '平局分池' : handName}</div>
        <strong>+{formatChips(amount)}</strong>
      </div>
    </div>
  )
}
