#!/bin/bash
# 双击本文件即可在 macOS 上启动叮咚鸡桌宠，无需打开 WorkBuddy、无需命令行。
# 首次使用请先授予执行权限：
#   chmod +x 启动叮咚鸡桌宠.command
# 可复制到桌面等任意位置：脚本优先在自身所在目录找程序，找不到则用 PET_HOME 环境变量指定的项目目录。

# 脚本所在目录作为项目根目录
ROOT="$(cd "$(dirname "$0")" && pwd)"
ELECTRON="$ROOT/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
ENTRY="$ROOT/out/main/index.js"

# 复制到别处运行时，允许用 PET_HOME 指定项目目录
if [ ! -x "$ELECTRON" ] && [ -n "$PET_HOME" ] && [ -x "$PET_HOME/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ]; then
  ROOT="$PET_HOME"
  ELECTRON="$ROOT/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
  ENTRY="$ROOT/out/main/index.js"
fi

if [ ! -x "$ELECTRON" ]; then
  echo "找不到 Electron：$ELECTRON"
  echo "请把本脚本放回项目根目录，或设置 PET_HOME 指向项目目录。"
  read -r -p "按回车键关闭..." _
  exit 1
fi

if [ ! -f "$ENTRY" ]; then
  echo "找不到构建产物：$ENTRY"
  echo "请在项目目录执行 npm install && npm run build"
  read -r -p "按回车键关闭..." _
  exit 1
fi

# 清理可能从其他环境继承的变量，避免 Electron 退化成 Node
unset NODE_OPTIONS ELECTRON_RUN_AS_NODE ELECTRON_RENDERER_URL

# 指定工作目录为项目根，保证素材相对路径能找到
cd "$ROOT" || exit 1

# 后台静默启动，关闭 Terminal 后桌宠继续运行；日志写入项目目录便于排查
LOG="$ROOT/pet-launch.log"
nohup "$ELECTRON" "$ENTRY" >"$LOG" 2>&1 &
echo "叮咚鸡桌宠已启动。日志：$LOG"
