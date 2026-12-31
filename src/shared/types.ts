// 前后端共用的数据结构（≈ dsh-dpet 的 shared/types.ts）

/** 桌宠基准边长（窗口尺寸 = 基准 × scale） */
export const PET_BASE_SIZE = 300

/** AI / WorkBuddy 的工作状态，映射到 7 种动作 */
export type PetState =
  | 'idle'        // 空闲
  | 'preparing'   // 准备
  | 'thinking'    // 思考 / 工作中
  | 'tool'        // 调用工具
  | 'replying'    // 回复中
  | 'done'        // 完成
  | 'error'       // 出错

export const PET_STATES: PetState[] = [
  'idle', 'preparing', 'thinking', 'tool', 'replying', 'done', 'error',
]

/** 动作名（2D / 3D 共用一套） */
export type MotionName =
  | 'breathe'   // 呼吸
  | 'look'      // 张望
  | 'turn'      // 转圈 / 透视倾斜
  | 'hop'       // 蹦跶
  | 'nod'       // 点头
  | 'cheer'     // 欢呼
  | 'sad'       // 低落
  | 'still'     // 静止

export const MOTIONS: MotionName[] = [
  'breathe', 'look', 'turn', 'hop', 'nod', 'cheer', 'sad', 'still',
]

/** 形象类型 */
export type PetKind = 'flat' | 'glb'

export interface PetAssetInfo {
  id: string
  name: string
  kind: PetKind
  file: string          // 相对 data/pets/ 的文件名（主立绘）
  cover?: string        // 封面图（glb 导入时截图生成）
  author?: string       // 原作者（署名用）
  license?: string      // 许可协议
  source?: string       // 来源 URL
  builtIn?: boolean
  // 多帧：状态 -> 图片文件名（相对 data/pets/<id>/）
  frames?: Partial<Record<PetState, string>>
}

/** 桌宠运行时快照（主进程下发给渲染进程，不含密钥） */
export interface PetRuntime {
  settings: AppSettings
  activePet: PetAssetInfo | null
  /** 各图片的 data URL（不用 file://，避免 http 页面加载本地资源被拦截），key 为 PetState 或 'default' */
  imageUrls: Record<string, string>
}

/** 状态 → 动作 编排表 */
export type MotionMap = Record<PetState, MotionName>

export const DEFAULT_MOTION_MAP: MotionMap = {
  idle: 'breathe',
  preparing: 'look',
  thinking: 'nod',
  tool: 'hop',
  replying: 'turn',
  done: 'cheer',
  error: 'sad',
}

/** 位置与外观 */
export interface AppearanceConfig {
  x: number             // 屏幕坐标 或 -1 表示右下角
  y: number
  scale: number         // 0.3 ~ 2
  opacity: number       // 0.3 ~ 1
  lookAtMouse: boolean
  reduceMotion: boolean // 尊重系统“减少动画”
}

/** 桥接事件源配置 */
export interface BridgeConfig {
  mode: 'manual' | 'http-ws' | 'file-watch'
  port?: number                 // http-ws 模式
  statusFile?: string           // file-watch 模式
}

/** 混元密钥配置（只存本机，不回传页面） */
export interface CredentialConfig {
  provider: 'tokenhub' | 'cloud' | 'none'
  // 实际密钥由主进程写入 data/credentials.json，不进入此结构下发渲染进程
}

export interface AppSettings {
  activePetId: string | null
  motionMap: MotionMap
  appearance: AppearanceConfig
  bridge: BridgeConfig
  credential: CredentialConfig
  theme: 'light' | 'dark' | 'system'
  launchAtLogin: boolean   // 开机自启动
  welcomeText: string      // 启动欢迎词
}

export const DEFAULT_SETTINGS: AppSettings = {
  activePetId: null,
  motionMap: { ...DEFAULT_MOTION_MAP },
  appearance: {
    x: -1, y: -1, scale: 0.85, opacity: 1,
    lookAtMouse: false, reduceMotion: false,
  },
  bridge: { mode: 'manual', port: 17321, statusFile: 'data/status.json' },
  credential: { provider: 'none' },
  theme: 'system',
  launchAtLogin: true,
  welcomeText: '楼上的下来搞盒蒜，我是你的桌宠叮咚鸡',
}

/** 桥接层收到的原始事件（只含状态，不含对话正文） */
export interface BridgeEvent {
  state: PetState
  toolName?: string     // 仅工具名，不含参数/内容
  ts: number
}

/** WorkBuddy 安装/运行状态，用于桌宠悬停气泡文案 */
export type WorkBuddyStatus =
  | 'ready'    // 已安装但未运行
  | 'running'  // 正在运行
  | 'missing'  // 未找到安装（可能被删）

/** 连接器通知的语气，决定气泡动作与停留时长 */
export type PetNoticeLevel = 'info' | 'success' | 'warning'

/** 一条来自 WorkBuddy 自动化/连接器的通知 */
export interface PetNoticeItem {
  id?: string
  source?: string          // qq-mail / tmeet / tencent-docs / automation 等
  title?: string
  message: string
  level?: PetNoticeLevel
  ttlMs?: number           // 气泡停留毫秒数，默认 6000
}

/** 通知文件格式：data 目录下 pet-notice.json */
export interface PetNoticeFile {
  version: 1
  updatedAt?: string
  items: PetNoticeItem[]
}

/** IPC 通道名 */
export const IPC = {
  GET_SETTINGS: 'dpet:get-settings',
  SET_SETTINGS: 'dpet:set-settings',
  LIST_PETS: 'dpet:list-pets',
  IMPORT_PET: 'dpet:import-pet',
  SET_STATE: 'dpet:set-state',
  CHAT: 'dpet:chat',
  GET_CREDENTIAL_STATUS: 'dpet:credential-status',
  SET_CREDENTIAL: 'dpet:set-credential',
  READ_IMAGE: 'dpet:read-image',
  SWITCH_PET: 'dpet:switch-pet',
  MODAL_SIZE: 'dpet:modal-size',
  RUNTIME_EVENT: 'dpet:runtime',
  IMPORT_FILE_EVENT: 'dpet:import-file',
  OPEN_WORKBUDDY: 'dpet:open-workbuddy',
  WB_STATUS: 'dpet:wb-status',
  BUBBLE_SHOW: 'dpet:bubble-show',       // 渲染层 → 主进程：显示外部气泡
  BUBBLE_HIDE: 'dpet:bubble-hide',       // 渲染层 → 主进程：隐藏外部气泡
  BUBBLE_TEXT_EVENT: 'dpet:bubble-text',  // 主进程 → 气泡窗口：文案
  NOTICE_EVENT: 'dpet:notice',            // 主进程 → 渲染层：连接器/自动化通知
  GET_NOTICE_PATH: 'dpet:get-notice-path',       // 通知文件路径（便于自动化写入）
  WRITE_TEST_NOTICE: 'dpet:write-test-notice',   // 右键测试用
  SET_LAUNCH_AT_LOGIN: 'dpet:set-launch-at-login', // 开机自启开关
  GET_LAUNCH_AT_LOGIN: 'dpet:get-launch-at-login',
} as const

/** 导入形象时渲染进程交给主进程的已处理结果 */
export interface ImportPetPayload {
  dataUrl: string          // data:image/png;base64,... 或 data:image/gif;base64,...
  name: string
  fileName: string
  author?: string
  license?: string
  source?: string
}

export interface ImportPetResult {
  ok: boolean
  runtime?: PetRuntime
  error?: string
}
