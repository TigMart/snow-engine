import { SnowEngine, type SnowCap } from './snow-engine.js'

export type SnowOptions = {
  targets?: Iterable<Element> | string
  density?: number
  dark?: boolean
  initialSnow?: number
  onBrushChange?: (brushing: boolean) => void
  ignorePointerOn?: string
}

/** Attach snowfall and brushing to a canvas positioned over the supplied targets. */
export function mountSnow(
  canvas: HTMLCanvasElement,
  {
    targets = [],
    density = 0.35,
    dark = false,
    initialSnow = 0,
    onBrushChange,
    ignorePointerOn,
  }: SnowOptions = {},
) {
  const doc = canvas.ownerDocument
  const view = doc.defaultView ?? window
  const engine = new SnowEngine(canvas)
  const entries = new WeakMap<Element, SnowCap>()
  const elements = new Set(typeof targets === 'string' ? [] : targets)
  let caps: SnowCap[] = []
  let bounds = canvas.getBoundingClientRect()
  let ratio = view.devicePixelRatio
  let frame = 0
  let paused = false
  let brushing = true
  let destroyed = false

  const refresh = () => {
    if (destroyed) return
    if (typeof targets === 'string') {
      const matches = new Set(doc.querySelectorAll(targets))
      for (const element of elements) {
        if (!matches.has(element)) {
          observer?.unobserve(element)
          elements.delete(element)
        }
      }
      for (const element of matches) {
        if (!elements.has(element)) {
          elements.add(element)
          observer?.observe(element)
        }
      }
    }

    const rect = canvas.getBoundingClientRect()
    if (rect.width !== bounds.width || rect.height !== bounds.height || ratio !== view.devicePixelRatio) {
      engine.resize()
      ratio = view.devicePixelRatio
    }

    bounds = rect
    caps = []
    for (const element of elements) {
      if (!element.isConnected) continue
      const box = element.getBoundingClientRect()
      const x = box.left - bounds.left
      const y = box.top - bounds.top
      if (box.width < 24 || box.height === 0 || y < 0 || y >= bounds.height) continue
      if (x >= bounds.width || x + box.width <= 0) continue

      let cap = entries.get(element)
      if (cap) {
        Object.assign(cap, { x, y, width: box.width, height: box.height })
      } else {
        cap = { x, y, width: box.width, height: box.height }
        entries.set(element, cap)
        if (Number.isFinite(initialSnow) && initialSnow > 0) {
          engine.adjustCapSnow(cap, x + box.width / 2, Math.min(13, initialSnow), box.width)
        }
      }
      caps.push(cap)
    }

    engine.setCaps(caps)
  }

  const clearPointer = () => engine.setSnowPointer(null)
  const queueRefresh = () => {
    if (destroyed || frame) return
    frame = view.requestAnimationFrame(() => {
      frame = 0
      refresh()
    })
  }
  const onScroll = () => {
    clearPointer()
    queueRefresh()
  }
  const pointAt = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return null
    if (ignorePointerOn && event.target instanceof Element && event.target.closest(ignorePointerOn)) {
      return null
    }

    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    return x >= 0 && x < bounds.width && y >= 0 && y < bounds.height ? { x, y } : null
  }
  const onPointer = (event: PointerEvent) => {
    if (brushing && event.pointerType !== 'touch') engine.setSnowPointer(pointAt(event))
  }
  const onPointerOut = (event: PointerEvent) => {
    if (event.relatedTarget === null && event.pointerType !== 'touch') clearPointer()
  }
  const syncPause = () => engine.setPaused(paused || doc.hidden)

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(queueRefresh) : null
  observer?.observe(canvas)
  for (const element of elements) observer?.observe(element)
  const mutations = typeof targets === 'string' ? new MutationObserver(queueRefresh) : null
  mutations?.observe(doc.body, { subtree: true, childList: true })
  view.addEventListener('resize', queueRefresh)
  view.addEventListener('scroll', onScroll, { capture: true, passive: true })
  view.addEventListener('pointermove', onPointer, { passive: true })
  view.addEventListener('pointerout', onPointerOut, { passive: true })
  view.addEventListener('pointercancel', clearPointer)
  view.addEventListener('blur', clearPointer)
  doc.addEventListener('visibilitychange', syncPause)

  engine.setDark(dark)
  if (onBrushChange) engine.setCapHoverListener(onBrushChange)
  if (Number.isFinite(density)) engine.addDensity(Math.min(1, Math.max(0, density)))
  refresh()
  syncPause()
  engine.setEnabled(true)

  return {
    engine,
    refresh,
    pointAt,
    capAt(x: number, y: number) {
      return caps.find((cap) => x >= cap.x && x <= cap.x + cap.width && y >= cap.y && y <= cap.y + cap.height)
    },
    setBrushing(value: boolean) {
      if (destroyed) return
      brushing = value
      if (!value) clearPointer()
    },
    setPaused(value: boolean) {
      if (destroyed) return
      paused = value
      syncPause()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      observer?.disconnect()
      mutations?.disconnect()
      view.cancelAnimationFrame(frame)
      view.removeEventListener('resize', queueRefresh)
      view.removeEventListener('scroll', onScroll, true)
      view.removeEventListener('pointermove', onPointer)
      view.removeEventListener('pointerout', onPointerOut)
      view.removeEventListener('pointercancel', clearPointer)
      view.removeEventListener('blur', clearPointer)
      doc.removeEventListener('visibilitychange', syncPause)
      engine.destroy()
    },
  }
}
