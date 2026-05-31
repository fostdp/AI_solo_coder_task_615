export interface HDF5Dataset {
  name: string
  dataType: 'float32' | 'float64' | 'int32' | 'string'
  dimensions: number[]
  data: ArrayBuffer | string[]
  attributes?: Record<string, string | number>
}

export interface HDF5Group {
  name: string
  datasets: HDF5Dataset[]
  groups: HDF5Group[]
  attributes?: Record<string, string | number>
}

export interface HDF5File {
  rootGroup: HDF5Group
  fileVersion: string
  createdAt: string
}

export class HDF5Writer {
  private rootGroup: HDF5Group

  constructor() {
    this.rootGroup = {
      name: '/',
      datasets: [],
      groups: [],
      attributes: {
        created_at: new Date().toISOString(),
        hdf5_version: '1.8.0',
        application: 'cardiac-simulator',
      },
    }
  }

  public createGroup(path: string, attributes?: Record<string, string | number>): HDF5Group {
    const parts = path.split('/').filter(p => p.length > 0)
    let currentGroup = this.rootGroup

    for (const part of parts) {
      let existingGroup = currentGroup.groups.find(g => g.name === part)
      if (!existingGroup) {
        existingGroup = {
          name: part,
          datasets: [],
          groups: [],
        }
        currentGroup.groups.push(existingGroup)
      }
      currentGroup = existingGroup
    }

    if (attributes) {
      currentGroup.attributes = { ...currentGroup.attributes, ...attributes }
    }

    return currentGroup
  }

  public addDataset(
    groupPath: string,
    dataset: Omit<HDF5Dataset, 'attributes'> & { attributes?: Record<string, string | number> }
  ): void {
    const group = this.createGroup(groupPath)
    group.datasets.push(dataset as HDF5Dataset)
  }

  public addFlowFieldDataset(
    simulationId: string,
    timestep: number,
    phase: number,
    velocityField: number[][][],
    pressureField: number[][],
    streamlineData: {
      streamlines: { points: { x: number; y: number }[]; length: number; maxSpeed: number }[]
      vortexMetrics: { count: number; totalStrength: number; avgRadius: number }
      velocityStats: { max: number; mean: number; std: number }
    },
    fsiState: {
      myocardial: { tension: number; relaxationTime: number }
      mitralValve: { openingArea: number; effectiveOrificeArea: number }
    }
  ): void {
    const groupPath = `/simulations/${simulationId}/timestep_${timestep.toString().padStart(6, '0')}`

    const gridSize = velocityField.length
    const velocityData = new Float32Array(gridSize * gridSize * 2)
    const pressureData = new Float32Array(gridSize * gridSize)

    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        const idx = (i * gridSize + j) * 2
        velocityData[idx] = velocityField[i][j][0]
        velocityData[idx + 1] = velocityField[i][j][1]
        pressureData[i * gridSize + j] = pressureField[i][j]
      }
    }

    this.addDataset(groupPath, {
      name: 'velocity_field',
      dataType: 'float32',
      dimensions: [gridSize, gridSize, 2],
      data: velocityData.buffer,
      attributes: {
        timestep,
        phase,
        grid_size: gridSize,
        units: 'cm/s',
      },
    })

    this.addDataset(groupPath, {
      name: 'pressure_field',
      dataType: 'float32',
      dimensions: [gridSize, gridSize],
      data: pressureData.buffer,
      attributes: {
        timestep,
        phase,
        units: 'mmHg',
      },
    })

    const streamlineBuffer = this.serializeStreamlineData(streamlineData)
    this.addDataset(groupPath, {
      name: 'streamline_data',
      dataType: 'float32',
      dimensions: [streamlineData.streamlines.length, 4],
      data: streamlineBuffer,
      attributes: {
        vortex_count: streamlineData.vortexMetrics.count,
        total_vortex_strength: streamlineData.vortexMetrics.totalStrength,
        max_velocity: streamlineData.velocityStats.max,
        mean_velocity: streamlineData.velocityStats.mean,
      },
    })

    this.addDataset(groupPath, {
      name: 'fsi_state',
      dataType: 'float32',
      dimensions: [4],
      data: new Float32Array([
        fsiState.myocardial.tension,
        fsiState.myocardial.relaxationTime,
        fsiState.mitralValve.openingArea,
        fsiState.mitralValve.effectiveOrificeArea,
      ]).buffer,
      attributes: {
        timestep,
        phase,
      },
    })
  }

  private serializeStreamlineData(
    data: {
      streamlines: { points: { x: number; y: number }[]; length: number; maxSpeed: number }[]
      vortexMetrics: { count: number; totalStrength: number; avgRadius: number }
      velocityStats: { max: number; mean: number; std: number }
    }
  ): ArrayBuffer {
    const float32Data = new Float32Array(data.streamlines.length * 4)
    let idx = 0

    for (const streamline of data.streamlines) {
      float32Data[idx++] = streamline.length
      float32Data[idx++] = streamline.maxSpeed
      float32Data[idx++] = streamline.points.length
      float32Data[idx++] = streamline.points[0] ? Math.sqrt(streamline.points[0].x ** 2 + streamline.points[0].y ** 2) : 0
    }

    return float32Data.buffer
  }

  public toJSON(): string {
    return JSON.stringify({
      rootGroup: this.rootGroup,
      fileVersion: '1.0.0',
      createdAt: new Date().toISOString(),
    }, null, 2)
  }

  public toBinary(): ArrayBuffer {
    const jsonString = this.toJSON()
    const encoder = new TextEncoder()
    const jsonBuffer = encoder.encode(jsonString)
    
    const buffer = new ArrayBuffer(4 + jsonBuffer.length)
    const view = new DataView(buffer)
    
    view.setUint32(0, jsonBuffer.length, true)
    
    const uint8View = new Uint8Array(buffer, 4)
    uint8View.set(jsonBuffer)
    
    return buffer
  }

  public writeToFile(filePath: string): void {
    const binary = this.toBinary()
    const fs = require('fs')
    const buffer = Buffer.from(binary)
    fs.writeFileSync(filePath, buffer)
  }
}

export class HDF5Reader {
  private fileData: HDF5File | null = null

  public fromJSON(jsonString: string): HDF5File {
    this.fileData = JSON.parse(jsonString)
    return this.fileData
  }

  public fromBinary(buffer: ArrayBuffer): HDF5File {
    const view = new DataView(buffer)
    const jsonLength = view.getUint32(0, true)
    const jsonBuffer = new Uint8Array(buffer, 4, jsonLength)
    const decoder = new TextDecoder()
    const jsonString = decoder.decode(jsonBuffer)
    return this.fromJSON(jsonString)
  }

  public getGroup(path: string): HDF5Group | null {
    if (!this.fileData) return null

    const parts = path.split('/').filter(p => p.length > 0)
    let currentGroup = this.fileData.rootGroup

    for (const part of parts) {
      const found = currentGroup.groups.find(g => g.name === part)
      if (!found) return null
      currentGroup = found
    }

    return currentGroup
  }

  public getDataset(groupPath: string, datasetName: string): HDF5Dataset | null {
    const group = this.getGroup(groupPath)
    if (!group) return null
    return group.datasets.find(d => d.name === datasetName) || null
  }

  public getSimulationTimesteps(simulationId: string): string[] {
    const group = this.getGroup(`/simulations/${simulationId}`)
    if (!group) return []
    return group.groups.map(g => g.name).sort()
  }

  public readFlowField(simulationId: string, timestepName: string): {
    velocityField: number[][][]
    pressureField: number[][]
    phase: number
  } | null {
    const groupPath = `/simulations/${simulationId}/${timestepName}`
    
    const velocityDataset = this.getDataset(groupPath, 'velocity_field')
    const pressureDataset = this.getDataset(groupPath, 'pressure_field')
    
    if (!velocityDataset || !pressureDataset) return null

    const gridSize = velocityDataset.dimensions[0]
    const velocityData = velocityDataset.data instanceof ArrayBuffer 
      ? new Float32Array(velocityDataset.data) 
      : new Float32Array()
    const pressureData = pressureDataset.data instanceof ArrayBuffer 
      ? new Float32Array(pressureDataset.data) 
      : new Float32Array()

    const velocityField: number[][][] = []
    const pressureField: number[][] = []

    for (let i = 0; i < gridSize; i++) {
      velocityField[i] = []
      pressureField[i] = []
      for (let j = 0; j < gridSize; j++) {
        const idx = (i * gridSize + j) * 2
        velocityField[i][j] = [velocityData[idx], velocityData[idx + 1]]
        pressureField[i][j] = pressureData[i * gridSize + j]
      }
    }

    return {
      velocityField,
      pressureField,
      phase: velocityDataset.attributes?.phase as number || 0,
    }
  }
}

export function createHDF5Writer(): HDF5Writer {
  return new HDF5Writer()
}

export function createHDF5Reader(): HDF5Reader {
  return new HDF5Reader()
}
