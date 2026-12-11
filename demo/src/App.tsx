import { mountSnow } from '@tigmart/snow-engine'
import { useEffect, useRef, useState } from 'react'
import './App.css'

function App() {
  const sceneRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const snowRef = useRef<ReturnType<typeof mountSnow> | null>(null)
  const [paused, setPaused] = useState(false)
  const [sceneVersion, setSceneVersion] = useState(0)

  useEffect(() => {
    const scene = sceneRef.current
    const canvas = canvasRef.current
    if (!scene || !canvas) return

    const snow = mountSnow(canvas, {
      targets: Array.from(scene.querySelectorAll('[data-snow-target]')),
      density: 0.75,
      dark: true,
      initialSnow: 7,
      onBrushChange: (brushing) => scene.toggleAttribute('data-brushing', brushing),
    })
    snowRef.current = snow

    return () => {
      snow.destroy()
      snowRef.current = null
    }
  }, [sceneVersion])

  useEffect(() => {
    snowRef.current?.setPaused(paused)
  }, [paused, sceneVersion])

  function resetScene() {
    setPaused(false)
    setSceneVersion((version) => version + 1)
  }

  return (
    <main className="playground">
      <header className="intro">
        <div>
          <h1>Snow Engine</h1>
          <p>Sweep your pointer along a snowy edge to brush the snow off.</p>
        </div>

        <div className="controls" aria-label="Snow controls">
          <button type="button" onClick={() => setPaused((value) => !value)}>
            {paused ? 'Resume snow' : 'Pause snow'}
          </button>
          <button type="button" onClick={resetScene}>Reset demo</button>
        </div>
      </header>

      <section className="scene" aria-label="Snow playground" ref={sceneRef}>
        <div className="ledges">
          <article className="ledge ledge--wide" data-snow-target>
            <h2>Wide ledge</h2>
          </article>
          <article className="ledge ledge--narrow" data-snow-target>
            <h2>Narrow ledge</h2>
          </article>
          <article className="ledge ledge--lower" data-snow-target>
            <h2>Lower ledge</h2>
          </article>
        </div>
        <canvas aria-hidden="true" ref={canvasRef} />
      </section>
    </main>
  )
}

export default App