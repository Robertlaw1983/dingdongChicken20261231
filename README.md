# HY娘桌宠（hy-pet）

一只运行在桌面的独立桌宠框架；当前内置形象是**叮咚鸡**，HY娘（腾讯混元社区的拟人化二创形象）留到 Target 8 接入。

借鉴 `dsh-dpet` 的分层思路（前后端分离、7 态状态机、2D 果冻变形 + 3D glb 双渲染、本地形象库、密钥不回传），但**不绑定 DSH 插件环境**，而是做成**独立 Electron 桌面应用**，状态源与对话后端面向 **WorkBuddy** 适配。

> 重要：HY娘是社区非官方二创形象，素材多为 CC BY-NC-SA、非商用；叮咚鸡形象源自网络迷因与 AI 生成图，也仅供个人非商用。本项目仅作个人学习与本地桌宠用途，接入素材时必须保留原作者署名，不得商用、不得转授权。详见 `src/assets/pets/hy-chan/README.md` 与 `src/assets/pets/dingdongji/README.md`。

## 快速启动（不依赖 WorkBuddy）

叮咚鸡是独立 Electron 应用，**无需打开 WorkBuddy** 即可运行：

- **双击桌面图标（推荐）**：桌面上的 `叮咚鸡.lnk` 显示 2D 扁平鸡图标，双击即在桌面显示桌宠，无需打开 WorkBuddy、无需命令行。若桌面还没有它，在项目目录执行 `node scripts/gen-lnk.cjs` 即可生成（自动定位项目根，clone 到任意位置都能用）。
- **项目内启动器**：`启动叮咚鸡桌宠.vbs` 同样可双击运行；它用绝对路径指向项目，复制到任何位置都能用。（桌面 `叮咚鸡.lnk` 指向的就是它。）
- **底层原理**：启动器静默调用项目内已安装的 Electron（`node_modules/electron/dist/electron.exe`）加载构建产物 `out/main/index.js`，所以依赖项目目录存在、`npm install` 与 `npm run build` 已完成。

> 关于单文件 exe：项目保留了 electron-builder 的便携版打包配置（`npm run dist`），但在本机的安全策略下，打包工具在 `dist` 目录写入/重命名 exe 的動作被拦截，因此无法在此环境产出单文件 exe。改用 vbs 启动器达到同样的"双击即用"效果。换一台没有该限制机器时，可直接 `npm run dist` 生成免安装 exe。

启动后桌宠会弹出欢迎词气泡：**“楼上的下来搞盒蒜，我是你的桌宠叮咚鸡”**。

### 开机自启动

- 默认**已开启**。打包版首次运行会把自身注册进 Windows 登录项，开机自动显示桌宠。
- 右键桌宠 →「开机自启动」复选框可随时开/关；设置保存在 `%APPDATA%\hy-pet\settings.json` 的 `launchAtLogin`。
- 欢迎词可在同一文件的 `welcomeText` 字段修改；设为 `""` 则不弹欢迎词。

> 便携版说明：exe 运行时会把程序解压到临时目录，`launchAtLogin` 会记录你实际双击的那个 exe 路径，确保重启后登录项仍指向有效文件。请固定 exe 的存放位置（例如放桌面），不要启动后移动或删除它。

## 定位与边界

- **独立运行**：`npm run dev` 直接起一个无边框、透明、置顶的 Electron 窗口，桌宠浮在桌面上，不依赖任何宿主软件进程。
- **面向 WorkBuddy**：桌宠的“工作状态”来自一个可插拔的桥接层（`workbuddy-bridge`），当前提供：
  - `manual`：开发期用托盘菜单 / 快捷键手动触发 7 种状态；
  - `http-ws`：本地 HTTP/WebSocket 端口，供 WorkBuddy 侧（技能 / 自动化 / 本地脚本）POST 状态事件；
  - `file-watch`：监听一个本地 JSON 状态文件，配合 WorkBuddy 自动化写入。
  - 具体接哪种、WorkBuddy 实际暴露什么事件，留到 Target 4 再确认，不预先假设官方 API。
- **不读取对话正文**：与 dsh-dpet 一致，桌宠只消费“状态”（思考/工具/完成/出错），不读、不存聊天内容。

## 技术栈

- Electron 33 + electron-vite 2（主进程 / preload / 渲染进程三段式）
- TypeScript 5.7
- three.js（3D 形象，Target 6）
- 2D 渲染：Canvas 切片 + 程序化变形（不引入额外动画库）
- 形象导入：Canvas 洪水填充去背景 + gifuct-js / gifenc 逐帧 GIF 处理

## 目录结构

```
hy-pet/
├── README.md                     本文件
├── ROADMAP.md                    分阶段目标（Target 0~8）
├── package.json
├── tsconfig.json
├── .gitignore
├── src/
│   ├── main/                     主进程（Electron）
│   │   ├── index.ts              启动与装配
│   │   ├── window.ts             透明置顶窗口       [Target 1]
│   │   ├── ipc.ts                IPC 通道与校验     [Target 1]
│   │   ├── store.ts              settings.json 读写 [Target 2]
│   │   ├── library.ts            本地形象库         [Target 2]
│   │   ├── notice-watcher.ts     连接器通知文件监听
│   │   ├── schedule.ts           “我的日程”快照与 tmeet CLI
│   │   └── workbuddy-bridge.ts   状态桥接层         [Target 4]
│   ├── preload/
│   │   └── index.ts              contextBridge 安全暴露 [Target 1]
│   ├── shared/
│   │   └── types.ts              前后端共用类型（已完成）
│   ├── types/
│   │   └── gifenc.d.ts           第三方库类型补丁
│   └── renderer/
│       ├── index.html
│       ├── main.ts               渲染进程入口
│       ├── api.ts                IPC 封装（占位）
│       ├── importer.ts           导入面板与预览确认   [Target 2]
│       ├── background-removal.ts 纯函数：边缘洪水填充去背景 [Target 2]
│       ├── gif-process.ts        纯函数：GIF 合成/编码 [Target 2]
│       ├── engine/
│       │   ├── state-machine.ts  7 态状态机
│       │   ├── motion.ts         程序化动作
│       │   ├── flat.ts           2D 渲染（果冻变形）
│       │   └── gltf.ts           3D 渲染（three.js）
│       ├── components/
│       │   ├── FloatingPet.tsx   悬浮桌宠
│       │   ├── Bubble.tsx        状态/对话气泡
│       │   └── SettingsPanel.tsx 设置面板
│       ├── services/
│       │   ├── activity.ts       事件源 → 状态
│       │   └── hunyuan.ts        腾讯混元客户端（密钥仅本机）
│       └── styles.css
├── data/                         运行时数据（settings、形象库，gitignore）
│   └── pets/dingdongji/           叮咚鸡运行时素材副本
├── src/assets/pets/dingdongji/    叮咚鸡立绘 + 5 动作图 + 授权说明
└── src/assets/pets/hy-chan/       HY娘素材与署名说明（待接入）
```

## 当前进度

- [x] Target 0：项目骨架（目录、配置、类型、文档）
- [x] Target 1：最小可运行窗口（叮咚鸡已作为内置形象接入）
- [x] Target 2：形象导入与去背景（拖放/右键导入、并排预览、GIF 逐帧、重启保留）
- [x] 连接器通知文件桥（QQ邮箱 / 腾讯会议 / 腾讯文档 → 桌宠气泡）
- [ ] Target 3：2D 果冻变形动作引擎
- [ ] Target 4：状态机 + WorkBuddy 桥接
- [ ] Target 5：对话气泡 + 混元 API
- [ ] Target 6：3D glb 支持
- [ ] Target 7：设置面板与持久化
- [ ] Target 8：打包与 HY娘素材接入

## 运行

```bash
npm install --registry=https://registry.npmmirror.com
npm run dev
```

`npm run dev` 走 `scripts/dev.mjs`，会清掉 WorkBuddy 终端里的 `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS`；主进程也禁用了硬件加速，适配无 GPU 的远程桌面/沙箱会话。

**鼠标悬停在桌宠上**：自动随机播放一个俏皮动作（蹦跳、挤压、歪头、转圈、摇头、欢呼，约 0.5~0.9 秒），并冒出对话气泡说明 WorkBuddy 状态——已安装未运行「我是叮咚鸡，workbuddy已准备好」／运行中「我是叮咚鸡，workbuddy随时等候您的任务」／未找到安装「我是叮咚鸡，workbuddy不在，我好寂寞啊~~~」。鼠标移开气泡收起。

**气泡位置随体积分流**：体积 ≤70%（袖珍/轻盈/小巧）时，气泡显示在叮咚鸡本体之外——由一个独立透明气泡窗口贴在桌宠正上方（上方空间不足则放下方），鼠标完全穿透、不妨碍拖动，拖桌宠时气泡跟随；体积 >70%（稍小/标准/偏大）时，气泡直接显示在叮咚鸡本体上。

**双击**桌宠或**右键菜单 →「打开 WorkBuddy」**：启动 / 切回 WorkBuddy；拖动超过 4px 不会误触发。跟随系统「减少动态效果」设置时自动关闭变形动画。右键菜单另有切换形象、导入形象、调整大小、切状态、重置位置、退出。

右键「大小」共 6 档：袖珍（30%）、轻盈（50%）、小巧（70%）、稍小（85%）、标准（100%）、偏大（120%），选择后立即生效并持久化。

## WorkBuddy 连接器通知

桌宠会每 1.5 秒检查一个本地通知文件，把 WorkBuddy 自动化 / 连接器的摘要弹成气泡。当前已接的三个连接器是 **QQ邮箱、腾讯会议、腾讯文档**；这条链路不依赖 WorkBuddy 官方桌宠事件接口。

通知文件路径（Windows）：

```text
C:\Users\Administrator\AppData\Roaming\hy-pet\pet-notice.json
```

右键桌宠 →「复制通知文件路径」可拿到实际路径；→「测试连接器提醒」会写入三条示例通知。

文件格式：

```json
{
  "version": 1,
  "updatedAt": "2026-12-13T02:00:00+08:00",
  "items": [
    {
      "id": "mail-1",
      "source": "qq-mail",
      "title": "QQ邮箱",
      "message": "有 3 封未读邮件等你处理",
      "level": "info",
      "ttlMs": 6000
    },
    {
      "id": "meeting-1",
      "source": "tmeet",
      "title": "腾讯会议",
      "message": "10:00 有一场产品评审会",
      "level": "success"
    },
    {
      "id": "docs-1",
      "source": "tencent-docs",
      "title": "腾讯文档",
      "message": "周报文档有 2 处新评论",
      "level": "warning"
    }
  ]
}
```

- `level` 支持 `info` / `success` / `warning`，分别触发点头 / 欢呼 / 摇头动作。
- 每次最多取 5 条排队逐条显示，单条默认停留 6 秒；`ttlMs` 可设 1500~60000。
- 重启桌宠时已有的旧通知不会重播。
- 体积 ≤70% 时通知气泡走桌宠外部的透明窗口；>70% 时显示在桌宠本体上。

给 WorkBuddy 自动化用的提示词示例：

```text
读取 QQ邮箱未读数量、腾讯会议今日日程、腾讯文档最近更新，
把摘要写入 C:\Users\Administrator\AppData\Roaming\hy-pet\pet-notice.json，
格式按 {"version":1,"items":[{"source":"...","title":"...","message":"...","level":"info"}]}，
先写 .tmp 再重命名覆盖，不要编造没有查到的内容。
```

## 我的日程

右键桌宠 →「我的日程」子菜单包含三项：

- **未读 QQ 邮箱邮件**：读本地日程缓存的 `unreadMail`，未同步时显示「待同步」；
- **待参加腾讯会议**：用本机 CLI `tmeet meeting list --format json` 实时统计，没会写 `0`，每 5 分钟自动刷新；
- **本周新增腾讯文档**：读缓存的 `weeklyNewDocs`，统计基期是**周日 00:00:00 到随后周六 23:59:59**，包含周一到周五。

点击这三项都会打开 / 切回 WorkBuddy；若检测不到 WorkBuddy 安装，则弹气泡：

```text
下载workbuddy，1键式集成工作流更方便
```

缓存文件路径：

```text
C:\Users\Administrator\AppData\Roaming\hy-pet\pet-schedule.json
```

格式示例：

```json
{
  "unreadMail": 3,
  "weeklyNewDocs": 2,
  "updatedAt": "2026-12-13T02:30:00+08:00",
  "weekStart": "2026-12-13",
  "weekEnd": "2026-12-19"
}
```

右键「我的日程 → 用 WorkBuddy 刷新日程」会把统计提示词复制到剪贴板并打开 WorkBuddy；把提示词粘贴进去后，已连接的连接器会把计数写回上面的缓存，桌宠下次右键即可看到更新。

## 导入形象

两种方式：
1. 把 PNG / JPG / WebP / GIF / BMP 直接拖到桌宠上；
2. 右键 →「导入形象…」选择文件。

面板会并排显示原图和去背景结果，容差滑块实时重算；确认后保存到 `userData/pets/<id>/` 并自动切换为该桌宠，重启仍在。右键「切换形象」可回到叮咚鸡或其他导入形象。

- 去背景只处理**从边缘连通的纯色/近似纯色区域**，对已经透明或以人物为主、背景复杂的图可能无效；这不是通用 AI 抠图。
- GIF 会逐帧合成、去背景、重新编码为透明 GIF，最多 120 帧，最大边缩到 512px。
- 导入素材的版权由用户自行确认，meta 中默认写入“本地导入，版权由用户自行确认”。

说“实现 Target N”即可逐步推进。

## 开源协议与版权

本项目**代码**采用 **GNU General Public License v3.0（GPL-3.0-only）**，完整条款见仓库根目录 [`LICENSE`](LICENSE)。

Copyright (C) 2026 Robert Law

你可以自由使用、修改、分发本项目的代码，也可以商用，但**必须**：

- 保留上述版权声明与 `LICENSE` 全文；
- 任何修改版都要标明「已修改」及修改日期；
- 分发时以**同样的 GPL-3.0** 授权整个作品（含源码），不得改为闭源许可。

> **重要：代码协议不覆盖美术素材。** `data/pets/`、`src/assets/pets/` 下的形象图片、`data/sfx/` 下的音效与 `data/tts/*.npz` 音色模板属于**第三方素材**：叮咚鸡形象源自网络迷因与 AI 生成图，HY娘为社区非官方二创形象，多为 CC BY-NC-SA / 非商用授权。它们**不适用 GPL 的商用许可**，只能用于个人学习与非商业用途，使用时须保留原作者署名，不得商用、不得转授权。
>
> 也就是说：你可以自由复用本项目的 Electron 桌宠框架代码，但要把内置形象换成你自己有权使用的素材。导入素材的版权由使用者自行确认。

本项目按 GPL-3.0 第 15、16 条**不提供任何担保**，作者不承担使用后果责任。
