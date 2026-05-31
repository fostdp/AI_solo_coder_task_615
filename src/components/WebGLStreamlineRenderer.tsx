import React, { useRef, useEffect, useMemo } from 'react'
import type { Vector2D, Vortex } from '../lib/cardiacSimulator'

interface WebGLStreamlineRendererProps {
  velocityField: Vector2D[][]
  vortices: Vortex[]
  width: number
  height: number
  streamlines?: { points: Vector2D[]; length: number; maxSpeed: number }[]
  colorMode?: 'velocity' | 'vorticity' | 'pressure'
  is3D?: boolean
  rotationX?: number
  rotationY?: number
}

const vertexShaderSource = `
attribute vec2 a_position;
attribute vec3 a_color;
attribute float a_alpha;

uniform mat4 u_modelViewMatrix;
uniform mat4 u_projectionMatrix;
uniform float u_pointSize;

varying vec3 v_color;
varying float v_alpha;

void main() {
  vec4 projected = u_projectionMatrix * u_modelViewMatrix * vec4(a_position, 0.0, 1.0);
  gl_Position = projected;
  gl_PointSize = u_pointSize * (1.0 / projected.w);
  v_color = a_color;
  v_alpha = a_alpha;
}
`

const fragmentShaderSource = `
precision mediump float;

varying vec3 v_color;
varying float v_alpha;

void main() {
  float dist = length(gl_PointCoord - vec2(0.5));
  if (dist > 0.5) discard;
  
  float alpha = 1.0 - smoothstep(0.3, 0.5, dist);
  gl_FragColor = vec4(v_color, alpha * v_alpha);
}
`

const lineVertexShaderSource = `
attribute vec3 a_position;
attribute vec3 a_color;
attribute float a_alpha;

uniform mat4 u_modelViewMatrix;
uniform mat4 u_projectionMatrix;

varying vec3 v_color;
varying float v_alpha;

void main() {
  gl_Position = u_projectionMatrix * u_modelViewMatrix * vec4(a_position, 1.0);
  v_color = a_color;
  v_alpha = a_alpha;
}
`

const lineFragmentShaderSource = `
precision mediump float;

varying vec3 v_color;
varying float v_alpha;

void main() {
  gl_FragColor = vec4(v_color, v_alpha);
}
`

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader compile error:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    throw new Error('Shader compilation failed')
  }

  return shader
}

function createProgram(
  gl: WebGLRenderingContext,
  vertexShader: WebGLShader,
  fragmentShader: WebGLShader
): WebGLProgram {
  const program = gl.createProgram()!
  gl.attachShader(program, vertexShader)
  gl.attachShader(program, fragmentShader)
  gl.linkProgram(program)

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(program))
    throw new Error('Program linking failed')
  }

  return program
}

function mat4Identity(): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ])
}

function mat4Perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fov / 2)
  const nf = 1 / (near - far)

  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ])
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const result = new Float32Array(16)

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      result[i * 4 + j] =
        a[i * 4] * b[j] +
        a[i * 4 + 1] * b[4 + j] +
        a[i * 4 + 2] * b[8 + j] +
        a[i * 4 + 3] * b[12 + j]
    }
  }

  return result
}

function mat4RotateX(angle: number): Float32Array {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)

  return new Float32Array([
    1, 0, 0, 0,
    0, cos, sin, 0,
    0, -sin, cos, 0,
    0, 0, 0, 1,
  ])
}

function mat4RotateY(angle: number): Float32Array {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)

  return new Float32Array([
    cos, 0, -sin, 0,
    0, 1, 0, 0,
    sin, 0, cos, 0,
    0, 0, 0, 1,
  ])
}

function mat4Translate(x: number, y: number, z: number): Float32Array {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ])
}

function velocityToColor(speed: number, maxSpeed: number): [number, number, number] {
  const normalized = Math.min(1, speed / maxSpeed)
  
  if (normalized < 0.25) {
    return [0.1, 0.1, normalized * 4]
  } else if (normalized < 0.5) {
    const t = (normalized - 0.25) * 4
    return [0.1, t, 1 - t]
  } else if (normalized < 0.75) {
    const t = (normalized - 0.5) * 4
    return [t, 1, 0]
  } else {
    const t = (normalized - 0.75) * 4
    return [1, 1 - t * 0.5, 0]
  }
}

export const WebGLStreamlineRenderer: React.FC<WebGLStreamlineRendererProps> = ({
  velocityField,
  vortices,
  width,
  height,
  streamlines,
  colorMode = 'velocity',
  is3D = false,
  rotationX = 0,
  rotationY = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glRef = useRef<WebGLRenderingContext | null>(null)
  const pointProgramRef = useRef<WebGLProgram | null>(null)
  const lineProgramRef = useRef<WebGLProgram | null>(null)

  const gridSize = velocityField.length
  const centerX = gridSize / 2
  const centerY = gridSize / 2

  const maxSpeed = useMemo(() => {
    let max = 0
    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        const v = velocityField[i][j]
        const speed = Math.sqrt(v.x * v.x + v.y * v.y)
        if (speed > max) max = speed
      }
    }
    return max || 1
  }, [velocityField, gridSize])

  const streamlinePoints = useMemo(() => {
    if (streamlines && streamlines.length > 0) {
      return streamlines.flatMap(s => s.points)
    }
    
    const seedPoints = [
      { x: centerX, y: centerY - gridSize * 0.3 },
      { x: centerX - 2, y: centerY - gridSize * 0.25 },
      { x: centerX + 2, y: centerY - gridSize * 0.25 },
      { x: centerX, y: centerY },
      { x: centerX - 3, y: centerY },
      { x: centerX + 3, y: centerY },
    ]

    const points: Vector2D[] = []
    
    for (const seed of seedPoints) {
      let x = seed.x
      let y = seed.y
      
      for (let step = 0; step < 30; step++) {
        points.push({ x, y })
        
        const gridX = Math.floor(Math.max(0, Math.min(gridSize - 2, x)))
        const gridY = Math.floor(Math.max(0, Math.min(gridSize - 2, y)))
        
        const vx = velocityField[gridX]?.[gridY]?.x || 0
        const vy = velocityField[gridX]?.[gridY]?.y || 0
        const speed = Math.sqrt(vx * vx + vy * vy)
        
        if (speed < 0.01) break
        
        const stepSize = 0.3
        x += vx * stepSize
        y += vy * stepSize
        
        const dx = x - centerX
        const dy = y - centerY
        if (Math.sqrt(dx * dx + dy * dy) > gridSize * 0.4) break
      }
    }
    
    return points
  }, [velocityField, gridSize, centerX, centerY, streamlines])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
    })

    if (!gl) {
      console.error('WebGL not supported')
      return
    }

    glRef.current = gl

    const pointVertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource)
    const pointFragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource)
    pointProgramRef.current = createProgram(gl, pointVertexShader, pointFragmentShader)

    const lineVertexShader = createShader(gl, gl.VERTEX_SHADER, lineVertexShaderSource)
    const lineFragmentShader = createShader(gl, gl.FRAGMENT_SHADER, lineFragmentShaderSource)
    lineProgramRef.current = createProgram(gl, lineVertexShader, lineFragmentShader)

    gl.clearColor(0.1, 0.1, 0.15, 1.0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.enable(gl.DEPTH_TEST)

    return () => {
      gl.deleteProgram(pointProgramRef.current!)
      gl.deleteProgram(lineProgramRef.current!)
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const gl = glRef.current
    if (!canvas || !gl) return

    const aspect = width / height
    const projectionMatrix = is3D
      ? mat4Perspective(Math.PI / 4, aspect, 0.1, 100)
      : mat4Identity()

    const modelViewMatrix = is3D
      ? mat4Multiply(
          mat4Translate(0, 0, -10),
          mat4Multiply(mat4RotateX(rotationX), mat4RotateY(rotationY))
        )
      : mat4Identity()

    gl.viewport(0, 0, width, height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    const pointProgram = pointProgramRef.current
    if (!pointProgram) return

    gl.useProgram(pointProgram)

    const positionBuffer = gl.createBuffer()
    const colorBuffer = gl.createBuffer()
    const alphaBuffer = gl.createBuffer()

    const positions: number[] = []
    const colors: number[] = []
    const alphas: number[] = []

    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        const v = velocityField[i][j]
        const speed = Math.sqrt(v.x * v.x + v.y * v.y)

        if (speed > 0.5) {
          const nx = (i / gridSize) * 2 - 1
          const ny = (j / gridSize) * 2 - 1
          const nz = is3D ? (speed / maxSpeed) * 0.5 : 0

          positions.push(nx, ny, nz)

          const color = velocityToColor(speed, maxSpeed)
          colors.push(color[0], color[1], color[2])
          alphas.push(Math.min(1, speed / maxSpeed * 2))
        }
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW)

    const positionLocation = gl.getAttribLocation(pointProgram, 'a_position')
    gl.enableVertexAttribArray(positionLocation)
    gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0)

    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.STATIC_DRAW)

    const colorLocation = gl.getAttribLocation(pointProgram, 'a_color')
    gl.enableVertexAttribArray(colorLocation)
    gl.vertexAttribPointer(colorLocation, 3, gl.FLOAT, false, 0, 0)

    gl.bindBuffer(gl.ARRAY_BUFFER, alphaBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(alphas), gl.STATIC_DRAW)

    const alphaLocation = gl.getAttribLocation(pointProgram, 'a_alpha')
    gl.enableVertexAttribArray(alphaLocation)
    gl.vertexAttribPointer(alphaLocation, 1, gl.FLOAT, false, 0, 0)

    gl.uniformMatrix4fv(
      gl.getUniformLocation(pointProgram, 'u_modelViewMatrix'),
      false,
      modelViewMatrix
    )
    gl.uniformMatrix4fv(
      gl.getUniformLocation(pointProgram, 'u_projectionMatrix'),
      false,
      projectionMatrix
    )
    gl.uniform1f(gl.getUniformLocation(pointProgram, 'u_pointSize'), 8.0)

    gl.drawArrays(gl.POINTS, 0, positions.length / 3)

    const lineProgram = lineProgramRef.current
    if (lineProgram && streamlinePoints.length > 1) {
      gl.useProgram(lineProgram)

      const linePositionBuffer = gl.createBuffer()
      const lineColorBuffer = gl.createBuffer()
      const lineAlphaBuffer = gl.createBuffer()

      const linePositions: number[] = []
      const lineColors: number[] = []
      const lineAlphas: number[] = []

      for (let i = 0; i < streamlinePoints.length - 1; i++) {
        const p1 = streamlinePoints[i]
        const p2 = streamlinePoints[i + 1]

        const nx1 = (p1.x / gridSize) * 2 - 1
        const ny1 = (p1.y / gridSize) * 2 - 1
        const nx2 = (p2.x / gridSize) * 2 - 1
        const ny2 = (p2.y / gridSize) * 2 - 1

        const gridX = Math.floor(Math.max(0, Math.min(gridSize - 1, p1.x)))
        const gridY = Math.floor(Math.max(0, Math.min(gridSize - 1, p1.y)))
        const v = velocityField[gridX]?.[gridY] || { x: 0, y: 0 }
        const speed = Math.sqrt(v.x * v.x + v.y * v.y)
        const color = velocityToColor(speed, maxSpeed)

        linePositions.push(nx1, ny1, 0.01, nx2, ny2, 0.01)
        lineColors.push(color[0], color[1], color[2], color[0], color[1], color[2])
        lineAlphas.push(0.8, 0.8)
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, linePositionBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(linePositions), gl.STATIC_DRAW)

      const linePositionLocation = gl.getAttribLocation(lineProgram, 'a_position')
      gl.enableVertexAttribArray(linePositionLocation)
      gl.vertexAttribPointer(linePositionLocation, 3, gl.FLOAT, false, 0, 0)

      gl.bindBuffer(gl.ARRAY_BUFFER, lineColorBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineColors), gl.STATIC_DRAW)

      const lineColorLocation = gl.getAttribLocation(lineProgram, 'a_color')
      gl.enableVertexAttribArray(lineColorLocation)
      gl.vertexAttribPointer(lineColorLocation, 3, gl.FLOAT, false, 0, 0)

      gl.bindBuffer(gl.ARRAY_BUFFER, lineAlphaBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineAlphas), gl.STATIC_DRAW)

      const lineAlphaLocation = gl.getAttribLocation(lineProgram, 'a_alpha')
      gl.enableVertexAttribArray(lineAlphaLocation)
      gl.vertexAttribPointer(lineAlphaLocation, 1, gl.FLOAT, false, 0, 0)

      gl.uniformMatrix4fv(
        gl.getUniformLocation(lineProgram, 'u_modelViewMatrix'),
        false,
        modelViewMatrix
      )
      gl.uniformMatrix4fv(
        gl.getUniformLocation(lineProgram, 'u_projectionMatrix'),
        false,
        projectionMatrix
      )

      gl.lineWidth(2.0)
      gl.drawArrays(gl.LINES, 0, linePositions.length / 3)
    }

    if (vortices.length > 0) {
      for (const vortex of vortices) {
        const nx = (vortex.x / gridSize) * 2 - 1
        const ny = (vortex.y / gridSize) * 2 - 1

        const ringPositions: number[] = []
        const ringColors: number[] = []
        const ringAlphas: number[] = []

        const segments = 32
        const radius = (vortex.radius / gridSize) * 2

        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * Math.PI * 2
          ringPositions.push(
            nx + Math.cos(angle) * radius,
            ny + Math.sin(angle) * radius,
            0.02
          )
          
          const strength = Math.abs(vortex.strength) / 10
          ringColors.push(1.0, Math.min(1, strength), 0.5)
          ringAlphas.push(0.6)
        }

        const ringPositionBuffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, ringPositionBuffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ringPositions), gl.STATIC_DRAW)

        gl.useProgram(lineProgram!)
        gl.vertexAttribPointer(
          gl.getAttribLocation(lineProgram!, 'a_position'),
          3,
          gl.FLOAT,
          false,
          0,
          0
        )

        const ringColorBuffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, ringColorBuffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ringColors), gl.STATIC_DRAW)
        gl.vertexAttribPointer(
          gl.getAttribLocation(lineProgram!, 'a_color'),
          3,
          gl.FLOAT,
          false,
          0,
          0
        )

        const ringAlphaBuffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, ringAlphaBuffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ringAlphas), gl.STATIC_DRAW)
        gl.vertexAttribPointer(
          gl.getAttribLocation(lineProgram!, 'a_alpha'),
          1,
          gl.FLOAT,
          false,
          0,
          0
        )

        gl.drawArrays(gl.LINE_STRIP, 0, segments + 1)
      }
    }

    gl.deleteBuffer(positionBuffer)
    gl.deleteBuffer(colorBuffer)
    gl.deleteBuffer(alphaBuffer)
  }, [velocityField, vortices, streamlines, streamlinePoints, gridSize, maxSpeed, width, height, is3D, rotationX, rotationY])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="w-full h-full rounded-lg"
      style={{ display: 'block' }}
    />
  )
}

export default WebGLStreamlineRenderer
