import { useEffect, useRef, useCallback } from 'react'
import { CardiacSimulator, FlowState, Vector2D } from '../lib/cardiacSimulator'

interface VentricleCanvasProps {
  simulator: CardiacSimulator
  flowState: FlowState | null
  showStreamlines: boolean
  showVortices: boolean
  showPressure: boolean
}

export default function VentricleCanvas({
  simulator,
  flowState,
  showStreamlines,
  showVortices,
  showPressure,
}: VentricleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !flowState) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const width = canvas.width
    const height = canvas.height
    const scale = Math.min(width, height) / 50
    const offsetX = width / 2
    const offsetY = height / 2 + 5 * scale

    ctx.fillStyle = '#0a0a1a'
    ctx.fillRect(0, 0, width, height)

    const gridSize = 40
    const centerX = gridSize / 2
    const centerY = gridSize / 2
    const ventricleRadius = gridSize * 0.35

    if (showPressure) {
      drawPressureField(ctx, flowState.pressureField, scale, offsetX, offsetY)
    }

    drawVentricle(ctx, centerX, centerY, ventricleRadius, scale, offsetX, offsetY, flowState.phase)
    drawMitralValve(ctx, centerX, centerY, ventricleRadius, flowState.mitralValveOpening, scale, offsetX, offsetY)

    if (showStreamlines) {
      drawStreamlines(ctx, simulator, flowState.velocityField, scale, offsetX, offsetY, ventricleRadius)
    }

    if (showVortices) {
      drawVortices(ctx, flowState.vortices, scale, offsetX, offsetY)
    }

    drawVelocityVectors(ctx, flowState.velocityField, scale, offsetX, offsetY, ventricleRadius)
  }, [flowState, showStreamlines, showVortices, showPressure, simulator])

  useEffect(() => {
    draw()
  }, [draw])

  return (
    <canvas
      ref={canvasRef}
      width={600}
      height={600}
      className="w-full h-full rounded-lg shadow-2xl"
    />
  )
}

function drawPressureField(
  ctx: CanvasRenderingContext2D,
  pressureField: number[][],
  scale: number,
  offsetX: number,
  offsetY: number
) {
  const maxPressure = 15

  for (let i = 0; i < pressureField.length; i++) {
    for (let j = 0; j < pressureField[i].length; j++) {
      const pressure = pressureField[i][j]
      if (pressure > 0.5) {
        const intensity = Math.min(pressure / maxPressure, 1)
        const hue = 240 - intensity * 200
        const saturation = 70 + intensity * 30
        const lightness = 30 + intensity * 20

        ctx.fillStyle = `hsla(${hue}, ${saturation}%, ${lightness}%, ${0.3 + intensity * 0.4})`
        ctx.fillRect(
          offsetX + (i - 20) * scale,
          offsetY + (j - 20) * scale,
          scale + 1,
          scale + 1
        )
      }
    }
  }
}

function drawVentricle(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  phase: number
) {
  const isDiastolic = phase < 0.6
  const deformation = isDiastolic ? 1 + (phase / 0.6) * 0.1 : 1.1 - ((phase - 0.6) / 0.4) * 0.1

  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  const gradient = ctx.createRadialGradient(
    centerX - 20, centerY - 20, 0,
    centerX - 20, centerY - 20, radius * 1.5
  )
  gradient.addColorStop(0, 'rgba(255, 100, 100, 0.3)')
  gradient.addColorStop(0.5, 'rgba(200, 50, 50, 0.2)')
  gradient.addColorStop(1, 'rgba(150, 30, 30, 0.1)')

  ctx.beginPath()
  ctx.ellipse(
    centerX - 20,
    centerY - 20 + radius * 0.1,
    radius * deformation,
    radius * deformation * 1.3,
    0,
    0,
    Math.PI * 2
  )
  ctx.fillStyle = gradient
  ctx.fill()

  ctx.beginPath()
  ctx.ellipse(
    centerX - 20,
    centerY - 20 + radius * 0.1,
    radius * deformation,
    radius * deformation * 1.3,
    0,
    0,
    Math.PI * 2
  )
  ctx.strokeStyle = 'rgba(255, 150, 150, 0.8)'
  ctx.lineWidth = 0.5
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo((centerX - 20) - radius * deformation * 0.8, (centerY - 20) - radius * deformation * 0.9)
  ctx.quadraticCurveTo(
    (centerX - 20) - radius * deformation * 0.9,
    (centerY - 20) - radius * deformation * 1.1,
    (centerX - 20) - radius * deformation * 0.5,
    (centerY - 20) - radius * deformation * 1.2
  )
  ctx.lineTo((centerX - 20) + radius * deformation * 0.5, (centerY - 20) - radius * deformation * 1.2)
  ctx.quadraticCurveTo(
    (centerX - 20) + radius * deformation * 0.9,
    (centerY - 20) - radius * deformation * 1.1,
    (centerX - 20) + radius * deformation * 0.8,
    (centerY - 20) - radius * deformation * 0.9
  )
  ctx.strokeStyle = 'rgba(200, 100, 100, 0.6)'
  ctx.lineWidth = 0.3
  ctx.stroke()

  ctx.restore()
}

function drawMitralValve(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  ventricleRadius: number,
  opening: number,
  scale: number,
  offsetX: number,
  offsetY: number
) {
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  const valveY = centerY - 20 - ventricleRadius * 0.85
  const valveWidth = ventricleRadius * 0.6
  const leafletCurve = (1 - opening) * ventricleRadius * 0.4

  ctx.beginPath()
  ctx.moveTo((centerX - 20) - valveWidth, valveY)
  ctx.quadraticCurveTo(
    (centerX - 20) - valveWidth * 0.5,
    valveY + leafletCurve,
    (centerX - 20),
    valveY + opening * ventricleRadius * 0.3
  )
  ctx.quadraticCurveTo(
    (centerX - 20) + valveWidth * 0.5,
    valveY + leafletCurve,
    (centerX - 20) + valveWidth,
    valveY
  )
  ctx.strokeStyle = 'rgba(255, 200, 200, 0.9)'
  ctx.lineWidth = 0.6
  ctx.stroke()

  ctx.fillStyle = 'rgba(200, 150, 150, 0.4)'
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo((centerX - 20), valveY - ventricleRadius * 0.3)
  ctx.lineTo((centerX - 20) - valveWidth * 0.3, valveY + leafletCurve * 0.5)
  ctx.moveTo((centerX - 20), valveY - ventricleRadius * 0.3)
  ctx.lineTo((centerX - 20) + valveWidth * 0.3, valveY + leafletCurve * 0.5)
  ctx.strokeStyle = 'rgba(255, 220, 220, 0.7)'
  ctx.lineWidth = 0.3
  ctx.stroke()

  ctx.restore()
}

function drawStreamlines(
  ctx: CanvasRenderingContext2D,
  simulator: CardiacSimulator,
  velocityField: Vector2D[][],
  scale: number,
  offsetX: number,
  offsetY: number,
  ventricleRadius: number
) {
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  const centerX = 20
  const centerY = 20
  const valveY = centerY - ventricleRadius * 0.85
  const numStreamlines = 12

  for (let i = 0; i < numStreamlines; i++) {
    const angle = (i / numStreamlines) * Math.PI * 0.8 - Math.PI * 0.4
    const startX = centerX + Math.sin(angle) * ventricleRadius * 0.3
    const startY = valveY - 1

    const streamline = simulator.getStreamline(startX, startY, velocityField, 60)

    if (streamline.length > 2) {
      ctx.beginPath()
      ctx.moveTo(streamline[0].x - 20, streamline[0].y - 20)

      for (let j = 1; j < streamline.length; j++) {
        ctx.lineTo(streamline[j].x - 20, streamline[j].y - 20)
      }

      const gradient = ctx.createLinearGradient(
        streamline[0].x - 20, streamline[0].y - 20,
        streamline[streamline.length - 1].x - 20, streamline[streamline.length - 1].y - 20
      )
      gradient.addColorStop(0, 'rgba(100, 200, 255, 0.8)')
      gradient.addColorStop(0.5, 'rgba(50, 150, 255, 0.6)')
      gradient.addColorStop(1, 'rgba(100, 100, 255, 0.2)')

      ctx.strokeStyle = gradient
      ctx.lineWidth = 0.4
      ctx.lineCap = 'round'
      ctx.stroke()
    }
  }

  ctx.restore()
}

function drawVortices(
  ctx: CanvasRenderingContext2D,
  vortices: { x: number; y: number; strength: number; radius: number }[],
  scale: number,
  offsetX: number,
  offsetY: number
) {
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  for (const vortex of vortices) {
    const x = vortex.x - 20
    const y = vortex.y - 20
    const rotation = vortex.strength > 0 ? 1 : -1

    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath()
      const ringRadius = vortex.radius * (0.5 + ring * 0.4)
      ctx.arc(x, y, ringRadius, 0, Math.PI * 1.5 * rotation, rotation < 0)
      ctx.strokeStyle = `rgba(255, ${100 + Math.abs(vortex.strength) * 30}, 100, ${0.6 - ring * 0.15})`
      ctx.lineWidth = 0.3
      ctx.stroke()
    }

    const gradient = ctx.createRadialGradient(x, y, 0, x, y, vortex.radius)
    gradient.addColorStop(0, 'rgba(255, 150, 100, 0.3)')
    gradient.addColorStop(1, 'rgba(255, 100, 100, 0)')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, vortex.radius, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

function drawVelocityVectors(
  ctx: CanvasRenderingContext2D,
  velocityField: Vector2D[][],
  scale: number,
  offsetX: number,
  offsetY: number,
  ventricleRadius: number
) {
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  const step = 3
  const vectorScale = 0.15

  for (let i = 0; i < velocityField.length; i += step) {
    for (let j = 0; j < velocityField[i].length; j += step) {
      const dx = i - 20
      const dy = j - 20
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist > ventricleRadius) continue

      const velocity = velocityField[i][j]
      const speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y)

      if (speed > 0.1) {
        const endX = dx + velocity.x * vectorScale
        const endY = dy + velocity.y * vectorScale

        const intensity = Math.min(speed / 5, 1)
        ctx.strokeStyle = `rgba(100, ${150 + intensity * 100}, 255, ${0.3 + intensity * 0.5})`
        ctx.lineWidth = 0.15 + intensity * 0.2

        ctx.beginPath()
        ctx.moveTo(dx, dy)
        ctx.lineTo(endX, endY)
        ctx.stroke()

        const angle = Math.atan2(velocity.y, velocity.x)
        const headLength = 0.3 + intensity * 0.3
        ctx.beginPath()
        ctx.moveTo(endX, endY)
        ctx.lineTo(
          endX - headLength * Math.cos(angle - Math.PI / 6),
          endY - headLength * Math.sin(angle - Math.PI / 6)
        )
        ctx.moveTo(endX, endY)
        ctx.lineTo(
          endX - headLength * Math.cos(angle + Math.PI / 6),
          endY - headLength * Math.sin(angle + Math.PI / 6)
        )
        ctx.stroke()
      }
    }
  }

  ctx.restore()
}
