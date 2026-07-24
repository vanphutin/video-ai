import { useRef, useEffect } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  color: string
  alpha: number
  decay: number
  rotation: number
  rotationSpeed: number
  width: number
  height: number
}

export function ConfettiCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrameId: number

    // Set canvas dimensions relative to its container
    canvas.width = canvas.parentElement?.clientWidth || 500
    canvas.height = canvas.parentElement?.clientHeight || 300

    const colors = ['#6d6ff5', '#20c997', '#f7c948', '#ff7373', '#4dabf7', '#a855f7']
    const particles: Particle[] = Array.from({ length: 90 }).map(() => {
      const angle = Math.random() * Math.PI * 2
      const speed = Math.random() * 6 + 3
      return {
        x: canvas.width / 2,
        y: canvas.height / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2, // Slight upward initial push
        radius: Math.random() * 3 + 2,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1.0,
        decay: Math.random() * 0.015 + 0.008,
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 10,
        width: Math.random() * 6 + 4,
        height: Math.random() * 10 + 6,
      }
    })

    function render() {
      if (!ctx || !canvas) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      let alive = false

      particles.forEach((p) => {
        if (p.alpha > 0) {
          alive = true
          p.x += p.vx
          p.y += p.vy
          p.vy += 0.18 // gravity
          p.alpha -= p.decay
          p.rotation += p.rotationSpeed

          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate((p.rotation * Math.PI) / 180)
          ctx.fillStyle = p.color
          ctx.globalAlpha = p.alpha
          
          // Draw rect-based paper confetti instead of just simple circles
          ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height)
          ctx.restore()
        }
      })

      if (alive) {
        animationFrameId = requestAnimationFrame(render)
      }
    }

    render()

    return () => {
      cancelAnimationFrame(animationFrameId)
    }
  }, [active])

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 50,
        width: '100%',
        height: '100%',
      }}
    />
  )
}
