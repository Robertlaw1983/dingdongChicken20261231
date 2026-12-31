"use strict";
const electron = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const node_child_process = require("node:child_process");
const node_util = require("node:util");
const PET_BASE_SIZE = 300;
const PET_STATES = [
  "idle",
  "preparing",
  "thinking",
  "tool",
  "replying",
  "done",
  "error"
];
const DEFAULT_MOTION_MAP = {
  idle: "breathe",
  preparing: "look",
  thinking: "nod",
  tool: "hop",
  replying: "turn",
  done: "cheer",
  error: "sad"
};
const DEFAULT_SETTINGS = {
  activePetId: null,
  motionMap: { ...DEFAULT_MOTION_MAP },
  appearance: {
    x: -1,
    y: -1,
    scale: 0.85,
    opacity: 1,
    lookAtMouse: false,
    reduceMotion: false
  },
  bridge: { mode: "manual", port: 17321, statusFile: "data/status.json" },
  credential: { provider: "none" },
  theme: "system",
  launchAtLogin: true,
  welcomeText: "楼上的下来搞盒蒜，我是你的桌宠叮咚鸡"
};
const IPC = {
  GET_SETTINGS: "dpet:get-settings",
  SET_SETTINGS: "dpet:set-settings",
  LIST_PETS: "dpet:list-pets",
  IMPORT_PET: "dpet:import-pet",
  SET_STATE: "dpet:set-state",
  READ_IMAGE: "dpet:read-image",
  SWITCH_PET: "dpet:switch-pet",
  MODAL_SIZE: "dpet:modal-size",
  RUNTIME_EVENT: "dpet:runtime",
  IMPORT_FILE_EVENT: "dpet:import-file",
  OPEN_WORKBUDDY: "dpet:open-workbuddy",
  WB_STATUS: "dpet:wb-status",
  BUBBLE_SHOW: "dpet:bubble-show",
  // 渲染层 → 主进程：显示外部气泡
  BUBBLE_HIDE: "dpet:bubble-hide",
  // 渲染层 → 主进程：隐藏外部气泡
  BUBBLE_TEXT_EVENT: "dpet:bubble-text",
  // 主进程 → 气泡窗口：文案
  NOTICE_EVENT: "dpet:notice",
  // 主进程 → 渲染层：连接器/自动化通知
  GET_NOTICE_PATH: "dpet:get-notice-path",
  // 通知文件路径（便于自动化写入）
  WRITE_TEST_NOTICE: "dpet:write-test-notice",
  // 右键测试用
  SET_LAUNCH_AT_LOGIN: "dpet:set-launch-at-login",
  // 开机自启开关
  GET_LAUNCH_AT_LOGIN: "dpet:get-launch-at-login"
};
function settingsPath() {
  return path.join(electron.app.getPath("userData"), "settings.json");
}
function loadSettings() {
  const p = settingsPath();
  try {
    if (fs.existsSync(p)) {
      const raw = JSON.parse(fs.readFileSync(p, "utf-8"));
      return mergeDefaults(raw);
    }
  } catch (e) {
    console.warn("[hy-pet] 读取设置失败，使用默认值", e);
  }
  return structuredClone(DEFAULT_SETTINGS);
}
function saveSettings(next) {
  const p = settingsPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf-8");
  fs.renameSync(tmp, p);
}
function setAppearancePosition(x, y) {
  const s = loadSettings();
  s.appearance.x = x;
  s.appearance.y = y;
  saveSettings(s);
}
function setAppearanceScale(scale) {
  const s = loadSettings();
  s.appearance.scale = Math.min(2, Math.max(0.3, scale));
  saveSettings(s);
}
function setActivePet(id) {
  const s = loadSettings();
  s.activePetId = id;
  saveSettings(s);
}
function setLaunchAtLogin(enabled) {
  const s = loadSettings();
  s.launchAtLogin = enabled;
  saveSettings(s);
}
function mergeDefaults(raw) {
  const d = structuredClone(DEFAULT_SETTINGS);
  return {
    ...d,
    ...raw,
    appearance: { ...d.appearance, ...raw.appearance ?? {} },
    motionMap: { ...d.motionMap, ...raw.motionMap ?? {} },
    bridge: { ...d.bridge, ...raw.bridge ?? {} },
    credential: { ...d.credential, ...raw.credential ?? {} }
  };
}
function assetsRoot() {
  if (electron.app.isPackaged) return path.join(process.resourcesPath, "assets", "pets");
  const candidates = [
    path.join(electron.app.getAppPath(), "src", "assets", "pets"),
    path.join(process.cwd(), "src", "assets", "pets"),
    path.resolve(electron.app.getAppPath(), "..", "..", "src", "assets", "pets")
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0];
}
function runtimeRoot() {
  return path.join(electron.app.getPath("userData"), "pets");
}
const DINGDONGJI = {
  id: "dingdongji",
  name: "叮咚鸡",
  kind: "flat",
  file: "01_主立绘_正面.png",
  cover: "01_主立绘_正面.png",
  license: "AI 生成，个人非商用；形象源自网络迷因",
  source: "https://www.wikiwand.com/zh/articles/叮咚鸡",
  builtIn: true,
  frames: {
    idle: "01_主立绘_正面.png",
    preparing: "06_动作_点头.png",
    thinking: "02_动作_思考.png",
    tool: "03_动作_蹦跶.png",
    replying: "06_动作_点头.png",
    done: "04_动作_欢呼.png",
    error: "05_动作_低落.png"
  }
};
function petDir(id) {
  const runtime = path.join(runtimeRoot(), id);
  if (fs.existsSync(runtime)) return runtime;
  return path.join(assetsRoot(), id);
}
function listPets() {
  const result = [DINGDONGJI];
  const root = runtimeRoot();
  if (fs.existsSync(root)) {
    for (const name of fs.readdirSync(root)) {
      if (name === "dingdongji") continue;
      const dir = path.join(root, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      const meta = path.join(dir, "meta.json");
      if (fs.existsSync(meta)) {
        try {
          result.push(JSON.parse(fs.readFileSync(meta, "utf-8")));
        } catch (e) {
          console.warn("[hy-pet] 跳过损坏的形象元数据", name, e);
        }
      }
    }
  }
  return result;
}
function getPet(id) {
  return listPets().find((p) => p.id === id) ?? null;
}
const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp"
};
const dataUrlCache = /* @__PURE__ */ new Map();
function toDataUrl(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    const cached = dataUrlCache.get(filePath);
    if (cached && cached.stamp === stamp) return cached.url;
    const mime = MIME[path.extname(filePath).toLowerCase()];
    if (!mime) return null;
    const url = `data:${mime};base64,${fs.readFileSync(filePath).toString("base64")}`;
    dataUrlCache.set(filePath, { stamp, url });
    return url;
  } catch (e) {
    console.warn("[hy-pet] 无法读取形象图片", filePath, e);
    return null;
  }
}
function imageUrls(id) {
  const pet = getPet(id);
  if (!pet) return {};
  const dir = petDir(id);
  const out = {};
  const fallback = toDataUrl(path.join(dir, pet.file));
  if (fallback) out.default = fallback;
  if (pet.frames) {
    for (const [state, file] of Object.entries(pet.frames)) {
      const url = toDataUrl(path.join(dir, file));
      if (url) out[state] = url;
    }
  }
  return out;
}
const execFileAsync = node_util.promisify(node_child_process.execFile);
function parseVersion(v) {
  return v.split(/[.\-]/).map((part) => Number.parseInt(part, 10) || 0);
}
function compareVersion(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i += 1) {
    const diff = (va[i] ?? 0) - (vb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
function findWorkBuddyExe() {
  const candidates = [];
  const local = process.env.LOCALAPPDATA;
  if (local) {
    const root = path.join(local, "Programs", "WorkBuddy");
    const versionsDir = path.join(root, "versions");
    if (fs.existsSync(versionsDir)) {
      const versions = fs.readdirSync(versionsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(compareVersion).reverse();
      for (const v of versions) {
        candidates.push(path.join(versionsDir, v, "WorkBuddy-app.exe"));
      }
    }
    candidates.push(path.join(root, "WorkBuddy.exe"));
  }
  const pf = process.env.ProgramFiles;
  if (pf) candidates.push(path.join(pf, "WorkBuddy", "WorkBuddy.exe"));
  const pf86 = process.env["ProgramFiles(x86)"];
  if (pf86) candidates.push(path.join(pf86, "WorkBuddy", "WorkBuddy.exe"));
  return candidates.find((p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  }) ?? null;
}
async function isWorkBuddyRunning() {
  if (process.platform !== "win32") return false;
  try {
    const { stdout } = await execFileAsync("tasklist", ["/FI", "IMAGENAME eq WorkBuddy-app.exe", "/NH"], {
      windowsHide: true,
      timeout: 3e3
    });
    return /WorkBuddy-app\.exe/i.test(stdout);
  } catch {
    return false;
  }
}
async function getWorkBuddyStatus() {
  const exe = findWorkBuddyExe();
  if (!exe) return "missing";
  return await isWorkBuddyRunning() ? "running" : "ready";
}
async function openWorkBuddy() {
  const exe = findWorkBuddyExe();
  if (!exe) {
    return { ok: false, error: "未找到 WorkBuddy 安装位置" };
  }
  const error = await electron.shell.openPath(exe);
  if (error) return { ok: false, exe, error };
  return { ok: true, exe };
}
let bubble = null;
let pendingText = null;
function createBubbleWindow() {
  const win2 = new electron.BrowserWindow({
    width: 320,
    height: 120,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win2.setIgnoreMouseEvents(true);
  win2.setAlwaysOnTop(true, "screen-saver");
  win2.webContents.once("did-finish-load", () => {
    if (pendingText !== null && !win2.isDestroyed()) {
      win2.webContents.send(IPC.BUBBLE_TEXT_EVENT, pendingText);
      pendingText = null;
    }
  });
  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (!electron.app.isPackaged && rendererUrl) {
    win2.loadURL(`${rendererUrl}/bubble.html`);
  } else {
    win2.loadFile(path.join(__dirname, "../renderer/bubble.html"));
  }
  return win2;
}
function positionBubble(win2) {
  const pet = getPetWindow();
  if (!pet) return;
  const bounds = pet.getBounds();
  const px = bounds.x, py = bounds.y, pw = bounds.width, ph = bounds.height;
  const size = win2.getSize();
  const bw = size[0], bh = size[1];
  const display = electron.screen.getPrimaryDisplay().workAreaSize;
  let x = px + Math.round((pw - bw) / 2);
  let y = py - bh - 8;
  if (y < 4) y = py + ph + 8;
  x = Math.max(4, Math.min(x, display.width - bw - 4));
  y = Math.max(4, Math.min(y, display.height - bh - 4));
  win2.setPosition(x, y);
}
function showBubbleWindow(text) {
  if (!bubble || bubble.isDestroyed()) {
    pendingText = text;
    bubble = createBubbleWindow();
  } else if (bubble.webContents.isLoading()) {
    pendingText = text;
  } else {
    bubble.webContents.send(IPC.BUBBLE_TEXT_EVENT, text);
  }
  positionBubble(bubble);
  if (!bubble.isVisible()) bubble.show();
}
function hideBubbleWindow() {
  if (bubble && !bubble.isDestroyed() && bubble.isVisible()) bubble.hide();
}
function syncBubblePosition() {
  if (bubble && !bubble.isDestroyed() && bubble.isVisible()) positionBubble(bubble);
}
const FILE_NAME = "pet-notice.json";
const POLL_MS = 1500;
let timer$1 = null;
let lastStamp = "";
let primed = false;
let sink = null;
function noticePath() {
  return path.join(electron.app.getPath("userData"), FILE_NAME);
}
function setNoticeSink(fn) {
  sink = fn;
}
function levelOf(value) {
  return value === "success" || value === "warning" ? value : "info";
}
function normalize(raw) {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw;
  const list = Array.isArray(obj.items) ? obj.items : [];
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const it = entry;
    const message = typeof it.message === "string" ? it.message.trim() : "";
    if (!message) continue;
    const ttl = typeof it.ttlMs === "number" && Number.isFinite(it.ttlMs) ? Math.min(6e4, Math.max(1500, it.ttlMs)) : 6e3;
    out.push({
      id: typeof it.id === "string" && it.id.trim() ? it.id.trim() : `${Date.now()}-${out.length}`,
      source: typeof it.source === "string" && it.source.trim() ? it.source.trim() : "automation",
      title: typeof it.title === "string" && it.title.trim() ? it.title.trim() : void 0,
      message,
      level: levelOf(it.level),
      ttlMs: ttl
    });
  }
  return out.slice(0, 5);
}
function readOnce() {
  const p = noticePath();
  try {
    if (!fs.existsSync(p)) {
      lastStamp = "";
      primed = true;
      return;
    }
    const stat = fs.statSync(p);
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    if (stamp === lastStamp) return;
    lastStamp = stamp;
    const raw = JSON.parse(fs.readFileSync(p, "utf-8"));
    const items = normalize(raw);
    if (!items.length) return;
    if (!primed) {
      primed = true;
      return;
    }
    sink?.(items);
  } catch (e) {
    console.warn("[hy-pet] 读取通知文件失败", p, e);
  }
}
function startNoticeWatcher() {
  primed = false;
  lastStamp = "";
  readOnce();
  if (timer$1) clearInterval(timer$1);
  timer$1 = setInterval(readOnce, POLL_MS);
}
function stopNoticeWatcher() {
  if (timer$1) clearInterval(timer$1);
  timer$1 = null;
}
function writeTestNotice() {
  const p = noticePath();
  const now = Date.now();
  const payload = {
    version: 1,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    items: [
      { id: `test-${now}`, source: "qq-mail", title: "QQ邮箱", message: "有 3 封未读邮件等你处理", level: "info", ttlMs: 6e3 },
      { id: `test-${now + 1}`, source: "tmeet", title: "腾讯会议", message: "10:00 有一场产品评审会", level: "success", ttlMs: 6e3 },
      { id: `test-${now + 2}`, source: "tencent-docs", title: "腾讯文档", message: "周报文档有 2 处新评论", level: "warning", ttlMs: 6e3 }
    ]
  };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
  fs.renameSync(tmp, p);
  return p;
}
const execAsync = node_util.promisify(node_child_process.exec);
const REFRESH_MS = 5 * 60 * 1e3;
let snapshot = {
  unreadMail: null,
  upcomingMeetings: 0,
  weeklyNewDocs: null,
  cacheUpdatedAt: null,
  refreshedAt: "",
  meetingSource: "tmeet-cli"
};
let timer = null;
function schedulePath() {
  return path.join(electron.app.getPath("userData"), "pet-schedule.json");
}
function readCache() {
  try {
    const p = schedulePath();
    if (!fs.existsSync(p)) return {};
    const raw = JSON.parse(fs.readFileSync(p, "utf-8"));
    const valid = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
    return {
      unreadMail: valid(raw.unreadMail) ? raw.unreadMail : void 0,
      weeklyNewDocs: valid(raw.weeklyNewDocs) ? raw.weeklyNewDocs : void 0,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : void 0,
      weekStart: typeof raw.weekStart === "string" ? raw.weekStart : void 0,
      weekEnd: typeof raw.weekEnd === "string" ? raw.weekEnd : void 0
    };
  } catch (e) {
    console.warn("[hy-pet] 读取日程缓存失败", e);
    return {};
  }
}
async function countMeetings() {
  try {
    const { stdout } = await execAsync("tmeet meeting list --format json", {
      timeout: 2e4,
      windowsHide: true
    });
    const text = stdout.trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end < start) return 0;
    const parsed = JSON.parse(text.slice(start, end + 1));
    const data = parsed.data ?? {};
    if (typeof data.meeting_number === "number") return data.meeting_number;
    if (Array.isArray(data.meetings)) return data.meetings.length;
    if (typeof data.remaining === "number") return data.remaining;
    return 0;
  } catch (e) {
    console.warn("[hy-pet] tmeet 查询会议失败，按 0 处理", e);
    snapshot = { ...snapshot, meetingSource: "error" };
    return 0;
  }
}
async function refreshSchedule() {
  const cache = readCache();
  const upcomingMeetings = await countMeetings();
  snapshot = {
    unreadMail: cache.unreadMail ?? null,
    upcomingMeetings,
    weeklyNewDocs: cache.weeklyNewDocs ?? null,
    cacheUpdatedAt: cache.updatedAt ?? null,
    refreshedAt: (/* @__PURE__ */ new Date()).toISOString(),
    meetingSource: "tmeet-cli"
  };
  console.log("[hy-pet] schedule snapshot:", JSON.stringify(snapshot));
  return snapshot;
}
function getSchedule() {
  return snapshot;
}
function startScheduleRefresher() {
  void refreshSchedule();
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    void refreshSchedule();
  }, REFRESH_MS);
}
function stopScheduleRefresher() {
  if (timer) clearInterval(timer);
  timer = null;
}
function schedulePrompt() {
  return [
    "请用已连接的 QQ邮箱、腾讯会议、腾讯文档统计“我的日程”，并把结果写入本地文件",
    `${schedulePath()}。`,
    "统计口径：未读 QQ 邮箱邮件数；待参加腾讯会议数量（没有写 0，可用本机 tmeet CLI）；",
    "本周新增腾讯文档数量，统计基期为周日 00:00 到随后周六 23:59:59，包含周一到周五。",
    '文件格式：{"unreadMail":数字,"weeklyNewDocs":数字,"updatedAt":"ISO时间","weekStart":"YYYY-MM-DD","weekEnd":"YYYY-MM-DD"}。',
    "先写 .tmp 再重命名覆盖；查不到的项目写 0 并在回复中说明，不要编造。"
  ].join("\n");
}
const STARTUP_NAME = "叮咚鸡桌宠.vbs";
function startupDir() {
  if (process.platform !== "win32") return null;
  return path.join(electron.app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
}
function launcherSource() {
  const candidates = electron.app.isPackaged ? [path.join(process.resourcesPath, "启动叮咚鸡桌宠.vbs")] : [
    path.join(electron.app.getAppPath(), "启动叮咚鸡桌宠.vbs"),
    path.resolve(electron.app.getAppPath(), "..", "..", "启动叮咚鸡桌宠.vbs"),
    path.join(process.cwd(), "启动叮咚鸡桌宠.vbs")
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}
function isLaunchAtLogin() {
  const dir = startupDir();
  return dir ? fs.existsSync(path.join(dir, STARTUP_NAME)) : false;
}
function applyLaunchAtLogin(enabled) {
  const dir = startupDir();
  if (!dir) return false;
  const target = path.join(dir, STARTUP_NAME);
  try {
    if (!enabled) {
      if (fs.existsSync(target)) fs.unlinkSync(target);
      return true;
    }
    if (fs.existsSync(target)) return true;
    const source = launcherSource();
    if (!source) {
      console.warn("[hy-pet] 找不到启动器源文件，无法注册开机自启");
      return false;
    }
    fs.copyFileSync(source, target);
    return true;
  } catch (e) {
    console.warn("[hy-pet] 设置开机自启失败", e);
    return false;
  }
}
function initLaunchAtLogin() {
  const enabled = loadSettings().launchAtLogin;
  return applyLaunchAtLogin(enabled);
}
let win = null;
function createPetWindow() {
  win = new electron.BrowserWindow({
    width: 300,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.setIgnoreMouseEvents(false);
  win.setAlwaysOnTop(true, "screen-saver");
  const settings = loadSettings();
  const { x, y, scale } = settings.appearance;
  if (x >= 0 && y >= 0) win.setPosition(x, y);
  else {
    const { width, height } = electron.screen.getPrimaryDisplay().workAreaSize;
    const size = Math.round(PET_BASE_SIZE * scale);
    win.setPosition(width - size - 20, height - size - 20);
  }
  applyPetSize(scale);
  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (!electron.app.isPackaged && rendererUrl) {
    win.loadURL(rendererUrl);
  } else {
    win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
  win.webContents.on("context-menu", (_event, params) => {
    buildContextMenu().popup({ window: win ?? void 0, x: params.x, y: params.y });
  });
  win.once("ready-to-show", () => win?.show());
  return win;
}
function getPetWindow() {
  return win;
}
function applyPetSize(scale) {
  const s = scale ?? loadSettings().appearance.scale;
  const size = Math.round(PET_BASE_SIZE * s);
  win?.setContentSize(size, size);
}
function resizePet(scale) {
  setAppearanceScale(scale);
  applyPetSize(scale);
  sendRuntime();
}
function sendState(state) {
  const event = { state, ts: Date.now() };
  win?.webContents.send("dpet:state", event);
}
function sendRuntime(id) {
  const settings = loadSettings();
  const petId = id ?? settings.activePetId ?? "dingdongji";
  win?.webContents.send(IPC.RUNTIME_EVENT, {
    settings,
    activePet: getPet(petId),
    imageUrls: imageUrls(petId)
  });
}
function switchPet(id) {
  setActivePet(id);
  sendRuntime(id);
}
function openImportDialog() {
  if (!win) return;
  void electron.dialog.showOpenDialog(win, {
    title: "选择要导入的形象图片",
    filters: [{ name: "图片（PNG/JPG/WebP/GIF/BMP）", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    properties: ["openFile"]
  }).then((result) => {
    if (!result.canceled && result.filePaths[0]) {
      win?.webContents.send(IPC.IMPORT_FILE_EVENT, result.filePaths[0]);
    }
  });
}
const WORKBUDDY_MISSING_BUBBLE = "下载workbuddy，1键式集成工作流更方便";
function countLabel(n, unit) {
  return n === null ? "待同步" : `${n} ${unit}`;
}
async function openWorkBuddyOrPrompt() {
  try {
    const status = await getWorkBuddyStatus();
    if (status === "missing") {
      showBubbleWindow(WORKBUDDY_MISSING_BUBBLE);
      return;
    }
    void openWorkBuddy();
  } catch {
    showBubbleWindow(WORKBUDDY_MISSING_BUBBLE);
  }
}
async function refreshScheduleWithWorkBuddy() {
  electron.clipboard.writeText(schedulePrompt());
  void refreshSchedule();
  try {
    const status = await getWorkBuddyStatus();
    if (status === "missing") {
      showBubbleWindow(WORKBUDDY_MISSING_BUBBLE);
      return;
    }
    void openWorkBuddy();
    showBubbleWindow("日程刷新提示词已复制，粘贴到 WorkBuddy 即可更新");
  } catch {
    showBubbleWindow(WORKBUDDY_MISSING_BUBBLE);
  }
}
function buildContextMenu() {
  const settings = loadSettings();
  const activeId = settings.activePetId ?? "dingdongji";
  const activePet = getPet(activeId);
  const source = activePet?.source;
  const sourceMenu = source && /^https?:\/\//i.test(source) ? { label: "素材来源", click: () => electron.shell.openExternal(source) } : { label: "素材来源：本地导入", enabled: false };
  const schedule = getSchedule();
  return electron.Menu.buildFromTemplate([
    { label: "打开 WorkBuddy", click: () => {
      void openWorkBuddy();
    } },
    { label: "和叮咚鸡对话", click: () => {
      getPetWindow()?.webContents.send("dpet:agent-open");
    } },
    { label: "叮咚鸡桌宠设置", click: () => {
      getPetWindow()?.webContents.send("dpet:agent-settings");
    } },
    {
      label: "我的日程",
      submenu: [
        {
          label: `未读 QQ 邮箱邮件：${countLabel(schedule.unreadMail, "封")}`,
          click: () => {
            void openWorkBuddyOrPrompt();
          }
        },
        {
          label: `待参加腾讯会议：${schedule.upcomingMeetings} 场`,
          click: () => {
            void openWorkBuddyOrPrompt();
          }
        },
        {
          label: `本周新增腾讯文档：${countLabel(schedule.weeklyNewDocs, "份")}`,
          click: () => {
            void openWorkBuddyOrPrompt();
          }
        },
        { type: "separator" },
        { label: "用 WorkBuddy 刷新日程", click: () => {
          void refreshScheduleWithWorkBuddy();
        } }
      ]
    },
    { type: "separator" },
    {
      label: "切换形象",
      submenu: listPets().map((pet) => ({
        label: pet.name,
        type: "radio",
        checked: pet.id === activeId,
        click: () => switchPet(pet.id)
      }))
    },
    { label: "导入形象…", click: openImportDialog },
    {
      label: "大小",
      submenu: [
        { label: "袖珍（30%）", type: "radio", checked: settings.appearance.scale <= 0.3, click: () => resizePet(0.3) },
        { label: "轻盈（50%）", type: "radio", checked: settings.appearance.scale > 0.3 && settings.appearance.scale <= 0.5, click: () => resizePet(0.5) },
        { label: "小巧（70%）", type: "radio", checked: settings.appearance.scale > 0.5 && settings.appearance.scale <= 0.7, click: () => resizePet(0.7) },
        { label: "稍小（85%）", type: "radio", checked: settings.appearance.scale > 0.7 && settings.appearance.scale <= 0.85, click: () => resizePet(0.85) },
        { label: "标准（100%）", type: "radio", checked: settings.appearance.scale > 0.85 && settings.appearance.scale <= 1, click: () => resizePet(1) },
        { label: "偏大（120%）", type: "radio", checked: settings.appearance.scale > 1, click: () => resizePet(1.2) }
      ]
    },
    { type: "separator" },
    {
      label: "状态",
      submenu: PET_STATES.map((s) => ({ label: stateLabel(s), click: () => sendState(s) }))
    },
    { type: "separator" },
    {
      label: "开机自启动",
      type: "checkbox",
      checked: isLaunchAtLogin(),
      click: () => {
        const next = !isLaunchAtLogin();
        setLaunchAtLogin(next);
        applyLaunchAtLogin(next);
      }
    },
    { type: "separator" },
    { label: "测试连接器提醒", click: () => {
      writeTestNotice();
    } },
    { label: "复制通知文件路径", click: () => {
      electron.clipboard.writeText(noticePath());
    } },
    { type: "separator" },
    {
      label: "重置到右下角",
      click: () => {
        const { width, height } = electron.screen.getPrimaryDisplay().workAreaSize;
        const size = Math.round(PET_BASE_SIZE * settings.appearance.scale);
        win?.setPosition(width - size - 20, height - size - 20);
        setAppearancePosition(-1, -1);
      }
    },
    sourceMenu,
    { type: "separator" },
    { label: "退出桌宠", click: () => electron.app.quit() }
  ]);
}
function stateLabel(s) {
  const map = {
    idle: "空闲",
    preparing: "准备",
    thinking: "思考",
    tool: "调用工具",
    replying: "回复中",
    done: "完成",
    error: "出错"
  };
  return map[s];
}
let stateHandler = null;
function setBridgeSink(fn) {
  stateHandler = fn;
}
function runtimeSnapshot(petId) {
  const settings = loadSettings();
  const id = petId ?? settings.activePetId ?? "dingdongji";
  return {
    settings,
    activePet: getPet(id),
    imageUrls: imageUrls(id)
  };
}
const IMAGE_MIMES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp"
};
function makePetId(name) {
  const base = name.trim().toLowerCase().replace(/[^\w\u4e00-\u9fa5-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "pet";
  return `custom-${base}-${Date.now().toString(36)}`;
}
function registerIpc() {
  electron.ipcMain.handle(IPC.GET_SETTINGS, () => loadSettings());
  electron.ipcMain.handle(IPC.SET_SETTINGS, (_e, next) => {
    saveSettings(next);
    return { ok: true };
  });
  electron.ipcMain.handle(IPC.LIST_PETS, () => listPets());
  electron.ipcMain.handle("dpet:get-runtime", (_e, petId) => runtimeSnapshot(petId));
  electron.ipcMain.handle(IPC.SWITCH_PET, (_e, id) => {
    if (!getPet(id)) return null;
    setActivePet(id);
    return runtimeSnapshot(id);
  });
  electron.ipcMain.handle(IPC.READ_IMAGE, (_e, filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    const mime = IMAGE_MIMES[ext];
    if (!mime) throw new Error(`不支持的图片格式：${ext || "无扩展名"}`);
    const buf = fs.readFileSync(filePath);
    if (buf.length > 40 * 1024 * 1024) throw new Error("图片超过 40MB，请先压缩");
    return `data:${mime};base64,${buf.toString("base64")}`;
  });
  electron.ipcMain.handle(IPC.IMPORT_PET, (_e, payload) => {
    try {
      const match = /^data:image\/(png|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(payload.dataUrl);
      if (!match) throw new Error("只接受处理后的 PNG 或 GIF 数据");
      const ext = match[1];
      const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
      if (!buffer.length) throw new Error("图片数据为空");
      if (buffer.length > 40 * 1024 * 1024) throw new Error("图片超过 40MB");
      const id = makePetId(payload.name);
      const dir = path.join(runtimeRoot(), id);
      fs.mkdirSync(dir, { recursive: true });
      const file = `pet.${ext}`;
      fs.writeFileSync(path.join(dir, file), buffer);
      const meta = {
        id,
        name: payload.name.trim() || "导入形象",
        kind: "flat",
        file,
        cover: file,
        author: payload.author || "本地导入",
        license: payload.license || "版权由用户自行确认",
        source: payload.source || `local:${payload.fileName}`,
        builtIn: false
      };
      fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2), "utf-8");
      setActivePet(id);
      return { ok: true, runtime: runtimeSnapshot(id) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  electron.ipcMain.handle(IPC.MODAL_SIZE, (_e, open) => {
    const win2 = getPetWindow();
    if (!win2) return;
    const display = electron.screen.getPrimaryDisplay().workAreaSize;
    if (open) {
      const w = Math.min(900, display.width - 40);
      const h = Math.min(640, display.height - 40);
      win2.setContentSize(w, h);
      win2.setPosition(Math.max(0, display.width - w - 24), Math.max(0, display.height - h - 24));
    } else {
      const s = loadSettings().appearance.scale;
      const size = Math.round(PET_BASE_SIZE * s);
      const [x, y] = win2.getPosition();
      win2.setContentSize(size, size);
      win2.setPosition(
        Math.max(0, Math.min(x, display.width - size)),
        Math.max(0, Math.min(y, display.height - size))
      );
    }
  });
  electron.ipcMain.handle(IPC.SET_STATE, (_e, state) => {
    const event = { state, ts: Date.now() };
    stateHandler?.(event);
    getPetWindow()?.webContents.send("dpet:state", event);
    return { ok: true };
  });
  electron.ipcMain.handle("dpet:drag-move", (_e, x, y) => {
    getPetWindow()?.setPosition(Math.round(x), Math.round(y));
    syncBubblePosition();
  });
  electron.ipcMain.handle("dpet:drag-end", (_e, x, y) => {
    setAppearancePosition(Math.round(x), Math.round(y));
  });
  electron.ipcMain.handle(IPC.OPEN_WORKBUDDY, () => openWorkBuddy());
  electron.ipcMain.handle(IPC.WB_STATUS, () => getWorkBuddyStatus());
  electron.ipcMain.handle(IPC.BUBBLE_SHOW, (_e, text) => {
    showBubbleWindow(String(text ?? ""));
  });
  electron.ipcMain.handle(IPC.BUBBLE_HIDE, () => {
    hideBubbleWindow();
  });
  electron.ipcMain.handle(IPC.GET_NOTICE_PATH, () => noticePath());
  electron.ipcMain.handle(IPC.WRITE_TEST_NOTICE, () => writeTestNotice());
  electron.ipcMain.handle(IPC.GET_LAUNCH_AT_LOGIN, () => isLaunchAtLogin());
  electron.ipcMain.handle(IPC.SET_LAUNCH_AT_LOGIN, (_e, enabled) => {
    const next = Boolean(enabled);
    setLaunchAtLogin(next);
    const applied = applyLaunchAtLogin(next);
    return { ok: true, enabled: next, applied };
  });
  electron.ipcMain.handle("dpet:quit", () => {
    electron.app.quit();
  });
}
function showWelcome() {
  const text = loadSettings().welcomeText?.trim();
  if (!text) return;
  const item = {
    id: `welcome-${Date.now()}`,
    source: "system",
    message: text,
    level: "info",
    ttlMs: 8e3
  };
  const win2 = getPetWindow();
  if (!win2 || win2.isDestroyed()) return;
  setTimeout(() => {
    console.log("[hy-pet] welcome:", text);
    win2.webContents.send(IPC.NOTICE_EVENT, [item]);
  }, 1200);
}
electron.app.setPath("userData", path.join(electron.app.getPath("appData"), "hy-pet"));
electron.app.disableHardwareAcceleration();
electron.app.commandLine.appendSwitch("disable-gpu");
electron.app.commandLine.appendSwitch("disable-gpu-compositing");
electron.app.commandLine.appendSwitch("in-process-gpu");
electron.app.commandLine.appendSwitch("disable-gpu-sandbox");
electron.app.commandLine.appendSwitch("no-sandbox");
electron.app.whenReady().then(() => {
  registerIpc();
  setBridgeSink((e) => {
    console.log("[hy-pet] state:", e.state);
  });
  setNoticeSink((items) => {
    console.log("[hy-pet] notice:", items.map((i) => i.message).join(" | "));
    getPetWindow()?.webContents.send(IPC.NOTICE_EVENT, items);
  });
  createPetWindow();
  initLaunchAtLogin();
  startNoticeWatcher();
  startScheduleRefresher();
  showWelcome();
});
electron.app.on("before-quit", () => {
  stopNoticeWatcher();
  stopScheduleRefresher();
});
electron.app.on("window-all-closed", () => {
});
// 半 Agent 化扩展：音效 / 对话 / AI API / 定稿音色朗读
require("./pet-agent").registerAgentIpc({
  getPetWindow: () => win,
  hideBubbleWindow,
  loadSettings,
});
