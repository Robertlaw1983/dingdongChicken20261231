// “我的日程”快照：会议数用本机 tmeet CLI 实时取，邮件/文档数由 WorkBuddy 写入本地缓存
import { app } from 'electron'
import { exec } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execAsync = promisify(exec)
const REFRESH_MS = 5 * 60 * 1000

interface ScheduleCache {
  unreadMail?: number
  weeklyNewDocs?: number
  updatedAt?: string
  weekStart?: string
  weekEnd?: string
}

export interface ScheduleSnapshot {
  unreadMail: number | null
  upcomingMeetings: number
  weeklyNewDocs: number | null
  cacheUpdatedAt: string | null
  refreshedAt: string
  meetingSource: 'tmeet-cli' | 'error'
}

let snapshot: ScheduleSnapshot = {
  unreadMail: null,
  upcomingMeetings: 0,
  weeklyNewDocs: null,
  cacheUpdatedAt: null,
  refreshedAt: '',
  meetingSource: 'tmeet-cli',
}
let timer: NodeJS.Timeout | null = null

export function schedulePath(): string {
  return path.join(app.getPath('userData'), 'pet-schedule.json')
}

function readCache(): ScheduleCache {
  try {
    const p = schedulePath()
    if (!fs.existsSync(p)) return {}
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8')) as ScheduleCache
    const valid = (v: unknown): v is number =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0
    return {
      unreadMail: valid(raw.unreadMail) ? raw.unreadMail : undefined,
      weeklyNewDocs: valid(raw.weeklyNewDocs) ? raw.weeklyNewDocs : undefined,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      weekStart: typeof raw.weekStart === 'string' ? raw.weekStart : undefined,
      weekEnd: typeof raw.weekEnd === 'string' ? raw.weekEnd : undefined,
    }
  } catch (e) {
    console.warn('[hy-pet] 读取日程缓存失败', e)
    return {}
  }
}

/** 用本机 tmeet CLI 查询待开始/进行中的会议数量（没有会返回 0） */
async function countMeetings(): Promise<number> {
  try {
    const { stdout } = await execAsync('tmeet meeting list --format json', {
      timeout: 20000,
      windowsHide: true,
    })
    const text = stdout.trim()
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end < start) return 0
    const parsed = JSON.parse(text.slice(start, end + 1)) as {
      data?: { meeting_number?: number; remaining?: number; meetings?: unknown[] }
    }
    const data = parsed.data ?? {}
    if (typeof data.meeting_number === 'number') return data.meeting_number
    if (Array.isArray(data.meetings)) return data.meetings.length
    if (typeof data.remaining === 'number') return data.remaining
    return 0
  } catch (e) {
    console.warn('[hy-pet] tmeet 查询会议失败，按 0 处理', e)
    snapshot = { ...snapshot, meetingSource: 'error' }
    return 0
  }
}

export async function refreshSchedule(): Promise<ScheduleSnapshot> {
  const cache = readCache()
  const upcomingMeetings = await countMeetings()
  snapshot = {
    unreadMail: cache.unreadMail ?? null,
    upcomingMeetings,
    weeklyNewDocs: cache.weeklyNewDocs ?? null,
    cacheUpdatedAt: cache.updatedAt ?? null,
    refreshedAt: new Date().toISOString(),
    meetingSource: 'tmeet-cli',
  }
  console.log('[hy-pet] schedule snapshot:', JSON.stringify(snapshot))
  return snapshot
}

export function getSchedule(): ScheduleSnapshot {
  return snapshot
}

export function startScheduleRefresher(): void {
  void refreshSchedule()
  if (timer) clearInterval(timer)
  timer = setInterval(() => { void refreshSchedule() }, REFRESH_MS)
}

export function stopScheduleRefresher(): void {
  if (timer) clearInterval(timer)
  timer = null
}

/** 给“用 WorkBuddy 刷新日程”用的提示词，复制到剪贴板后打开 WorkBuddy */
export function schedulePrompt(): string {
  return [
    '请用已连接的 QQ邮箱、腾讯会议、腾讯文档统计“我的日程”，并把结果写入本地文件',
    `${schedulePath()}。`,
    '统计口径：未读 QQ 邮箱邮件数；待参加腾讯会议数量（没有写 0，可用本机 tmeet CLI）；',
    '本周新增腾讯文档数量，统计基期为周日 00:00 到随后周六 23:59:59，包含周一到周五。',
    '文件格式：{"unreadMail":数字,"weeklyNewDocs":数字,"updatedAt":"ISO时间","weekStart":"YYYY-MM-DD","weekEnd":"YYYY-MM-DD"}。',
    '先写 .tmp 再重命名覆盖；查不到的项目写 0 并在回复中说明，不要编造。',
  ].join('\n')
}
