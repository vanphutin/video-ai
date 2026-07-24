import { useEffect, useRef, useState } from 'react'

interface YouTubePlayerInstance {
  destroy(): void
  getCurrentTime(): number
  getPlayerState(): number
  mute(): void
  pauseVideo(): void
  playVideo(): void
}

interface YouTubePlayerConstructor {
  new (element: HTMLElement, options: Record<string, unknown>): YouTubePlayerInstance
}

declare global {
  interface Window {
    YT?: { Player: YouTubePlayerConstructor; PlayerState: { PLAYING: number; PAUSED: number; ENDED: number } }
    onYouTubeIframeAPIReady?: () => void
  }
}

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve()
  return new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve() }
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(script)
    }
  })
}

export function YouTubeDubPlayer({ videoId, audioUrl }: { videoId: string; audioUrl: string }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const playerRef = useRef<YouTubePlayerInstance | null>(null)
  const [ready, setReady] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(false)

  async function startDubbedPlayback() {
    const player = playerRef.current
    const audio = audioRef.current
    if (!player || !audio) return
    audio.currentTime = player.getCurrentTime()
    try {
      await audio.play()
      setAudioEnabled(true)
      player.playVideo()
    } catch {
      setAudioEnabled(false)
    }
  }

  useEffect(() => {
    let disposed = false
    let syncTimer: number | undefined

    void loadYouTubeApi().then(() => {
      if (disposed || !hostRef.current || !window.YT) return
      playerRef.current = new window.YT.Player(hostRef.current, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            playerRef.current?.mute()
            setReady(true)
          },
          onStateChange: (event: { data: number }) => {
            const audio = audioRef.current
            if (!audio || !window.YT) return
            if (event.data === window.YT.PlayerState.PLAYING) {
              audio.currentTime = playerRef.current?.getCurrentTime() ?? 0
              void audio.play().catch(() => playerRef.current?.pauseVideo())
            } else if (event.data === window.YT.PlayerState.PAUSED || event.data === window.YT.PlayerState.ENDED) {
              audio.pause()
            }
          },
        },
      })

      syncTimer = window.setInterval(() => {
        const player = playerRef.current
        const audio = audioRef.current
        if (!player || !audio || !window.YT || player.getPlayerState() !== window.YT.PlayerState.PLAYING) return
        const videoTime = player.getCurrentTime()
        if (Math.abs(audio.currentTime - videoTime) > 0.35) audio.currentTime = videoTime
      }, 500)
    })

    return () => {
      disposed = true
      if (syncTimer) window.clearInterval(syncTimer)
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [videoId])

  return (
    <div className="space-y-3 rounded-xl p-4 surface-panel">
      <div className="aspect-video w-full overflow-hidden rounded-lg bg-black"><div ref={hostRef} className="h-full w-full" /></div>
      <audio ref={audioRef} src={audioUrl} preload="auto" />
      {ready && !audioEnabled && (
        <button type="button" onClick={() => void startDubbedPlayback()}
          className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
          Bắt đầu xem với audio tiếng Việt
        </button>
      )}
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
        {ready ? 'Video gốc đã tắt tiếng. Sau khi kích hoạt audio, hãy điều khiển play, pause và tua trực tiếp trên YouTube.' : 'Đang tải YouTube Player...'}
      </p>
    </div>
  )
}
