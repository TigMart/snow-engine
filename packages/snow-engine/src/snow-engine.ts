export type SnowTool = "snow" | "shovel" | "snowball" | "wind";

export type SnowCap = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type Flake = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  depth: number;
  alpha: number;
  phase: number;
  settlesOnCaps?: true;
};

type CapSnow = {
  depths: Float32Array;
  totalDepth: number;
  seed: number;
  surface?: {
    width: number;
    path: Path2D;
    raster?: { sprite: HTMLCanvasElement; dpr: number; dark: boolean };
  };
};

type SnowChunk = {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  spin: number;
  releaseAt: number;
};

const TAU = Math.PI * 2;
const MAX_FLAKES = 420;
const MAX_DPR = 2;
const MAX_DRIFT = 54;
const GRAVITY = 55;
const CAP_HEIGHT = 32;
const CAP_BASE = 19;
const CAP_PADDING = 5;
const CAP_INSET = 7;
const MAX_CAP_DEPTH = 13;
const CAP_OVERHANG = 0.32;
const CAP_BRUSH_RADIUS = 36;
const CAP_BRUSH_REACH = 5;
const CAP_BRUSH_GRACE = 0.16;
const MAX_CHUNKS = 160;

export class SnowEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private flakes: Flake[] = [];
  private drifts: Float32Array = new Float32Array(0);
  private meltingDrifts = false;
  private caps: SnowCap[] = [];
  private capSnow = new WeakMap<SnowCap, CapSnow>();
  private chunks: SnowChunk[] = [];
  private chunkSprite: HTMLCanvasElement | null = null;
  private snowPointer: { x: number; y: number } | null = null;
  private capBrush: { cap: SnowCap; x: number; lastContact: number } | null = null;
  private capHoverListener: ((active: boolean) => void) | null = null;
  private capHoverActive = false;
  private lastPointerX: number | null = null;
  private pointerVX = 0;
  private flakeSprite: HTMLCanvasElement | null = null;
  private crystalSprite: HTMLCanvasElement | null = null;
  private spritesDark: boolean | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private dark = false;
  private enabled = false;
  private paused = false;
  private running = false;
  private raf = 0;
  private lastTime = 0;
  private elapsed = 0;
  private density = 0;
  private spawnCredit = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize();
  }

  isEnabled() {
    return this.enabled;
  }

  setDark(dark: boolean) {
    this.dark = dark;
  }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (enabled) {
      this.start();
      return;
    }
    this.stop();
    this.reset();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.stop();
      this.setSnowPointer(null);
    } else {
      this.start();
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

    const columns = Math.max(32, Math.floor(width / 16));
    if (this.drifts.length !== columns) {
      const previous = this.drifts;
      const next = new Float32Array(columns);
      if (previous.length > 1) {
        for (let i = 0; i < columns; i += 1) {
          const source = Math.round((i / columns) * (previous.length - 1));
          next[i] = previous[source] ?? 0;
        }
      }
      this.drifts = next;
    }

    if (!this.enabled) this.clear();
  }

  reset() {
    this.setCapHoverActive(false);
    this.flakes = [];
    this.chunks = [];
    this.capSnow = new WeakMap();
    this.capBrush = null;
    this.snowPointer = null;
    this.lastPointerX = null;
    this.pointerVX = 0;
    this.drifts.fill(0);
    this.meltingDrifts = false;
    this.density = 0;
    this.spawnCredit = 0;
    this.clear();
  }

  addDensity(amount: number) {
    this.density = Math.min(1, this.density + amount);
  }

  setCaps(caps: SnowCap[]) {
    this.caps = caps;
  }

  setSnowPointer(pointer: { x: number; y: number } | null) {
    this.snowPointer = pointer;
    if (!pointer) {
      this.capBrush = null;
      this.lastPointerX = null;
      this.pointerVX = 0;
      this.setCapHoverActive(false);
    }
  }

  setCapHoverListener(listener: ((active: boolean) => void) | null) {
    this.capHoverListener = listener;
  }

  private setCapHoverActive(active: boolean) {
    if (this.capHoverActive === active) return;
    this.capHoverActive = active;
    this.capHoverListener?.(active);
  }

  adjustCapSnow(cap: SnowCap, x: number, amount: number, radius: number) {
    const span = cap.width - CAP_INSET * 2;
    let snow = this.capSnow.get(cap);
    if (!snow) {
      if (amount < 0) return false;
      snow = {
        depths: new Float32Array(Math.ceil(span / 5) + 1),
        totalDepth: 0,
        seed: Math.round(cap.x * 151 + cap.y * 439),
      };
      this.capSnow.set(cap, snow);
    }

    const offset = x - cap.x - CAP_INSET;
    const step = span / (snow.depths.length - 1);
    const from = Math.max(1, Math.ceil((offset - radius) / step));
    const to = Math.min(snow.depths.length - 2, Math.floor((offset + radius) / step));
    let changed = false;
    for (let i = from; i <= to; i += 1) {
      const distance = (i * step - offset) / radius;
      const weight = (1 - distance * distance) ** 2;
      const previous = snow.depths[i];
      const limit = MAX_CAP_DEPTH - 2.3 + 1.6 * Math.sin(i * 0.19 + snow.seed) + 0.7 * Math.sin(i * 0.63 - snow.seed);
      snow.depths[i] = Math.min(limit, Math.max(0, previous + amount * weight));
      if (snow.depths[i] === previous) continue;
      snow.totalDepth += snow.depths[i] - previous;
      changed = true;
    }
    if (changed) snow.surface = undefined;
    return changed;
  }

  private releaseCapSnow(cap: SnowCap, snow: CapSnow, startX: number, endX: number) {
    const left = cap.x + CAP_INSET;
    const step = (cap.width - CAP_INSET * 2) / (snow.depths.length - 1);
    const from = Math.max(1, Math.ceil((Math.min(startX, endX) - left - CAP_BRUSH_RADIUS) / step));
    const to = Math.min(snow.depths.length - 2, Math.floor((Math.max(startX, endX) - left + CAP_BRUSH_RADIUS) / step));
    const direction = this.pointerVX * 0.15;
    let released = false;

    for (let i = from; i <= to; i += 1) {
      const depth = snow.depths[i];
      if (depth === 0) continue;

      snow.depths[i] = 0;
      snow.totalDepth -= depth;
      released = true;
      this.chunks.push({
        x: left + (i + (Math.random() - 0.5)) * step,
        y: cap.y - depth * (0.4 + Math.random() * 0.3),
        width: 3 + depth * 0.6,
        height: Math.max(1.4, depth * (0.5 + Math.random() * 0.4)),
        vx: direction + (Math.random() - 0.5) * 20,
        vy: 8 + Math.random() * 20,
        spin: (Math.random() - 0.5) * 6,
        releaseAt: this.elapsed + Math.random() * 0.04,
      });
    }

    if (!released) return false;
    snow.surface = undefined;
    const overflow = this.chunks.length - MAX_CHUNKS;
    if (overflow > 0) this.chunks.splice(0, overflow);
    return true;
  }

  burst(x: number, y: number) {
    if (!this.enabled) return;
    this.makeRoom(16);
    for (let i = 0; i < 16; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 40 + Math.random() * 170;
      this.flakes.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70,
        radius: 1.1 + Math.random() * 1.7,
        depth: 0.5 + Math.random() * 0.5,
        alpha: 0.65 + Math.random() * 0.35,
        phase: Math.random() * TAU,
      });
    }
  }

  snowball(x: number, y: number) {
    if (!this.enabled) return;
    this.makeRoom(28);
    for (let i = 0; i < 28; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 30 + Math.random() * 150;
      this.flakes.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        radius: 1.4 + Math.random() * 1.8,
        depth: 0.55 + Math.random() * 0.45,
        alpha: 0.75 + Math.random() * 0.25,
        phase: Math.random() * TAU,
      });
    }
    this.addDensity(0.01);
  }

  spill(x: number, y: number) {
    if (!this.enabled) return;
    const count = 2 + Math.round(this.density * 5);

    for (let i = 0; i < count; i += 1) {
      if (this.flakes.length >= MAX_FLAKES) break;
      this.flakes.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 34,
        vy: -20 - Math.random() * 30,
        radius: 0.8 + Math.random() * 1.4,
        depth: 0.35 + Math.random() * 0.5,
        alpha: 0.55 + Math.random() * 0.4,
        phase: Math.random() * TAU,
      });
    }
  }

  shovel(x: number, y: number, dx: number, dy: number) {
    if (!this.enabled) return;
    const radius = 64;
    const radiusSquared = radius * radius;

    for (const flake of this.flakes) {
      const offsetX = flake.x - x;
      const offsetY = flake.y - y;
      const distanceSquared = offsetX * offsetX + offsetY * offsetY;
      if (distanceSquared > radiusSquared) continue;
      const distance = Math.sqrt(distanceSquared) || 1;
      const push = 1 - distance / radius;
      flake.vx += dx * 2.2 + (offsetX / distance) * 90 * push + (Math.random() - 0.5) * 30;
      flake.vy = Math.min(flake.vy, -20 - push * 55 - Math.abs(dy) * 0.3);
    }

    const columns = this.drifts.length;
    if (columns === 0) return;
    const step = this.width / columns;
    const from = Math.max(0, Math.floor((x - radius) / step));
    const to = Math.min(columns - 1, Math.ceil((x + radius) / step));
    for (let i = from; i <= to; i += 1) {
      this.drifts[i] = Math.max(0, this.drifts[i] - 1.6);
    }
  }

  wind(x: number, y: number, dx: number, dy: number) {
    if (!this.enabled) return;
    const radius = 170;
    const radiusSquared = radius * radius;

    for (const flake of this.flakes) {
      const offsetX = flake.x - x;
      const offsetY = flake.y - y;
      const distanceSquared = offsetX * offsetX + offsetY * offsetY;
      if (distanceSquared > radiusSquared) continue;
      const falloff = 1 - Math.sqrt(distanceSquared) / radius;
      flake.vx += dx * 0.5 * falloff;
      flake.vy += dy * 0.25 * falloff - 18 * falloff;
    }
  }

  destroy() {
    this.enabled = false;
    this.stop();
    this.reset();
    this.caps = [];
    this.capHoverListener = null;
  }

  private makeRoom(extra: number) {
    const overflow = this.flakes.length + extra - MAX_FLAKES;
    if (overflow > 0) this.flakes.splice(0, overflow);
  }

  private clear() {
    this.ctx?.clearRect(0, 0, this.width, this.height);
  }

  private start() {
    if (this.running || !this.enabled || this.paused) return;
    this.running = true;
    this.lastTime = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.running = false;
  }

  private tick = (now: number) => {
    if (!this.enabled || this.paused) {
      this.running = false;
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.lastTime === 0 ? 1 / 60 : Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;
    this.step(dt);
    this.draw();
  };

  private spawnAmbient() {
    const depth = 0.35 + Math.random() * 0.65;
    this.flakes.push({
      x: Math.random() * this.width,
      y: -10 - Math.random() * 30,
      vx: (Math.random() - 0.5) * 8,
      vy: 0,
      radius: 0.8 + depth * 2.6,
      depth,
      alpha: 0.45 + depth * 0.5,
      phase: Math.random() * TAU,
      settlesOnCaps: true,
    });
  }

  private depthAt(cap: SnowCap, snow: CapSnow, x: number) {
    const span = cap.width - CAP_INSET * 2;
    const sample = ((x - cap.x - CAP_INSET) / span) * (snow.depths.length - 1);
    const index = Math.min(snow.depths.length - 2, Math.floor(sample));
    const fraction = sample - index;
    return snow.depths[index] * (1 - fraction) + snow.depths[index + 1] * fraction;
  }

  private landOnCap(flake: Flake, previousY: number) {
    for (const cap of this.caps) {
      if (previousY >= cap.y || flake.y < cap.y - MAX_CAP_DEPTH) continue;
      if (flake.x < cap.x + CAP_INSET || flake.x > cap.x + cap.width - CAP_INSET) continue;

      const snow = this.capSnow.get(cap);
      const surfaceY = cap.y - (snow ? this.depthAt(cap, snow, flake.x) : 0);
      if (previousY >= surfaceY || flake.y < surfaceY || Math.random() >= 0.38) continue;
      if (this.adjustCapSnow(cap, flake.x, 0.9 + flake.radius * 0.7, 17 + flake.radius * 5)) return true;
    }
    return false;
  }

  private updatePointerVelocity(dt: number) {
    const pointer = this.snowPointer;
    if (!pointer) {
      this.pointerVX *= Math.exp(-6 * dt);
      this.lastPointerX = null;
      return;
    }
    if (this.lastPointerX === null) {
      this.lastPointerX = pointer.x;
      return;
    }

    const raw = (pointer.x - this.lastPointerX) / Math.max(dt, 1 / 120);
    const clamped = Math.max(-700, Math.min(700, raw));
    this.pointerVX += (clamped - this.pointerVX) * Math.min(1, dt * 14);
    this.lastPointerX = pointer.x;
  }

  private checkCapHover(dt: number) {
    this.updatePointerVelocity(dt);

    const { ctx, snowPointer: pointer } = this;
    if (ctx && pointer) {
      for (const cap of this.caps) {
        const brush =
          this.capBrush?.cap === cap && this.elapsed - this.capBrush.lastContact < CAP_BRUSH_GRACE
            ? this.capBrush
            : null;
        const reach = brush ? CAP_BRUSH_REACH : 0;
        const x = pointer.x - cap.x;
        const y = pointer.y - cap.y;
        if (
          x < CAP_INSET - reach ||
          x > cap.width - CAP_INSET + reach ||
          y < -MAX_CAP_DEPTH - reach ||
          y > MAX_CAP_DEPTH * CAP_OVERHANG + reach
        ) {
          continue;
        }
        const snow = this.capSnow.get(cap);
        if (!snow) continue;

        // Keep a stroke going across thin spots on the same ledge.
        if (brush) {
          if (this.releaseCapSnow(cap, snow, brush.x, pointer.x)) brush.lastContact = this.elapsed;
          brush.x = pointer.x;
          return;
        }

        if (snow.totalDepth <= 0.2 || this.depthAt(cap, snow, pointer.x) <= 0.2) continue;

        // The canvas transform is scaled by DPR, while the snow outline uses CSS pixels.
        const { path } = this.getCapSurface(cap, snow);
        if (!ctx.isPointInPath(path, (x + CAP_PADDING) * this.dpr, (y + CAP_BASE) * this.dpr)) continue;

        this.releaseCapSnow(cap, snow, pointer.x, pointer.x);
        this.capBrush = { cap, x: pointer.x, lastContact: this.elapsed };
        this.setCapHoverActive(true);
        return;
      }
    }

    this.capBrush = null;
    this.setCapHoverActive(false);
  }

  private step(dt: number) {
    this.checkCapHover(dt);
    this.spawnCredit += (10 + this.density * 65) * dt;
    while (this.spawnCredit >= 1) {
      this.spawnCredit -= 1;
      if (this.flakes.length < MAX_FLAKES) this.spawnAmbient();
    }

    const windBase = Math.sin(this.elapsed * 0.5) * 9 + Math.sin(this.elapsed * 0.21 + 1.7) * 13;
    const columns = this.drifts.length;

    for (let i = this.flakes.length - 1; i >= 0; i -= 1) {
      const flake = this.flakes[i];
      const previousY = flake.y;
      flake.vy += GRAVITY * dt;
      flake.vy *= Math.exp(-1.5 * dt);
      flake.vx += (windBase * (0.5 + flake.depth) - flake.vx) * Math.min(1, dt * 0.9);

      const sway = Math.sin(this.elapsed * (0.7 + flake.depth * 0.8) + flake.phase) * (6 + flake.depth * 22);
      flake.x += (flake.vx + sway) * dt;
      flake.y += (flake.vy + 18 + Math.pow(flake.depth, 1.5) * 74) * dt;

      if (flake.x < -24) {
        flake.x = this.width + 24;
      } else if (flake.x > this.width + 24) {
        flake.x = -24;
      }

      if (flake.y < -140 || (flake.settlesOnCaps && this.landOnCap(flake, previousY))) {
        this.flakes[i] = this.flakes[this.flakes.length - 1];
        this.flakes.pop();
        continue;
      }

      const column = this.groundColumn(flake.x);
      const ground = this.height - this.drifts[column];
      if (flake.y < ground) continue;

      this.addGroundSnow(column, 0.35 + flake.radius * 0.5);

      this.flakes[i] = this.flakes[this.flakes.length - 1];
      this.flakes.pop();
    }

    if (!this.meltingDrifts) {
      let tallest = 0;
      let total = 0;
      for (let i = 0; i < columns; i += 1) {
        tallest = Math.max(tallest, this.drifts[i]);
        total += this.drifts[i];
      }
      if (tallest >= MAX_DRIFT - 0.5 && total >= columns * MAX_DRIFT * 0.5) this.meltingDrifts = true;
    }

    if (this.meltingDrifts) {
      const melt = 22 * dt;
      let remaining = 0;
      for (let i = 0; i < columns; i += 1) {
        this.drifts[i] = Math.max(0, this.drifts[i] - melt);
        remaining += this.drifts[i];
      }
      if (remaining <= 1) this.meltingDrifts = false;
    }
  }

  private draw() {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    this.drawDrift(ctx);
    this.drawCaps(ctx);
    this.drawChunks(ctx);

    this.ensureSprites();
    const crystalSprite = this.crystalSprite;
    const flakeSprite = this.flakeSprite;

    for (const flake of this.flakes) {
      const near = flake.depth > 0.82;
      const sprite = near ? crystalSprite : flakeSprite;
      if (!sprite) continue;

      const size = flake.radius * (near ? 5.8 : 4.4);
      ctx.globalAlpha = flake.alpha;

      if (near) {
        ctx.save();
        ctx.translate(flake.x, flake.y);
        ctx.rotate(this.elapsed * 0.6 + flake.phase);
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, flake.x - size / 2, flake.y - size / 2, size, size);
      }
    }

    ctx.globalAlpha = 1;
  }

  private ensureSprites() {
    if (this.spritesDark === this.dark) return;
    this.spritesDark = this.dark;
    this.flakeSprite = this.makeSprite(false);
    this.crystalSprite = this.makeSprite(true);
  }

  private makeSprite(crystal: boolean) {
    const size = 64;
    const sprite = document.createElement("canvas");
    sprite.width = size;
    sprite.height = size;

    const ctx = sprite.getContext("2d");
    if (!ctx) return sprite;

    const center = size / 2;
    const gradient = ctx.createRadialGradient(center - 7, center - 8, 1, center, center, center);

    if (this.dark) {
      gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
      gradient.addColorStop(0.4, "rgba(255, 255, 255, 0.85)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    } else {
      gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
      gradient.addColorStop(0.45, "rgba(233, 241, 250, 0.95)");
      gradient.addColorStop(1, "rgba(186, 205, 227, 0)");
    }

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(center, center, center, 0, TAU);
    ctx.fill();

    if (!crystal) return sprite;

    ctx.strokeStyle = this.dark ? "rgba(255, 255, 255, 0.9)" : "rgba(173, 193, 216, 0.95)";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    const arm = center * 0.92;

    for (let i = 0; i < 6; i += 1) {
      const direction = (i * Math.PI) / 3;
      const endX = center + Math.cos(direction) * arm;
      const endY = center + Math.sin(direction) * arm;

      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.lineTo(endX, endY);

      for (const t of [0.55, 0.78]) {
        const branchX = center + Math.cos(direction) * arm * t;
        const branchY = center + Math.sin(direction) * arm * t;
        for (const spread of [-0.5, 0.5]) {
          const branchDirection = direction + spread;
          ctx.moveTo(branchX, branchY);
          ctx.lineTo(
            branchX + Math.cos(branchDirection) * arm * 0.22,
            branchY + Math.sin(branchDirection) * arm * 0.22,
          );
        }
      }
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.beginPath();
    ctx.arc(center, center, 2.6, 0, TAU);
    ctx.fill();

    return sprite;
  }

  private drawCaps(ctx: CanvasRenderingContext2D) {
    for (const cap of this.caps) {
      const snow = this.capSnow.get(cap);
      if (!snow || snow.totalDepth <= 0.2) continue;
      ctx.drawImage(
        this.getCapSprite(cap, snow),
        cap.x - CAP_PADDING,
        cap.y - CAP_BASE,
        cap.width + CAP_PADDING * 2,
        CAP_HEIGHT,
      );
    }
  }

  private drawChunks(ctx: CanvasRenderingContext2D) {
    if (this.chunks.length === 0) return;
    const sprite = (this.chunkSprite ??= this.makeChunkSprite());

    for (let i = this.chunks.length - 1; i >= 0; i -= 1) {
      const chunk = this.chunks[i];
      const age = this.elapsed - chunk.releaseAt;
      if (age < 0) continue;

      const x = chunk.x + chunk.vx * age;
      const y = chunk.y + chunk.vy * age + 260 * age * age;
      const scale = Math.max(0.5, 1 - age * 0.3);
      const width = chunk.width * scale;
      const height = chunk.height * scale;
      const column = this.groundColumn(x);
      if (y + height / 2 >= this.height - this.drifts[column]) {
        if (x >= 0 && x <= this.width) this.addGroundSnow(column, chunk.height * 0.18);
        this.chunks.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(chunk.spin * age);
      ctx.drawImage(sprite, -width / 2, -height / 2, width, height);
      ctx.restore();
    }
  }

  private groundColumn(x: number) {
    const columns = this.drifts.length;
    return Math.min(columns - 1, Math.max(0, Math.floor((x / this.width) * columns)));
  }

  private addGroundSnow(column: number, amount: number) {
    if (this.drifts[column] >= MAX_DRIFT) return;
    this.drifts[column] = Math.min(MAX_DRIFT, this.drifts[column] + amount);
    const spread = amount * 0.3;
    if (column > 0) this.drifts[column - 1] = Math.min(MAX_DRIFT, this.drifts[column - 1] + spread);
    if (column < this.drifts.length - 1) {
      this.drifts[column + 1] = Math.min(MAX_DRIFT, this.drifts[column + 1] + spread);
    }
  }

  private makeChunkSprite() {
    const sprite = document.createElement("canvas");
    sprite.width = 40;
    sprite.height = 40;
    const ctx = sprite.getContext("2d");
    if (!ctx) return sprite;

    const shading = ctx.createRadialGradient(13, 11, 2, 22, 22, 22);
    shading.addColorStop(0, "#fff");
    shading.addColorStop(0.64, "#e9f3fd");
    shading.addColorStop(1, "#99afca");
    ctx.fillStyle = shading;
    ctx.beginPath();
    ctx.moveTo(3, 23);
    ctx.bezierCurveTo(1, 16, 7, 16, 9, 10);
    ctx.bezierCurveTo(12, 2, 25, 2, 28, 8);
    ctx.bezierCurveTo(32, 12, 39, 12, 37, 23);
    ctx.bezierCurveTo(40, 30, 29, 36, 22, 35);
    ctx.bezierCurveTo(16, 37, 5, 34, 3, 23);
    ctx.fill();
    return sprite;
  }

  private getCapSurface(cap: SnowCap, snow: CapSnow) {
    if (snow.surface?.width === cap.width) return snow.surface;

    const path = new Path2D();
    const left = CAP_PADDING + CAP_INSET;
    const span = cap.width - CAP_INSET * 2;
    const depths = snow.depths;
    const step = span / (depths.length - 1);

    // Round the crest and the overhang independently so gaps can open in the snow.
    path.moveTo(left, CAP_BASE);
    for (let i = 1; i < depths.length; i += 1) {
      path.quadraticCurveTo(
        left + (i - 1) * step,
        CAP_BASE - depths[i - 1],
        left + (i - 0.5) * step,
        CAP_BASE - (depths[i - 1] + depths[i]) * 0.5,
      );
    }
    path.lineTo(left + span, CAP_BASE);
    for (let i = depths.length - 2; i >= 0; i -= 1) {
      path.quadraticCurveTo(
        left + (i + 1) * step,
        CAP_BASE + depths[i + 1] * CAP_OVERHANG,
        left + (i + 0.5) * step,
        CAP_BASE + (depths[i + 1] + depths[i]) * CAP_OVERHANG * 0.5,
      );
    }
    path.closePath();
    snow.surface = { width: cap.width, path };
    return snow.surface;
  }

  private getCapSprite(cap: SnowCap, snow: CapSnow) {
    const surface = this.getCapSurface(cap, snow);
    const cached = surface.raster;
    const dpr = this.dpr;
    if (cached?.dpr === dpr && cached.dark === this.dark) return cached.sprite;

    const sprite = document.createElement("canvas");
    const width = cap.width + CAP_PADDING * 2;
    sprite.width = Math.round(width * dpr);
    sprite.height = Math.round(CAP_HEIGHT * dpr);
    surface.raster = { sprite, dpr, dark: this.dark };

    const ctx = sprite.getContext("2d");
    if (!ctx) return sprite;
    ctx.scale(sprite.width / width, sprite.height / CAP_HEIGHT);

    const shading = ctx.createLinearGradient(0, CAP_BASE - 15, 0, CAP_BASE + 5);
    shading.addColorStop(0, "#fff");
    shading.addColorStop(0.38, "#f7fbff");
    shading.addColorStop(0.62, "#e8f1fa");
    shading.addColorStop(0.82, "#c4d5e8");
    shading.addColorStop(1, this.dark ? "#849db9" : "#a3b7d0");
    ctx.fillStyle = shading;
    ctx.shadowColor = this.dark ? "rgba(0, 0, 0, 0.55)" : "rgba(28, 47, 72, 0.30)";
    ctx.shadowBlur = 4 * dpr;
    ctx.shadowOffsetY = 2.5 * dpr;
    ctx.fill(surface.path);

    ctx.shadowColor = "transparent";
    ctx.clip(surface.path);
    // Keep the grain fixed as the surface grows or loses snow.
    let seed = snow.seed;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const left = CAP_PADDING + CAP_INSET;
    const span = cap.width - CAP_INSET * 2;
    for (let x = left + 8; x < left + span; x += 18 + random() * 30) {
      const y = CAP_BASE - 5 - random() * 6;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 14);
      glow.addColorStop(0, "rgba(255, 255, 255, 0.7)");
      glow.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 14, y - 14, 28, 28);
    }
    for (let i = 0; i < span * 1.35; i += 1) {
      const x = left + random() * span;
      const y = CAP_BASE - 14 + random() * 19;
      const size = 0.35 + random() * 0.85;
      ctx.fillStyle = i % 3 === 0 ? "rgba(105, 135, 169, 0.22)" : "rgba(255, 255, 255, 0.75)";
      ctx.fillRect(x, y, size, size);
    }

    return sprite;
  }

  private drawDrift(ctx: CanvasRenderingContext2D) {
    const columns = this.drifts.length;
    if (columns < 2) return;

    let tallest = 0;
    for (let i = 0; i < columns; i += 1) tallest = Math.max(tallest, this.drifts[i]);
    if (tallest < 0.5) return;

    ctx.beginPath();
    ctx.moveTo(0, this.height);
    ctx.lineTo(0, this.height - this.drifts[0]);

    let previousX = 0;
    let previousY = this.height - this.drifts[0];
    for (let i = 1; i < columns; i += 1) {
      const x = (i / (columns - 1)) * this.width;
      const y = this.height - this.drifts[i];
      const midX = (previousX + x) / 2;
      const midY = (previousY + y) / 2;
      ctx.quadraticCurveTo(previousX, previousY, midX, midY);
      previousX = x;
      previousY = y;
    }
    ctx.quadraticCurveTo(previousX, previousY, this.width, previousY);
    ctx.lineTo(this.width, this.height);
    ctx.closePath();

    ctx.fillStyle = this.dark ? "rgba(248, 252, 255, 0.92)" : "rgba(238, 244, 252, 1)";
    ctx.fill();
    ctx.strokeStyle = this.dark ? "rgba(255, 255, 255, 0.5)" : "rgba(203, 216, 232, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
