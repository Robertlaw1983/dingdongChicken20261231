// WorkBuddy 状态桥接层（可插拔事件源）
// 只消费“状态”，不读取对话正文。
//
// [Target 4] 三种模式：
//   mode: 'manual'     托盘菜单 / 全局快捷键，开发期先落地
//   mode: 'http-ws'    本地 HTTP/WebSocket 端口，外部 POST { state, toolName?, ts }
//   mode: 'file-watch' 监听 data/status.json，内容同上
//
// ⚠️ 待确认：WorkBuddy 实际会暴露什么状态事件、以哪种方式对接。
//   实现前先与用户确认，不假设 WorkBuddy 有官方事件 API。
//   桥接层与状态机解耦，换模式不影响桌宠渲染。
//
// 输出：把 BridgeEvent 推给渲染进程状态机（通过 webContents.send 或 IPC）。
import type { BridgeEvent } from '../shared/types'

export function startBridge(onEvent: (e: BridgeEvent) => void): void {
  // TODO(Target 4): 按 settings.bridge.mode 启动对应监听器
  void onEvent
}
