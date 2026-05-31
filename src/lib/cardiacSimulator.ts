export interface Vector2D {
  x: number
  y: number
}

export interface Vortex {
  x: number
  y: number
  strength: number
  radius: number
}

export interface RegurgitationParams {
  isRegurgitant: boolean
  regurgitantOrificeArea: number
  regurgitantVelocity: number
  regurgitantVolume: number
  effectiveRegurgitantOrifice: number
}

export interface MyocardialState {
  tension: number
  relaxationTime: number
  activeStress: number
  wallPosition: number[][]
  wallVelocity: number[][]
}

export interface ValveState {
  openingArea: number
  leafletPosition: { left: number; right: number }
  isOpen: boolean
  transValvularGradient: number
  effectiveOrificeArea: number
}

export interface FluidSolverParams {
  viscosity: number
  density: number
  relaxationFactor: number
  maxIterations: number
}

export interface FSIState {
  myocardial: MyocardialState
  mitralValve: ValveState
  aorticValve: ValveState
}

export interface FlowState {
  time: number
  phase: number
  velocityField: Vector2D[][]
  pressureField: number[][]
  vortices: Vortex[]
  mitralValveOpening: number
  ventricularVolume: number
  ventricularPressure: number
  atrialPressure: number
  eWaveVelocity: number
  aWaveVelocity: number
  relaxationTimeConstant: number
  regurgitation: RegurgitationParams
  fsiState: FSIState
}

export interface SimulationParams {
  heartRate: number
  diastolicFunction: number
  gridSize: number
  mitralRegurgitationSeverity: number
  viscosity: number
  density: number
}

export class FluidStructureInteractor {
  private gridSize: number
  private centerX: number
  private centerY: number
  private ventricleRadius: number
  private valvePosition: number
  private params: SimulationParams

  constructor(params: SimulationParams) {
    this.params = params
    this.gridSize = params.gridSize
    this.centerX = this.gridSize / 2
    this.centerY = this.gridSize / 2
    this.ventricleRadius = this.gridSize * 0.35
    this.valvePosition = this.centerY - this.ventricleRadius * 0.8
  }

  public solvePressurePoisson(
    velocityField: Vector2D[][],
    boundaryConditions: { type: string; value: number }[][]
  ): number[][] {
    const pressureField: number[][] = []
    const divergence: number[][] = []

    for (let i = 0; i < this.gridSize; i++) {
      pressureField[i] = []
      divergence[i] = []
      for (let j = 0; j < this.gridSize; j++) {
        pressureField[i][j] = 0
        divergence[i][j] = 0
      }
    }

    for (let i = 1; i < this.gridSize - 1; i++) {
      for (let j = 1; j < this.gridSize - 1; j++) {
        const dudx = (velocityField[i + 1][j].x - velocityField[i - 1][j].x) / 2
        const dvdy = (velocityField[i][j + 1].y - velocityField[i][j - 1].y) / 2
        divergence[i][j] = dudx + dvdy
      }
    }

    const maxIter = 20
    const omega = 1.9

    for (let iter = 0; iter < maxIter; iter++) {
      for (let i = 1; i < this.gridSize - 1; i++) {
        for (let j = 1; j < this.gridSize - 1; j++) {
          const bc = boundaryConditions[i][j]
          if (bc.type === 'dirichlet') {
            pressureField[i][j] = bc.value
          } else {
            const laplacian =
              pressureField[i + 1][j] +
              pressureField[i - 1][j] +
              pressureField[i][j + 1] +
              pressureField[i][j - 1] -
              4 * pressureField[i][j]

            pressureField[i][j] += omega * (laplacian - divergence[i][j]) / 4
          }
        }
      }
    }

    return pressureField
  }

  public applyVelocityCorrection(
    velocityField: Vector2D[][],
    pressureField: number[][]
  ): Vector2D[][] {
    const corrected: Vector2D[][] = []
    const dt = 0.01

    for (let i = 0; i < this.gridSize; i++) {
      corrected[i] = []
      for (let j = 0; j < this.gridSize; j++) {
        corrected[i][j] = { ...velocityField[i][j] }
      }
    }

    for (let i = 1; i < this.gridSize - 1; i++) {
      for (let j = 1; j < this.gridSize - 1; j++) {
        const dpdx = (pressureField[i + 1][j] - pressureField[i - 1][j]) / 2
        const dpdy = (pressureField[i][j + 1] - pressureField[i][j - 1]) / 2

        corrected[i][j].x -= dpdx * dt / this.params.density
        corrected[i][j].y -= dpdy * dt / this.params.density
      }
    }

    return corrected
  }

  public interpolateVelocity(
    velocityField: Vector2D[][],
    x: number,
    y: number
  ): Vector2D {
    const x0 = Math.floor(Math.max(0, Math.min(this.gridSize - 2, x)))
    const y0 = Math.floor(Math.max(0, Math.min(this.gridSize - 2, y)))
    const fx = x - x0
    const fy = y - y0

    const v00 = velocityField[x0][y0]
    const v10 = velocityField[x0 + 1][y0]
    const v01 = velocityField[x0][y0 + 1]
    const v11 = velocityField[x0 + 1][y0 + 1]

    return {
      x: v00.x * (1 - fx) * (1 - fy) + v10.x * fx * (1 - fy) + v01.x * (1 - fx) * fy + v11.x * fx * fy,
      y: v00.y * (1 - fx) * (1 - fy) + v10.y * fx * (1 - fy) + v01.y * (1 - fx) * fy + v11.y * fx * fy,
    }
  }
}

export class MyocardialModel {
  private params: SimulationParams
  private tau: number
  private wallStiffness: number
  private activeForce: number

  constructor(params: SimulationParams) {
    this.params = params
    this.tau = this.calculateRelaxationTimeConstant()
    this.wallStiffness = 1.0
    this.activeForce = 0
  }

  private calculateRelaxationTimeConstant(): number {
    const baseTau = 60
    const tau = baseTau / this.params.diastolicFunction
    return Math.max(20, Math.min(150, tau))
  }

  public getRelaxationTimeConstant(): number {
    return this.tau
  }

  public updateRelaxation(): void {
    this.tau = this.calculateRelaxationTimeConstant()
  }

  public computeTension(phase: number): number {
    const isDiastolic = phase < 0.6

    if (isDiastolic) {
      const t = phase / 0.6
      const decayFactor = Math.exp(-t * 0.6 / (this.tau / 1000))
      return 0.1 + (1 - decayFactor) * 0.3 * this.params.diastolicFunction
    } else {
      const systolicPhase = (phase - 0.6) / 0.4
      const contractionPhase = Math.min(1, systolicPhase / 0.3)
      const relaxationPhase = Math.max(0, (systolicPhase - 0.3) / 0.7)
      
      const activeTension = Math.sin(contractionPhase * Math.PI) * (1 - relaxationPhase)
      return 0.3 + activeTension * 0.7
    }
  }

  public computeWallPosition(
    phase: number,
    ventricularVolume: number,
    baseRadius: number
  ): { x: number; y: number }[][] {
    const wallPoints: { x: number; y: number }[][] = []
    const numPoints = 36

    const volumeRatio = ventricularVolume / 100
    const currentRadius = baseRadius * Math.pow(volumeRatio, 1/3)
    
    const isDiastolic = phase < 0.6
    const contractionFactor = isDiastolic 
      ? 1 - Math.sin(phase / 0.6 * Math.PI / 2) * 0.1
      : 0.9 + Math.sin((phase - 0.6) / 0.4 * Math.PI) * 0.1

    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2
      const x = Math.cos(angle) * currentRadius * contractionFactor
      const y = Math.sin(angle) * currentRadius * contractionFactor
      wallPoints.push([{ x, y }])
    }

    return wallPoints
  }

  public computeWallVelocity(
    phase: number,
    dt: number,
    ventricularVolume: number,
    baseRadius: number
  ): number {
    const currentRadius = baseRadius * Math.pow(ventricularVolume / 100, 1/3)
    const nextPhase = phase + dt / (60 / this.params.heartRate)
    const nextTension = this.computeTension(nextPhase)
    const currentTension = this.computeTension(phase)
    
    return (nextTension - currentTension) / dt * currentRadius * 0.1
  }
}

export class MitralValveModel {
  private params: SimulationParams
  private leafletStiffness: number
  private annulusDiameter: number

  constructor(params: SimulationParams) {
    this.params = params
    this.leafletStiffness = 5.0
    this.annulusDiameter = 1.0
  }

  public computeEffectiveOrificeArea(
    transValvularGradient: number,
    phase: number
  ): number {
    const isDiastolic = phase < 0.6

    if (!isDiastolic || transValvularGradient < 0) {
      return 0
    }

    const maxArea = 4.0
    const normalizedGradient = Math.min(1, transValvularGradient / 15)
    
    const openingDynamics = 1 - Math.exp(-normalizedGradient * this.leafletStiffness)
    const diastolicTime = phase / 0.6
    
    const timingFactor = diastolicTime < 0.1
      ? Math.sin(diastolicTime / 0.1 * Math.PI / 2)
      : diastolicTime > 0.9
        ? Math.sin((1 - diastolicTime) / 0.1 * Math.PI / 2)
        : 1.0

    return maxArea * openingDynamics * timingFactor * this.params.diastolicFunction
  }

  public computeLeafletPosition(
    transValvularGradient: number,
    effectiveOrificeArea: number
  ): { left: number; right: number } {
    const maxDisplacement = 0.5
    const normalizedArea = Math.sqrt(effectiveOrificeArea / 4.0)
    
    return {
      left: -maxDisplacement * normalizedArea,
      right: maxDisplacement * normalizedArea,
    }
  }

  public computeDynamicRegurgitation(
    phase: number,
    ventricularPressure: number,
    atrialPressure: number,
    effectiveOrificeArea: number
  ): RegurgitationParams {
    const isSystole = phase >= 0.55 && phase < 0.95
    const pressureDiff = ventricularPressure - atrialPressure

    let regurgitantOrificeArea = 0
    let regurgitantVelocity = 0
    let regurgitantVolume = 0
    let effectiveRegurgitantOrifice = 0

    if (isSystole && pressureDiff > 5 && this.params.mitralRegurgitationSeverity > 0) {
      const maxROA = this.params.mitralRegurgitationSeverity * 0.4
      
      const pressureFactor = Math.min(1, pressureDiff / 50)
      const leafletCoaptationDefect = Math.max(0, 1 - effectiveOrificeArea / 4.0)
      
      regurgitantOrificeArea = maxROA * pressureFactor * (0.5 + leafletCoaptationDefect * 0.5)
      
      const venaContractaFactor = 0.7
      effectiveRegurgitantOrifice = regurgitantOrificeArea * venaContractaFactor
      
      regurgitantVelocity = Math.sqrt(Math.max(0, pressureDiff)) * 2.5
      
      const systolicDuration = 0.3 * (60 / this.params.heartRate)
      regurgitantVolume = effectiveRegurgitantOrifice * regurgitantVelocity * systolicDuration * 0.1
    }

    return {
      isRegurgitant: regurgitantOrificeArea > 0.001,
      regurgitantOrificeArea,
      regurgitantVelocity,
      regurgitantVolume,
      effectiveRegurgitantOrifice,
    }
  }
}

export class CardiacSimulator {
  private params: SimulationParams
  private gridSize: number
  private cellSize: number
  private cyclePeriod: number
  private currentTime: number
  private centerX: number
  private centerY: number
  private ventricleRadius: number
  private totalRegurgitantVolume: number
  private velocityFieldCache: Vector2D[][] | null = null

  private fsi: FluidStructureInteractor
  private myocardium: MyocardialModel
  private mitralValve: MitralValveModel

  constructor(params: SimulationParams) {
    this.params = params
    this.gridSize = params.gridSize
    this.cellSize = 1
    this.cyclePeriod = 60 / params.heartRate
    this.currentTime = 0
    this.centerX = this.gridSize / 2
    this.centerY = this.gridSize / 2
    this.ventricleRadius = this.gridSize * 0.35
    this.totalRegurgitantVolume = 0

    this.fsi = new FluidStructureInteractor(params)
    this.myocardium = new MyocardialModel(params)
    this.mitralValve = new MitralValveModel(params)
  }

  public setParams(params: Partial<SimulationParams>) {
    this.params = { ...this.params, ...params }
    if (params.heartRate) {
      this.cyclePeriod = 60 / params.heartRate
    }
    if (params.gridSize) {
      this.gridSize = params.gridSize
      this.centerX = this.gridSize / 2
      this.centerY = this.gridSize / 2
      this.ventricleRadius = this.gridSize * 0.35
    }
    if (params.diastolicFunction) {
      this.myocardium.updateRelaxation()
    }
  }

  private calculateMitralEPEVelocity(phase: number, tau: number): number {
    if (phase >= 0.6) return 0

    const diastolicTime = phase / 0.6
    const earlyFillingTime = diastolicTime * 0.5

    const peakTime = 0.15
    const normalizedTime = earlyFillingTime / peakTime

    const eWaveEnvelope = Math.exp(-Math.pow(normalizedTime - 1, 2) / (2 * Math.pow(0.3, 2)))
    const peakVelocity = 80 * this.params.diastolicFunction / Math.sqrt(tau / 60)

    return peakVelocity * eWaveEnvelope
  }

  private calculateMitralAWaveVelocity(phase: number): number {
    if (phase < 0.35 || phase >= 0.6) return 0

    const atrialContractionTime = (phase - 0.35) / 0.25
    const aWaveEnvelope = Math.sin(atrialContractionTime * Math.PI)
    
    const heartRateFactor = 1 + (this.params.heartRate - 60) * 0.005
    const peakVelocity = 40 * this.params.diastolicFunction * heartRateFactor

    return peakVelocity * aWaveEnvelope
  }

  private computeFSIBoundaryConditions(
    phase: number,
    ventricularPressure: number,
    atrialPressure: number
  ): { type: string; value: number }[][] {
    const bc: { type: string; value: number }[][] = []

    for (let i = 0; i < this.gridSize; i++) {
      bc[i] = []
      for (let j = 0; j < this.gridSize; j++) {
        const dx = i - this.centerX
        const dy = j - this.centerY
        const distFromCenter = Math.sqrt(dx * dx + dy * dy)

        if (distFromCenter > this.ventricleRadius * 1.1) {
          bc[i][j] = { type: 'dirichlet', value: 0 }
        } else if (j < this.centerY - this.ventricleRadius * 0.7) {
          bc[i][j] = { type: 'dirichlet', value: atrialPressure }
        } else {
          bc[i][j] = { type: 'neumann', value: 0 }
        }
      }
    }

    return bc
  }

  private computeFSIVelocityField(
    phase: number,
    eWaveVelocity: number,
    aWaveVelocity: number,
    valveState: ValveState,
    regurgitation: RegurgitationParams
  ): Vector2D[][] {
    const field: Vector2D[][] = []
    const totalTransmitralVelocity = eWaveVelocity + aWaveVelocity
    const isDiastolic = phase < 0.6

    for (let i = 0; i < this.gridSize; i++) {
      field[i] = []
      for (let j = 0; j < this.gridSize; j++) {
        field[i][j] = { x: 0, y: 0 }

        const dx = i - this.centerX
        const dy = j - this.centerY
        const distFromCenter = Math.sqrt(dx * dx + dy * dy)

        if (distFromCenter > this.ventricleRadius * 1.2) {
          continue
        }

        if (isDiastolic && valveState.effectiveOrificeArea > 0.05) {
          const inflowVelocity = totalTransmitralVelocity * 0.5

          const valveY = this.centerY - this.ventricleRadius * 0.8
          const valveDist = Math.sqrt(dx * dx + Math.pow(j - valveY, 2))

          if (j > valveY && valveDist < this.ventricleRadius * 0.8) {
            const jetWidth = this.ventricleRadius * 0.25 * (1 + valveState.effectiveOrificeArea / 2)
            const jetFactor = Math.exp(-Math.pow(dx / jetWidth, 2))

            const directionY = 1
            const directionX = dx * 0.02

            const speed = inflowVelocity * jetFactor * (1 - valveDist / (this.ventricleRadius * 0.8))

            field[i][j].x = directionX * speed
            field[i][j].y = directionY * speed

            if (distFromCenter > this.ventricleRadius * 0.2 && distFromCenter < this.ventricleRadius * 0.8) {
              const vortexStrength = valveState.effectiveOrificeArea / 4 * this.params.diastolicFunction * 2
              const angle = Math.atan2(dy, dx)
              const perpX = -Math.sin(angle)
              const perpY = Math.cos(angle)

              const spiralFactor = Math.sin(distFromCenter * 2 + this.currentTime * 3)

              field[i][j].x += perpX * vortexStrength * spiralFactor * 0.5
              field[i][j].y += perpY * vortexStrength * spiralFactor * 0.5
            }
          }
        }

        if (regurgitation.isRegurgitant) {
          const valveY = this.centerY - this.ventricleRadius * 0.8
          const valveDist = Math.sqrt(dx * dx + Math.pow(j - valveY, 2))

          if (j < valveY && valveDist < this.ventricleRadius * 0.8) {
            const regurgJetWidth = this.ventricleRadius * 0.15 * (1 + regurgitation.effectiveRegurgitantOrifice * 2)
            const regurgJetFactor = Math.exp(-Math.pow(dx / regurgJetWidth, 2))

            const speed = regurgitation.regurgitantVelocity * regurgJetFactor * (1 - valveDist / (this.ventricleRadius * 0.8))

            field[i][j].x += dx * 0.01 * speed
            field[i][j].y -= speed
          }
        }

        if (distFromCenter < this.ventricleRadius * 0.9) {
          const wallDist = this.ventricleRadius - distFromCenter
          const wallEffect = Math.exp(-wallDist * 0.5) * 0.3

          const radialFactor = distFromCenter / this.ventricleRadius
          field[i][j].x *= (1 - wallEffect * radialFactor)
          field[i][j].y *= (1 - wallEffect * radialFactor)
        }
      }
    }

    return field
  }

  private computePressureFieldFSI(
    phase: number,
    velocityField: Vector2D[][],
    ventricularPressure: number,
    atrialPressure: number
  ): number[][] {
    const field: number[][] = []

    for (let i = 0; i < this.gridSize; i++) {
      field[i] = []
      for (let j = 0; j < this.gridSize; j++) {
        const dx = i - this.centerX
        const dy = j - this.centerY
        const distFromCenter = Math.sqrt(dx * dx + dy * dy)

        if (distFromCenter > this.ventricleRadius * 1.2) {
          field[i][j] = 0
          continue
        }

        const velocity = velocityField[i][j]
        const speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y)

        let pressure = ventricularPressure * (1 - distFromCenter / this.ventricleRadius)
        pressure -= speed * speed * 0.05

        const valveY = this.centerY - this.ventricleRadius * 0.8
        if (j < valveY && distFromCenter < this.ventricleRadius) {
          pressure = atrialPressure * (1 - distFromCenter / this.ventricleRadius * 0.5)
        }

        field[i][j] = Math.max(0, pressure)
      }
    }

    return field
  }

  private detectVorticesFSI(velocityField: Vector2D[][]): Vortex[] {
    const vortices: Vortex[] = []
    const threshold = 2.0

    for (let i = 1; i < this.gridSize - 1; i++) {
      for (let j = 1; j < this.gridSize - 1; j++) {
        const dvdx = velocityField[i + 1][j].y - velocityField[i - 1][j].y
        const dudy = velocityField[i][j + 1].x - velocityField[i][j - 1].x
        const vorticity = dvdx - dudy

        if (Math.abs(vorticity) > threshold) {
          const dx = i - this.centerX
          const dy = j - this.centerY
          const distFromCenter = Math.sqrt(dx * dx + dy * dy)

          if (distFromCenter < this.ventricleRadius * 0.9) {
            let isNewVortex = true
            for (const vortex of vortices) {
              const vdx = i - vortex.x
              const vdy = j - vortex.y
              if (Math.sqrt(vdx * vdx + vdy * vdy) < 3) {
                isNewVortex = false
                break
              }
            }

            if (isNewVortex && vortices.length < 8) {
              vortices.push({
                x: i,
                y: j,
                strength: vorticity,
                radius: 2 + Math.abs(vorticity) * 0.3,
              })
            }
          }
        }
      }
    }

    return vortices
  }

  public step(dt: number): FlowState {
    this.currentTime += dt
    const phase = (this.currentTime % this.cyclePeriod) / this.cyclePeriod

    const tau = this.myocardium.getRelaxationTimeConstant()
    const eWaveVelocity = this.calculateMitralEPEVelocity(phase, tau)
    const aWaveVelocity = this.calculateMitralAWaveVelocity(phase)

    const isDiastolic = phase < 0.6
    const baseVolume = 80
    const strokeVolume = 70 * this.params.diastolicFunction
    let ventricularVolume = baseVolume
    
    if (isDiastolic) {
      const diastolicPhase = phase / 0.6
      ventricularVolume = baseVolume + strokeVolume * (1 - Math.cos(diastolicPhase * Math.PI)) / 2
    } else {
      const systolicPhase = (phase - 0.6) / 0.4
      ventricularVolume = baseVolume + strokeVolume - strokeVolume * Math.pow(systolicPhase, 2)
    }

    const transValvularGradient = isDiastolic ? 10 + eWaveVelocity * 0.1 : -50
    const effectiveOrificeArea = this.mitralValve.computeEffectiveOrificeArea(
      Math.max(0, transValvularGradient),
      phase
    )
    const leafletPosition = this.mitralValve.computeLeafletPosition(
      Math.max(0, transValvularGradient),
      effectiveOrificeArea
    )

    const wallTension = this.myocardium.computeTension(phase)
    
    let ventricularPressure: number
    let atrialPressure: number
    
    if (isDiastolic) {
      ventricularPressure = 2 + (1 - effectiveOrificeArea / 4) * 3 + Math.max(0, (tau - 60) * 0.05)
      atrialPressure = 8 + (effectiveOrificeArea / 4) * 7 * this.params.diastolicFunction
    } else {
      const systolicPhase = (phase - 0.6) / 0.4
      ventricularPressure = 10 + 100 * Math.sin(systolicPhase * Math.PI)
      atrialPressure = 5 + ventricularPressure * 0.02 * this.params.mitralRegurgitationSeverity
    }

    const regurgitation = this.mitralValve.computeDynamicRegurgitation(
      phase,
      ventricularPressure,
      atrialPressure,
      effectiveOrificeArea
    )

    if (regurgitation.isRegurgitant) {
      this.totalRegurgitantVolume += regurgitation.regurgitantVolume
    }

    const valveState: ValveState = {
      openingArea: effectiveOrificeArea,
      leafletPosition,
      isOpen: isDiastolic && effectiveOrificeArea > 0.1,
      transValvularGradient: atrialPressure - ventricularPressure,
      effectiveOrificeArea,
    }

    const fsiState: FSIState = {
      myocardial: {
        tension: wallTension,
        relaxationTime: tau,
        activeStress: wallTension * 0.8,
        wallPosition: [],
        wallVelocity: [],
      },
      mitralValve: valveState,
      aorticValve: {
        openingArea: 0,
        leafletPosition: { left: 0, right: 0 },
        isOpen: !isDiastolic,
        transValvularGradient: ventricularPressure - 100,
        effectiveOrificeArea: !isDiastolic ? 3.0 : 0,
      },
    }

    const bc = this.computeFSIBoundaryConditions(phase, ventricularPressure, atrialPressure)
    let velocityField = this.computeFSIVelocityField(
      phase,
      eWaveVelocity,
      aWaveVelocity,
      valveState,
      regurgitation
    )

    const pressureField = this.fsi.solvePressurePoisson(velocityField, bc)
    velocityField = this.fsi.applyVelocityCorrection(velocityField, pressureField)

    const finalPressureField = this.computePressureFieldFSI(
      phase,
      velocityField,
      ventricularPressure,
      atrialPressure
    )
    const vortices = this.detectVorticesFSI(velocityField)

    this.velocityFieldCache = velocityField

    return {
      time: this.currentTime,
      phase,
      velocityField,
      pressureField: finalPressureField,
      vortices,
      mitralValveOpening: effectiveOrificeArea / 4.0,
      ventricularVolume,
      ventricularPressure,
      atrialPressure,
      eWaveVelocity,
      aWaveVelocity,
      relaxationTimeConstant: tau,
      regurgitation,
      fsiState,
    }
  }

  public getStreamline(
    startX: number,
    startY: number,
    velocityField: Vector2D[][],
    steps: number = 50
  ): Vector2D[] {
    const points: Vector2D[] = []
    let x = startX
    let y = startY

    for (let i = 0; i < steps; i++) {
      points.push({ x, y })

      const gridX = Math.floor(Math.max(0, Math.min(this.gridSize - 2, x)))
      const gridY = Math.floor(Math.max(0, Math.min(this.gridSize - 2, y)))

      const velocity = this.fsi.interpolateVelocity(velocityField, x, y)
      const speed = Math.sqrt(velocity.x * velocity.x + velocity.y * velocity.y)

      if (speed < 0.01) break

      const stepSize = 0.3
      x += velocity.x * stepSize
      y += velocity.y * stepSize

      const dx = x - this.centerX
      const dy = y - this.centerY
      if (Math.sqrt(dx * dx + dy * dy) > this.ventricleRadius) break
    }

    return points
  }

  public extractVelocityVectors(): {
    x: number
    y: number
    vx: number
    vy: number
    speed: number
  }[] {
    if (!this.velocityFieldCache) return []
    const vectors: { x: number; y: number; vx: number; vy: number; speed: number }[] = []

    for (let i = 0; i < this.gridSize; i++) {
      for (let j = 0; j < this.gridSize; j++) {
        const v = this.velocityFieldCache[i][j]
        const speed = Math.sqrt(v.x * v.x + v.y * v.y)
        if (speed > 0.5) {
          vectors.push({ x: i, y: j, vx: v.x, vy: v.y, speed })
        }
      }
    }
    return vectors
  }

  public extractStreamlineData(): {
    streamlines: { points: Vector2D[]; length: number; maxSpeed: number }[]
    vortexMetrics: { count: number; totalStrength: number; avgRadius: number }
    velocityStats: { max: number; mean: number; std: number }
  } {
    if (!this.velocityFieldCache) {
      return {
        streamlines: [],
        vortexMetrics: { count: 0, totalStrength: 0, avgRadius: 0 },
        velocityStats: { max: 0, mean: 0, std: 0 },
      }
    }

    const streamlines: { points: Vector2D[]; length: number; maxSpeed: number }[] = []

    const seedPoints = [
      { x: this.centerX, y: this.centerY - this.ventricleRadius * 0.6 },
      { x: this.centerX - 2, y: this.centerY - this.ventricleRadius * 0.5 },
      { x: this.centerX + 2, y: this.centerY - this.ventricleRadius * 0.5 },
      { x: this.centerX, y: this.centerY },
      { x: this.centerX - 3, y: this.centerY },
      { x: this.centerX + 3, y: this.centerY },
    ]

    for (const seed of seedPoints) {
      const points = this.getStreamline(seed.x, seed.y, this.velocityFieldCache, 30)
      if (points.length > 3) {
        let length = 0
        let maxSpeed = 0
        for (let i = 1; i < points.length; i++) {
          const dx = points[i].x - points[i - 1].x
          const dy = points[i].y - points[i - 1].y
          length += Math.sqrt(dx * dx + dy * dy)

          const v = this.fsi.interpolateVelocity(this.velocityFieldCache, points[i].x, points[i].y)
          maxSpeed = Math.max(maxSpeed, Math.sqrt(v.x * v.x + v.y * v.y))
        }
        streamlines.push({ points, length, maxSpeed })
      }
    }

    const vortices = this.detectVorticesFSI(this.velocityFieldCache)
    const vortexMetrics = {
      count: vortices.length,
      totalStrength: vortices.reduce((sum, v) => sum + Math.abs(v.strength), 0),
      avgRadius: vortices.length > 0 ? vortices.reduce((sum, v) => sum + v.radius, 0) / vortices.length : 0,
    }

    const speeds: number[] = []
    for (let i = 0; i < this.gridSize; i++) {
      for (let j = 0; j < this.gridSize; j++) {
        const v = this.velocityFieldCache[i][j]
        const speed = Math.sqrt(v.x * v.x + v.y * v.y)
        if (speed > 0.1) speeds.push(speed)
      }
    }

    const maxSpeed = speeds.length > 0 ? Math.max(...speeds) : 0
    const meanSpeed = speeds.length > 0 ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0
    const variance = speeds.length > 0
      ? speeds.reduce((sum, s) => sum + Math.pow(s - meanSpeed, 2), 0) / speeds.length
      : 0

    const velocityStats = {
      max: maxSpeed,
      mean: meanSpeed,
      std: Math.sqrt(variance),
    }

    return { streamlines, vortexMetrics, velocityStats }
  }

  public getTotalRegurgitantVolume(): number {
    return this.totalRegurgitantVolume
  }

  public reset() {
    this.currentTime = 0
    this.totalRegurgitantVolume = 0
  }

  public getVelocityField(): Vector2D[][] | null {
    return this.velocityFieldCache
  }
}

export function createDefaultSimulator(): CardiacSimulator {
  return new CardiacSimulator({
    heartRate: 75,
    diastolicFunction: 1.0,
    gridSize: 40,
    mitralRegurgitationSeverity: 0,
    viscosity: 0.003,
    density: 1.06,
  })
}
