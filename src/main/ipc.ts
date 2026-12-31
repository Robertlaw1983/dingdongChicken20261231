// IPC 通道注册（仅本机窗口）
import { app, ipcMain, screen } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  IPC,
  PET_BASE_SIZE,
  type AppSettings,
  type BridgeEvent,
  type ImportPetPayload,
  type ImportPetResult,
  type PetAssetInfo,
  type PetRuntime,
} from '../shared/types'
import { loadSettings, saveSettings, setActivePet, setAppearancePosition, setLaunchAtLogin } from './store'
import { applyLaunchAtLogin, isLaunchAtLogin } from './autostart'
import { getPet, imageUrls, listPets, runtimeRoot } from './library'
import { getPetWindow } from './window'
import { getWorkBuddyStatus, openWorkBuddy } from './workbuddy-launcher'
import { hideBubbleWindow, showBubbleWindow, syncBubblePosition } from './bubble-window'
import { noticePath, writeTestNotice } from './notice-watcher'

let stateHandler: ((e: BridgeEvent) => void) | null = null

export function setBridgeSink(fn: (e: BridgeEvent) => void): void {
  stateHandler = fn
}

function runtimeSnapshot(petId?: string | null): PetRuntime {
  const settings = loadSettings()
  const id = petId ?? settings.activePetId ?? 'dingdongji'
  return {
    settings,
    activePet: getPet(id),
    imageUrls: imageUrls(id),
  }
}

const IMAGE_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
}

function makePetId(name: string): string {
  const base = name.trim().toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'pet'
  return `custom-${base}-${Date.now().toString(36)}`
}

export function registerIpc(): void {
  ipcMain.handle(IPC.GET_SETTINGS, () => loadSettings())

  ipcMain.handle(IPC.SET_SETTINGS, (_e, next: AppSettings) => {
    saveSettings(next)
    return { ok: true }
  })

  ipcMain.handle(IPC.LIST_PETS, () => listPets())

  ipcMain.handle('dpet:get-runtime', (_e, petId: string | null) => runtimeSnapshot(petId))

  ipcMain.handle(IPC.SWITCH_PET, (_e, id: string) => {
    if (!getPet(id)) return null
    setActivePet(id)
    return runtimeSnapshot(id)
  })

  // 右键菜单选中本地文件后，读成 dataURL 交给渲染进程做预览/去背景。
  ipcMain.handle(IPC.READ_IMAGE, (_e, filePath: string) => {
    const ext = path.extname(filePath).toLowerCase()
    const mime = IMAGE_MIMES[ext]
    if (!mime) throw new Error(`不支持的图片格式：${ext || '无扩展名'}`)
    const buf = fs.readFileSync(filePath)
    if (buf.length > 40 * 1024 * 1024) throw new Error('图片超过 40MB，请先压缩')
    return `data:${mime};base64,${buf.toString('base64')}`
  })

  // 保存渲染进程已经去好背景的 PNG/GIF，并切换为当前桌宠。
  ipcMain.handle(IPC.IMPORT_PET, (_e, payload: ImportPetPayload): ImportPetResult => {
    try {
      const match = /^data:image\/(png|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(payload.dataUrl)
      if (!match) throw new Error('只接受处理后的 PNG 或 GIF 数据')
      const ext = match[1] as 'png' | 'gif'
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64')
      if (!buffer.length) throw new Error('图片数据为空')
      if (buffer.length > 40 * 1024 * 1024) throw new Error('图片超过 40MB')

      const id = makePetId(payload.name)
      const dir = path.join(runtimeRoot(), id)
      fs.mkdirSync(dir, { recursive: true })
      const file = `pet.${ext}`
      fs.writeFileSync(path.join(dir, file), buffer)

      const meta: PetAssetInfo = {
        id,
        name: payload.name.trim() || '导入形象',
        kind: 'flat',
        file,
        cover: file,
        author: payload.author || '本地导入',
        license: payload.license || '版权由用户自行确认',
        source: payload.source || `local:${payload.fileName}`,
        builtIn: false,
      }
      fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf-8')

      setActivePet(id)
      return { ok: true, runtime: runtimeSnapshot(id) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })

  // 导入面板比较大，临时放大窗口；关闭后还原到桌宠尺寸。
  ipcMain.handle(IPC.MODAL_SIZE, (_e, open: boolean) => {
    const win = getPetWindow()
    if (!win) return
    const display = screen.getPrimaryDisplay().workAreaSize
    if (open) {
      const w = Math.min(900, display.width - 40)
      const h = Math.min(640, display.height - 40)
      win.setContentSize(w, h)
      win.setPosition(Math.max(0, display.width - w - 24), Math.max(0, display.height - h - 24))
    } else {
      const s = loadSettings().appearance.scale
      const size = Math.round(PET_BASE_SIZE * s)
      const [x, y] = win.getPosition()
      win.setContentSize(size, size)
      win.setPosition(
        Math.max(0, Math.min(x, display.width - size)),
        Math.max(0, Math.min(y, display.height - size)),
      )
    }
  })

  ipcMain.handle(IPC.SET_STATE, (_e, state: string) => {
    const event: BridgeEvent = { state: state as BridgeEvent['state'], ts: Date.now() }
    stateHandler?.(event)
    getPetWindow()?.webContents.send('dpet:state', event)
    return { ok: true }
  })

  ipcMain.handle('dpet:drag-move', (_e, x: number, y: number) => {
    getPetWindow()?.setPosition(Math.round(x), Math.round(y))
    syncBubblePosition()
  })

  ipcMain.handle('dpet:drag-end', (_e, x: number, y: number) => {
    setAppearancePosition(Math.round(x), Math.round(y))
  })

  ipcMain.handle(IPC.OPEN_WORKBUDDY, () => openWorkBuddy())

  ipcMain.handle(IPC.WB_STATUS, () => getWorkBuddyStatus())

  ipcMain.handle(IPC.BUBBLE_SHOW, (_e, text: string) => {
    showBubbleWindow(String(text ?? ''))
  })

  ipcMain.handle(IPC.BUBBLE_HIDE, () => {
    hideBubbleWindow()
  })

  ipcMain.handle(IPC.GET_NOTICE_PATH, () => noticePath())

  ipcMain.handle(IPC.WRITE_TEST_NOTICE, () => writeTestNotice())

  ipcMain.handle(IPC.GET_LAUNCH_AT_LOGIN, () => isLaunchAtLogin())

  ipcMain.handle(IPC.SET_LAUNCH_AT_LOGIN, (_e, enabled: boolean) => {
    const next = Boolean(enabled)
    setLaunchAtLogin(next)
    const applied = applyLaunchAtLogin(next)
    return { ok: true, enabled: next, applied }
  })

  ipcMain.handle('dpet:quit', () => {
    app.quit()
  })
}
