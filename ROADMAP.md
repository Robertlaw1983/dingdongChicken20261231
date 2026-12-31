# HY娘桌宠 · 分阶段路线图

原则：**一次只实现一个 Target**，每个 Target 都有明确验收标准。不跳步、不一次性铺开。

---

## Target 0 — 项目骨架 ✅ 已完成

建立目录结构、`package.json`、`tsconfig.json`、共用类型、README、ROADMAP、各模块 TODO 骨架。
不安装依赖、不实现功能。

## Target 1 — 最小可运行 Electron 透明桌宠窗口 ✅ 已完成

- `npm install` 安装依赖（Electron 33 / electron-vite / TS）
  - 国内网络需加 `--registry=https://registry.npmmirror.com`，并设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
- `scripts/dev.mjs`：清掉 WorkBuddy 终端的 `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS`，否则 Electron 会退化成 Node 进程
- 主进程禁用硬件加速，适配无 GPU 的远程桌面/沙箱会话
- 主进程创建无边框、透明、置顶窗口（`window.ts`）
- preload 用 `contextBridge` 暴露安全 API（`ipc.ts` + `preload/index.ts`）
- 渲染进程加载**叮咚鸡主立绘**（不再是占位图）
- 叮咚鸡 6 张透明底图注册进 `library.ts`，按 7 态切换
- 支持鼠标拖动窗口、右键菜单切状态/重置/退出、左键单击切 idle/done
- **验收**：`npm run typecheck` 与 `npm run build` 通过；`npm run dev` 可启动桌宠

## Target 2 — 2D 形象导入与去背景 ✅ 已完成

- [x] `store.ts`：读写 userData 下的 `settings.json`（含位置持久化、当前形象切换）
- [x] `library.ts`：内置叮咚鸡注册 + 扫描 userData/pets 下的用户形象 + `file://` URL 解析
- [x] 导入入口：文件拖到桌宠，或右键「导入形象…」打开系统文件选择框
- [x] `background-removal.ts`：边缘颜色采样 + 洪水填充 + alpha 渐变 + 3x3 羽化 + 去色边
- [x] `importer.ts`：原图/去背景并排预览，容差滑块实时重算，确认后落盘
- [x] `gif-process.ts`：GIF 按 disposal 合成帧、逐帧去背景、重新编码透明 GIF（≤120 帧，最大边 512px）
- [x] 保存后自动切换为当前桌宠，`settings.json` 与 `meta.json` 重启仍在；右键「切换形象」可换回
- **验收**：`npm run typecheck` / `npm run build` 通过；纯函数单测（去背景 + GIF 往返）通过；`npm run dev` 正常启动

## Target 3 — 程序化动作引擎（2D 果冻变形）

- `engine/motion.ts`：呼吸、张望、转圈、蹦跶、点头、欢呼、低落、静止
- `engine/flat.ts`：图片切 40 条横切片，按高度差变形（脚不动、越往上摆越大）、透视倾斜≤14°、接触阴影
- 尊重系统“减少动画”设置
- **验收**：设置页状态按钮可逐个预览 8 种动作

## Target 4 — 状态机 + WorkBuddy 桥接

- `engine/state-machine.ts`：7 态（空闲/准备/思考/调用工具/回复中/完成/出错），状态→动作编排表
- `workbuddy-bridge.ts`：可插拔事件源
  - `manual`：托盘菜单 / 全局快捷键触发（先落地）
  - `http-ws`：本地 HTTP/WebSocket，接收外部 POST 状态事件（端口可配）
  - `file-watch`：监听本地 JSON 状态文件
  - ⚠️ **待确认**：WorkBuddy 实际会暴露什么事件、用哪种方式对接，实现前先和用户确认，不假设官方 API
- **验收**：手动触发某状态，桌宠切到对应动作；动作编排可在配置里改

## Target 5 — 对话气泡 + 腾讯混元 API

- `components/Bubble.tsx`：头顶状态气泡、点击说话的对话气泡
- `services/hunyuan.ts`：腾讯混元客户端
  - 支持 TokenHub API Key / 腾讯云 TC3 签名两种
  - 密钥仅存 `data/credentials.json`，不通过 IPC 回传渲染进程
- **验收**：点桌宠能对话，气泡显示回复；密钥不在页面/日志出现

## Target 6 — 3D 形象支持（three.js + glb）

- `engine/gltf.ts`：three.js 渲染 glb，接触阴影
- `library.ts`：glb 自动减面压缩、导入截图生成封面
- 3D 与 2D 共用 Target 3 的动作表
- **验收**：导入一个 glb 能渲染并做动作

## Target 7 — 设置面板与持久化

- `components/SettingsPanel.tsx`：图鉴卡片、拖放导入确认、位置/大小/透明度、动作编排、深浅色
- 配置全部落 `data/settings.json`，重启保留
- **验收**：改完设置重启，全部生效

## Target 8 — 打包发布与 HY娘素材接入

- electron-builder 打 Windows NSIS 安装包
- 叮咚鸡已作为内置形象接入；HY娘立绘待接入（需用户先确定用哪个画师版本），写清署名与非商用声明
- **验收**：生成可运行 exe，桌宠可加载 HY娘形象

---

## 设计约束（贯穿所有 Target）

1. 不读、不存 WorkBuddy / 任何 AI 的对话正文，只消费状态。
2. 密钥只存本机，不回传页面，不进日志。
3. 形象素材署名与非商用限制必须在 NOTICE 中保留。
4. 工作目录 `data/` 加入 `.gitignore`，不提交个人数据。
