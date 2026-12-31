// 透明置顶桌宠窗口
import { BrowserWindow, Menu, app, clipboard, dialog, screen, shell } from 'electron'
import path from 'node:path'
import { IPC, PET_BASE_SIZE, PET_STATES, type BridgeEvent, type PetState } from '../shared/types'
import { loadSettings, setActivePet, setAppearancePosition, setAppearanceScale } from './store'
import { getPet, imageUrls, listPets } from './library'
import { getWorkBuddyStatus, openWorkBuddy } from './workbuddy-launcher'
import { showBubbleWindow } from './bubble-window'
import { noticePath, writeTestNotice } from './notice-watcher'
import { getSchedule, refreshSchedule, schedulePrompt } from './schedule'
import { setLaunchAtLogin } from './store'
import { applyLaunchAtLogin, isLaunchAtLogin } from './autostart'

let win: BrowserWindow | null = null

export function createPetWindow(): BrowserWindow {
  win = new BrowserWindow({
    width: 300,
    height: 300,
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

  win.setIgnoreMouseEvents(false)
  win.setAlwaysOnTop(true, 'screen-saver')

  const settings = loadSettings()
  const { x, y, scale } = settings.appearance
  if (x >= 0 && y >= 0) win.setPosition(x, y)
  else {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize
    const size = Math.round(PET_BASE_SIZE * scale)
    win.setPosition(width - size - 20, height - size - 20)
  }
  applyPetSize(scale)

  // 有 ELECTRON_RENDERER_URL（dev 模式由 electron-vite 注入）连 dev server；
  // 否则一律加载构建好的本地页面，保证直接双击 exe / vbs 独立运行时也能显示立绘。
  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && rendererUrl) {
    win.loadURL(rendererUrl)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  win.webContents.on('context-menu', (_event, params) => {
    buildContextMenu().popup({ window: win ?? undefined, x: params.x, y: params.y })
  })
  win.once('ready-to-show', () => win?.show())
  return win
}

export function getPetWindow(): BrowserWindow | null {
  return win
}

/** 只通过窗口尺寸控制大小，渲染层不再叠加 transform，避免缩放两次 */
function applyPetSize(scale?: number): void {
  const s = scale ?? loadSettings().appearance.scale
  const size = Math.round(PET_BASE_SIZE * s)
  win?.setContentSize(size, size)
}

function resizePet(scale: number): void {
  setAppearanceScale(scale)
  applyPetSize(scale)
  sendRuntime()
}

function sendState(state: PetState): void {
  const event: BridgeEvent = { state, ts: Date.now() }
  win?.webContents.send('dpet:state', event)
}

/** 把当前运行快照推给渲染进程（导入/切换形象后立即生效） */
export function sendRuntime(id?: string | null): void {
  const settings = loadSettings()
  const petId = id ?? settings.activePetId ?? 'dingdongji'
  win?.webContents.send(IPC.RUNTIME_EVENT, {
    settings,
    activePet: getPet(petId),
    imageUrls: imageUrls(petId),
  })
}

function switchPet(id: string): void {
  setActivePet(id)
  sendRuntime(id)
}

function openImportDialog(): void {
  if (!win) return
  void dialog.showOpenDialog(win, {
    title: '选择要导入的形象图片',
    filters: [{ name: '图片（PNG/JPG/WebP/GIF/BMP）', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    properties: ['openFile'],
  }).then((result) => {
    if (!result.canceled && result.filePaths[0]) {
      win?.webContents.send(IPC.IMPORT_FILE_EVENT, result.filePaths[0])
    }
  })
}

const WORKBUDDY_MISSING_BUBBLE = '下载workbuddy，1键式集成工作流更方便'

function countLabel(n: number | null, unit: string): string {
  return n === null ? '待同步' : `${n} ${unit}`
}

/** 三个日程入口：有 WorkBuddy 就打开，未安装则弹指定气泡 */
async function openWorkBuddyOrPrompt(): Promise<void> {
  try {
    const status = await getWorkBuddyStatus()
    if (status === 'missing') {
      showBubbleWindow(WORKBUDDY_MISSING_BUBBLE)
      return
    }
    void openWorkBuddy()
  } catch {
    showBubbleWindow(WORKBUDDY_MISSING_BUBBLE)
  }
}

/** 复制刷新提示词并打开 WorkBuddy，由连接器把计数写回缓存 */
async function refreshScheduleWithWorkBuddy(): Promise<void> {
  clipboard.writeText(schedulePrompt())
  void refreshSchedule()
  try {
    const status = await getWorkBuddyStatus()
    if (status === 'missing') {
      showBubbleWindow(WORKBUDDY_MISSING_BUBBLE)
      return
    }
    void openWorkBuddy()
    showBubbleWindow('日程刷新提示词已复制，粘贴到 WorkBuddy 即可更新')
  } catch {
    showBubbleWindow(WORKBUDDY_MISSING_BUBBLE)
  }
}

function buildContextMenu(): Menu {
  const settings = loadSettings()
  const activeId = settings.activePetId ?? 'dingdongji'
  const activePet = getPet(activeId)
  const source = activePet?.source
  const sourceMenu = source && /^https?:\/\//i.test(source)
    ? { label: '素材来源', click: () => shell.openExternal(source) }
    : { label: '素材来源：本地导入', enabled: false }

  const schedule = getSchedule()
  return Menu.buildFromTemplate([
    { label: '打开 WorkBuddy', click: () => { void openWorkBuddy() } },
    {
      label: '我的日程',
      submenu: [
        {
          label: `未读 QQ 邮箱邮件：${countLabel(schedule.unreadMail, '封')}`,
          click: () => { void openWorkBuddyOrPrompt() },
        },
        {
          label: `待参加腾讯会议：${schedule.upcomingMeetings} 场`,
          click: () => { void openWorkBuddyOrPrompt() },
        },
        {
          label: `本周新增腾讯文档：${countLabel(schedule.weeklyNewDocs, '份')}`,
          click: () => { void openWorkBuddyOrPrompt() },
        },
        { type: 'separator' },
        { label: '用 WorkBuddy 刷新日程', click: () => { void refreshScheduleWithWorkBuddy() } },
      ],
    },
    { type: 'separator' },
    {
      label: '切换形象',
      submenu: listPets().map((pet) => ({
        label: pet.name,
        type: 'radio' as const,
        checked: pet.id === activeId,
        click: () => switchPet(pet.id),
      })),
    },
    { label: '导入形象…', click: openImportDialog },
    {
      label: '大小',
      submenu: [
        { label: '袖珍（30%）', type: 'radio' as const, checked: settings.appearance.scale <= 0.3, click: () => resizePet(0.3) },
        { label: '轻盈（50%）', type: 'radio' as const, checked: settings.appearance.scale > 0.3 && settings.appearance.scale <= 0.5, click: () => resizePet(0.5) },
        { label: '小巧（70%）', type: 'radio' as const, checked: settings.appearance.scale > 0.5 && settings.appearance.scale <= 0.7, click: () => resizePet(0.7) },
        { label: '稍小（85%）', type: 'radio' as const, checked: settings.appearance.scale > 0.7 && settings.appearance.scale <= 0.85, click: () => resizePet(0.85) },
        { label: '标准（100%）', type: 'radio' as const, checked: settings.appearance.scale > 0.85 && settings.appearance.scale <= 1, click: () => resizePet(1) },
        { label: '偏大（120%）', type: 'radio' as const, checked: settings.appearance.scale > 1, click: () => resizePet(1.2) },
      ],
    },
    { type: 'separator' },
    {
      label: '状态',
      submenu: PET_STATES.map((s) => ({ label: stateLabel(s), click: () => sendState(s) })),
    },
    { type: 'separator' },
    {
      label: '开机自启动',
      type: 'checkbox',
      checked: isLaunchAtLogin(),
      click: () => {
        const next = !isLaunchAtLogin()
        setLaunchAtLogin(next)
        applyLaunchAtLogin(next)
      },
    },
    { type: 'separator' },
    { label: '测试连接器提醒', click: () => { writeTestNotice() } },
    { label: '复制通知文件路径', click: () => { clipboard.writeText(noticePath()) } },
    { type: 'separator' },
    {
      label: '重置到右下角',
      click: () => {
        const { width, height } = screen.getPrimaryDisplay().workAreaSize
        const size = Math.round(PET_BASE_SIZE * settings.appearance.scale)
        win?.setPosition(width - size - 20, height - size - 20)
        setAppearancePosition(-1, -1)
      },
    },
    sourceMenu,
    { type: 'separator' },
    { label: '退出桌宠', click: () => app.quit() },
  ])
}

function stateLabel(s: PetState): string {
  const map: Record<PetState, string> = {
    idle: '空闲', preparing: '准备', thinking: '思考',
    tool: '调用工具', replying: '回复中', done: '完成', error: '出错',
  }
  return map[s]
}
