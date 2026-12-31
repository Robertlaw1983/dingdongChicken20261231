// 通知文件监听：WorkBuddy 自动化/连接器把摘要写入 userData/pet-notice.json，
// 桌宠轮询读取后交给渲染层弹气泡。不依赖 WorkBuddy 官方桌宠事件接口。
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { PetNoticeItem, PetNoticeLevel } from '../shared/types'

const FILE_NAME = 'pet-notice.json'
const POLL_MS = 1500

let timer: NodeJS.Timeout | null = null
let lastStamp = ''
let primed = false
let sink: ((items: PetNoticeItem[]) => void) | null = null

export function noticePath(): string {
  return path.join(app.getPath('userData'), FILE_NAME)
}

export function setNoticeSink(fn: (items: PetNoticeItem[]) => void): void {
  sink = fn
}

function levelOf(value: unknown): PetNoticeLevel {
  return value === 'success' || value === 'warning' ? value : 'info'
}

function normalize(raw: unknown): PetNoticeItem[] {
  if (!raw || typeof raw !== 'object') return []
  const obj = raw as Record<string, unknown>
  const list = Array.isArray(obj.items) ? obj.items : []
  const out: PetNoticeItem[] = []
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue
    const it = entry as Record<string, unknown>
    const message = typeof it.message === 'string' ? it.message.trim() : ''
    if (!message) continue
    const ttl = typeof it.ttlMs === 'number' && Number.isFinite(it.ttlMs)
      ? Math.min(60000, Math.max(1500, it.ttlMs))
      : 6000
    out.push({
      id: typeof it.id === 'string' && it.id.trim() ? it.id.trim() : `${Date.now()}-${out.length}`,
      source: typeof it.source === 'string' && it.source.trim() ? it.source.trim() : 'automation',
      title: typeof it.title === 'string' && it.title.trim() ? it.title.trim() : undefined,
      message,
      level: levelOf(it.level),
      ttlMs: ttl,
    })
  }
  return out.slice(0, 5)
}

function readOnce(): void {
  const p = noticePath()
  try {
    if (!fs.existsSync(p)) {
      lastStamp = ''
      primed = true
      return
    }
    const stat = fs.statSync(p)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    if (stamp === lastStamp) return
    lastStamp = stamp
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8')) as unknown
    const items = normalize(raw)
    if (!items.length) return
    // 启动时若文件已存在，只记录快照，不把上次遗留的通知重新弹一遍
    if (!primed) {
      primed = true
      return
    }
    sink?.(items)
  } catch (e) {
    console.warn('[hy-pet] 读取通知文件失败', p, e)
  }
}

export function startNoticeWatcher(): void {
  primed = false
  lastStamp = ''
  readOnce()
  if (timer) clearInterval(timer)
  timer = setInterval(readOnce, POLL_MS)
}

export function stopNoticeWatcher(): void {
  if (timer) clearInterval(timer)
  timer = null
}

/** 右键测试：写入一条覆盖三个连接器的示例通知 */
export function writeTestNotice(): string {
  const p = noticePath()
  const now = Date.now()
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    items: [
      { id: `test-${now}`, source: 'qq-mail', title: 'QQ邮箱', message: '有 3 封未读邮件等你处理', level: 'info', ttlMs: 6000 },
      { id: `test-${now + 1}`, source: 'tmeet', title: '腾讯会议', message: '10:00 有一场产品评审会', level: 'success', ttlMs: 6000 },
      { id: `test-${now + 2}`, source: 'tencent-docs', title: '腾讯文档', message: '周报文档有 2 处新评论', level: 'warning', ttlMs: 6000 },
    ],
  }
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8')
  fs.renameSync(tmp, p)
  return p
}
