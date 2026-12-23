import type { CSSProperties } from 'react'

type PokerChipProps = {
  value?: string | number
  tone?: 'gold' | 'red' | 'green' | 'blue'
  size?: number
  className?: string
  style?: CSSProperties
}

export function PokerChip({ value, tone = 'gold', size = 40, className = '', style }: PokerChipProps) {
  return (
    <span
      className={`poker-chip chip-${tone} ${className}`}
      style={{ ...style, '--chip-size': `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      {value !== undefined && value !== '' && <span className="poker-chip-value">{value}</span>}
    </span>
  )
}
