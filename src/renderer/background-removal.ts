// 纯函数：从边缘做洪水填充，把纯色/近似纯色背景变成透明，并做边缘柔化。
// 不依赖 DOM，便于单独测试。

type RGB = [number, number, number]

export interface BackgroundRemovalResult {
  data: Uint8ClampedArray
  removedPixels: number
}

function dist2(r: number, g: number, b: number, c: RGB): number {
  const dr = r - c[0]
  const dg = g - c[1]
  const db = b - c[2]
  return dr * dr + dg * dg + db * db
}

/** 从四角与四边中点取背景色，去重后作为洪水填充的种子颜色。 */
function edgeColors(data: Uint8ClampedArray, w: number, h: number): RGB[] {
  const pts: [number, number][] = [
    [0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1],
    [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1],
    [0, Math.floor(h / 2)], [w - 1, Math.floor(h / 2)],
  ]
  const result: RGB[] = []
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue
    const i = (y * w + x) * 4
    if (data[i + 3] < 16) continue
    const c: RGB = [data[i], data[i + 1], data[i + 2]]
    if (!result.some((old) => dist2(c[0], c[1], c[2], old) < 24 * 24)) result.push(c)
  }
  return result
}

function hasExistingTransparency(data: Uint8ClampedArray): boolean {
  let transparent = 0
  const threshold = Math.max(1, Math.floor(data.length / 4 / 200))
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250 && ++transparent > threshold) return true
  }
  return false
}

/** 从图像边缘出发，只把与边缘连通的近背景色像素标为 1。 */
function buildBackgroundMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  tolerance: number,
  colors: RGB[],
): Uint8Array {
  const mask = new Uint8Array(w * h)
  const tol2 = tolerance * tolerance
  const queue: number[] = []

  const isBackground = (idx: number): boolean => {
    const i = idx * 4
    if (data[i + 3] < 16) return true
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    return colors.some((c) => dist2(r, g, b, c) <= tol2)
  }

  const push = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const idx = y * w + x
    if (mask[idx] || !isBackground(idx)) return
    mask[idx] = 1
    queue.push(idx)
  }

  for (let x = 0; x < w; x++) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 0; y < h; y++) {
    push(0, y)
    push(w - 1, y)
  }

  let head = 0
  while (head < queue.length) {
    const idx = queue[head++]
    const x = idx % w
    const y = (idx - x) / w
    push(x - 1, y)
    push(x + 1, y)
    push(x, y - 1)
    push(x, y + 1)
  }
  return mask
}

/** 把 mask 膨胀 r 像素，用来限定柔化只发生在背景交界附近。 */
function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      for (let dy = -r; dy <= r; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          out[ny * w + nx] = 1
        }
      }
    }
  }
  return out
}

export function removeSolidBackground(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  tolerance = 45,
): BackgroundRemovalResult {
  const data = new Uint8ClampedArray(src)

  // 已经是透明底的图（如项目内叮咚鸡素材）直接保留，避免误伤。
  if (hasExistingTransparency(src)) return { data, removedPixels: 0 }

  const colors = edgeColors(src, w, h)
  if (colors.length === 0) return { data, removedPixels: 0 }

  const mask = buildBackgroundMask(src, w, h, tolerance, colors)
  let removedPixels = 0
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    data[i * 4 + 3] = 0
    removedPixels++
  }
  if (removedPixels === 0) return { data, removedPixels }

  const near = dilate(mask, w, h, 2)
  const alpha = new Uint8Array(w * h)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]

  // 交界附近按与背景色的距离做 alpha 渐变，避免硬边。
  const t0 = tolerance * 0.5
  const t1 = tolerance * 1.15
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      if (mask[idx] || !near[idx]) continue
      const i = idx * 4
      let best = Infinity
      for (const c of colors) best = Math.min(best, dist2(data[i], data[i + 1], data[i + 2], c))
      const d = Math.sqrt(best)
      if (d >= t1) continue
      const a = d <= t0 ? 0 : Math.round((255 * (d - t0)) / (t1 - t0))
      data[i + 3] = Math.min(data[i + 3], a)
      alpha[idx] = data[i + 3]
    }
  }

  // 3x3 alpha 羽化，只在交界附近生效。
  const feathered = new Uint8ClampedArray(data)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      if (alpha[idx] === 255 && !near[idx]) continue
      let sum = 0
      let count = 0
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          sum += alpha[ny * w + nx]
          count++
        }
      }
      const avg = count ? sum / count : alpha[idx]
      feathered[idx * 4 + 3] = Math.round(alpha[idx] * 0.7 + avg * 0.3)
    }
  }

  // 去色边：半透明像素向邻近不透明像素的颜色靠拢。
  const out = new Uint8ClampedArray(feathered)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      const a = feathered[idx * 4 + 3]
      if (a === 0 || a >= 250) continue
      let sr = 0
      let sg = 0
      let sb = 0
      let count = 0
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const ni = (ny * w + nx) * 4
          if (feathered[ni + 3] < 250) continue
          sr += feathered[ni]
          sg += feathered[ni + 1]
          sb += feathered[ni + 2]
          count++
        }
      }
      if (!count) continue
      const i = idx * 4
      out[i] = Math.round(feathered[i] * 0.35 + (sr / count) * 0.65)
      out[i + 1] = Math.round(feathered[i + 1] * 0.35 + (sg / count) * 0.65)
      out[i + 2] = Math.round(feathered[i + 2] * 0.35 + (sb / count) * 0.65)
    }
  }

  return { data: out, removedPixels }
}
