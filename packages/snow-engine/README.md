# Snow Engine

Browser Canvas snowfall that gathers on elements and can be brushed away by hovering over the snow. The package exports ES modules and TypeScript declarations.

```ts
import { mountSnow } from '@tigmart/snow-engine'

const canvas = document.querySelector<HTMLCanvasElement>('#snow')!
const snow = mountSnow(canvas, {
  targets: Array.from(document.querySelectorAll('[data-snow-target]')),
  density: 0.65,
  initialSnow: 5,
})
// Call snow.destroy() when the canvas is removed.
```

Place the canvas over your content with CSS, for example with `position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none` inside a positioned container. Mark each element that should collect snow with `data-snow-target` when using the selector above. A pointer over the drawn snow brushes it away.

- `targets` accepts the elements that collect snow.
- `density` sets snowfall intensity from 0 to 1. The default is 0.35.
- `initialSnow` preloads a layer on each ledge. It defaults to zero, so snow accumulates naturally.
- `dark` adjusts canvas shading for dark backgrounds.
- `onBrushChange` receives a boolean so your app can style the cursor during brushing.
- `setPaused(true)` freezes the scene. `refresh()` remeasures surfaces after layout changes. `destroy()` releases the animation, listeners, and canvas contents.

In React, call `mountSnow` from an effect after the canvas and targets mount, and return `snow.destroy` as the cleanup. The lower-level `SnowEngine` class is exported for apps that manage their own canvas geometry or input events.

MIT. See the included LICENSE.

## React winter overlay

Import the React overlay and its stylesheet. Add `data-snow-target` to any element that should collect snow, or pass your own selector as `targets`.

```tsx
import { WinterOverlay } from '@tigmart/snow-engine/react'
import '@tigmart/snow-engine/react.css'

export function App() {
  return (
    <>
      <article data-snow-target>Snow collects on this card</article>
      <WinterOverlay initialSnow={5} />
    </>
  )
}
```

The toolbar starts collapsed. It can toggle snowfall, select shovel or wind, and reset the scene. Sweeping directly over a pile uses the 3D hand cursor. Use `defaultEnabled` to start with snow off, `dark` for a dark scene, and `labels` to localize the toolbar.

The same React entry exports `WinterCanvas`, `WinterCursor`, and `WinterToolbar` for custom layouts. The stylesheet is shared by those components.

### Custom toolbar icons

Pass your own React nodes via the optional icons prop. The supported keys are
snow, tools, shovel, wind, and reset. Omitted or null icons use the translated
button text. The labels prop still provides accessible names for icon buttons.

~~~tsx
<WinterOverlay
  icons={{ snow: <SnowflakeIcon />, tools: <ChevronIcon />, reset: <ResetIcon /> }}
/>
~~~

The same icons prop is available on WinterToolbar when using it on its own.
