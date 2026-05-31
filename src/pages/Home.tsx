import { useState, useEffect, useRef, useCallback } from 'react'
import { createDefaultSimulator, CardiacSimulator, FlowState } from '../lib/cardiacSimulator'
import VentricleCanvas from '../components/VentricleCanvas'
import ControlPanel from '../components/ControlPanel'
import WebGLStreamlineRenderer from '../components/WebGLStreamlineRenderer'
import PWAPrompt from '../components/PWAPrompt'

export default function Home() {
  const simulatorRef = useRef<CardiacSimulator>(createDefaultSimulator())
  const animationRef = useRef<number | null>(null)
  const lastTimeRef = useRef<number>(0)

  const [heartRate, setHeartRate] = useState(75)
  const [diastolicFunction, setDiastolicFunction] = useState(1.0)
  const [mitralRegurgitationSeverity, setMitralRegurgitationSeverity] = useState(0)
  const [showStreamlines, setShowStreamlines] = useState(true)
  const [showVortices, setShowVortices] = useState(true)
  const [showPressure, setShowPressure] = useState(true)
  const [isPlaying, setIsPlaying] = useState(true)
  const [flowState, setFlowState] = useState<FlowState | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [savedSnapshots, setSavedSnapshots] = useState<number>(0)
  const [useWebGL, setUseWebGL] = useState(false)
  const [is3DMode, setIs3DMode] = useState(false)
  const [rotationX, setRotationX] = useState(-0.3)
  const [rotationY, setRotationY] = useState(0.5)
  const [streamlineData, setStreamlineData] = useState<{
    streamlines: { points: { x: number; y: number }[]; length: number; maxSpeed: number }[]
    vortexMetrics: { count: number; totalStrength: number; avgRadius: number }
    velocityStats: { max: number; mean: number; std: number }
  } | null>(null)

  const animationLoop = useCallback((timestamp: number) => {
    if (!lastTimeRef.current) {
      lastTimeRef.current = timestamp
    }

    const deltaTime = Math.min((timestamp - lastTimeRef.current) / 1000, 0.05)
    lastTimeRef.current = timestamp

    const state = simulatorRef.current.step(deltaTime)
    setFlowState(state)
    
    if (useWebGL) {
      const streamlineInfo = simulatorRef.current.extractStreamlineData()
      setStreamlineData(streamlineInfo)
    }

    animationRef.current = requestAnimationFrame(animationLoop)
  }, [useWebGL])

  useEffect(() => {
    simulatorRef.current.setParams({
      heartRate,
      diastolicFunction,
      mitralRegurgitationSeverity,
    })
  }, [heartRate, diastolicFunction, mitralRegurgitationSeverity])

  useEffect(() => {
    if (isPlaying) {
      lastTimeRef.current = 0
      animationRef.current = requestAnimationFrame(animationLoop)
    } else {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
        animationRef.current = null
      }
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }
    }
  }, [isPlaying, animationLoop])

  const handleReset = useCallback(() => {
    simulatorRef.current.reset()
    lastTimeRef.current = 0
    setFlowState(null)
  }, [])

  const handleSaveToBackend = useCallback(async () => {
    if (!flowState) return
    setIsSaving(true)
    setSavedSnapshots(0)

    try {
      const paramResponse = await fetch('/api/cardiac/params', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          heart_rate: heartRate,
          diastolic_function: diastolicFunction,
          mitral_regurgitation_severity: mitralRegurgitationSeverity,
        }),
      })

      const paramData = await paramResponse.json()
      if (!paramData.success) {
        throw new Error(paramData.error || 'Failed to save parameters')
      }

      const paramId = paramData.data.id
      const currentSimulator = simulatorRef.current
      const currentTime = flowState.time
      
      const snapshotsToSave = []
      currentSimulator.reset()
      
      for (let i = 0; i < 100; i++) {
        const state = currentSimulator.step(0.008)
        const velocityVectors = currentSimulator.extractVelocityVectors()
        const streamlineData = currentSimulator.extractStreamlineData()
        
        snapshotsToSave.push({
          param_id: paramId,
          time: state.time,
          phase: state.phase,
          velocity_field: JSON.stringify(state.velocityField),
          velocity_vectors: JSON.stringify(velocityVectors),
          streamline_data: JSON.stringify(streamlineData),
          pressure_field: JSON.stringify(state.pressureField),
          vortex_data: JSON.stringify(state.vortices),
          mitral_valve_opening: state.mitralValveOpening,
          ventricular_volume: state.ventricularVolume,
          ventricular_pressure: state.ventricularPressure,
          atrial_pressure: state.atrialPressure,
          e_wave_velocity: state.eWaveVelocity,
          a_wave_velocity: state.aWaveVelocity,
          relaxation_time_constant: state.relaxationTimeConstant,
          regurgitation_data: JSON.stringify(state.regurgitation),
          fsi_state: JSON.stringify(state.fsiState),
        })
      }

      currentSimulator.reset()
      for (let t = 0; t < currentTime; t += 0.016) {
        currentSimulator.step(0.016)
      }

      for (let i = 0; i < snapshotsToSave.length; i += 10) {
        await fetch('/api/cardiac/snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snapshotsToSave[i]),
        })
        setSavedSnapshots(i + 1)
        await new Promise(resolve => setTimeout(resolve, 50))
      }

      alert(`成功保存！参数ID: ${paramId}，共保存 ${Math.ceil(snapshotsToSave.length / 10)} 个流场快照`)
    } catch (error) {
      console.error('Save error:', error)
      alert('保存失败：' + (error as Error).message)
    } finally {
      setIsSaving(false)
    }
  }, [flowState, heartRate, diastolicFunction, mitralRegurgitationSeverity])

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950">
      <header className="bg-gray-900/80 backdrop-blur-sm border-b border-gray-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-gradient-to-br from-red-500 to-pink-600 rounded-xl flex items-center justify-center shadow-lg shadow-red-500/30">
                <svg className="w-7 h-7 text-white" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                </svg>
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">心脏血流心室充盈模拟</h1>
                <p className="text-sm text-gray-400">Cardiac Ventricular Filling Simulation</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-xs text-gray-500">简化流固耦合模型</div>
                <div className="text-xs text-gray-500">瓣膜动力学模拟</div>
              </div>
              <button
                onClick={() => setUseWebGL(!useWebGL)}
                className={`px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                  useWebGL
                    ? 'bg-cyan-600 text-white'
                    : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                }`}
              >
                {useWebGL ? 'WebGL 3D' : '2D Canvas'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <div className="bg-gray-900 rounded-xl p-4 shadow-xl">
              <div className="aspect-square relative">
                {useWebGL && flowState ? (
                  <>
                    <WebGLStreamlineRenderer
                      velocityField={flowState.velocityField}
                      vortices={flowState.vortices}
                      width={600}
                      height={600}
                      streamlines={streamlineData?.streamlines}
                      is3D={is3DMode}
                      rotationX={rotationX}
                      rotationY={rotationY}
                    />
                    {is3DMode && (
                      <div className="absolute bottom-4 left-4 right-4 bg-black/60 backdrop-blur-sm rounded-lg p-3">
                        <div className="text-xs text-gray-300 mb-2">3D视角控制</div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="text-xs text-gray-400">水平旋转</label>
                            <input
                              type="range"
                              min="0"
                              max="6.28"
                              step="0.1"
                              value={rotationY}
                              onChange={(e) => setRotationY(Number(e.target.value))}
                              className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-400">垂直旋转</label>
                            <input
                              type="range"
                              min="-1.57"
                              max="1.57"
                              step="0.1"
                              value={rotationX}
                              onChange={(e) => setRotationX(Number(e.target.value))}
                              className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                            />
                          </div>
                        </div>
                        <button
                          onClick={() => setIs3DMode(false)}
                          className="mt-2 text-xs text-cyan-400 hover:text-cyan-300"
                        >
                          切换到2D模式
                        </button>
                      </div>
                    )}
                    {!is3DMode && (
                      <button
                        onClick={() => setIs3DMode(true)}
                        className="absolute bottom-4 left-4 bg-cyan-600 hover:bg-cyan-700 text-white px-3 py-2 rounded-lg text-sm font-semibold"
                      >
                        切换到3D模式
                      </button>
                    )}
                  </>
                ) : (
                  <VentricleCanvas
                    simulator={simulatorRef.current}
                    flowState={flowState}
                    showStreamlines={showStreamlines}
                    showVortices={showVortices}
                    showPressure={showPressure}
                  />
                )}
                
                <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm rounded-lg px-3 py-2">
                  <div className="flex items-center gap-2">
                    <div className={`w-3 h-3 rounded-full ${isPlaying ? 'bg-green-500 animate-pulse' : 'bg-yellow-500'}`} />
                    <span className="text-sm text-white font-mono">
                      {isPlaying ? '模拟运行中' : '已暂停'}
                    </span>
                  </div>
                </div>

                {flowState?.regurgitation.isRegurgitant && (
                  <div className="absolute top-4 right-4 bg-orange-600/80 backdrop-blur-sm rounded-lg px-3 py-2">
                    <div className="text-xs text-white font-mono">
                      返流: {flowState.regurgitation.regurgitantOrificeArea.toFixed(3)} cm²
                    </div>
                  </div>
                )}

                {isSaving && (
                  <div className="absolute inset-0 bg-black/70 flex items-center justify-center rounded-lg">
                    <div className="text-center">
                      <div className="w-16 h-16 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                      <div className="text-white text-lg font-semibold mb-2">保存数据中...</div>
                      <div className="text-cyan-400 font-mono">快照: {savedSnapshots}/10</div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 grid grid-cols-4 gap-4">
                <div className="flex items-center gap-2">
                  <div className="w-4 h-1 bg-gradient-to-r from-cyan-400 to-blue-500 rounded" />
                  <span className="text-xs text-gray-400">血流流线</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full bg-gradient-to-r from-orange-500 to-red-500 opacity-50" />
                  <span className="text-xs text-gray-400">涡流</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 bg-blue-600/50 rounded" />
                  <span className="text-xs text-gray-400">压力场</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border border-red-400/80 rounded-full" />
                  <span className="text-xs text-gray-400">左心室</span>
                </div>
              </div>
            </div>

            <div className="mt-6 bg-gray-900 rounded-xl p-6 shadow-xl">
              <h3 className="text-lg font-semibold text-white mb-4">模型说明</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                <div className="bg-gray-800 rounded-lg p-4">
                  <div className="text-cyan-400 font-semibold mb-2">流固耦合</div>
                  <p className="text-gray-400">简化的流体-结构相互作用模型，模拟心室壁运动对血流的影响</p>
                </div>
                <div className="bg-gray-800 rounded-lg p-4">
                  <div className="text-green-400 font-semibold mb-2">瓣膜动力学</div>
                  <p className="text-gray-400">基于生理数据的二尖瓣开合模型，E/A波随舒张功能变化</p>
                </div>
                <div className="bg-gray-800 rounded-lg p-4">
                  <div className="text-orange-400 font-semibold mb-2">松弛时间常数</div>
                  <p className="text-gray-400">可调的松弛时间常数τ，反映心肌松弛功能</p>
                </div>
                <div className="bg-gray-800 rounded-lg p-4">
                  <div className="text-purple-400 font-semibold mb-2">二尖瓣返流</div>
                  <p className="text-gray-400">返流口面积随压差变化，可模拟瓣膜关闭不全</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-1">
            <ControlPanel
              heartRate={heartRate}
              diastolicFunction={diastolicFunction}
              mitralRegurgitationSeverity={mitralRegurgitationSeverity}
              isPlaying={isPlaying}
              flowState={flowState}
              onHeartRateChange={setHeartRate}
              onDiastolicFunctionChange={setDiastolicFunction}
              onMitralRegurgitationChange={setMitralRegurgitationSeverity}
              onPlayPause={() => setIsPlaying(!isPlaying)}
              onReset={handleReset}
              onSaveToBackend={handleSaveToBackend}
              isSaving={isSaving}
            />

            <div className="mt-6 bg-gray-900 rounded-xl p-6 shadow-xl">
              <h3 className="text-sm font-semibold text-gray-300 mb-4">操作提示</h3>
              <ul className="space-y-2 text-xs text-gray-400">
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400">•</span>
                  调节心率滑块观察心动周期速度变化
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400">•</span>
                  舒张功能影响E波峰值和松弛时间常数
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400">•</span>
                  增加二尖瓣关闭不全程度观察返流
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400">•</span>
                  点击"保存到数据库"存储当前参数和流场
                </li>
              </ul>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-gray-900/50 border-t border-gray-800 mt-12">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="text-center text-sm text-gray-500">
            心脏血流心室充盈模拟系统 | 基于简化流固耦合和瓣膜动力学模型
          </div>
        </div>
      </footer>

      <PWAPrompt />
    </div>
  )
}
