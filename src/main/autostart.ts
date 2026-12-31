// 开机自启动：通过 Windows「启动」文件夹里的 vbs 副本实现，不依赖 WorkBuddy，也不依赖是否打包。
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { loadSettings } from './store'

const STARTUP_NAME = '叮咚鸡桌宠.vbs'

/** Windows 启动文件夹路径；非 Windows 返回 null */
function startupDir(): string | null {
  if (process.platform !== 'win32') return null
  return path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
}

/** 启动器源 vbs：打包版在 resources 下，开发/独立版在项目 src 目录旁 */
function launcherSource(): string | null {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, '启动叮咚鸡桌宠.vbs')]
    : [
        path.join(app.getAppPath(), '启动叮咚鸡桌宠.vbs'),
        path.resolve(app.getAppPath(), '..', '..', '启动叮咚鸡桌宠.vbs'),
        path.join(process.cwd(), '启动叮咚鸡桌宠.vbs'),
      ]
  return candidates.find((p) => fs.existsSync(p)) ?? null
}

/** 是否在开机自启（启动文件夹里存在启动器副本） */
export function isLaunchAtLogin(): boolean {
  const dir = startupDir()
  return dir ? fs.existsSync(path.join(dir, STARTUP_NAME)) : false
}

/** 把设置里的开关同步到系统启动文件夹 */
export function applyLaunchAtLogin(enabled: boolean): boolean {
  const dir = startupDir()
  if (!dir) return false
  const target = path.join(dir, STARTUP_NAME)
  try {
    if (!enabled) {
      if (fs.existsSync(target)) fs.unlinkSync(target)
      return true
    }
    if (fs.existsSync(target)) return true
    const source = launcherSource()
    if (!source) {
      console.warn('[hy-pet] 找不到启动器源文件，无法注册开机自启')
      return false
    }
    fs.copyFileSync(source, target)
    return true
  } catch (e) {
    console.warn('[hy-pet] 设置开机自启失败', e)
    return false
  }
}

/** 启动时按已保存的设置恢复自启状态；同时用实际文件状态校正设置 */
export function initLaunchAtLogin(): boolean {
  const enabled = loadSettings().launchAtLogin
  return applyLaunchAtLogin(enabled)
}
