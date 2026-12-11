import { WinterOverlay } from '@tigmart/snow-engine/react'
import '@tigmart/snow-engine/react.css'
import './App.css'

function App() {
  return (
    <main className="playground">
      <header className="intro">
        <div>
          <h1>Snow Engine</h1>
          <p>Sweep your pointer along a snowy edge to brush the snow off.</p>
        </div>
      </header>

      <section className="scene" aria-label="Snow playground">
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
        <WinterOverlay className="demo-winter" density={0.75} initialSnow={7} dark icons={{ snow: <span>❄</span>, tools: <span>⌃</span> }} />
      </section>
    </main>
  )
}

export default App
