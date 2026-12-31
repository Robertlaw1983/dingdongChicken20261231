// 叮咚鸡桌宠 · 半 Agent 化扩展（音效 / 对话 / AI API / 联网搜索 / 会话历史 / 定稿音色朗读）
// 由 out/main/index.js 末尾加载；所有密钥只存本机 userData/agent-settings.json。
"use strict";
const { app, ipcMain, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);
const { toSpeechText } = require("./pet-speech");

const DEFAULTS = {
  speakReply: false,          // 叮咚鸡桌宠设置：是否语音朗读对话
  narrateMarkup: true,        // 朗读时把 LaTeX/列表/Markdown 转成口语（\alpha -> 左上右下斜杠alpha）
  sfxPack: "fused",           // fused | megaphone | sharp_girl | metal
  sfxVolume: 0.75,
  sfxEnabled: true,
  apiBaseUrl: "",
  apiKey: "",
  apiModel: "",
  webSearch: false,           // Qwen3.8 只能走 Responses 协议的 web_search
  persona: "你是用户桌面上名叫「叮咚鸡」的宠物，说话俏皮、简短、亲近，偶尔带点「叮咚」「楼上的」的梗。回答控制在 60 个汉字以内。需要罗列时可以用简单的 - 或 1. 列表，数学符号可以用 LaTeX 命令（如 \\alpha）；不要使用标题、表格、代码块，也不要绘图。",
};

// 旧版 persona 一次性升级：仅当用户配置里还是旧默认值时替换，用户自定义过的不动
const LEGACY_PERSONA = "你是用户桌面上名叫「叮咚鸡」的宠物，说话俏皮、简短、亲近，偶尔带点「叮咚」「楼上的」的梗。回答控制在 60 个汉字以内，不要使用 Markdown。";

const PACK_LABELS = {
  fused: "融合修订版（定稿）",
  megaphone: "原版大喇叭喊话",
  sharp_girl: "魔性尖细女声",
  metal: "金属质感",
};

const PACK_FILES = {
  fused: {
    dingdongji: "dingdongji.wav",
    dagoujiao: "dagoujiao.wav",
    loushang: "loushang.wav",
    dingdong: "dingdong.wav",
  },
  megaphone: {
    dingdongji: "叮咚鸡_大喇叭喊话.wav",
    dagoujiao: "大狗叫_大喇叭喊话.wav",
    loushang: "楼上的下来搞盒蒜啦_大喇叭喊话.wav",
    dingdong: "叮咚_大喇叭喊话.wav",
  },
  sharp_girl: {
    dingdongji: "叮咚鸡_魔性尖细女声.wav",
    dagoujiao: "大狗叫_魔性尖细女声.wav",
    loushang: "楼上的下来搞盒蒜啦_魔性尖细女声.wav",
    dingdong: "叮咚_魔性尖细女声.wav",
  },
  metal: {
    dingdongji: "叮咚鸡_金属质感.wav",
    dagoujiao: "大狗叫_金属质感.wav",
    loushang: "楼上的下来搞盒蒜啦_金属质感.wav",
    dingdong: "叮咚_金属质感.wav",
  },
};

function agentConfigPath() {
  return path.join(app.getPath("userData"), "agent-settings.json");
}

function loadAgentConfig() {
  const p = agentConfigPath();
  try {
    if (fs.existsSync(p)) {
      const cfg = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(p, "utf-8")) };
      if (cfg.persona === LEGACY_PERSONA) cfg.persona = DEFAULTS.persona;
      return cfg;
    }
  } catch (e) {
    console.warn("[hy-pet-agent] 读取设置失败", e);
  }
  return { ...DEFAULTS };
}

function saveAgentConfig(next) {
  const cur = loadAgentConfig();
  const merged = { ...cur, ...next };
  for (const k of Object.keys(merged)) if (!(k in DEFAULTS)) delete merged[k];
  const p = agentConfigPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2), "utf-8");
  fs.renameSync(tmp, p);
  return merged;
}

function publicConfig() {
  const c = loadAgentConfig();
  return {
    ...c,
    hasApiKey: Boolean(c.apiKey),
    apiKey: c.apiKey ? "********" : "",
    packs: PACK_LABELS,
  };
}

function dataRoot() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, "data"), path.join(app.getAppPath(), "data")]
    : [path.resolve(__dirname, "..", "..", "data"), path.join(app.getAppPath(), "data")];
  return candidates.find((p) => fs.existsSync(path.join(p, "sfx"))) ?? candidates[0];
}

const sfxCache = new Map();
function readSfx(pack, name) {
  const keyPack = PACK_FILES[pack] ? pack : "fused";
  const file = PACK_FILES[keyPack][name] || PACK_FILES[keyPack].dingdongji;
  const full = path.join(dataRoot(), "sfx", keyPack, file);
  try {
    const stat = fs.statSync(full);
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    const hit = sfxCache.get(full);
    if (hit && hit.stamp === stamp) return hit.url;
    const url = `data:audio/wav;base64,${fs.readFileSync(full).toString("base64")}`;
    sfxCache.set(full, { stamp, url });
    return url;
  } catch (e) {
    console.warn("[hy-pet-agent] 音效缺失", full, e.message);
    return null;
  }
}

function findPython() {
  const candidates = [
    process.env.HY_PET_PYTHON,
    "C:\\Users\\Administrator\\.workbuddy\\binaries\\python\\versions\\3.13.12\\python.exe",
    "python",
    "pythonw",
  ].filter(Boolean);
  return candidates;
}

// 朗读结果缓存（A 方案空间治理）：
// 唯一缓存目录 userData/tts_cache，20 个文件 / 20MB 封顶，按 mtime LRU 淘汰；
// Python 层不再自留缓存（通过 argv[3] 传入同一目录），tts_last.wav 仅作临时中转、读完即删。
const TTS_CACHE_MAX_FILES = 20;
const TTS_CACHE_MAX_BYTES = 20 * 1024 * 1024;

function ttsCacheDir() {
  return path.join(app.getPath("userData"), "tts_cache");
}
function ttsCachePath(text) {
  const h = crypto.createHash("sha1").update(String(text)).digest("hex");
  return path.join(ttsCacheDir(), h + ".wav");
}

function pruneTtsCache() {
  try {
    const dir = ttsCacheDir();
    if (!fs.existsSync(dir)) return;
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".wav"))
      .map((f) => {
        const full = path.join(dir, f);
        try {
          const st = fs.statSync(full);
          return { full, mtimeMs: st.mtimeMs, size: st.size };
        } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs); // 新→旧
    let total = files.reduce((s, f) => s + f.size, 0);
    const victims = [];
    while (files.length - victims.length > TTS_CACHE_MAX_FILES || total > TTS_CACHE_MAX_BYTES) {
      const oldest = files[files.length - 1 - victims.length];
      if (!oldest) break;
      victims.push(oldest);
      total -= oldest.size;
    }
    for (const v of victims) {
      try { fs.unlinkSync(v.full); } catch { /* 文件被占用则跳过，下轮再删 */ }
    }
    if (victims.length) {
      console.log(`[hy-pet-agent] 朗读缓存 LRU 淘汰 ${victims.length} 个，剩余 ${files.length - victims.length} 个`);
    }
  } catch (e) {
    console.warn("[hy-pet-agent] 清理朗读缓存失败", e.message);
  }
}

// 启动迁移：把旧版项目内 data/tts/cache 的 WAV 并入统一缓存目录，然后删除旧目录；
// 同时清理旧版残留在 userData 根目录的 tts_last.wav（新版中转文件已移入缓存目录内）
function migrateLegacyTtsCache() {
  let moved = 0;
  try {
    const target = ttsCacheDir();
    fs.mkdirSync(target, { recursive: true });
    const legacy = path.join(dataRoot(), "tts", "cache");
    if (fs.existsSync(legacy)) {
      for (const f of fs.readdirSync(legacy)) {
        if (!f.endsWith(".wav")) continue;
        const src = path.join(legacy, f);
        const dst = path.join(target, f);
        try {
          if (!fs.existsSync(dst)) { fs.copyFileSync(src, dst); moved += 1; }
          fs.unlinkSync(src);
        } catch { /* 单个文件失败不影响整体 */ }
      }
      try {
        if (!fs.readdirSync(legacy).length) fs.rmdirSync(legacy);
      } catch { /* 目录非空或占用则保留 */ }
    }
    // 旧版中转文件残留在 userData 根目录，新版不再使用该位置
    const legacyLast = path.join(app.getPath("userData"), "tts_last.wav");
    if (fs.existsSync(legacyLast)) {
      try { fs.unlinkSync(legacyLast); } catch { /* 占用则下轮再清 */ }
    }
    if (moved) console.log(`[hy-pet-agent] 已迁移旧朗读缓存 ${moved} 个到 ${target}`);
  } catch (e) {
    console.warn("[hy-pet-agent] 迁移旧朗读缓存失败", e.message);
  }
  pruneTtsCache(); // 无论是否有旧缓存，启动都收敛一次到 20 文件 / 20MB 上限
}

function readWavAsDataUrl(file) {
  return `data:audio/wav;base64,${fs.readFileSync(file).toString("base64")}`;
}

let ttsBusy = Promise.resolve(); // 串行化合成，避免并发写同一个临时 WAV 导致串音
async function runTts(text, opts = {}) {
  // 口述转换：LaTeX / 列表 / Markdown 符号先转成适合朗读的文本，缓存键也基于它
  const narrate = opts.narrate !== false;
  const conv = narrate
    ? toSpeechText(text)
    : { text: String(text ?? "").trim().slice(0, 180), converted: false };
  const spoken = conv.text;
  if (!spoken) return { url: null, converted: false, spoken: "" };
  const clean = spoken.slice(0, 180);
  const cached = ttsCachePath(clean);
  try {
    if (fs.existsSync(cached) && fs.statSync(cached).size > 1000) {
      const url = readWavAsDataUrl(cached);
      try { fs.utimesSync(cached, new Date(), new Date()); } catch { /* touch 失败不影响 */ }
      return { url, converted: conv.converted, spoken: clean, cached: true };
    }
  } catch { /* 缓存不可读则重新生成 */ }

  const job = ttsBusy.then(async () => {
    const script = path.join(dataRoot(), "tts", "agent_tts.py");
    if (!fs.existsSync(script)) throw new Error("朗读脚本不存在：" + script);
    const cacheDir = ttsCacheDir();
    fs.mkdirSync(cacheDir, { recursive: true });
    const out = path.join(cacheDir, "tts_last.wav"); // 临时中转文件，播完即删
    let lastErr = null;
    for (const py of findPython()) {
      try {
        await execFileAsync(py, [script, clean, out, cacheDir], {
          windowsHide: true,
          timeout: 90000,
          maxBuffer: 1024 * 1024,
        });
        if (fs.existsSync(out) && fs.statSync(out).size > 1000) {
          const url = readWavAsDataUrl(out);
          try {
            // Python 层与主进程共用 cacheDir；把结果正式收进 LRU 缓存
            if (!fs.existsSync(cached)) fs.copyFileSync(out, cached);
            fs.unlinkSync(out); // 中转文件立即删除
            pruneTtsCache();
          } catch { /* 缓存/清理失败不影响播放 */ }
          return { url, converted: conv.converted, spoken: clean, cached: false };
        }
      } catch (e) {
        lastErr = e;
        console.warn("[hy-pet-agent] python 尝试失败", py, e.message);
      }
    }
    throw new Error("语音合成失败：" + (lastErr?.message || "未找到可用的 Python"));
  });
  ttsBusy = job.catch(() => {}); // 队列不因单次失败而中断
  return job;
}

function offlineReply(message) {
  const m = String(message || "");
  const pool = [
    "叮咚鸡～楼上的下来搞盒蒜啦！不过我还没连上 AI 接口，先在设置里填一下 API 吧。",
    "叮咚叮咚！我听懂啦，只是还没配置大脑（API Key），填好就能正经答话咯~",
    "大狗叫！这个我得问问外面的 AI，设置里把接口填上我就能陪你唠嗑啦。",
    "收到收到～当前是本地玩梗模式，去「叮咚鸡桌宠设置」接入 AI 就能回答正经问题啦。",
  ];
  if (/你好|hi|hello|在吗/i.test(m)) return "叮咚鸡！我在我在~ 去设置里连上 AI，我就能真回答问题啦。";
  if (/声音|朗读|语音/.test(m)) return "勾选「是否语音朗读对话」，我就会用叮咚鸡音色把答案念出来咯！";
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---- 模型能力自动检视 ----------------------------------------------------
let modelProbe = { data: null, ts: 0 };
async function probeJson(url, options = {}, timeout = 12000) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeout);
  try {
    const r = await fetch(url, { ...options, signal: controller.signal });
    const txt = await r.text().catch(() => "");
    let body = null;
    try { body = JSON.parse(txt); } catch { /* 非 JSON */ }
    return { status: r.status, body, text: txt.slice(0, 300) };
  } finally {
    clearTimeout(t);
  }
}

async function inspectModels(force = false) {
  if (modelProbe.data && !force && Date.now() - modelProbe.ts < 10 * 60 * 1000) return modelProbe.data;
  const c = loadAgentConfig();
  if (!c.apiKey || !c.apiBaseUrl.trim()) return { ok: false, reason: "未配置 API Key / Base URL" };
  const base = c.apiBaseUrl.trim().replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${c.apiKey}` };
  const result = {
    ok: true,
    checkedAt: new Date().toISOString(),
    total: 0,
    audioModels: [],
    ttsEndpoint: false,
    audioModality: false,
    responsesSearch: false,
    cloudTtsUsable: false,
  };
  try {
    const r = await probeJson(base + "/models", { headers });
    const ids = (r.body?.data || []).map((x) => x.id).filter(Boolean);
    result.total = ids.length;
    result.audioModels = ids.filter((id) => /audio|omni|tts|speech|realtime|voice/i.test(id));
    // 探测 OpenAI 兼容 /audio/speech 端点（网关未提供时通常 404）
    const sp = await probeJson(base + "/audio/speech", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "qwen3-tts-flash", input: "叮", voice: "Cherry" }),
    }, 15000);
    result.ttsEndpoint = sp.status !== 404 && sp.status !== 405;
    // 探测 omni 模型是否允许 modalities=audio（允许则可云端直出语音）
    if (result.audioModels.length) {
      const omni = result.audioModels.find((m) => /omni.*(flash|plus)/i.test(m) && !/realtime/i.test(m)) || result.audioModels[0];
      const mo = await probeJson(base + "/chat/completions", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ model: omni, messages: [{ role: "user", content: "叮" }], modalities: ["text", "audio"], max_tokens: 1 }),
      }, 20000);
      result.audioModality = mo.status !== 400 && mo.status !== 404;
    }
    // 探测 Responses 协议端点是否存在（Qwen3.8 联网搜索只能走这里）
    // GET 返回 405 说明 /responses 端点存在（仅不允许 GET）；404 才是网关未提供
    const rp = await probeJson(base + "/responses", { method: "GET", headers }, 10000);
    result.responsesSearch = rp.status !== 404;
    result.cloudTtsUsable = result.ttsEndpoint || result.audioModality;
    result.engine = result.cloudTtsUsable ? "cloud+local-morph" : "local";
    result.note = result.cloudTtsUsable
      ? "网关提供云端语音合成；仍会经过本地音色迁移保持叮咚鸡音色。"
      : "网关无可用音频输出端点，朗读走本地定稿音色链路（已加结果缓存）。";
  } catch (e) {
    result.ok = false;
    result.reason = e.message;
  }
  modelProbe = { data: result, ts: Date.now() };
  console.log("[hy-pet-agent] 模型能力检视:", JSON.stringify({
    total: result.total, audioModels: result.audioModels.length,
    ttsEndpoint: result.ttsEndpoint, audioModality: result.audioModality,
    responsesSearch: result.responsesSearch, engine: result.engine,
  }));
  return result;
}

// ---- AI 对话（Chat Completions / Responses+web_search） ------------------
function responseText(data) {
  const out = data?.output || [];
  let text = "";
  for (const o of out) {
    if (o.type !== "message" || o.role !== "assistant") continue;
    for (const c of (o.content || [])) {
      if (c.type === "output_text" && c.text) text = c.text; // 取最后一个 assistant message
    }
  }
  return (text || "").trim();
}

function errorReason(e) {
  let reason = String(e.message || e);
  const m = reason.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      if (j?.error?.message) reason = `${j.error.code ? j.error.code + ": " : ""}${j.error.message}`;
    } catch { /* 保留原始报错 */ }
  }
  return reason;
}

async function aiChat(message, opts = {}) {
  const c = loadAgentConfig();
  const msg = String(message || "").trim();
  if (!msg) return { text: "叮咚？你还没说话呢~", source: "local" };
  if (!c.apiKey || !c.apiBaseUrl.trim()) {
    return { text: offlineReply(msg), source: "local" };
  }
  const base = c.apiBaseUrl.trim().replace(/\/+$/, "");
  const model = c.apiModel.trim() || "hunyuan-turbo";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${c.apiKey}` };
  const history = Array.isArray(opts.history) ? opts.history.slice(-12) : [];
  const messages = [
    { role: "system", content: c.persona },
    ...history.map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.text || "").slice(0, 800) })),
    { role: "user", content: msg },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    let text;
    if (opts.webSearch) {
      // Qwen3.8/4 不支持 Chat Completions 的 enable_search，只能用 Responses 的 web_search 工具
      const resp = await fetch(base + "/responses", {
        method: "POST", signal: controller.signal, headers,
        body: JSON.stringify({
          model,
          input: [
            { role: "system", content: c.persona },
            ...history.map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.text || "").slice(0, 800) })),
            { role: "user", content: msg },
          ],
          tools: [{ type: "web_search" }],
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} ${(await resp.text().catch(() => "")).slice(0, 300)}`);
      text = responseText(await resp.json());
      if (!text) throw new Error("联网搜索未返回正文");
      return { text, source: "api+search" };
    }
    const endpoint = base.endsWith("/chat/completions") ? base : base + "/chat/completions";
    const resp = await fetch(endpoint, {
      method: "POST", signal: controller.signal, headers,
      body: JSON.stringify({ model, messages, temperature: 0.8, max_tokens: 220 }),
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      throw new Error(`HTTP ${resp.status} ${detail.slice(0, 300)}`);
    }
    const data = await resp.json();
    text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("接口未返回正文");
    return { text, source: "api" };
  } catch (e) {
    const reason = errorReason(e);
    console.warn("[hy-pet-agent] AI 接口失败，回退本地:", reason);
    return { text: `叮咚~ 接口没连上（${reason.slice(0, 80)}），我先自己答：${offlineReply(msg)}`, source: "local" };
  } finally {
    clearTimeout(timer);
  }
}

// ---- 会话历史（本机会话持久化） ------------------------------------------
function convPath() {
  return path.join(app.getPath("userData"), "agent-conversations.json");
}
function loadConvs() {
  try {
    if (fs.existsSync(convPath())) {
      const d = JSON.parse(fs.readFileSync(convPath(), "utf-8"));
      if (d && Array.isArray(d.items)) return d;
    }
  } catch (e) { console.warn("[hy-pet-agent] 会话读取失败", e.message); }
  return { version: 1, items: [] };
}
function saveConvs(db) {
  const p = convPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tmp, p);
}
function convSummary(db) {
  return db.items
    .map((x) => ({ id: x.id, title: x.title, updatedAt: x.updatedAt, count: (x.messages || []).length }))
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}
function newConv() {
  const db = loadConvs();
  // 丢弃没有消息内容的空会话，避免侧栏堆积「新对话」
  db.items = db.items.filter((x) => (x.messages || []).length > 0);
  const id = "c" + Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
  const now = new Date().toISOString();
  db.items.unshift({ id, title: "新对话", createdAt: now, updatedAt: now, messages: [] });
  if (db.items.length > 80) db.items.length = 80;
  saveConvs(db);
  return { id, title: "新对话" };
}
function appendMsg(id, msg) {
  const db = loadConvs();
  const convId = (typeof id === "string" && id) ? id
    : "c" + Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
  let c = db.items.find((x) => x.id === convId);
  if (!c) {
    c = { id: convId, title: "新对话", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), messages: [] };
    db.items.unshift(c);
  }
  c.messages.push({
    role: msg.role === "user" ? "user" : "assistant",
    text: String(msg.text || ""),
    source: String(msg.source || "local"),
    ts: new Date().toISOString(),
  });
  if (c.messages.length > 300) c.messages.splice(0, c.messages.length - 300);
  const first = c.messages.find((m) => m.role === "user");
  if (first) {
    const t = first.text.replace(/\s+/g, " ").trim();
    c.title = (t.length > 18 ? t.slice(0, 18) + "…" : t) || "新对话";
  }
  c.updatedAt = new Date().toISOString();
  saveConvs(db);
  return convSummary(db);
}
function getConv(id) {
  const c = loadConvs().items.find((x) => x.id === id);
  return c || null;
}
function deleteConv(id) {
  const db = loadConvs();
  db.items = db.items.filter((x) => x.id !== id);
  saveConvs(db);
  return convSummary(db);
}
function convMarkdown(c) {
  const cfg = loadAgentConfig();
  const lines = [
    `# ${c.title || "叮咚鸡对话"}`,
    "",
    `> 导出时间：${new Date().toLocaleString("zh-CN")}`,
    `> 模型：${cfg.apiModel || "本地玩梗模式"}`,
    `> 消息数：${(c.messages || []).length}`,
    "",
    "---",
    "",
  ];
  for (const m of (c.messages || [])) {
    lines.push(`## ${m.role === "user" ? "我" : "叮咚鸡"}`, "");
    lines.push(m.text || "", "");
    lines.push(`<sub>${m.ts ? new Date(m.ts).toLocaleString("zh-CN") : ""}${m.source && m.source !== "local" ? " · " + m.source : ""}</sub>`, "");
  }
  return lines.join("\n");
}
async function exportMarkdown(id) {
  const c = getConv(id);
  if (!c) return { ok: false, error: "会话不存在" };
  const safe = (c.title || "对话").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
  const r = await dialog.showSaveDialog({
    title: "导出本对话内容（Markdown）",
    defaultPath: path.join(app.getPath("desktop"), `叮咚鸡对话_${safe}.md`),
    filters: [{ name: "Markdown", extensions: ["md"] }],
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(r.filePath, convMarkdown(c), "utf-8");
  return { ok: true, path: r.filePath };
}

// 对话窗口宽度上限 = 屏幕工作区宽的 90%（用户要求：不超过 90% 屏宽）
// 卡片可用宽 = 窗口宽 - CHAT_CARD_GUTTER，其中宠物区(270 鸡 + 18 右padding + 18 间隙)固定在右下
const CHAT_MAX_RATIO = 0.9;
const CHAT_CARD_GUTTER = 340;   // 实测：卡片左 18px + 卡片右缘到宠物左 34px + 宠物 270px + 右 padding 18px
const CHAT_CARD_MIN = 420;
const CHAT_HEIGHT = 640;

function chatWidthBounds() {
  const display = require("electron").screen.getPrimaryDisplay().workAreaSize;
  const max = Math.min(
    Math.round(display.width * CHAT_MAX_RATIO),
    display.width - 40,
  );
  const min = Math.min(CHAT_CARD_MIN + CHAT_CARD_GUTTER, max);
  return { min, max, displayWidth: display.width, displayHeight: display.height };
}

// 把对话窗口设为指定宽度，右缘恒定贴屏幕右下（与原 modalSize 定位一致），
// 加宽表现为窗口左缘向左扩展 —— 卡片 right 定位跟随，鸡始终在右下角不动。
function applyChatWidth(win, wantW) {
  const { min, max, displayWidth, displayHeight } = chatWidthBounds();
  const n = Number(wantW);
  // NaN / Infinity / 非法值一律视为"保持最大"，避免窗口被意外压到最小宽度
  const want = Number.isFinite(n) && n > 0 ? n : max;
  const w = Math.max(min, Math.min(Math.round(want), max));
  const h = Math.min(CHAT_HEIGHT, displayHeight - 40);
  win.setContentSize(w, h);
  win.setPosition(Math.max(0, displayWidth - w - 24), Math.max(0, displayHeight - h - 24));
  return w;
}

function modalSize(open, ctx) {
  const win = ctx.getPetWindow();
  if (!win || win.isDestroyed()) return;
  const display = require("electron").screen.getPrimaryDisplay().workAreaSize;
  if (open) {
    // 打开即自动读取屏幕宽度并取最大值（90% 工作区宽），无需用户手动拉
    const { max } = chatWidthBounds();
    applyChatWidth(win, max);
    ctx.hideBubbleWindow();
  } else {
    const s = ctx.loadSettings().appearance.scale;
    const size = Math.round(300 * s);
    const [x, y] = win.getPosition();
    win.setContentSize(size, size);
    win.setPosition(
      Math.max(0, Math.min(x, display.width - size)),
      Math.max(0, Math.min(y, display.height - size)),
    );
  }
}

function registerAgentIpc(ctx) {
  migrateLegacyTtsCache(); // 启动即合并旧双写缓存，收敛为单目录 LRU
  ipcMain.handle("dpet:agent-config", () => publicConfig());
  ipcMain.handle("dpet:agent-set-config", (_e, patch) => {
    const p = { ...(patch || {}) };
    if ("apiKey" in p && p.apiKey === "********") delete p.apiKey;
    saveAgentConfig(p);
    return publicConfig();
  });
  ipcMain.handle("dpet:agent-sfx", (_e, pack, name) => readSfx(pack, name));
  ipcMain.handle("dpet:agent-chat", (_e, message, opts) => aiChat(message, opts || {}));
  ipcMain.handle("dpet:agent-tts", (_e, text, opts) => runTts(text, opts || {}));
  ipcMain.handle("dpet:agent-models", (_e, force) => inspectModels(Boolean(force)));
  ipcMain.handle("dpet:agent-conv-list", () => convSummary(loadConvs()));
  ipcMain.handle("dpet:agent-conv-new", () => newConv());
  ipcMain.handle("dpet:agent-conv-get", (_e, id) => getConv(id));
  ipcMain.handle("dpet:agent-conv-append", (_e, id, msg) => appendMsg(id, msg));
  ipcMain.handle("dpet:agent-conv-delete", (_e, id) => deleteConv(id));
  ipcMain.handle("dpet:agent-export-md", (_e, id) => exportMarkdown(id));
  ipcMain.handle("dpet:agent-open-chat", () => {
    modalSize(true, ctx);
    return { ok: true };
  });
  // 左缘把手拖动：渲染层只上报「光标屏幕 X + 抓取时把手内缩距」，
  // 由主进程按"右缘锚定"反算宽度 —— 不依赖渲染层的 window.innerWidth/screenX，
  // 也避免窗口移动导致视口坐标系平移而产生的反馈回环。
  ipcMain.handle("dpet:agent-resize-chat", (_e, screenX, grabInset) => {
    const win = ctx.getPetWindow();
    if (!win || win.isDestroyed()) return { ok: false };
    const { min, max, displayHeight } = chatWidthBounds();
    const sx = Number(screenX);
    const gi = Number.isFinite(Number(grabInset)) && Number(grabInset) > 0 ? Number(grabInset) : 24;
    if (!Number.isFinite(sx)) return { ok: false, error: "bad-screenX" };
    const [curX, curY] = win.getPosition();
    const [curW] = win.getContentSize();
    const rightEdge = curX + curW;                   // 右缘恒定（宠物贴在右下角不动）
    const wantW = rightEdge - (sx - gi);             // 光标贴住把手 → 新左缘 = sx - gi
    const w = Math.max(min, Math.min(Math.round(wantW), max));
    const h = Math.min(CHAT_HEIGHT, displayHeight - 40);
    win.setContentSize(w, h);
    win.setPosition(rightEdge - w, Math.max(0, Math.min(curY, displayHeight - h)));
    return { ok: true, width: w, min, max };
  });
  ipcMain.handle("dpet:agent-set-chat-width", (_e, wantW) => {
    const win = ctx.getPetWindow();
    if (!win || win.isDestroyed()) return { ok: false };
    const w = applyChatWidth(win, Number(wantW) || 0);
    return { ok: true, width: w, min: chatWidthBounds().min, max: chatWidthBounds().max };
  });
  ipcMain.handle("dpet:agent-close-chat", () => {
    modalSize(false, ctx);
    return { ok: true };
  });
}

module.exports = { registerAgentIpc, DEFAULTS, PACK_LABELS };
