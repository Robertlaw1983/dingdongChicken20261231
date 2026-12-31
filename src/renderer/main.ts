// 渲染进程入口：加载当前形象、按状态切图、拖放导入、接收形象切换
import './styles.css'
import type { PetNoticeItem, PetNoticeLevel, PetRuntime, PetState, WorkBuddyStatus } from '../shared/types'
import { openImporter, openImporterFromFile } from './importer'

const root = document.getElementById('pet-root')!
const api = window.petApi

let runtime: PetRuntime | null = null
let currentState: PetState = 'idle'
let clickAnimating = false
let hovering = false
let noticeActive = false
let noticeTimer: number | null = null
const noticeQueue: PetNoticeItem[] = []

// 鼠标悬停随机播放的俏皮动作：对应一张已有动作图 + 一段 CSS 变形
const HOVER_ACTIONS: Array<{ state: PetState; cls: string; ms: number }> = [
  { state: 'tool',     cls: 'act-hop',    ms: 720 },
  { state: 'idle',     cls: 'act-squish', ms: 560 },
  { state: 'thinking', cls: 'act-tilt',   ms: 760 },
  { state: 'idle',     cls: 'act-spin',   ms: 820 },
  { state: 'error',    cls: 'act-shake',  ms: 520 },
  { state: 'done',     cls: 'act-cheer',  ms: 880 },
]

const WB_BUBBLE: Record<WorkBuddyStatus, string> = {
  ready: '我是叮咚鸡，workbuddy已准备好',
  running: '我是叮咚鸡，workbuddy随时等候您的任务',
  missing: '我是叮咚鸡，workbuddy不在，我好寂寞啊~~~',
}

const img = document.createElement('img')
img.className = 'pet-img'
img.alt = '桌宠'
img.draggable = false
img.addEventListener('error', () => {
  // 单张动作图坏了就退回主立绘；主立绘也坏了留 alt 文字便于发现
  const fallback = runtime?.imageUrls.default
  if (fallback && img.src !== fallback) {
    console.warn('[hy-pet] 动作图加载失败，回退主立绘', img.src)
    img.src = fallback
  } else {
    console.error('[hy-pet] 桌宠图片加载失败', img.src)
  }
})
root.appendChild(img)

const bubble = document.createElement('div')
bubble.className = 'pet-bubble'
root.appendChild(bubble)

function render(): void {
  if (!runtime) return
  const urls = runtime.imageUrls
  root.style.opacity = String(runtime.settings.appearance.opacity)
  // 动画期间图片交给动画接管；悬停期间气泡显示 WorkBuddy 状态文案
  if (!clickAnimating) {
    const src = urls[currentState] ?? urls.default
    if (src && img.src !== src) img.src = src
  }
  if (!hovering && !clickAnimating && !noticeActive) {
    bubble.textContent = bubbleText(currentState)
    bubble.classList.toggle('show', currentState !== 'idle')
  }
}

/** 体积 ≤70% 时用桌宠本体外的独立气泡窗口，>70% 时用本体气泡 */
const EXTERNAL_BUBBLE_MAX_SCALE = 0.7

function showHoverBubble(): void {
  if (noticeActive) return
  void api.getWorkBuddyStatus().then((status) => {
    if (!hovering || noticeActive) return
    const text = WB_BUBBLE[status] ?? WB_BUBBLE.ready
    const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE
    if (small) {
      // 小体积：气泡移到桌宠窗口外，本体不显示
      bubble.classList.remove('show')
      void api.showExternalBubble(text)
    } else {
      // 大体积：气泡贴在叮咚鸡身上
      void api.hideExternalBubble()
      bubble.textContent = text
      bubble.classList.add('show')
    }
  }).catch(() => {
    if (!hovering || noticeActive) return
    const text = WB_BUBBLE.ready
    const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE
    if (small) {
      bubble.classList.remove('show')
      void api.showExternalBubble(text)
    } else {
      void api.hideExternalBubble()
      bubble.textContent = text
      bubble.classList.add('show')
    }
  })
}

function noticeText(n: PetNoticeItem): string {
  return n.title ? `${n.title}：${n.message}` : n.message
}

/** 通知到达时配一个小动作，不触发悬停气泡 */
function playNoticeAction(level: PetNoticeLevel): void {
  if (!runtime || clickAnimating) return
  const cls = level === 'warning' ? 'act-shake' : level === 'success' ? 'act-cheer' : 'act-nod'
  const action = HOVER_ACTIONS.find((a) => a.cls === cls) ?? HOVER_ACTIONS[2]
  const src = runtime.imageUrls[action.state] ?? runtime.imageUrls.default
  if (src && img.src !== src) img.src = src
  clickAnimating = true
  img.classList.remove(...HOVER_ACTIONS.map((a) => a.cls))
  void img.offsetWidth
  img.classList.add(cls)
  window.setTimeout(() => {
    img.classList.remove(cls)
    clickAnimating = false
    render()
  }, action.ms)
}

/** 显示一条通知，复用本体/外部气泡分流逻辑 */
function showNotice(n: PetNoticeItem): void {
  noticeActive = true
  const text = noticeText(n)
  const small = (runtime?.settings.appearance.scale ?? 1) <= EXTERNAL_BUBBLE_MAX_SCALE
  if (small) {
    bubble.classList.remove('show')
    void api.showExternalBubble(text)
  } else {
    void api.hideExternalBubble()
    bubble.textContent = text
    bubble.classList.add('show')
  }
  playNoticeAction(n.level ?? 'info')

  if (noticeTimer !== null) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    noticeTimer = null
    noticeActive = false
    bubble.classList.remove('show')
    void api.hideExternalBubble()
    render()
    if (hovering) showHoverBubble()
    showNextNotice()
  }, n.ttlMs ?? 6000)
}

function showNextNotice(): void {
  if (noticeActive) return
  const next = noticeQueue.shift()
  if (next) showNotice(next)
}

/** 主进程推来的连接器/自动化通知，排队逐条显示，避免刷屏 */
function enqueueNotices(items: PetNoticeItem[]): void {
  if (!items.length) return
  noticeQueue.push(...items.slice(0, 5))
  if (noticeQueue.length > 12) noticeQueue.splice(0, noticeQueue.length - 12)
  if (!noticeActive) showNextNotice()
}

/** 鼠标悬停：随机播放一个俏皮动作 + 显示 WorkBuddy 状态气泡 */
function playHoverAction(): void {
  if (!runtime) return
  showHoverBubble()
  if (clickAnimating) return
  const action = HOVER_ACTIONS[Math.floor(Math.random() * HOVER_ACTIONS.length)]
  const urls = runtime.imageUrls
  const src = urls[action.state] ?? urls.default
  if (src && img.src !== src) img.src = src

  clickAnimating = true
  img.classList.remove(...HOVER_ACTIONS.map((a) => a.cls))
  // 强制回流，让连续悬停也能重新触发 CSS 动画
  void img.offsetWidth
  img.classList.add(action.cls)

  window.setTimeout(() => {
    img.classList.remove(action.cls)
    clickAnimating = false
    render()
  }, action.ms)
}

function bubbleText(s: PetState): string {
  const map: Record<PetState, string> = {
    idle: '', preparing: '稍等~', thinking: '思考鸡...',
    tool: '忙活中', replying: '叮咚！', done: '搞定啦',
    error: '出了点岔子',
  }
  return map[s]
}

function applyRuntime(next: PetRuntime): void {
  runtime = next
  currentState = 'idle'
  img.alt = next.activePet?.name ?? '桌宠'
  render()
}

function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || filePath
}

async function init(): Promise<void> {
  applyRuntime(await api.getRuntime())
  api.onState((e) => {
    currentState = e.state
    render()
  })
  api.onNotice(enqueueNotices)
  api.onRuntime(applyRuntime)
  window.addEventListener('pet:runtime', (e) => applyRuntime((e as CustomEvent<PetRuntime>).detail))
  api.onImportFile((filePath) => {
    void api.readImageFile(filePath)
      .then((url) => openImporter(url, baseName(filePath)))
      .catch((err) => window.alert(`读取图片失败：${err instanceof Error ? err.message : String(err)}`))
  })
}

// 文件拖到桌宠上直接打开导入面板
window.addEventListener('dragover', (e) => {
  e.preventDefault()
})
window.addEventListener('drop', (e) => {
  e.preventDefault()
  const file = e.dataTransfer?.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
    window.alert('请拖入 PNG / JPG / WebP / GIF / BMP 图片')
    return
  }
  openImporterFromFile(file)
})

// 手动拖动：mousedown 记录屏幕偏移，mousemove 推给主进程
let dragging = false
let moved = false
let startX = 0
let startY = 0
let offsetX = 0
let offsetY = 0

img.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return
  dragging = true
  moved = false
  startX = e.screenX
  startY = e.screenY
  offsetX = e.offsetX
  offsetY = e.offsetY
  e.preventDefault()
})

window.addEventListener('mousemove', (e) => {
  if (!dragging) return
  if (Math.abs(e.screenX - startX) > 4 || Math.abs(e.screenY - startY) > 4) moved = true
  void api.dragMove(e.screenX - offsetX, e.screenY - offsetY)
})

window.addEventListener('mouseup', (e) => {
  if (!dragging) return
  dragging = false
  api.dragEnd(e.screenX - offsetX, e.screenY - offsetY)
})

// 鼠标进入桌宠：播放随机俏皮动作 + 显示 WorkBuddy 状态气泡
img.addEventListener('mouseenter', () => {
  hovering = true
  playHoverAction()
})

// 离开桌宠：收起气泡，恢复状态文案
img.addEventListener('mouseleave', () => {
  hovering = false
  if (!noticeActive) void api.hideExternalBubble()
  render()
})

// 双击：打开 / 切回 WorkBuddy；拖动过就不触发
img.addEventListener('dblclick', () => {
  if (moved) return
  void api.openWorkBuddy().then((r) => {
    if (!r.ok) window.alert(`打开 WorkBuddy 失败：${r.error ?? '未知错误'}`)
  })
})

void init()
