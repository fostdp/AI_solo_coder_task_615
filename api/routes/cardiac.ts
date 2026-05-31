import express, { type Request, type Response } from 'express'
import {
  savePhysiologicalParams,
  getPhysiologicalParams,
  getRecentPhysiologicalParams,
  saveFlowSnapshot,
  getFlowSnapshotsByParamId,
  getVelocityVectorsByParamId,
  getStreamlineAnalysis,
} from '../db.js'
import { createHDF5Writer } from '../hdf5.js'

const router = express.Router()

router.post('/params', (req: Request, res: Response) => {
  try {
    const { heart_rate, diastolic_function, mitral_regurgitation_severity = 0 } = req.body

    if (typeof heart_rate !== 'number' || typeof diastolic_function !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'Invalid parameters. heart_rate and diastolic_function are required numbers.',
      })
    }

    if (heart_rate < 30 || heart_rate > 200) {
      return res.status(400).json({
        success: false,
        error: 'Heart rate must be between 30 and 200 bpm.',
      })
    }

    if (diastolic_function < 0.1 || diastolic_function > 2.0) {
      return res.status(400).json({
        success: false,
        error: 'Diastolic function must be between 0.1 and 2.0.',
      })
    }

    if (mitral_regurgitation_severity < 0 || mitral_regurgitation_severity > 1) {
      return res.status(400).json({
        success: false,
        error: 'Mitral regurgitation severity must be between 0 and 1.',
      })
    }

    const id = savePhysiologicalParams({ 
      heart_rate, 
      diastolic_function,
      mitral_regurgitation_severity 
    })

    res.status(201).json({
      success: true,
      data: { id, heart_rate, diastolic_function, mitral_regurgitation_severity },
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to save physiological parameters',
    })
  }
})

router.get('/params/:id', (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id)
    const params = getPhysiologicalParams(id)

    if (!params) {
      return res.status(404).json({
        success: false,
        error: 'Parameters not found',
      })
    }

    res.json({
      success: true,
      data: params,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to get physiological parameters',
    })
  }
})

router.get('/params', (_req: Request, res: Response) => {
  try {
    const params = getRecentPhysiologicalParams(20)
    res.json({
      success: true,
      data: params,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to get physiological parameters',
    })
  }
})

router.post('/snapshot', (req: Request, res: Response) => {
  try {
    const {
      param_id,
      time,
      phase = 0,
      velocity_field,
      velocity_vectors = '[]',
      streamline_data = '{}',
      pressure_field,
      vortex_data,
      mitral_valve_opening,
      ventricular_volume,
      ventricular_pressure = 0,
      atrial_pressure = 0,
      e_wave_velocity = 0,
      a_wave_velocity = 0,
      relaxation_time_constant = 60,
      regurgitation_data = '{}',
      fsi_state = '{}',
    } = req.body

    if (
      typeof param_id !== 'number' ||
      typeof time !== 'number' ||
      typeof velocity_field !== 'string' ||
      typeof pressure_field !== 'string' ||
      typeof vortex_data !== 'string' ||
      typeof mitral_valve_opening !== 'number' ||
      typeof ventricular_volume !== 'number'
    ) {
      return res.status(400).json({
        success: false,
        error: 'Invalid snapshot data',
      })
    }

    const id = saveFlowSnapshot({
      param_id,
      time,
      phase,
      velocity_field,
      velocity_vectors,
      streamline_data,
      pressure_field,
      vortex_data,
      mitral_valve_opening,
      ventricular_volume,
      ventricular_pressure,
      atrial_pressure,
      e_wave_velocity,
      a_wave_velocity,
      relaxation_time_constant,
      regurgitation_data,
      fsi_state,
    })

    res.status(201).json({
      success: true,
      data: { id },
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to save flow snapshot',
    })
  }
})

router.get('/snapshots/:paramId', (req: Request, res: Response) => {
  try {
    const paramId = parseInt(req.params.paramId)
    const snapshots = getFlowSnapshotsByParamId(paramId)

    res.json({
      success: true,
      data: snapshots,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to get flow snapshots',
    })
  }
})

router.get('/velocity-vectors/:paramId', (req: Request, res: Response) => {
  try {
    const paramId = parseInt(req.params.paramId)
    const vectors = getVelocityVectorsByParamId(paramId)

    res.json({
      success: true,
      data: vectors,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to get velocity vectors',
    })
  }
})

router.get('/streamline-analysis/:paramId', (req: Request, res: Response) => {
  try {
    const paramId = parseInt(req.params.paramId)
    const analysis = getStreamlineAnalysis(paramId)

    res.json({
      success: true,
      data: analysis,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to get streamline analysis',
    })
  }
})

router.post('/simulate', (req: Request, res: Response) => {
  try {
    const { heart_rate, diastolic_function, mitral_regurgitation_severity = 0, duration = 1.0 } = req.body

    if (typeof heart_rate !== 'number' || typeof diastolic_function !== 'number') {
      return res.status(400).json({
        success: false,
        error: 'Invalid parameters',
      })
    }

    const results = simulateCardiacCycle(
      heart_rate, 
      diastolic_function, 
      mitral_regurgitation_severity,
      duration
    )

    res.json({
      success: true,
      data: results,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to run simulation',
    })
  }
})

function simulateCardiacCycle(
  heartRate: number,
  diastolicFunction: number,
  mitralRegurgitationSeverity: number,
  duration: number
) {
  const cyclePeriod = 60 / heartRate
  const dt = 0.01
  const numSteps = Math.floor((duration * cyclePeriod) / dt)

  const snapshots = []
  const gridSize = 20
  const centerX = 10
  const centerY = 10

  const baseTau = 60
  const tau = Math.max(20, Math.min(150, baseTau / diastolicFunction))

  for (let step = 0; step < numSteps; step++) {
    const time = step * dt
    const phase = (time % cyclePeriod) / cyclePeriod

    const diastolicPhase = phase < 0.6

    let eWaveVelocity = 0
    let aWaveVelocity = 0

    if (diastolicPhase) {
      const diastolicTime = phase / 0.6
      const earlyFillingTime = diastolicTime * 0.5
      const peakTime = 0.15
      const normalizedTime = earlyFillingTime / peakTime
      const eWaveEnvelope = Math.exp(-Math.pow(normalizedTime - 1, 2) / (2 * Math.pow(0.3, 2)))
      eWaveVelocity = 80 * diastolicFunction / Math.sqrt(tau / 60) * eWaveEnvelope

      if (phase >= 0.35) {
        const atrialContractionTime = (phase - 0.35) / 0.25
        aWaveVelocity = 40 * diastolicFunction * Math.sin(atrialContractionTime * Math.PI)
      }
    }

    const totalTransmitralVelocity = eWaveVelocity + aWaveVelocity

    let valveOpening = 0
    if (diastolicPhase) {
      valveOpening = Math.min(1, (eWaveVelocity + aWaveVelocity) / 80)
    }

    let ventricularVolume = 100
    const strokeVolume = 50 * diastolicFunction
    if (diastolicPhase) {
      const diastolicTime = phase / 0.6
      ventricularVolume = 100 + strokeVolume * (1 - Math.cos(diastolicTime * Math.PI)) / 2
    }

    let ventricularPressure = 0
    let atrialPressure = 5
    if (diastolicPhase) {
      ventricularPressure = 2 + (1 - valveOpening) * 3 + Math.max(0, (tau - 60) * 0.05)
      atrialPressure = 8 + valveOpening * 7 * diastolicFunction
    } else {
      const systolicPhase = (phase - 0.6) / 0.4
      ventricularPressure = 10 + 100 * Math.sin(systolicPhase * Math.PI)
      atrialPressure = 5 + ventricularPressure * 0.02 * mitralRegurgitationSeverity
    }

    const isSystole = phase >= 0.55 && phase < 0.95
    const pressureDiff = ventricularPressure - atrialPressure
    
    let regurgitantOrificeArea = 0
    let regurgitantVelocity = 0
    if (isSystole && pressureDiff > 5 && mitralRegurgitationSeverity > 0) {
      const maxROA = mitralRegurgitationSeverity * 0.4
      regurgitantOrificeArea = maxROA * Math.min(pressureDiff / 50, 1)
      regurgitantVelocity = Math.sqrt(Math.max(0, pressureDiff)) * 2
    }

    const velocityField: number[][][] = []
    const pressureField: number[][] = []
    const velocityVectors: { x: number; y: number; vx: number; vy: number; speed: number }[] = []

    for (let i = 0; i < gridSize; i++) {
      velocityField[i] = []
      pressureField[i] = []
      for (let j = 0; j < gridSize; j++) {
        const dx = i - centerX
        const dy = j - centerY
        const dist = Math.sqrt(dx * dx + dy * dy)

        let vx = 0
        let vy = 0
        let pressure = 0

        if (dist < 8 && diastolicPhase && valveOpening > 0.05) {
          const inflowVelocity = totalTransmitralVelocity * 0.5
          const angle = Math.atan2(dy, dx)

          vx = -inflowVelocity * Math.cos(angle) * (1 - dist / 8)
          vy = -inflowVelocity * Math.sin(angle) * (1 - dist / 8)

          if (dist > 2 && dist < 6) {
            const vortexStrength = valveOpening * diastolicFunction * 2
            const perpX = -dy / dist
            const perpY = dx / dist
            vx += vortexStrength * perpX * Math.sin(dist * 2)
            vy += vortexStrength * perpY * Math.sin(dist * 2)
          }

          pressure = (1 - dist / 8) * valveOpening * 10
        }

        if (regurgitantOrificeArea > 0 && isSystole) {
          if (dist < 8) {
            const regurgJetWidth = 1.5 * (1 + regurgitantOrificeArea * 2)
            const regurgJetFactor = Math.exp(-Math.pow(dx / regurgJetWidth, 2))
            const speed = regurgitantVelocity * regurgJetFactor * (1 - dist / 8)
            vx += dx * 0.01 * speed
            vy -= speed
          }
        }

        velocityField[i][j] = [vx, vy]
        pressureField[i][j] = pressure

        const speed = Math.sqrt(vx * vx + vy * vy)
        if (speed > 0.5) {
          velocityVectors.push({ x: i, y: j, vx, vy, speed })
        }
      }
    }

    const vortexData = detectVortices(velocityField, gridSize)
    const streamlineData = computeStreamlineData(velocityField, velocityVectors, vortexData, gridSize)
    const fsiState = computeFSIState(phase, valveOpening, ventricularPressure, atrialPressure, tau, regurgitantOrificeArea)

    snapshots.push({
      time,
      phase,
      velocity_field: JSON.stringify(velocityField),
      velocity_vectors: JSON.stringify(velocityVectors),
      streamline_data: JSON.stringify(streamlineData),
      pressure_field: JSON.stringify(pressureField),
      vortex_data: JSON.stringify(vortexData),
      mitral_valve_opening: valveOpening,
      ventricular_volume: ventricularVolume,
      ventricular_pressure: ventricularPressure,
      atrial_pressure: atrialPressure,
      e_wave_velocity: eWaveVelocity,
      a_wave_velocity: aWaveVelocity,
      relaxation_time_constant: tau,
      regurgitation_data: JSON.stringify({
        isRegurgitant: regurgitantOrificeArea > 0,
        regurgitantOrificeArea,
        regurgitantVelocity,
        effectiveRegurgitantOrifice: regurgitantOrificeArea * 0.7,
      }),
      fsi_state: JSON.stringify(fsiState),
    })
  }

  return snapshots
}

function computeStreamlineData(
  velocityField: number[][][],
  velocityVectors: { x: number; y: number; vx: number; vy: number; speed: number }[],
  vortexData: { x: number; y: number; strength: number }[],
  gridSize: number
) {
  const streamlines: { points: { x: number; y: number }[]; length: number; maxSpeed: number }[] = []
  const centerX = gridSize / 2
  const centerY = gridSize / 2

  const seedPoints = [
    { x: centerX, y: centerY - 5 },
    { x: centerX - 2, y: centerY - 4 },
    { x: centerX + 2, y: centerY - 4 },
    { x: centerX, y: centerY },
    { x: centerX - 3, y: centerY },
    { x: centerX + 3, y: centerY },
  ]

  for (const seed of seedPoints) {
    const points: { x: number; y: number }[] = []
    let x = seed.x
    let y = seed.y
    let length = 0
    let maxSpeed = 0

    for (let i = 0; i < 30; i++) {
      points.push({ x, y })

      const gridX = Math.floor(Math.max(0, Math.min(gridSize - 2, x)))
      const gridY = Math.floor(Math.max(0, Math.min(gridSize - 2, y)))

      const vx = velocityField[gridX]?.[gridY]?.[0] || 0
      const vy = velocityField[gridX]?.[gridY]?.[1] || 0
      const speed = Math.sqrt(vx * vx + vy * vy)

      if (speed > 0.01) {
        maxSpeed = Math.max(maxSpeed, speed)
        x += vx * 0.3
        y += vy * 0.3
        length += speed * 0.3
      } else {
        break
      }

      const dx = x - centerX
      const dy = y - centerY
      if (Math.sqrt(dx * dx + dy * dy) > gridSize * 0.35) break
    }

    if (points.length > 3) {
      streamlines.push({ points, length, maxSpeed })
    }
  }

  const vortexMetrics = {
    count: vortexData.length,
    totalStrength: vortexData.reduce((sum, v) => sum + Math.abs(v.strength), 0),
    avgRadius: vortexData.length > 0 ? vortexData.reduce((sum) => sum + 2, 0) / vortexData.length : 0,
  }

  const speeds = velocityVectors.map(v => v.speed)
  const velocityStats = {
    max: speeds.length > 0 ? Math.max(...speeds) : 0,
    mean: speeds.length > 0 ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0,
    std: 0,
  }

  return { streamlines, vortexMetrics, velocityStats }
}

function computeFSIState(
  phase: number,
  valveOpening: number,
  ventricularPressure: number,
  atrialPressure: number,
  tau: number,
  regurgitantOrificeArea: number
) {
  const isDiastolic = phase < 0.6

  return {
    myocardial: {
      tension: isDiastolic ? 0.1 + (1 - Math.exp(-phase * 0.6 / (tau / 1000))) * 0.3 : 0.5 + Math.sin((phase - 0.6) / 0.4 * Math.PI) * 0.5,
      relaxationTime: tau,
      activeStress: isDiastolic ? 0.1 : 0.8,
      wallPosition: [],
      wallVelocity: [],
    },
    mitralValve: {
      openingArea: valveOpening * 4.0,
      leafletPosition: { left: -valveOpening * 0.5, right: valveOpening * 0.5 },
      isOpen: isDiastolic && valveOpening > 0.1,
      transValvularGradient: atrialPressure - ventricularPressure,
      effectiveOrificeArea: valveOpening * 4.0,
    },
    aorticValve: {
      openingArea: !isDiastolic ? 3.0 : 0,
      leafletPosition: { left: 0, right: 0 },
      isOpen: !isDiastolic,
      transValvularGradient: ventricularPressure - 100,
      effectiveOrificeArea: !isDiastolic ? 3.0 : 0,
    },
  }
}

function detectVortices(velocityField: number[][][], gridSize: number) {
  const vortices = []

  for (let i = 1; i < gridSize - 1; i++) {
    for (let j = 1; j < gridSize - 1; j++) {
      const dvdx = velocityField[i + 1][j][1] - velocityField[i - 1][j][1]
      const dudy = velocityField[i][j + 1][0] - velocityField[i][j - 1][0]
      const vorticity = dvdx - dudy

      if (Math.abs(vorticity) > 10) {
        vortices.push({ x: i, y: j, strength: vorticity })
      }
    }
  }

  return vortices
}

router.post('/export/hdf5', (req: Request, res: Response) => {
  try {
    const { param_id, snapshots } = req.body

    if (!param_id || !snapshots || !Array.isArray(snapshots)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid data. param_id and snapshots array are required.',
      })
    }

    const params = getPhysiologicalParams(param_id)
    if (!params) {
      return res.status(404).json({
        success: false,
        error: 'Parameters not found',
      })
    }

    const writer = createHDF5Writer()
    const simulationId = `sim_${param_id}_${Date.now()}`

    writer.createGroup(`/simulations/${simulationId}`, {
      heart_rate: params.heart_rate,
      diastolic_function: params.diastolic_function,
      mitral_regurgitation_severity: params.mitral_regurgitation_severity || 0,
      total_snapshots: snapshots.length,
    })

    for (let i = 0; i < snapshots.length; i++) {
      const snapshot = snapshots[i]
      writer.addFlowFieldDataset(
        simulationId,
        i,
        snapshot.phase || 0,
        snapshot.velocity_field || [],
        snapshot.pressure_field || [],
        snapshot.streamline_data || { streamlines: [], vortexMetrics: { count: 0, totalStrength: 0, avgRadius: 0 }, velocityStats: { max: 0, mean: 0, std: 0 } },
        snapshot.fsi_state || {
          myocardial: { tension: 0, relaxationTime: 60 },
          mitralValve: { openingArea: 0, effectiveOrificeArea: 0 },
        }
      )
    }

    const hdf5Data = writer.toJSON()
    const buffer = Buffer.from(hdf5Data)

    res.setHeader('Content-Type', 'application/x-hdf5')
    res.setHeader('Content-Disposition', `attachment; filename="${simulationId}.hdf5"`)
    res.send(buffer)
  } catch (error) {
    console.error('HDF5 export error:', error)
    res.status(500).json({
      success: false,
      error: 'Failed to export HDF5 data',
    })
  }
})

router.get('/snapshots/:paramId/hdf5', async (req: Request, res: Response) => {
  try {
    const paramId = parseInt(req.params.paramId)
    const snapshots = getFlowSnapshotsByParamId(paramId)

    if (!snapshots || snapshots.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'No snapshots found for this parameter set',
      })
    }

    const params = getPhysiologicalParams(paramId)
    const writer = createHDF5Writer()
    const simulationId = `sim_${paramId}_${Date.now()}`

    writer.createGroup(`/simulations/${simulationId}`, {
      heart_rate: params?.heart_rate || 75,
      diastolic_function: params?.diastolic_function || 1.0,
      mitral_regurgitation_severity: params?.mitral_regurgitation_severity || 0,
      total_snapshots: snapshots.length,
    })

    for (let i = 0; i < snapshots.length; i++) {
      const snapshot = snapshots[i]
      const velocityField = typeof snapshot.velocity_field === 'string'
        ? JSON.parse(snapshot.velocity_field)
        : snapshot.velocity_field
      const pressureField = typeof snapshot.pressure_field === 'string'
        ? JSON.parse(snapshot.pressure_field)
        : snapshot.pressure_field

      writer.addFlowFieldDataset(
        simulationId,
        i,
        snapshot.phase || 0,
        velocityField,
        pressureField,
        typeof snapshot.streamline_data === 'string'
          ? JSON.parse(snapshot.streamline_data)
          : { streamlines: [], vortexMetrics: { count: 0, totalStrength: 0, avgRadius: 0 }, velocityStats: { max: 0, mean: 0, std: 0 } },
        typeof snapshot.fsi_state === 'string'
          ? JSON.parse(snapshot.fsi_state)
          : {
              myocardial: { tension: 0, relaxationTime: 60 },
              mitralValve: { openingArea: 0, effectiveOrificeArea: 0 },
            }
      )
    }

    const hdf5Data = writer.toJSON()

    res.setHeader('Content-Type', 'application/json')
    res.json({
      success: true,
      data: hdf5Data,
      simulationId,
      filename: `${simulationId}.hdf5`,
    })
  } catch (error) {
    console.error('HDF5 generation error:', error)
    res.status(500).json({
      success: false,
      error: 'Failed to generate HDF5 data',
    })
  }
})

export default router
