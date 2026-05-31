import Database from 'better-sqlite3'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const dbPath = path.join(__dirname, '..', 'data', 'cardiac.db')
const db = new Database(dbPath)

db.pragma('journal_mode = WAL')

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS physiological_params (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      heart_rate REAL NOT NULL,
      diastolic_function REAL NOT NULL,
      mitral_regurgitation_severity REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS flow_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      param_id INTEGER NOT NULL,
      time REAL NOT NULL,
      phase REAL NOT NULL DEFAULT 0,
      velocity_field TEXT NOT NULL,
      velocity_vectors TEXT NOT NULL DEFAULT '[]',
      pressure_field TEXT NOT NULL,
      vortex_data TEXT NOT NULL,
      mitral_valve_opening REAL NOT NULL,
      ventricular_volume REAL NOT NULL,
      ventricular_pressure REAL NOT NULL DEFAULT 0,
      atrial_pressure REAL NOT NULL DEFAULT 0,
      e_wave_velocity REAL NOT NULL DEFAULT 0,
      a_wave_velocity REAL NOT NULL DEFAULT 0,
      relaxation_time_constant REAL NOT NULL DEFAULT 60,
      regurgitation_data TEXT NOT NULL DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (param_id) REFERENCES physiological_params(id)
    )
  `)

  const columns = db.prepare("PRAGMA table_info('flow_snapshots')").all() as { name: string }[]
  const columnNames = columns.map(col => col.name)
  
  if (!columnNames.includes('velocity_vectors')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN velocity_vectors TEXT NOT NULL DEFAULT '[]'`)
  }
  if (!columnNames.includes('ventricular_pressure')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN ventricular_pressure REAL NOT NULL DEFAULT 0`)
  }
  if (!columnNames.includes('atrial_pressure')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN atrial_pressure REAL NOT NULL DEFAULT 0`)
  }
  if (!columnNames.includes('e_wave_velocity')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN e_wave_velocity REAL NOT NULL DEFAULT 0`)
  }
  if (!columnNames.includes('a_wave_velocity')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN a_wave_velocity REAL NOT NULL DEFAULT 0`)
  }
  if (!columnNames.includes('relaxation_time_constant')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN relaxation_time_constant REAL NOT NULL DEFAULT 60`)
  }
  if (!columnNames.includes('regurgitation_data')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN regurgitation_data TEXT NOT NULL DEFAULT '{}'`)
  }
  if (!columnNames.includes('phase')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN phase REAL NOT NULL DEFAULT 0`)
  }
  if (!columnNames.includes('streamline_data')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN streamline_data TEXT NOT NULL DEFAULT '{}'`)
  }
  if (!columnNames.includes('fsi_state')) {
    db.exec(`ALTER TABLE flow_snapshots ADD COLUMN fsi_state TEXT NOT NULL DEFAULT '{}'`)
  }

  const paramColumns = db.prepare("PRAGMA table_info('physiological_params')").all() as { name: string }[]
  const paramColumnNames = paramColumns.map(col => col.name)
  
  if (!paramColumnNames.includes('mitral_regurgitation_severity')) {
    db.exec(`ALTER TABLE physiological_params ADD COLUMN mitral_regurgitation_severity REAL NOT NULL DEFAULT 0`)
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_flow_snapshots_param_id ON flow_snapshots(param_id)
  `)
}

initDatabase()

export interface PhysiologicalParams {
  id?: number
  heart_rate: number
  diastolic_function: number
  mitral_regurgitation_severity: number
  created_at?: string
}

export interface FlowSnapshot {
  id?: number
  param_id: number
  time: number
  phase: number
  velocity_field: string
  velocity_vectors: string
  streamline_data: string
  pressure_field: string
  vortex_data: string
  mitral_valve_opening: number
  ventricular_volume: number
  ventricular_pressure: number
  atrial_pressure: number
  e_wave_velocity: number
  a_wave_velocity: number
  relaxation_time_constant: number
  regurgitation_data: string
  fsi_state: string
  created_at?: string
}

export function savePhysiologicalParams(params: Omit<PhysiologicalParams, 'id' | 'created_at'>): number {
  const stmt = db.prepare(`
    INSERT INTO physiological_params (heart_rate, diastolic_function, mitral_regurgitation_severity)
    VALUES (?, ?, ?)
  `)
  const result = stmt.run(
    params.heart_rate, 
    params.diastolic_function, 
    params.mitral_regurgitation_severity || 0
  )
  return Number(result.lastInsertRowid)
}

export function getPhysiologicalParams(id: number): PhysiologicalParams | undefined {
  const stmt = db.prepare(`
    SELECT * FROM physiological_params WHERE id = ?
  `)
  return stmt.get(id) as PhysiologicalParams | undefined
}

export function getRecentPhysiologicalParams(limit: number = 10): PhysiologicalParams[] {
  const stmt = db.prepare(`
    SELECT * FROM physiological_params ORDER BY created_at DESC LIMIT ?
  `)
  return stmt.all(limit) as PhysiologicalParams[]
}

export function saveFlowSnapshot(snapshot: Omit<FlowSnapshot, 'id' | 'created_at'>): number {
  const stmt = db.prepare(`
    INSERT INTO flow_snapshots (
      param_id, time, phase, velocity_field, velocity_vectors, streamline_data, pressure_field, 
      vortex_data, mitral_valve_opening, ventricular_volume,
      ventricular_pressure, atrial_pressure, e_wave_velocity,
      a_wave_velocity, relaxation_time_constant, regurgitation_data, fsi_state
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const result = stmt.run(
    snapshot.param_id,
    snapshot.time,
    snapshot.phase || 0,
    snapshot.velocity_field,
    snapshot.velocity_vectors || '[]',
    snapshot.streamline_data || '{}',
    snapshot.pressure_field,
    snapshot.vortex_data,
    snapshot.mitral_valve_opening,
    snapshot.ventricular_volume,
    snapshot.ventricular_pressure || 0,
    snapshot.atrial_pressure || 0,
    snapshot.e_wave_velocity || 0,
    snapshot.a_wave_velocity || 0,
    snapshot.relaxation_time_constant || 60,
    snapshot.regurgitation_data || '{}',
    snapshot.fsi_state || '{}'
  )
  return Number(result.lastInsertRowid)
}

export function getFlowSnapshotsByParamId(paramId: number): FlowSnapshot[] {
  const stmt = db.prepare(`
    SELECT * FROM flow_snapshots WHERE param_id = ? ORDER BY time ASC
  `)
  return stmt.all(paramId) as FlowSnapshot[]
}

export function getVelocityVectorsByParamId(paramId: number): Array<{
  time: number
  phase: number
  vectors: Array<{ x: number; y: number; vx: number; vy: number; speed: number }>
}> {
  const snapshots = getFlowSnapshotsByParamId(paramId)
  return snapshots.map(snap => ({
    time: snap.time,
    phase: snap.phase,
    vectors: JSON.parse(snap.velocity_vectors || '[]')
  }))
}

export function getStreamlineAnalysis(paramId: number): Array<{
  time: number
  phase: number
  e_wave_velocity: number
  a_wave_velocity: number
  ea_ratio: number
  relaxation_time_constant: number
  total_energy: number
  max_velocity: number
  vortex_count: number
}> {
  const snapshots = getFlowSnapshotsByParamId(paramId)
  
  return snapshots.map(snap => {
    const vectors = JSON.parse(snap.velocity_vectors || '[]')
    const vortexData = JSON.parse(snap.vortex_data || '[]')
    
    let totalEnergy = 0
    let maxVelocity = 0
    
    for (const v of vectors) {
      totalEnergy += v.speed * v.speed
      if (v.speed > maxVelocity) maxVelocity = v.speed
    }
    
    return {
      time: snap.time,
      phase: snap.phase,
      e_wave_velocity: snap.e_wave_velocity,
      a_wave_velocity: snap.a_wave_velocity,
      ea_ratio: snap.a_wave_velocity > 0.1 ? snap.e_wave_velocity / snap.a_wave_velocity : 0,
      relaxation_time_constant: snap.relaxation_time_constant,
      total_energy: totalEnergy,
      max_velocity: maxVelocity,
      vortex_count: vortexData.length
    }
  })
}

export default db
