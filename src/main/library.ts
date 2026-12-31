// 本地形象库：内置叮咚鸡 + 用户导入
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { PetAssetInfo, PetState } from '../shared/types'

/** 打包后从 resources/assets 读；开发/独立运行期从项目 src/assets 读 */
function assetsRoot(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, 'assets', 'pets')
  // 独立运行（直接 electron 加载 out/main/index.js）时 getAppPath() 可能指向 out/main，
  // 需要从候选路径里找到真正含素材的 src/assets/pets。
  const candidates = [
    path.join(app.getAppPath(), 'src', 'assets', 'pets'),
    path.join(process.cwd(), 'src', 'assets', 'pets'),
    path.resolve(app.getAppPath(), '..', '..', 'src', 'assets', 'pets'),
  ]
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]
}

export function runtimeRoot(): string {
  return path.join(app.getPath('userData'), 'pets')
}

const DINGDONGJI: PetAssetInfo = {
  id: 'dingdongji',
  name: '叮咚鸡',
  kind: 'flat',
  file: '01_主立绘_正面.png',
  cover: '01_主立绘_正面.png',
  license: 'AI 生成，个人非商用；形象源自网络迷因',
  source: 'https://www.wikiwand.com/zh/articles/叮咚鸡',
  builtIn: true,
  frames: {
    idle: '01_主立绘_正面.png',
    preparing: '06_动作_点头.png',
    thinking: '02_动作_思考.png',
    tool: '03_动作_蹦跶.png',
    replying: '06_动作_点头.png',
    done: '04_动作_欢呼.png',
    error: '05_动作_低落.png',
  },
}

/** 内置叮咚鸡的文件所在目录（优先运行时库，其次源码素材） */
export function petDir(id: string): string {
  const runtime = path.join(runtimeRoot(), id)
  if (fs.existsSync(runtime)) return runtime
  return path.join(assetsRoot(), id)
}

export function listPets(): PetAssetInfo[] {
  const result: PetAssetInfo[] = [DINGDONGJI]
  // 用户导入的形象（data/pets 下的目录）
  const root = runtimeRoot()
  if (fs.existsSync(root)) {
    for (const name of fs.readdirSync(root)) {
      if (name === 'dingdongji') continue
      const dir = path.join(root, name)
      if (!fs.statSync(dir).isDirectory()) continue
      const meta = path.join(dir, 'meta.json')
      if (fs.existsSync(meta)) {
        try {
          result.push(JSON.parse(fs.readFileSync(meta, 'utf-8')) as PetAssetInfo)
        } catch (e) {
          console.warn('[hy-pet] 跳过损坏的形象元数据', name, e)
        }
      }
    }
  }
  return result
}

export function getPet(id: string): PetAssetInfo | null {
  return listPets().find((p) => p.id === id) ?? null
}

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
}

// 图片转 data URL 后按 mtime+size 缓存，避免每次状态切换都重复 base64 编码
const dataUrlCache = new Map<string, { stamp: string; url: string }>()

function toDataUrl(filePath: string): string | null {
  try {
    const stat = fs.statSync(filePath)
    const stamp = `${stat.mtimeMs}:${stat.size}`
    const cached = dataUrlCache.get(filePath)
    if (cached && cached.stamp === stamp) return cached.url
    const mime = MIME[path.extname(filePath).toLowerCase()]
    if (!mime) return null
    const url = `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`
    dataUrlCache.set(filePath, { stamp, url })
    return url
  } catch (e) {
    console.warn('[hy-pet] 无法读取形象图片', filePath, e)
    return null
  }
}

/**
 * 返回某形象各状态对应的 data URL，key 含 'default' 与各 PetState。
 * 注意：不能给渲染进程传 file:// URL——渲染页在 http://localhost:5173 下，
 * Chromium 默认禁止从 http 页面加载本地 file:// 资源，会显示破图 + alt 文字。
 */
export function imageUrls(id: string): Record<string, string> {
  const pet = getPet(id)
  if (!pet) return {}
  const dir = petDir(id)
  const out: Record<string, string> = {}
  const fallback = toDataUrl(path.join(dir, pet.file))
  if (fallback) out.default = fallback
  if (pet.frames) {
    for (const [state, file] of Object.entries(pet.frames) as [PetState, string][]) {
      const url = toDataUrl(path.join(dir, file))
      if (url) out[state] = url
    }
  }
  return out
}
