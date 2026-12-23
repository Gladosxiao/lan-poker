import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '../types/poker'
import { PokerAudio, readAudioPreferences, writeAudioPreferences, type AudioPreferences, type SoundName } from '../lib/audio'

type GameEvent = GameState['events'][number]

function eventSound(event: GameEvent, winners: GameState['hand']['winners'], selfId?: string): SoundName | null {
  if (event.type === 'hand') return 'shuffle'
  if (event.type === 'settle') return winners.some((winner) => winner.id === selfId) ? 'win' : 'showdown'
  if (event.type === 'join') return 'join'
  if (event.type === 'loan') return event.text.includes('归还') ? 'repay' : 'loan'
  if (event.type !== 'action' && event.type !== 'timeout') return null
  if (event.text.includes('全下')) return 'allin'
  if (event.text.includes('弃牌')) return 'fold'
  if (event.text.includes('让牌')) return 'check'
  if (/跟注|加注|下注/.test(event.text)) return 'chips'
  return null
}

export function useGameAudio(state: GameState | null, selfId?: string) {
  const [engine] = useState(() => new PokerAudio())
  const [preferences, setPreferences] = useState<AudioPreferences>(readAudioPreferences)
  const [supported] = useState(() => PokerAudio.isSupported())
  const [ready, setReady] = useState(false)
  const initializedEvents = useRef(false)
  const lastEvent = useRef<string | null>(null)
  const board = useRef({ hand: 0, cards: 0 })
  const myPreviousTurn = useRef(false)

  const unlock = useCallback(async () => {
    if (!supported) return false
    try {
      const unlocked = await engine.unlock()
      setReady(unlocked)
      return unlocked
    } catch {
      setReady(false)
      return false
    }
  }, [engine, supported])

  useEffect(() => {
    const activate = () => { void unlock() }
    window.addEventListener('pointerdown', activate, { capture: true })
    window.addEventListener('keydown', activate, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', activate, { capture: true })
      window.removeEventListener('keydown', activate, { capture: true })
      engine.dispose()
    }
  }, [engine, unlock])

  useEffect(() => {
    engine.updatePreferences(preferences)
    writeAudioPreferences(preferences)
  }, [engine, preferences])

  useEffect(() => {
    if (!state) return
    const active = ['preflop', 'flop', 'turn', 'river'].includes(state.phase)
    engine.setMood(state.phase === 'settled' ? 'settled' : state.hand.currentTurn === selfId ? 'turn' : active ? 'playing' : 'idle')
  }, [engine, state, selfId])

  useEffect(() => {
    if (!state || !ready) return
    const latest = state.events[0]?.id ?? null
    if (!initializedEvents.current) {
      initializedEvents.current = true
      lastEvent.current = latest
      return
    }
    if (latest === lastEvent.current) return
    const previousIndex = state.events.findIndex((event) => event.id === lastEvent.current)
    const fresh = state.events.slice(0, previousIndex < 0 ? 1 : previousIndex).reverse()
    fresh.forEach((event) => {
      const sound = eventSound(event, state.hand.winners, selfId)
      if (sound) engine.play(sound)
    })
    lastEvent.current = latest
  }, [engine, state, selfId, ready])

  useEffect(() => {
    if (!state) return
    const previous = board.current
    if (ready && state.hand.number === previous.hand && state.hand.board.length > previous.cards) {
      engine.play(previous.cards === 0 && state.hand.board.length === 3 ? 'flop' : 'card')
    }
    board.current = { hand: state.hand.number, cards: state.hand.board.length }
  }, [engine, state, ready])

  useEffect(() => {
    const myTurn = Boolean(selfId && state?.hand.currentTurn === selfId && state.legal?.available)
    if (ready && myTurn && !myPreviousTurn.current) engine.play('turn')
    myPreviousTurn.current = myTurn
  }, [engine, state, selfId, ready])

  useEffect(() => {
    if (!ready || !selfId || !state?.turnDeadline || state.hand.currentTurn !== selfId || !state.legal?.available) return
    const delay = Math.max(0, state.turnDeadline - state.serverTime - 8000)
    const timer = window.setTimeout(() => engine.play('urgent'), delay)
    return () => window.clearTimeout(timer)
  }, [engine, state, selfId, ready])

  const toggleMute = useCallback(async () => {
    const muted = !preferences.muted
    setPreferences((current) => ({ ...current, muted }))
    if (!muted) {
      if (await unlock()) engine.play('ui')
    }
  }, [engine, preferences.muted, unlock])

  const setVolume = useCallback((volume: number) => {
    setPreferences((current) => ({ ...current, volume: Math.min(1, Math.max(0, volume)) }))
  }, [])

  const toggleMusic = useCallback(async () => {
    const music = !preferences.music
    setPreferences((current) => ({ ...current, music }))
    if (music && await unlock()) engine.play('ui')
  }, [engine, preferences.music, unlock])

  return {
    ...preferences,
    supported,
    ready,
    toggleMute,
    setVolume,
    toggleMusic,
  }
}
