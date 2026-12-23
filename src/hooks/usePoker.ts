import { useCallback, useEffect, useRef, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import type { Ack, GameState, Session } from '../types/poker'

const SESSION_KEY = 'lan-poker-session'
const HOST_KEY = 'lan-poker-host-code'

export function usePoker(mode: 'player' | 'host' | 'projector') {
  const socketRef = useRef<Socket | null>(null)
  const [state, setState] = useState<GameState | null>(null)
  const [connected, setConnected] = useState(false)
  const [session, setSession] = useState<Session | null>(() => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null }
  })
  const [hostAuthenticated, setHostAuthenticated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const request = useCallback((event: string, payload?: unknown) => new Promise<Ack>((resolve) => {
    if (!socketRef.current) { resolve({ ok: false, error: '服务器未连接' }); return }
    if (payload === undefined) socketRef.current.emit(event, (response: Ack) => resolve(response ?? { ok: false, error: '服务器未响应' }))
    else socketRef.current.emit(event, payload, (response: Ack) => resolve(response ?? { ok: false, error: '服务器未响应' }))
  }), [])

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] })
    socketRef.current = socket
    socket.on('connect', () => {
      setConnected(true)
      setError('')
      if (mode === 'player') {
        let saved: Session | null = null
        try { saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { saved = null }
        if (saved?.token) {
          socket.emit('player:login', { token: saved.token }, (response: Ack) => {
            if (response.ok) return
            localStorage.removeItem(SESSION_KEY)
            setSession(null)
            setError('原座位会话已失效，请用昵称重新加入')
          })
        }
      } else if (mode === 'host') {
        const code = sessionStorage.getItem(HOST_KEY)
        if (code) {
          socket.emit('host:login', { code }, (response: Ack) => {
            if (response.ok) setHostAuthenticated(true)
            else sessionStorage.removeItem(HOST_KEY)
          })
        }
      } else {
        socket.emit('display:join')
      }
    })
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => setError('连接服务器失败，请确认与笔记本处于同一局域网'))
    socket.on('game:state', (next: GameState) => {
      setState(next)
      if (mode === 'host') setHostAuthenticated(next.hostAuthenticated)
    })
    socket.on('session:replaced', () => {
      localStorage.removeItem(SESSION_KEY)
      setSession(null)
      setError('此座位已在另一个页面登录')
    })
    return () => { socket.disconnect(); socketRef.current = null }
  }, [mode])

  const showError = useCallback((message: string) => {
    setError(message)
    window.setTimeout(() => setError(''), 4200)
  }, [])

  const perform = useCallback(async (event: string, payload?: unknown, success?: string) => {
    setBusy(true)
    const response = await request(event, payload)
    setBusy(false)
    if (!response.ok) { showError(response.error || '操作失败'); return false }
    setError('')
    if (success) {
      setNotice(success)
      window.setTimeout(() => setNotice(''), 3000)
    }
    return true
  }, [request, showError])

  const login = useCallback(async (name: string) => {
    setBusy(true)
    const response = await request('player:login', { name })
    setBusy(false)
    if (!response.ok || !response.token || !response.playerId || !response.name) {
      showError(response.error || '登录失败')
      return false
    }
    const next = { playerId: response.playerId, token: response.token, name: response.name }
    localStorage.setItem(SESSION_KEY, JSON.stringify(next))
    setSession(next)
    setError('')
    return true
  }, [request, showError])

  const hostLogin = useCallback(async (code: string) => {
    setBusy(true)
    const response = await request('host:login', { code })
    setBusy(false)
    if (!response.ok) { showError(response.error || '验证失败'); return false }
    sessionStorage.setItem(HOST_KEY, code)
    setHostAuthenticated(true)
    return true
  }, [request, showError])

  return {
    state, connected, session, hostAuthenticated, busy, error, notice,
    login, hostLogin, perform, showError,
  }
}
