// 外部气泡窗口：小体积桌宠（scale ≤ 0.7）时，气泡显示在桌宠本体之外的透明副窗口
import { BrowserWindow, app, screen } from 'electron'
import path from 'node:path'
import { IPC } from '../shared/types'
import { getPetWindow } from './window'

let bubble: BrowserWindow | null = null
let pendingText: string | null = null

function createBubbleWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 320,
    height: 120,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  // 完全鼠标穿透：不挡桌宠拖动，也不拦底下窗口
  win.setIgnoreMouseEvents(true)
  win.setAlwaysOnTop(true, 'screen-saver')

  // 页面首次加载完成时补发缓冲文案，避免 send 早于监听器注册而丢失
  win.webContents.once('did-finish-load', () => {
    if (pendingText !== null && !win.isDestroyed()) {
      win.webContents.send(IPC.BUBBLE_TEXT_EVENT, pendingText)
      pendingText = null
    }
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && rendererUrl) {
    win.loadURL(`${rendererUrl}/bubble.html`)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/bubble.html'))
  }
  return win
}

/** 把气泡定位到桌宠正上方居中；上方空间不够则放下方，并限制在屏幕内 */
function positionBubble(win: BrowserWindow): void {
  const pet = getPetWindow()
  if (!pet) return
  const bounds = pet.getBounds()
  const px = bounds.x, py = bounds.y, pw = bounds.width, ph = bounds.height
  const size = win.getSize()
  const bw = size[0], bh = size[1]
  const display = screen.getPrimaryDisplay().workAreaSize

  let x = px + Math.round((pw - bw) / 2)
  let y = py - bh - 8
  if (y < 4) y = py + ph + 8
  x = Math.max(4, Math.min(x, display.width - bw - 4))
  y = Math.max(4, Math.min(y, display.height - bh - 4))
  win.setPosition(x, y)
}

/** 显示外部气泡（文案 + 跟随桌宠定位） */
export function showBubbleWindow(text: string): void {
  if (!bubble || bubble.isDestroyed()) {
    pendingText = text
    bubble = createBubbleWindow()
  } else if (bubble.webContents.isLoading()) {
    pendingText = text
  } else {
    bubble.webContents.send(IPC.BUBBLE_TEXT_EVENT, text)
  }
  positionBubble(bubble)
  if (!bubble.isVisible()) bubble.show()
}

export function hideBubbleWindow(): void {
  if (bubble && !bubble.isDestroyed() && bubble.isVisible()) bubble.hide()
}

/** 桌宠移动时，若气泡可见则跟随 */
export function syncBubblePosition(): void {
  if (bubble && !bubble.isDestroyed() && bubble.isVisible()) positionBubble(bubble)
}
