// 7 态状态机：接收 BridgeEvent，按 motionMap 切换到对应动作
// [Target 4] 实现：subscribe(BridgeEvent) -> currentState -> emit(MotionName)
import type { BridgeEvent, MotionMap, MotionName } from '../../shared/types'

export function createStateMachine(map: MotionMap) {
  // TODO(Target 4)
  void map
  return {
    push(_e: BridgeEvent): MotionName | null { return null },
    state(): string { return 'idle' },
  }
}
