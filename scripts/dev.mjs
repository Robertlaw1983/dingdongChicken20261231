// WorkBuddy 终端里默认带 ELECTRON_RUN_AS_NODE=1 和 NODE_OPTIONS，
// 会让 electron-vite 启动的 Electron 退化成 Node 进程（require('electron').app 为 undefined）。
// 用这个启动器显式清掉这两个变量，保证 npm run dev 在任何终端都能正常起桌宠。
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
delete env.NODE_OPTIONS

const child = spawn(
  process.execPath,
  [path.join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), 'dev'],
  { cwd: root, env, stdio: 'inherit' },
)

child.on('exit', (code) => process.exit(code ?? 0))
child.on('error', (err) => {
  console.error('[hy-pet] 启动失败:', err)
  process.exit(1)
})
