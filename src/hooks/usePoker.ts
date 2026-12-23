import { useCallback, useEffect, useRef, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import type { Ack, GameState, Session } from '../types/poker'

const SESSION_KEY = 'lan-poker-session'
const HOST_KEY = 'lan-poker-host-code'
const REQUEST_TIMEOUT = 8000

function readSession(): Session | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (value && typeof value === 'object') {
      const session = value as Partial<Session>
      if (session.playerId && session.token && session.name
        && [session.playerId, session.token, session.name].every((part) => typeof part === 'string')) {
        return session as Session
      }
    }
  } catch { /* Storage may be unavailable in private browsing. */ }
  return null
}

function clearSession() {
  try { localStorage.removeItem(SESSION_KEY) } catch { /* Keep the in-memory session usable. */ }
}

export function usePoker(mode: 'player' | 'host' | 'projector') {
  const socketRef = useRef<Socket | null>(null)
  const errorTimer = useRef<number | null>(null)
  const noticeTimer = useRef<number | null>(null)
  const [state, setState] = useState<GameState | null>(null)
  const [connected, setConnected] = useState(false)
  const [session, setSession] = useState<Session | null>(readSession)
  const [hostAuthenticated, setHostAuthenticated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [serverOffset, setServerOffset] = useState(0)

  const request = useCallback((event: string, payload?: unknown) => new Promise<Ack>((resolve) => {
    const socket = socketRef.current
    if (!socket?.connected) { resolve({ ok: false, error: '服务器未连接，请等待重连后重试' }); return }
    const acknowledge = (timeout: Error | null, response?: Ack) => {
      if (timeout) resolve({ ok: false, error: '请求超时，请检查连接后重试' })
      else resolve(response ?? { ok: false, error: '服务器未响应' })
    }
    if (payload === undefined) socket.timeout(REQUEST_TIMEOUT).emit(event, acknowledge)
    else socket.timeout(REQUEST_TIMEOUT).emit(event, payload, acknowledge)
  }), [])

  useEffect(() => {
    const socket = io({ transports: ['websocket', 'polling'] })
    socketRef.current = socket
    socket.on('connect', () => {
      setConnected(true)
      setError('')
      if (mode === 'player') {
        const saved = readSession()
        if (saved?.token) {
          socket.emit('player:login', { token: saved.token }, (response: Ack) => {
            if (response.ok && response.playerId && response.token && response.name) {
              const restored = { playerId: response.playerId, token: response.token, name: response.name }
              try { localStorage.setItem(SESSION_KEY, JSON.stringify(restored)) } catch { /* Memory session remains valid. */ }
              setSession(restored)
              return
            }
            clearSession()
            setSession(null)
            setError('原座位会话已失效，请用昵称重新加入')
          })
        } else if (saved) {
          clearSession()
          setSession(null)
        }
      } else if (mode === 'host') {
        let code: string | null = null
        try { code = sessionStorage.getItem(HOST_KEY) } catch { /* Ask for the code again. */ }
        if (code) {
          socket.emit('host:login', { code }, (response: Ack) => {
            if (response.ok) setHostAuthenticated(true)
            else {
              try { sessionStorage.removeItem(HOST_KEY) } catch { /* Ignore unavailable storage. */ }
              setHostAuthenticated(false)
            }
          })
        }
      } else {
        socket.emit('display:join')
      }
    })
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => setError('连接服务器失败，请确认与笔记本处于同一局域网'))
    socket.on('game:state', (next: GameState) => {
      setServerOffset(next.serverTime - Date.now())
      setState(next)
      if (mode === 'host') setHostAuthenticated(next.hostAuthenticated)
    })
    socket.on('session:replaced', () => {
      clearSession()
      setSession(null)
      setError('此座位已在另一个页面登录')
    })
    return () => {
      socket.disconnect()
      socketRef.current = null
      if (errorTimer.current) window.clearTimeout(errorTimer.current)
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    }
  }, [mode])

  const showError = useCallback((message: string) => {
    if (errorTimer.current) window.clearTimeout(errorTimer.current)
    setError(message)
    errorTimer.current = window.setTimeout(() => setError(''), 4200)
  }, [])

  const perform = useCallback(async (event: string, payload?: unknown, success?: string) => {
    setBusy(true)
    let response: Ack
    try { response = await request(event, payload) }
    catch { response = { ok: false, error: '请求发送失败，请重试' } }
    setBusy(false)
    if (!response.ok) { showError(response.error || '操作失败'); return false }
    setError('')
    if (success) {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
      setNotice(success)
      noticeTimer.current = window.setTimeout(() => setNotice(''), 3000)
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
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(next)) }
    catch { showError('已进入座位，但浏览器无法保存重连信息，请勿刷新页面') }
    setSession(next)
    return true
  }, [request, showError])

  const hostLogin = useCallback(async (code: string) => {
    setBusy(true)
    const response = await request('host:login', { code })
    setBusy(false)
    if (!response.ok) { showError(response.error || '验证失败'); return false }
    try { sessionStorage.setItem(HOST_KEY, code) } catch { /* Authentication remains valid for this connection. */ }
    setHostAuthenticated(true)
    return true
  }, [request, showError])

  return {
    state, connected, session, hostAuthenticated, busy, error, notice, serverOffset,
    login, hostLogin, perform, showError,
  }
}
