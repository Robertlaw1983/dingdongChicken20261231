// settings.json 读写与校验（放在 userData，跨安装保留）
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function loadSettings(): AppSettings {
  const p = settingsPath()
  try {
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, 'utf-8'))
      return mergeDefaults(raw)
    }
  } catch (e) {
    console.warn('[hy-pet] 读取设置失败，使用默认值', e)
  }
  return structuredClone(DEFAULT_SETTINGS)
}

export function saveSettings(next: AppSettings): void {
  const p = settingsPath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = p + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8')
  fs.renameSync(tmp, p)
}

/** 拖拽结束后保存窗口位置 */
export function setAppearancePosition(x: number, y: number): void {
  const s = loadSettings()
  s.appearance.x = x
  s.appearance.y = y
  saveSettings(s)
}

/** 调整桌宠显示大小（0.3~2），立即写回 settings.json */
export function setAppearanceScale(scale: number): void {
  const s = loadSettings()
  s.appearance.scale = Math.min(2, Math.max(0.3, scale))
  saveSettings(s)
}

/** 切换当前桌宠，写回 settings.json，重启后仍生效 */
export function setActivePet(id: string): void {
  const s = loadSettings()
  s.activePetId = id
  saveSettings(s)
}

/** 开机自启开关，写回 settings.json */
export function setLaunchAtLogin(enabled: boolean): void {
  const s = loadSettings()
  s.launchAtLogin = enabled
  saveSettings(s)
}

function mergeDefaults(raw: Partial<AppSettings>): AppSettings {
  const d = structuredClone(DEFAULT_SETTINGS)
  return {
    ...d,
    ...raw,
    appearance: { ...d.appearance, ...(raw.appearance ?? {}) },
    motionMap: { ...d.motionMap, ...(raw.motionMap ?? {}) },
    bridge: { ...d.bridge, ...(raw.bridge ?? {}) },
    credential: { ...d.credential, ...(raw.credential ?? {}) },
  }
}
