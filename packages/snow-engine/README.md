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