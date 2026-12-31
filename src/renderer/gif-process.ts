// GIF 纯函数处理：按 disposal 合成帧、编码透明 GIF。不依赖 DOM，便于单独测试。
import type { ParsedFrame, ParsedGif } from 'gifuct-js'
import { GIFEncoder, applyPalette, quantize } from 'gifenc'

export interface CompositedGif {
  frames: Uint8ClampedArray[]
  delays: number[]
  width: number
  height: number
}

function drawPatch(
  canvas: Uint8ClampedArray,
  width: number,
  height: number,
  frame: ParsedFrame,
): void {
  const { left, top, width: pw, height: ph } = frame.dims
  for (let y = 0; y < ph; y++) {
    const dy = top + y
    if (dy < 0 || dy >= height) continue
    for (let x = 0; x < pw; x++) {
      const dx = left + x
      if (dx < 0 || dx >= width) continue
      const si = (y * pw + x) * 4
      if (frame.patch[si + 3] === 0) continue
      const di = (dy * width + dx) * 4
      canvas[di] = frame.patch[si]
      canvas[di + 1] = frame.patch[si + 1]
      canvas[di + 2] = frame.patch[si + 2]
      canvas[di + 3] = frame.patch[si + 3]
    }
  }
}

function clearRect(
  canvas: Uint8ClampedArray,
  width: number,
  height: number,
  dims: ParsedFrame['dims'],
): void {
  for (let y = dims.top; y < dims.top + dims.height; y++) {
    if (y < 0 || y >= height) continue
    for (let x = dims.left; x < dims.left + dims.width; x++) {
      if (x < 0 || x >= width) continue
      const i = (y * width + x) * 4
      canvas[i] = 0
      canvas[i + 1] = 0
      canvas[i + 2] = 0
      canvas[i + 3] = 0
    }
  }
}

/** 按 GIF disposal 规则把 patch 帧合成为全尺寸 RGBA 帧。 */
export function compositeGif(gif: ParsedGif, frames: ParsedFrame[]): CompositedGif {
  const width = gif.lsd.width
  const height = gif.lsd.height
  const canvas = new Uint8ClampedArray(width * height * 4)
  const outputs: Uint8ClampedArray[] = []
  let previousDisposal = 0
  let previousDims: ParsedFrame['dims'] | null = null
  let snapshot: Uint8ClampedArray | null = null

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]
    if (i > 0) {
      if (previousDisposal === 2) {
        if (previousDims) clearRect(canvas, width, height, previousDims)
        else canvas.fill(0)
      } else if (previousDisposal === 3 && snapshot) {
        canvas.set(snapshot)
      }
    }
    if (frame.disposalType === 3) snapshot = new Uint8ClampedArray(canvas)
    drawPatch(canvas, width, height, frame)
    outputs.push(new Uint8ClampedArray(canvas))
    previousDisposal = frame.disposalType
    previousDims = frame.dims
  }

  return {
    frames: outputs,
    delays: frames.map((f) => f.delay || 100),
    width,
    height,
  }
}

/** 把处理后的 RGBA 帧编码成带 1-bit 透明通道的动画 GIF。 */
export function encodeGif(
  frames: Uint8ClampedArray[],
  delays: number[],
  width: number,
  height: number,
): Uint8Array {
  const gif = GIFEncoder()
  for (let i = 0; i < frames.length; i++) {
    const palette = quantize(frames[i], 256, {
      format: 'rgba4444',
      oneBitAlpha: true,
      clearAlpha: true,
    })
    const index = applyPalette(frames[i], palette, 'rgba4444')
    const transparentIndex = palette.findIndex((c) => c.length > 3 && c[3] === 0)
    gif.writeFrame(index, width, height, {
      palette,
      delay: delays[i] ?? 100,
      repeat: 0,
      dispose: 2,
      transparent: transparentIndex >= 0,
      transparentIndex: Math.max(0, transparentIndex),
    })
  }
  gif.finish()
  return gif.bytes()
}
