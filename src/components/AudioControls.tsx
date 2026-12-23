import { useId } from 'react'
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react'
import type { useGameAudio } from '../hooks/useGameAudio'

type AudioControlsProps = {
  audio: ReturnType<typeof useGameAudio>
}

export function AudioControls({ audio }: AudioControlsProps) {
  const volumeId = useId()
  return (
    <div className="audio-controls" data-audio-ready={audio.ready}>
      <button
        className={`header-button audio-toggle ${audio.muted ? 'is-muted' : ''}`}
        disabled={!audio.supported}
        onClick={() => void audio.toggleMute()}
        aria-label={!audio.supported ? '浏览器不支持音频' : audio.muted ? '开启声音' : '静音'}
        aria-pressed={!audio.muted}
        title={audio.ready ? '切换牌桌声音' : '首次点击或按键后启用声音'}
      >
        {audio.muted || !audio.ready ? <VolumeX size={18} /> : <Volume2 size={18} />}
        <span>{audio.muted ? '静音' : '声音'}</span>
      </button>
      <details className="audio-settings">
        <summary aria-label="音频设置" title="音频设置"><SlidersHorizontal size={16} /></summary>
        <div className="audio-popover">
          <strong>牌桌音频</strong>
          <label htmlFor={volumeId}>音量 <span>{Math.round(audio.volume * 100)}%</span></label>
          <input id={volumeId} aria-label="音量" type="range" min="0" max="1" step="0.05" value={audio.volume} onChange={(event) => audio.setVolume(Number(event.target.value))} disabled={!audio.supported} />
          <label className="music-toggle"><input type="checkbox" checked={audio.music} onChange={() => void audio.toggleMusic()} disabled={!audio.supported} />背景氛围</label>
          <small role="status">{!audio.supported ? '当前浏览器不支持 Web Audio' : audio.ready ? '声音已启用' : '首次点击或按键后启用'}</small>
        </div>
      </details>
    </div>
  )
}
