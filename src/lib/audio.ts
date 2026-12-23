export type AudioPreferences = {
  muted: boolean
  volume: number
  music: boolean
}

export type SoundName = 'join' | 'shuffle' | 'card' | 'flop' | 'chips' | 'check' | 'fold' | 'allin' | 'turn' | 'urgent' | 'win' | 'showdown' | 'loan' | 'repay' | 'ui'
type Mood = 'idle' | 'playing' | 'turn' | 'settled'

const AUDIO_KEY = 'lan-poker-audio-v1'
const DEFAULT_AUDIO: AudioPreferences = { muted: false, volume: 0.65, music: true }

export function readAudioPreferences(): AudioPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(AUDIO_KEY) || 'null') as Partial<AudioPreferences> | null
    return {
      muted: typeof value?.muted === 'boolean' ? value.muted : DEFAULT_AUDIO.muted,
      volume: typeof value?.volume === 'number' && Number.isFinite(value.volume) ? Math.min(1, Math.max(0, value.volume)) : DEFAULT_AUDIO.volume,
      music: typeof value?.music === 'boolean' ? value.music : DEFAULT_AUDIO.music,
    }
  } catch {
    return { ...DEFAULT_AUDIO }
  }
}

export function writeAudioPreferences(preferences: AudioPreferences) {
  try { localStorage.setItem(AUDIO_KEY, JSON.stringify(preferences)) } catch { /* The current tab retains its settings. */ }
}

export class PokerAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private sfx: GainNode | null = null
  private music: GainNode | null = null
  private filter: BiquadFilterNode | null = null
  private preferences: AudioPreferences = { ...DEFAULT_AUDIO }
  private mood: Mood = 'idle'
  private musicTimer: number | null = null
  private chordIndex = 0
  private noiseSeed = 0x2f6e2b1

  static isSupported() {
    return Boolean(window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
  }

  async unlock() {
    if (this.context?.state === 'closed') this.dispose()
    if (!this.context) {
      const Context = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Context) return false
      this.context = new Context({ latencyHint: 'interactive' })
      this.master = this.context.createGain()
      this.sfx = this.context.createGain()
      this.music = this.context.createGain()
      this.filter = this.context.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.sfx.gain.value = 0.72
      this.sfx.connect(this.master)
      this.music.connect(this.filter)
      this.filter.connect(this.master)
      this.master.connect(this.context.destination)
      this.applyPreferences()
    }
    if (this.context.state !== 'running') await this.context.resume()
    this.startMusic()
    return this.context.state === 'running'
  }

  updatePreferences(preferences: AudioPreferences) {
    this.preferences = { ...preferences }
    this.applyPreferences()
  }

  private applyPreferences() {
    if (!this.context || !this.master || !this.music || !this.filter) return
    const now = this.context.currentTime
    this.master.gain.setTargetAtTime(this.preferences.muted ? 0 : this.preferences.volume, now, 0.025)
    const musicLevel = this.mood === 'turn' ? 0.2 : this.mood === 'playing' ? 0.15 : 0.1
    this.music.gain.setTargetAtTime(this.preferences.music ? musicLevel : 0, now, 0.15)
    const cutoff = this.mood === 'turn' ? 1050 : this.mood === 'playing' ? 780 : 560
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.3)
  }

  setMood(mood: Mood) {
    if (this.mood === mood) return
    this.mood = mood
    this.applyPreferences()
  }

  private tone(frequency: number, start: number, duration: number, volume: number, type: OscillatorType, destination: AudioNode, slide = 0, attack = 0.008) {
    if (!this.context) return
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, start)
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + slide), start + duration)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + Math.min(attack, duration / 2))
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(gain)
    gain.connect(destination)
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
    oscillator.start(start)
    oscillator.stop(start + duration + 0.03)
  }

  private noise(start: number, duration: number, volume: number, frequency: number, highpass = false) {
    if (!this.context || !this.sfx) return
    const frames = Math.max(1, Math.floor(this.context.sampleRate * duration))
    const buffer = this.context.createBuffer(1, frames, this.context.sampleRate)
    const data = buffer.getChannelData(0)
    let seed = this.noiseSeed
    for (let index = 0; index < frames; index += 1) {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      data[index] = (seed / 2147483648) * 0.55
    }
    this.noiseSeed = seed
    const source = this.context.createBufferSource()
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    source.buffer = buffer
    filter.type = highpass ? 'highpass' : 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = highpass ? 0.5 : 0.8
    gain.gain.setValueAtTime(Math.max(0.0001, volume), start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.sfx)
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect() }
    source.start(start)
    source.stop(start + duration + 0.02)
  }

  private chip(time: number, frequency = 1700) {
    if (!this.sfx) return
    this.tone(frequency, time, 0.055, 0.07, 'triangle', this.sfx, -frequency * 0.45)
    this.noise(time, 0.035, 0.045, 2800, true)
  }

  play(name: SoundName) {
    if (!this.context || !this.sfx || this.context.state !== 'running' || this.preferences.muted) return
    const time = this.context.currentTime + 0.006
    const notes = (frequencies: number[], spacing: number, duration = 0.16, volume = 0.065) => {
      frequencies.forEach((frequency, index) => this.tone(frequency, time + index * spacing, duration, volume, 'sine', this.sfx!))
    }
    if (name === 'join') notes([659, 880], 0.08, 0.13, 0.045)
    if (name === 'shuffle') {
      this.noise(time, 0.3, 0.08, 1450)
      ;[0, 0.07, 0.14].forEach((delay) => this.noise(time + delay, 0.055, 0.04, 2400, true))
    }
    if (name === 'card') {
      this.noise(time, 0.08, 0.065, 1700, true)
      this.tone(920, time, 0.055, 0.035, 'triangle', this.sfx, -300)
    }
    if (name === 'flop') [0, 0.09, 0.18].forEach((delay) => {
      this.noise(time + delay, 0.08, 0.06, 1700, true)
      this.tone(880 + delay * 600, time + delay, 0.06, 0.035, 'triangle', this.sfx!, -280)
    })
    if (name === 'chips') [0, 0.055, 0.12].forEach((delay, index) => this.chip(time + delay, 1600 + index * 280))
    if (name === 'check') notes([430, 340], 0.07, 0.08, 0.05)
    if (name === 'fold') {
      this.noise(time, 0.14, 0.065, 700)
      this.tone(250, time, 0.13, 0.04, 'triangle', this.sfx, -80)
    }
    if (name === 'allin') {
      ;[0, 0.04, 0.08, 0.12, 0.17].forEach((delay, index) => this.chip(time + delay, 1500 + index * 180))
      notes([110, 165, 220], 0.1, 0.34, 0.09)
    }
    if (name === 'turn') notes([523, 659, 784], 0.075, 0.16, 0.06)
    if (name === 'urgent') notes([880, 880, 1047], 0.18, 0.1, 0.07)
    if (name === 'win') {
      notes([523, 659, 784, 1047], 0.09, 0.28, 0.075)
      ;[523, 659, 1047].forEach((frequency) => this.tone(frequency, time + 0.4, 0.75, 0.055, 'sine', this.sfx!))
    }
    if (name === 'showdown') notes([392, 523, 659], 0.1, 0.24, 0.05)
    if (name === 'loan') notes([440, 660, 990], 0.09, 0.18, 0.055)
    if (name === 'repay') notes([660, 440], 0.1, 0.18, 0.055)
    if (name === 'ui') notes([620], 0, 0.07, 0.04)
  }

  private startMusic() {
    if (this.musicTimer !== null) return
    this.scheduleMusic()
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 3000)
  }

  private scheduleMusic() {
    if (!this.context || !this.music || this.context.state !== 'running' || this.preferences.muted || !this.preferences.music) return
    const calm = [[130.81, 196, 261.63], [146.83, 220, 293.66], [123.47, 185, 246.94]]
    const active = [[146.83, 220, 349.23], [164.81, 246.94, 329.63], [130.81, 196, 329.63]]
    const chords = this.mood === 'turn' ? active : calm
    const chord = chords[this.chordIndex % chords.length]
    this.chordIndex += 1
    const start = this.context.currentTime + 0.06
    chord.forEach((frequency, index) => this.tone(frequency, start + index * 0.04, 4.2, 0.028, 'sine', this.music!, 0, 0.65))
  }

  dispose() {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer)
    this.musicTimer = null
    const context = this.context
    this.context = null
    this.master = null
    this.sfx = null
    this.music = null
    this.filter = null
    if (context && context.state !== 'closed') void context.close()
  }
}
