import { useEffect, useRef } from 'react'

/**
 * PrecisionOncologyCanvas
 * Lightweight HiDPI 2D canvas rendering a living molecular oncology atmosphere:
 * - 3D-projected double-helix DNA strand along the right-hand depth field
 * - Interconnected molecular network nodes with traveling signal pulses
 * - Translucent cellular membrane spheres & drifting micro-particles
 * - Respects prefers-reduced-motion and simplifies particle count on mobile
 */
export default function PrecisionOncologyCanvas() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 0
    let height = 0
    let rafId = null
    let t = 0
    let nodes = []
    let pulses = []
    let dust = []

    const isMobile = () => width < 768

    // Deterministic pseudo-random generator for stable visual composition
    const rand = (() => {
      let s = 1337
      return () => {
        s ^= s << 13
        s ^= s >>> 7
        s ^= s << 17
        return (s >>> 0) / 4294967295
      }
    })()

    function initParticles() {
      const nodeCount = isMobile() ? 18 : 34
      const dustCount = isMobile() ? 22 : 48

      nodes = Array.from({ length: nodeCount }, (_, idx) => ({
        x: rand() * width,
        y: rand() * height,
        vx: prefersReduced ? 0 : (rand() - 0.5) * 0.22,
        vy: prefersReduced ? 0 : (rand() - 0.5) * 0.22,
        r: idx < 8 ? 2.4 + rand() * 1.4 : 1.1 + rand() * 1.2,
        core: idx < 8,
        hue: idx % 3,
        phase: rand() * Math.PI * 2,
      }))

      dust = Array.from({ length: dustCount }, () => ({
        x: rand() * width,
        y: rand() * height,
        vy: prefersReduced ? 0 : -0.06 - rand() * 0.08,
        r: 0.6 + rand() * 1.3,
        alpha: 0.14 + rand() * 0.26,
        phase: rand() * Math.PI * 2,
      }))

      pulses = []
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.offsetWidth
      height = canvas.offsetHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      initParticles()
    }

    function nodeColor(hue, alpha) {
      if (hue === 0) return `rgba(53, 214, 242, ${alpha})`
      if (hue === 1) return `rgba(57, 135, 255, ${alpha})`
      return `rgba(136, 116, 255, ${alpha})`
    }

    function drawHelix() {
      if (isMobile()) return
      const centerX = width * 0.78
      const amplitude = Math.min(72, width * 0.055)
      const steps = 28
      const topY = height * 0.08
      const spanY = height * 0.84

      for (let i = 0; i < steps; i++) {
        const ratio = i / (steps - 1)
        const y = topY + ratio * spanY
        const angle = ratio * Math.PI * 3.2 + t * 0.55
        const x1 = centerX + Math.sin(angle) * amplitude
        const x2 = centerX - Math.sin(angle) * amplitude
        const depth = (Math.cos(angle) + 1) * 0.5

        // Base-pair rung
        ctx.beginPath()
        ctx.moveTo(x1, y)
        ctx.lineTo(x2, y)
        ctx.strokeStyle = `rgba(53, 214, 242, ${0.06 + depth * 0.12})`
        ctx.lineWidth = 1
        ctx.stroke()

        // Strand A node
        ctx.beginPath()
        ctx.arc(x1, y, 1.8 + depth * 1.8, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(53, 214, 242, ${0.22 + depth * 0.45})`
        ctx.fill()

        // Strand B node
        ctx.beginPath()
        ctx.arc(x2, y, 1.6 + (1 - depth) * 1.6, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(136, 116, 255, ${0.18 + (1 - depth) * 0.4})`
        ctx.fill()
      }
    }

    function render() {
      ctx.clearRect(0, 0, width, height)
      if (!prefersReduced) {
        t += 0.012
      }

      drawHelix()

      // Molecular network connections
      const maxDist = isMobile() ? 115 : 155
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        a.x += a.vx
        a.y += a.vy
        if (a.x < 0 || a.x > width) a.vx *= -1
        if (a.y < 0 || a.y > height) a.vy *= -1

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.hypot(dx, dy)
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * 0.16
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `rgba(53, 214, 242, ${alpha})`
            ctx.lineWidth = 0.75
            ctx.stroke()

            if (!prefersReduced && pulses.length < 10 && rand() < 0.0012) {
              pulses.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, p: 0, s: 0.014 + rand() * 0.014 })
            }
          }
        }
      }

      // Traveling signal pulses
      for (let i = pulses.length - 1; i >= 0; i--) {
        const pulse = pulses[i]
        pulse.p += pulse.s
        if (pulse.p >= 1) {
          pulses.splice(i, 1)
          continue
        }
        const px = pulse.ax + (pulse.bx - pulse.ax) * pulse.p
        const py = pulse.ay + (pulse.by - pulse.ay) * pulse.p
        ctx.beginPath()
        ctx.arc(px, py, 2.0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(166, 232, 255, 0.85)'
        ctx.fill()
      }

      // Draw molecular nodes
      for (const n of nodes) {
        const pulseAlpha = 0.35 + 0.25 * Math.sin(t * 2 + n.phase)
        ctx.beginPath()
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2)
        ctx.fillStyle = nodeColor(n.hue, pulseAlpha)
        ctx.fill()

        if (n.core) {
          ctx.beginPath()
          ctx.arc(n.x, n.y, n.r * 2.5, 0, Math.PI * 2)
          ctx.strokeStyle = nodeColor(n.hue, 0.16)
          ctx.lineWidth = 0.7
          ctx.stroke()
        }
      }

      // Floating micro-particles
      for (const d of dust) {
        d.y += d.vy
        if (d.y < -4) d.y = height + 4
        const a = d.alpha * (0.55 + 0.45 * Math.sin(t * 1.8 + d.phase))
        ctx.beginPath()
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(166, 232, 255, ${a})`
        ctx.fill()
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render)
      }
    }

    resize()
    window.addEventListener('resize', resize)
    render()

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    />
  )
}
