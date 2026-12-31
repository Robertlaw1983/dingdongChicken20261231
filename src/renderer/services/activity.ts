// 事件源 → 状态：订阅 preload 暴露的 onState，转成 BridgeEvent 推给状态机
// [Target 4] 桥接层三种模式统一在这里归一化
import type { BridgeEvent } from '../../shared/types'

export function subscribeActivity(cb: (e: BridgeEvent) => void): () => void {
  // TODO(Target 4)
  void cb
  return () => {}
}
