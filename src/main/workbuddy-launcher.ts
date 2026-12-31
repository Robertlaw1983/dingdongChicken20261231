// 启动 / 唤回 WorkBuddy，并检测其安装与运行状态（供桌宠悬停气泡用）
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { shell } from 'electron'
import type { WorkBuddyStatus } from '../shared/types'

const execFileAsync = promisify(execFile)

function parseVersion(v: string): number[] {
  return v.split(/[.\-]/).map((part) => Number.parseInt(part, 10) || 0)
}

function compareVersion(a: string, b: string): number {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  for (let i = 0; i < Math.max(va.length, vb.length); i += 1) {
    const diff = (va[i] ?? 0) - (vb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** 按常见安装路径找 WorkBuddy 主程序，优先版本号最高的版本化 exe */
export function findWorkBuddyExe(): string | null {
  const candidates: string[] = []
  const local = process.env.LOCALAPPDATA
  if (local) {
    const root = path.join(local, 'Programs', 'WorkBuddy')
    const versionsDir = path.join(root, 'versions')
    // 优先用版本化的主程序，路径与当前运行进程一致，单实例更容易把原窗口带到前台
    if (fs.existsSync(versionsDir)) {
      const versions = fs.readdirSync(versionsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort(compareVersion)
        .reverse()
      for (const v of versions) {
        candidates.push(path.join(versionsDir, v, 'WorkBuddy-app.exe'))
      }
    }
    // 根目录的 WorkBuddy.exe 是版本无关的启动器，作为回退
    candidates.push(path.join(root, 'WorkBuddy.exe'))
  }
  const pf = process.env.ProgramFiles
  if (pf) candidates.push(path.join(pf, 'WorkBuddy', 'WorkBuddy.exe'))
  const pf86 = process.env['ProgramFiles(x86)']
  if (pf86) candidates.push(path.join(pf86, 'WorkBuddy', 'WorkBuddy.exe'))

  return candidates.find((p) => {
    try {
      return fs.statSync(p).isFile()
    } catch {
      return false
    }
  }) ?? null
}

/** 检测 WorkBuddy 是否正在运行（Windows 用 tasklist，进程名 WorkBuddy-app.exe） */
async function isWorkBuddyRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return false
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FI', 'IMAGENAME eq WorkBuddy-app.exe', '/NH'], {
      windowsHide: true,
      timeout: 3000,
    })
    return /WorkBuddy-app\.exe/i.test(stdout)
  } catch {
    return false
  }
}

/** 供悬停气泡判断：未安装 → missing；已安装未运行 → ready；运行中 → running */
export async function getWorkBuddyStatus(): Promise<WorkBuddyStatus> {
  const exe = findWorkBuddyExe()
  if (!exe) return 'missing'
  return (await isWorkBuddyRunning()) ? 'running' : 'ready'
}

export interface LaunchResult {
  ok: boolean
  exe?: string
  error?: string
}

/** 启动 WorkBuddy；若已有单实例在运行，Electron 通常会把原窗口带到前台 */
export async function openWorkBuddy(): Promise<LaunchResult> {
  const exe = findWorkBuddyExe()
  if (!exe) {
    return { ok: false, error: '未找到 WorkBuddy 安装位置' }
  }
  const error = await shell.openPath(exe)
  if (error) return { ok: false, exe, error }
  return { ok: true, exe }
}
