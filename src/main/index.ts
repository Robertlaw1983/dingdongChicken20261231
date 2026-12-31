// 主进程启动与装配
import { app } from 'electron'
import path from 'node:path'
import { createPetWindow, getPetWindow } from './window'
import { registerIpc, setBridgeSink } from './ipc'
import { setNoticeSink, startNoticeWatcher, stopNoticeWatcher } from './notice-watcher'
import { startScheduleRefresher, stopScheduleRefresher } from './schedule'
import { initLaunchAtLogin } from './autostart'
import { loadSettings } from './store'
import { IPC, type BridgeEvent, type PetNoticeItem } from '../shared/types'

/** 启动欢迎词：走通知气泡链路，不写文件、不依赖 WorkBuddy 连接 */
function showWelcome(): void {
  const text = loadSettings().welcomeText?.trim()
  if (!text) return
  const item: PetNoticeItem = {
    id: `welcome-${Date.now()}`,
    source: 'system',
    message: text,
    level: 'info',
    ttlMs: 8000,
  }
  const win = getPetWindow()
  if (!win || win.isDestroyed()) return
  // 等渲染层完成首次 runtime 下发后再推，确保气泡分流与立绘都已就绪
  setTimeout(() => {
    console.log('[hy-pet] welcome:', text)
    win.webContents.send(IPC.NOTICE_EVENT, [item])
  }, 1200)
}

// 固定 userData 目录名，避免打包时 productName 变化导致设置/缓存丢失
app.setPath('userData', path.join(app.getPath('appData'), 'hy-pet'))

// 无 GPU 的桌面会话（远程桌面 / 沙箱）下 Electron 会直接退出，禁用硬件加速并切软件渲染
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-gpu')
app.commandLine.appendSwitch('disable-gpu-compositing')
app.commandLine.appendSwitch('in-process-gpu')
app.commandLine.appendSwitch('disable-gpu-sandbox')
app.commandLine.appendSwitch('no-sandbox')

app.whenReady().then(() => {
  registerIpc()
  // 手动桥接：状态由右键菜单/外部 IPC 推入，这里只做日志与转发占位
  setBridgeSink((e: BridgeEvent) => {
    console.log('[hy-pet] state:', e.state)
  })
  setNoticeSink((items) => {
    console.log('[hy-pet] notice:', items.map((i) => i.message).join(' | '))
    getPetWindow()?.webContents.send(IPC.NOTICE_EVENT, items)
  })
  createPetWindow()
  initLaunchAtLogin()
  startNoticeWatcher()
  startScheduleRefresher()
  showWelcome()
})

app.on('before-quit', () => {
  stopNoticeWatcher()
  stopScheduleRefresher()
})

app.on('window-all-closed', () => {
  // 桌宠由托盘/右键菜单控制退出，关窗不自动退出
})
