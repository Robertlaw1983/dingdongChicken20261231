// 程序化动作（2D/3D 共用命名）
// [Target 3] breathe / look / turn / hop / nod / cheer / sad / still
// 每个动作输出一组变换参数（位移、缩放、倾角、切片相位），由 flat/gltf 渲染器消费
export interface MotionFrame {
  dx: number
  dy: number
  scaleX: number
  scaleY: number
  tilt: number
  phase: number
}

// TODO(Target 3): export function sampleMotion(name: MotionName, t: number): MotionFrame
