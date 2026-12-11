'use client'

import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { mountSnow, type SnowOptions } from './mount-snow.js'

export type WinterTool = 'snow' | 'shovel' | 'wind'
type CanvasOptions = Pick<SnowOptions, 'targets' | 'density' | 'dark' | 'initialSnow'>

export type WinterCanvasProps = CanvasOptions & {
  enabled?: boolean
  tool?: WinterTool
  onBrushChange?: (active: boolean) => void
}

export function WinterCanvas({
  enabled = true,
  tool = 'snow',
  targets = '[data-snow-target]',
  density,
  dark,
  initialSnow,
  onBrushChange,
}: WinterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const snowRef = useRef<ReturnType<typeof mountSnow> | null>(null)
  const input = useRef({ tool, onBrushChange })

  useEffect(() => {
    input.current = { tool, onBrushChange }
    snowRef.current?.setBrushing(tool === 'snow')
  }, [tool, onBrushChange])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !enabled) return

    const snow = mountSnow(canvas, {
      targets,
      density,
      dark,
      initialSnow,
      ignorePointerOn: '[data-snow-engine-ui]',
      onBrushChange: (active) => input.current.onBrushChange?.(active),
    })
    snowRef.current = snow
    snow.setBrushing(input.current.tool === 'snow')

    let dragging = false
    let lastPoint: ReturnType<typeof snow.pointAt> = null
    let lastGust = 0

    const stopDrag = () => {
      dragging = false
      lastPoint = null
    }

    const shovel = (x: number, y: number, dx: number, dy: number) => {
      snow.engine.shovel(x, y, dx, dy)
      const cap = snow.capAt(x, y)
      if (cap) snow.engine.adjustCapSnow(cap, x, -4, 36)
    }

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const point = snow.pointAt(event)
      if (!point) return
      lastPoint = point

      if (input.current.tool === 'shovel') {
        dragging = true
        shovel(point.x, point.y, 0, 0)
      } else if (input.current.tool === 'wind') {
        snow.engine.wind(point.x, point.y, 0, -60)
      }
    }

    const onMove = (event: PointerEvent) => {
      const point = snow.pointAt(event)
      if (!point) {
        stopDrag()
        return
      }

      const dx = point.x - (lastPoint?.x ?? point.x)
      const dy = point.y - (lastPoint?.y ?? point.y)
      lastPoint = point
      const activeTool = input.current.tool

      if (activeTool === 'shovel' && dragging) {
        shovel(point.x, point.y, dx, dy)
      } else if (activeTool === 'wind' && event.timeStamp - lastGust >= 30) {
        snow.engine.wind(point.x, point.y, dx, dy)
        lastGust = event.timeStamp
      }
    }

    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', stopDrag, { passive: true })
    window.addEventListener('pointercancel', stopDrag)
    window.addEventListener('blur', stopDrag)

    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', stopDrag)
      window.removeEventListener('pointercancel', stopDrag)
      window.removeEventListener('blur', stopDrag)
      snow.destroy()
      snowRef.current = null
    }
  }, [enabled, targets, density, dark, initialSnow])

  return <canvas ref={canvasRef} className="snow-engine-canvas" aria-hidden="true" />
}

export type WinterCursorProps = {
  enabled?: boolean
  brushing: boolean
  tool?: WinterTool
}

/** Apply the brush hand and tool cursors using the exported stylesheet. */
export function WinterCursor({ enabled = true, brushing, tool = 'snow' }: WinterCursorProps) {
  useEffect(() => {
    if (!enabled) return
    const cursor = tool === 'snow' ? (brushing ? 'brush' : null) : tool
    if (!cursor) return
    const root = document.documentElement
    root.dataset.snowEngineCursor = cursor
    return () => {
      if (root.dataset.snowEngineCursor === cursor) delete root.dataset.snowEngineCursor
    }
  }, [enabled, brushing, tool])

  return null
}

const defaultLabels = {
  toolbar: 'Winter tools',
  snowOn: 'Turn on snow',
  snowOff: 'Turn off snow',
  toggleTools: 'Show or hide winter tools',
  tools: 'Tools',
  snow: 'Snow',
  shovel: 'Shovel',
  wind: 'Wind',
  reset: 'Reset snow',
}

export type WinterLabels = typeof defaultLabels

type ToolbarAction = 'snow' | 'tools' | 'shovel' | 'wind' | 'reset'
export type WinterToolbarIcons = Partial<Record<ToolbarAction, ReactNode>>

export type WinterToolbarProps = {
  enabled: boolean
  tool: WinterTool
  labels?: Partial<WinterLabels>
  icons?: WinterToolbarIcons
  onToggleEnabled: () => void
  onToolChange: (tool: WinterTool) => void
  onReset: () => void
}

export function WinterToolbar({ enabled, tool, labels, icons, onToggleEnabled, onToolChange, onReset }: WinterToolbarProps) {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const text = { ...defaultLabels, ...labels }
  const content = (action: ToolbarAction) => {
    const icon = icons?.[action]
    return icon == null ? text[action] : <span className="snow-engine-toolbar-icon" aria-hidden="true">{icon}</span>
  }

  return (
    <div className="snow-engine-toolbar" data-snow-engine-ui="" role="group" aria-label={text.toolbar}>
      <button type="button" aria-pressed={enabled} aria-label={enabled ? text.snowOff : text.snowOn} onClick={onToggleEnabled}>
        {content('snow')}
      </button>
      <button type="button" aria-expanded={expanded} aria-controls={panelId} aria-label={text.toggleTools} onClick={() => setExpanded((open) => !open)}>
        {content('tools')}
      </button>
      <div className="snow-engine-tools" id={panelId} hidden={!expanded}>
        <button type="button" disabled={!enabled} aria-pressed={tool === 'shovel'} aria-label={text.shovel} onClick={() => onToolChange(tool === 'shovel' ? 'snow' : 'shovel')}>
          {content('shovel')}
        </button>
        <button type="button" disabled={!enabled} aria-pressed={tool === 'wind'} aria-label={text.wind} onClick={() => onToolChange(tool === 'wind' ? 'snow' : 'wind')}>
          {content('wind')}
        </button>
        <button type="button" disabled={!enabled} aria-label={text.reset} onClick={onReset}>{content('reset')}</button>
      </div>
    </div>
  )
}

export type WinterOverlayProps = CanvasOptions & {
  defaultEnabled?: boolean
  labels?: Partial<WinterLabels>
  icons?: WinterToolbarIcons
  className?: string
}

export function WinterOverlay({ defaultEnabled = true, labels, icons, className, ...options }: WinterOverlayProps) {
  const [enabled, setEnabled] = useState(defaultEnabled)
  const [tool, setTool] = useState<WinterTool>('snow')
  const [brushing, setBrushing] = useState(false)
  const [resetKey, setResetKey] = useState(0)

  return (
    <div className={className ? 'snow-engine-overlay ' + className : 'snow-engine-overlay'} data-dark={options.dark || undefined}>
      <WinterCanvas key={resetKey} enabled={enabled} tool={tool} {...options} onBrushChange={setBrushing} />
      <WinterCursor enabled={enabled} brushing={brushing} tool={tool} />
      <WinterToolbar
        enabled={enabled}
        tool={tool}
        labels={labels}
        icons={icons}
        onToggleEnabled={() => setEnabled((value) => !value)}
        onToolChange={setTool}
        onReset={() => setResetKey((key) => key + 1)}
      />
    </div>
  )
}
