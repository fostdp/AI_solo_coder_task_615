import React from 'react'
import type { FlowState } from '../lib/cardiacSimulator'

interface ControlPanelProps {
  heartRate: number
  onHeartRateChange: (value: number) => void
  diastolicFunction: number
  onDiastolicFunctionChange: (value: number) => void
  mitralRegurgitationSeverity: number
  onMitralRegurgitationChange: (value: number) => void
  isPlaying: boolean
  onPlayPause: () => void
  onReset: () => void
  flowState: FlowState | null
  onSaveToBackend: () => void
  isSaving: boolean
}

export default function ControlPanel({
  heartRate,
  onHeartRateChange,
  diastolicFunction,
  onDiastolicFunctionChange,
  mitralRegurgitationSeverity,
  onMitralRegurgitationChange,
  isPlaying,
  onPlayPause,
  onReset,
  flowState,
  onSaveToBackend,
  isSaving,
}: ControlPanelProps) {
  const phaseLabel = flowState
    ? flowState.phase < 0.6
      ? '舒张期 (Diastole)'
      : '收缩期 (Systole)'
    : '-'

  const phaseProgress = flowState ? (flowState.phase * 100).toFixed(1) : '0'

  const maxVelocity = flowState
    ? Math.max(...flowState.velocityField.flat().map(v => Math.sqrt(v[0] ** 2 + v[1] ** 2)))
    : 0

  const avgPressure = flowState
    ? flowState.pressureField.flat().reduce((a, b) => a + b, 0) / flowState.pressureField.flat().length
    : 0

  const vortexCount = flowState?.vortices.length || 0

  return (
    <div className="bg-gray-900 rounded-xl p-6 shadow-xl max-h-[calc(100vh-120px)] overflow-y-auto">
      <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
        <svg className="w-6 h-6 text-red-500" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
        控制面板
      </h2>

      <div className="space-y-5">
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-gray-300 mb-4">生理参数</h3>
          
          <div className="space-y-4">
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm text-gray-400">心率</label>
                <span className="text-sm font-mono text-cyan-400">{heartRate} bpm</span>
              </div>
              <input
                type="range"
                min="30"
                max="180"
                value={heartRate}
                onChange={(e) => onHeartRateChange(Number(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              />
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>30</span>
                <span>180</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm text-gray-400">舒张功能</label>
                <span className="text-sm font-mono text-green-400">
                  {diastolicFunction.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.5"
                step="0.01"
                value={diastolicFunction}
                onChange={(e) => onDiastolicFunctionChange(Number(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-green-500"
              />
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>减退</span>
                <span>正常</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm text-gray-400">二尖瓣关闭不全</label>
                <span className="text-sm font-mono text-orange-400">
                  {mitralRegurgitationSeverity.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={mitralRegurgitationSeverity}
                onChange={(e) => onMitralRegurgitationChange(Number(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-orange-500"
              />
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>无</span>
                <span>重度</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-gray-300 mb-4">实时状态</h3>
          
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-400">心动周期</span>
              <span className="text-sm font-mono text-white">{phaseLabel}</span>
            </div>
            
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm text-gray-400">进度</span>
                <span className="text-sm font-mono text-white">{phaseProgress}%</span>
              </div>
              <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-100 ${
                    flowState && flowState.phase < 0.6
                      ? 'bg-gradient-to-r from-red-500 to-red-600'
                      : 'bg-gradient-to-r from-blue-500 to-blue-600'
                  }`}
                  style={{ width: `${phaseProgress}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-gray-700 rounded-lg p-3 text-center">
                <div className="text-xs text-gray-400 mb-1">压力</div>
                <div className="text-lg font-bold text-white">
                  {flowState ? flowState.ventricularPressure.toFixed(1) : '0'}
                </div>
                <div className="text-xs text-gray-500">mmHg</div>
              </div>
              
              <div className="bg-gray-700 rounded-lg p-3 text-center">
                <div className="text-xs text-gray-400 mb-1">最大流速</div>
                <div className="text-lg font-bold text-white">
                  {maxVelocity.toFixed(1)}
                </div>
                <div className="text-xs text-gray-500">cm/s</div>
              </div>
              
              <div className="bg-gray-700 rounded-lg p-3 text-center">
                <div className="text-xs text-gray-400 mb-1">涡流数</div>
                <div className="text-lg font-bold text-white">
                  {vortexCount}
                </div>
                <div className="text-xs text-gray-500">个</div>
              </div>
              
              <div className="bg-gray-700 rounded-lg p-3 text-center">
                <div className="text-xs text-gray-400 mb-1">心输出量</div>
                <div className="text-lg font-bold text-white">
                  {(heartRate * avgPressure / 100).toFixed(1)}
                </div>
                <div className="text-xs text-gray-500">L/min</div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-gray-300 mb-4">多普勒参数</h3>
          
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">E波速度</div>
              <div className="text-lg font-bold text-white">
                {flowState ? flowState.eWaveVelocity.toFixed(1) : '0'}
              </div>
              <div className="text-xs text-cyan-400 mt-1">cm/s</div>
            </div>
            
            <div className="bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">A波速度</div>
              <div className="text-lg font-bold text-white">
                {flowState ? flowState.aWaveVelocity.toFixed(1) : '0'}
              </div>
              <div className="text-xs text-green-400 mt-1">cm/s</div>
            </div>

            <div className="bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">E/A比值</div>
              <div className="text-lg font-bold text-white">
                {flowState && flowState.aWaveVelocity > 0.1
                  ? (flowState.eWaveVelocity / flowState.aWaveVelocity).toFixed(2)
                  : '-'
                }
              </div>
              <div className="text-xs text-yellow-400 mt-1">
                {flowState && flowState.eWaveVelocity > flowState.aWaveVelocity
                  ? '松弛异常'
                  : '正常'
                }
              </div>
            </div>

            <div className="bg-gray-700 rounded-lg p-3">
              <div className="text-xs text-gray-400 mb-1">松弛时间常数</div>
              <div className="text-lg font-bold text-white">
                {flowState ? flowState.relaxationTimeConstant.toFixed(0) : '0'}
              </div>
              <div className="text-xs text-purple-400 mt-1">ms</div>
            </div>
          </div>
        </div>

        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-gray-300 mb-4">心动周期阶段</h3>
          
          <div className="relative h-24">
            <div className="absolute inset-0 flex">
              <div className="w-[60%] bg-red-500/30 border-r border-gray-600 relative">
                <span className="absolute top-2 left-2 text-xs text-red-300">舒张期</span>
                <div className="absolute bottom-2 left-2 flex gap-1">
                  <div className="w-8 h-4 bg-red-400/50 rounded-sm" title="等容舒张">
                    <span className="text-[8px] text-red-200">IR</span>
                  </div>
                  <div className="w-8 h-4 bg-red-500/50 rounded-sm" title="快速充盈">
                    <span className="text-[8px] text-red-200">RF</span>
                  </div>
                  <div className="w-8 h-4 bg-red-600/50 rounded-sm" title="缓慢充盈">
                    <span className="text-[8px] text-red-200">SF</span>
                  </div>
                  <div className="w-8 h-4 bg-red-700/50 rounded-sm" title="心房收缩">
                    <span className="text-[8px] text-red-200">AC</span>
                  </div>
                </div>
              </div>
              
              <div className="w-[40%] bg-blue-500/30 relative">
                <span className="absolute top-2 right-2 text-xs text-blue-300">收缩期</span>
                <div className="absolute bottom-2 right-2 flex gap-1">
                  <div className="w-8 h-4 bg-blue-400/50 rounded-sm" title="等容收缩">
                    <span className="text-[8px] text-blue-200">IC</span>
                  </div>
                  <div className="w-8 h-4 bg-blue-500/50 rounded-sm" title="射血">
                    <span className="text-[8px] text-blue-200">EJ</span>
                  </div>
                </div>
              </div>
            </div>
            
            <div
              className="absolute top-0 bottom-0 w-1 bg-yellow-400 shadow-lg shadow-yellow-400/50 transition-all duration-100"
              style={{ left: `${phaseProgress}%` }}
            />
            
            <div className="absolute top-0 left-0 right-0 flex justify-between text-[10px] text-gray-500">
              <span>舒张</span>
              <span>收缩</span>
            </div>
          </div>
        </div>

        {flowState?.regurgitation.isRegurgitant && (
          <div className="bg-gray-800 rounded-lg p-4 border border-orange-600/50">
            <h3 className="text-sm font-semibold text-orange-400 mb-3 flex items-center gap-2">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
              </svg>
              二尖瓣返流
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-gray-700 rounded-lg p-2">
                <div className="text-xs text-gray-400">返流口面积</div>
                <div className="text-sm font-bold text-white">
                  {flowState.regurgitation.regurgitantOrificeArea.toFixed(3)}
                </div>
                <div className="text-xs text-orange-400">cm²</div>
              </div>
              <div className="bg-gray-700 rounded-lg p-2">
                <div className="text-xs text-gray-400">返流速度</div>
                <div className="text-sm font-bold text-white">
                  {flowState.regurgitation.regurgitantVelocity.toFixed(1)}
                </div>
                <div className="text-xs text-orange-400">cm/s</div>
              </div>
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={onPlayPause}
            className={`flex-1 py-3 px-4 rounded-lg font-semibold transition-all ${
              isPlaying
                ? 'bg-orange-600 hover:bg-orange-700 text-white'
                : 'bg-cyan-600 hover:bg-cyan-700 text-white'
            }`}
          >
            {isPlaying ? '暂停' : '播放'}
          </button>
          
          <button
            onClick={onReset}
            className="py-3 px-4 rounded-lg bg-gray-700 hover:bg-gray-600 text-white font-semibold transition-all"
          >
            重置
          </button>
        </div>

        <button
          onClick={onSaveToBackend}
          disabled={isSaving}
          className="w-full py-3 px-4 rounded-lg bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? '保存中...' : '保存到数据库'}
        </button>
      </div>
    </div>
  )
}
