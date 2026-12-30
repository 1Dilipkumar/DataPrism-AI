
import { useEffect, useRef } from 'react'

interface PrismLogoProps {
  compact?: boolean
  active?: boolean
}

const COLORS = [
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#a855f7',
  '#ec4899',
  '#fb7185',
  '#fbbf24',
]

const clamp = (x: number) =>
  Math.max(0, Math.min(1, x))

export default function PrismLogo({
  compact = false,
  active = false,
}: PrismLogoProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return

    const g = c.getContext('2d')
    if (!g) return

    let time = 0
    let offset = 0
    let drag = false
    let last = 0
    let animationId: number | null = null
    let previousTime = 0
    let visible = false
    let disposed = false

    const motionPreference = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    )

    function stopAnimation() {
      if (animationId !== null) {
        cancelAnimationFrame(animationId)
        animationId = null
      }

      previousTime = 0
    }

    function scheduleFrame() {
      if (
        disposed ||
        document.hidden ||
        !visible ||
        animationId !== null
      ) return

      animationId = requestAnimationFrame(frame)
    }

    function synchronizeAnimation() {
      if (disposed || document.hidden || !visible) {
        stopAnimation()
        return
      }

      scheduleFrame()
    }

    function motionChanged() {
      stopAnimation()
      synchronizeAnimation()
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return

        visible = entry.isIntersecting
        synchronizeAnimation()
      }
    )

    const resizeObserver = new ResizeObserver(() => {
      scheduleFrame()
    })

    observer.observe(c)
    resizeObserver.observe(c)

    document.addEventListener(
      'visibilitychange',
      synchronizeAnimation
    )

    motionPreference.addEventListener(
      'change',
      motionChanged
    )

    function pointerDown(e: PointerEvent) {
      drag = true
      last = e.clientX
      c?.setPointerCapture(e.pointerId)
    }

    function pointerMove(e: PointerEvent) {
      if (drag) {
        offset += (e.clientX - last) * 0.012
        last = e.clientX

        scheduleFrame()
      }
    }

    function pointerUp() {
      drag = false
    }

    c.addEventListener('pointerdown', pointerDown)
    c.addEventListener('pointermove', pointerMove)
    c.addEventListener('pointerup', pointerUp)
    c.addEventListener('pointercancel', pointerUp)

    function frame(now: number) {

      animationId = null

      if (
        !c ||
        !g ||
        disposed ||
        document.hidden ||
        !visible
      ) {
        previousTime = 0
        return
      }

      const delta = previousTime
        ? Math.min((now - previousTime) / 1000, 0.05)
        : 0

      previousTime = now

      if (motionPreference.matches) {
        time = 5.5
      } else {
        time += delta * (active ? 0.7 : (7 / 12))
      }

      const w = c.clientWidth
      const h = c.clientHeight

      if (!w || !h) return

      const d = Math.min(
        window.devicePixelRatio || 1,
        2
      )

      if (
        c.width !== Math.round(w * d) ||
        c.height !== Math.round(h * d)
      ) {
        c.width = Math.round(w * d)
        c.height = Math.round(h * d)
      }

      g.setTransform(
        d, 0, 0, d,
        w * d / 2,
        h * d / 2
      )

      g.clearRect(-w / 2, -h / 2, w, h)

      const t = time % 7
      const a = time * 0.42 + offset

      const s = compact
        ? Math.min(w * 0.32, 15)
        : Math.min(w * 0.17, 78)

      const reach = w * 0.46

      const input = clamp(t / 1.3)
      const inside = clamp((t - 1.3) / 0.9)
      const out = clamp((t - 2.2) / 1.6)
      const expand = clamp((t - 3.8) / 1.5)
      const fade = 1 - clamp((t - 6.2) / 0.8)

      function project(v: number[]) {
        const [x, y, z] = v

        const X =
          x * Math.cos(a) + z * Math.sin(a)

        let Z =
          -x * Math.sin(a) + z * Math.cos(a)

        const Y =
          y * Math.cos(0.25) -
          Z * Math.sin(0.25)

        Z =
          y * Math.sin(0.25) +
          Z * Math.cos(0.25)

        const k = 4 / (4 - Z)

        return [X * s * k, Y * s * k, Z]
      }

      function line(
        x: number,
        y: number,
        X: number,
        Y: number,
        color: string,
        width: number,
        blur: number
      ) {
        if (!g) return

        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(X, Y)
        g.strokeStyle = color
        g.lineWidth = width
        g.shadowColor = color
        g.shadowBlur = blur
        g.stroke()
        g.shadowBlur = 0
      }

      function dot(
        x: number,
        y: number,
        r: number,
        color: string,
        blur: number
      ) {
        if (!g) return

        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fillStyle = color
        g.shadowColor = color
        g.shadowBlur = blur
        g.fill()
        g.shadowBlur = 0
      }

      const glow = g.createRadialGradient(
        0, 0, 0,
        0, 0,
        compact ? 22 : 110 + expand * 35
      )

      glow.addColorStop(
        0,
        `rgba(146,102,255,${
          0.08 + inside * 0.16 * fade
        })`
      )

      glow.addColorStop(
        1,
        'rgba(100,60,255,0)'
      )

      g.fillStyle = glow
      g.fillRect(-w / 2, -h / 2, w, h)

      if (!compact) {
        for (let i = 0; i < 50; i++) {
          const x =
            Math.sin(i * 73.13) * w * 0.48

          const y =
            Math.cos(i * 17.33) * h * 0.46

          dot(
            x,
            y,
            0.7 + (i % 3) * 0.3,
            `rgba(170,180,255,${
              0.1 +
              0.15 *
              (1 + Math.sin(time * 2 + i)) / 2
            })`,
            0
          )
        }
      }

      const entry = -s * 0.65
      const exit = s * 0.65

      g.globalAlpha = fade

      if (!compact) {
        line(
          -reach,
          0,
          -reach + (reach + entry) * input,
          0,
          '#bcecff',
          2.2,
          18
        )

        if (t < 1.3) {
          dot(
            -reach + (reach + entry) * input,
            0,
            3.8,
            '#ffffff',
            22
          )
        }

        if (inside > 0) {
          line(
            entry,
            0,
            entry + (exit - entry) * inside,
            -8 * inside,
            '#ffffff',
            3,
            20
          )

          dot(
            entry + (exit - entry) * inside,
            -8 * inside,
            4,
            '#ffffff',
            24
          )
        }
      }

      const vertices = [
        [0, -1.15, -0.65],
        [-0.95, 0.7, -0.65],
        [0.95, 0.7, -0.65],
        [0, -1.15, 0.65],
        [-0.95, 0.7, 0.65],
        [0.95, 0.7, 0.65],
      ].map(project)

      const faces = [
        [0, 1, 2],
        [3, 5, 4],
        [0, 3, 4, 1],
        [0, 2, 5, 3],
        [1, 4, 5, 2],
      ]

      g.globalAlpha = 1

      faces
        .map((f, i) => ({
          f,
          i,
          z: f.reduce(
            (n, j) => n + vertices[j][2],
            0
          ) / f.length,
        }))
        .sort((a, b) => a.z - b.z)
        .forEach(({ f, i }) => {
          g.beginPath()

          f.forEach((j, k) => {
            if (k) {
              g.lineTo(
                vertices[j][0],
                vertices[j][1]
              )
            } else {
              g.moveTo(
                vertices[j][0],
                vertices[j][1]
              )
            }
          })

          g.closePath()
          g.fillStyle = COLORS[i] + '18'
          g.fill()

          g.strokeStyle = COLORS[i]
          g.lineWidth = compact ? 1 : 1.5
          g.shadowColor = COLORS[i]
          g.shadowBlur =
            8 + inside * fade * 10

          g.stroke()
          g.shadowBlur = 0
        })

      g.globalAlpha = fade

      if (!compact && out > 0) {
        COLORS.forEach((color, i) => {
          const y = (i - 3) * h * 0.115

          const x =
            exit + (reach - exit) * out

          const Y = -8 + (y + 8) * out

          line(
            exit, -8,
            x, Y,
            color, 2.2, 15
          )

          dot(x, Y, 2.6, color, 12)

          for (let j = 0; j < 4; j++) {
            const u =
              (
                time * 1.1 +
                j * 0.25 +
                i * 0.07
              ) % 1 * out

            dot(
              exit + (reach - exit) * u,
              -8 + (y + 8) * u,
              1.5,
              '#ffffff',
              7
            )
          }

          // Original branching particle expansion.
          if (expand > 0) {
            for (let j = 0; j < 3; j++) {
              const X =
                x -
                Math.abs(Math.sin(j * 3 + i)) *
                expand * 35

              const Y =
                y + (j - 1) * expand * 22

              line(
                x, y,
                X, Y,
                color + '88',
                0.8,
                5
              )

              dot(X, Y, 2.1, color, 10)
            }
          }
        })
      }

      // Original expanding orbital energy waves.
      if (!compact && expand > 0) {
        for (let i = 0; i < 3; i++) {
          const r =
            (expand * 1.5 + i * 0.35) * s

          g.beginPath()

          g.ellipse(
            0, 0,
            r,
            r * 0.72,
            a * 0.2,
            0,
            Math.PI * 2
          )

          g.strokeStyle =
            `rgba(167,139,250,${
              0.28 * (1 - expand * 0.6)
            })`

          g.lineWidth = 1
          g.stroke()
        }
      }

      g.globalAlpha = 1

      if (!motionPreference.matches) {
        scheduleFrame()
      }
    }

    synchronizeAnimation()

    return () => {
      disposed = true

      stopAnimation()

      observer.disconnect()
      resizeObserver.disconnect()

      document.removeEventListener(
        'visibilitychange',
        synchronizeAnimation
      )

      motionPreference.removeEventListener(
        'change',
        motionChanged
      )

      c.removeEventListener(
        'pointerdown', pointerDown
      )

      c.removeEventListener(
        'pointermove', pointerMove
      )

      c.removeEventListener(
        'pointerup', pointerUp
      )

      c.removeEventListener(
        'pointercancel', pointerUp
      )
    }
  }, [compact, active])

  return (
    <div
      role="img"
      aria-label="DataPrism AI spectral expansion"
      style={{
        width: compact ? 42 : '100%',
        height: compact ? 42 : 300,
        maxWidth: compact ? 42 : 440,
        flexShrink: 0,
        position: 'relative',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: compact ? 'default' : 'grab',
          touchAction: 'none',
        }}
      />
    </div>
  )
}
