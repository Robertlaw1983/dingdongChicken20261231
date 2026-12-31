// 形象导入面板：原图/去背景并排预览，支持静态图与 GIF，确认后交给主进程落盘。
import { decompressFrames, parseGIF, type ParsedFrame } from 'gifuct-js'
import { removeSolidBackground } from './background-removal'
import { compositeGif, encodeGif } from './gif-process'
import type { ImportPetPayload, PetRuntime } from '../shared/types'

interface PreviewState {
  originalUrl: string
  fileName: string
  mode: 'still' | 'gif'
  outputUrl: string
  note: string
  width: number
  height: number
}

let modal: HTMLDivElement | null = null
let originalImg: HTMLImageElement
let processedImg: HTMLImageElement
let nameInput: HTMLInputElement
let toleranceInput: HTMLInputElement
let toleranceValue: HTMLSpanElement
let noteEl: HTMLParagraphElement
let statusEl: HTMLParagraphElement
let saveBtn: HTMLButtonElement
let cancelBtn: HTMLButtonElement
let state: PreviewState | null = null
let previewToken = 0

function ensureModal(): void {
  if (modal) return
  modal = document.createElement('div')
  modal.className = 'import-overlay'
  modal.innerHTML = `
    <div class="import-panel">
      <div class="import-head">
        <h2>导入形象 · 去除背景</h2>
        <p class="import-hint">仅处理纯色/近似纯色背景，从边缘洪水填充；已有透明底的图会原样保留。</p>
      </div>
      <div class="import-previews">
        <figure><figcaption>原图</figcaption><div class="checker"><img class="import-original" alt="原图预览"></div></figure>
        <figure><figcaption>去背景后</figcaption><div class="checker"><img class="import-processed" alt="去背景预览"></div></figure>
      </div>
      <label class="import-row">
        <span>名字</span>
        <input class="import-name" type="text" maxlength="40" />
      </label>
      <label class="import-row">
        <span>背景容差 <b class="import-tol-value">45</b></span>
        <input class="import-tolerance" type="range" min="10" max="120" step="5" value="45" />
      </label>
      <p class="import-note"></p>
      <p class="import-status"></p>
      <div class="import-actions">
        <button class="import-cancel" type="button">取消</button>
        <button class="import-save" type="button">保存为桌宠</button>
      </div>
    </div>
  `
  document.body.appendChild(modal)

  originalImg = modal.querySelector('.import-original')!
  processedImg = modal.querySelector('.import-processed')!
  nameInput = modal.querySelector('.import-name')!
  toleranceInput = modal.querySelector('.import-tolerance')!
  toleranceValue = modal.querySelector('.import-tol-value')!
  noteEl = modal.querySelector('.import-note')!
  statusEl = modal.querySelector('.import-status')!
  saveBtn = modal.querySelector('.import-save')!
  cancelBtn = modal.querySelector('.import-cancel')!

  let debounce: number | undefined
  toleranceInput.addEventListener('input', () => {
    toleranceValue.textContent = toleranceInput.value
    window.clearTimeout(debounce)
    debounce = window.setTimeout(() => void updatePreview(), 180)
  })

  cancelBtn.addEventListener('click', closeImporter)
  saveBtn.addEventListener('click', () => void save())
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeImporter()
  })
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片解码失败'))
    img.src = url
  })
}

function dataUrlToArrayBuffer(url: string): ArrayBuffer {
  const base64 = url.slice(url.indexOf(',') + 1)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

function scaledSize(w: number, h: number, max: number): [number, number] {
  const ratio = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio))]
}

async function processStill(url: string, tolerance: number): Promise<Pick<PreviewState, 'outputUrl' | 'note' | 'width' | 'height'>> {
  const img = await loadImage(url)
  const [w, h] = scaledSize(img.naturalWidth, img.naturalHeight, 1024)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  const imageData = ctx.getImageData(0, 0, w, h)
  const result = removeSolidBackground(imageData.data, w, h, tolerance)
  ctx.putImageData(toImageData(result.data, w, h), 0, 0)
  const note = result.removedPixels > 0
    ? `已去除 ${result.removedPixels.toLocaleString()} 个边缘连通背景像素；边缘做了 alpha 羽化与去色边。`
    : '未检测到可去除的纯色背景（可能已是透明底，或背景不是纯色），已原样保留。'
  return { outputUrl: canvas.toDataURL('image/png'), note, width: w, height: h }
}

function toImageData(data: Uint8ClampedArray, w: number, h: number): ImageData {
  const copy = new Uint8ClampedArray(new ArrayBuffer(data.length))
  copy.set(data)
  return new ImageData(copy, w, h)
}

function cornersTransparent(frame: Uint8ClampedArray, w: number, h: number): boolean {
  const indices = [0, (w - 1) * 4, (h - 1) * w * 4, (h - 1) * w * 4 + (w - 1) * 4]
  return indices.some((i) => frame[i + 3] < 250)
}

async function processGif(url: string, tolerance: number): Promise<Pick<PreviewState, 'outputUrl' | 'note' | 'width' | 'height'>> {
  const gif = parseGIF(dataUrlToArrayBuffer(url))
  const allFrames = decompressFrames(gif, true)
  if (!allFrames.length) throw new Error('GIF 里没有可读帧')

  const MAX_FRAMES = 120
  const frames: ParsedFrame[] = allFrames.slice(0, MAX_FRAMES)
  const composited = compositeGif(gif, frames)
  const [w, h] = scaledSize(composited.width, composited.height, 512)

  const scaled: Uint8ClampedArray[] = []
  for (const frame of composited.frames) {
    const src = document.createElement('canvas')
    src.width = composited.width
    src.height = composited.height
    src.getContext('2d')!.putImageData(
      toImageData(frame, composited.width, composited.height),
      0,
      0,
    )
    const dst = document.createElement('canvas')
    dst.width = w
    dst.height = h
    const ctx = dst.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(src, 0, 0, w, h)
    scaled.push(ctx.getImageData(0, 0, w, h).data)
  }

  const alreadyTransparent = cornersTransparent(scaled[0], w, h)
  const processed = alreadyTransparent
    ? scaled
    : scaled.map((frame) => removeSolidBackground(frame, w, h, tolerance).data)

  const bytes = encodeGif(processed, composited.delays.slice(0, frames.length), w, h)
  let note = `逐帧去背景并重新编码，保留 ${frames.length} 帧动画（最大边缩到 ${w}px）。`
  if (alreadyTransparent) note = '原 GIF 已有透明背景，逐帧保留，不重复去背景。'
  if (allFrames.length > MAX_FRAMES) note += ` 原图 ${allFrames.length} 帧，已截取前 ${MAX_FRAMES} 帧。`
  return { outputUrl: bytesToDataUrl(bytes, 'image/gif'), note, width: w, height: h }
}

async function updatePreview(): Promise<void> {
  if (!state) return
  const token = ++previewToken
  const tolerance = Number(toleranceInput.value)
  statusEl.textContent = '处理中…'
  saveBtn.disabled = true
  try {
    const result = state.mode === 'gif'
      ? await processGif(state.originalUrl, tolerance)
      : await processStill(state.originalUrl, tolerance)
    if (token !== previewToken) return
    state.outputUrl = result.outputUrl
    state.note = result.note
    state.width = result.width
    state.height = result.height
    processedImg.src = result.outputUrl
    noteEl.textContent = result.note
    statusEl.textContent = `${result.width} × ${result.height}`
  } catch (e) {
    if (token !== previewToken) return
    statusEl.textContent = `处理失败：${e instanceof Error ? e.message : String(e)}`
  } finally {
    if (token === previewToken) saveBtn.disabled = false
  }
}

export function openImporter(dataUrl: string, fileName: string): void {
  ensureModal()
  const mode = /^data:image\/gif/i.test(dataUrl) || /\.gif$/i.test(fileName) ? 'gif' : 'still'
  state = {
    originalUrl: dataUrl,
    fileName,
    mode,
    outputUrl: '',
    note: '',
    width: 0,
    height: 0,
  }
  originalImg.src = dataUrl
  processedImg.removeAttribute('src')
  nameInput.value = fileName.replace(/\.[^.]+$/, '').slice(0, 40) || '导入形象'
  toleranceInput.value = '45'
  toleranceValue.textContent = '45'
  noteEl.textContent = mode === 'gif' ? 'GIF 会逐帧去背景后重新编码。' : ''
  statusEl.textContent = ''
  modal!.style.display = 'flex'
  window.petApi.setModalSize(true)
  void updatePreview()
}

export function openImporterFromFile(file: File): void {
  const reader = new FileReader()
  reader.onload = () => openImporter(String(reader.result), file.name)
  reader.onerror = () => window.alert('读取文件失败')
  reader.readAsDataURL(file)
}

function closeImporter(): void {
  previewToken++
  modal!.style.display = 'none'
  window.petApi.setModalSize(false)
  state = null
}

async function save(): Promise<void> {
  if (!state || !state.outputUrl) return
  saveBtn.disabled = true
  statusEl.textContent = '保存中…'
  try {
    const payload: ImportPetPayload = {
      dataUrl: state.outputUrl,
      name: nameInput.value.trim() || '导入形象',
      fileName: state.fileName,
      license: '本地导入，版权由用户自行确认',
      source: `local:${state.fileName}`,
    }
    const result = await window.petApi.importPet(payload)
    if (!result.ok || !result.runtime) throw new Error(result.error ?? '导入失败')
    const runtime = result.runtime as PetRuntime
    closeImporter()
    window.dispatchEvent(new CustomEvent<PetRuntime>('pet:runtime', { detail: runtime }))
  } catch (e) {
    statusEl.textContent = `保存失败：${e instanceof Error ? e.message : String(e)}`
    saveBtn.disabled = false
  }
}
