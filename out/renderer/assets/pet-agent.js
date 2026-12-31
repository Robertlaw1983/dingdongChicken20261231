// 叮咚鸡桌宠 · 半 Agent 化渲染层：音效 / 对话 / AI API / 联网搜索 / 会话历史 / 导出 / 定稿音色朗读
(() => {
  const api = window.petApi;
  if (!api || !api.agentConfig) return;

  let config = {
    speakReply: false, sfxPack: "fused", sfxVolume: 0.75, sfxEnabled: true,
    apiBaseUrl: "", apiKey: "", apiModel: "", webSearch: false, persona: "", packs: {},
  };
  const audioCache = new Map();
  const lastPlay = new Map();
  let chatOpen = false;
  let clickTimer = null;
  let speaking = false;
  let currentId = null;
  let messages = [];       // 当前会话消息（role: user|bot, text, source）
  let convList = [];
  let modelInfo = null;

  const $ = (sel, root = document) => root.querySelector(sel);

  async function getAudio(name) {
    const pack = config.sfxPack || "fused";
    const key = pack + ":" + name;
    if (audioCache.has(key)) return audioCache.get(key);
    const url = await api.agentSfx(pack, name);
    if (!url) return null;
    const a = new Audio(url);
    audioCache.set(key, a);
    return a;
  }

  function playSfx(name, cooldown = 220) {
    if (!config.sfxEnabled) return;
    const now = performance.now();
    if (now - (lastPlay.get(name) || 0) < cooldown) return;
    lastPlay.set(name, now);
    void getAudio(name).then((a) => {
      if (!a) return;
      try {
        a.pause();
        a.currentTime = 0;
        a.volume = Math.max(0, Math.min(1, Number(config.sfxVolume ?? 0.75)));
        void a.play().catch(() => {});
      } catch { /* 忽略重复播放竞态 */ }
    });
  }

  function buildUi() {
    const ui = document.createElement("div");
    ui.id = "agent-ui";
    ui.className = "agent-ui";
    ui.innerHTML = `
      <div class="agent-card">
        <div class="agent-resize-handle" id="agent-resize-handle" title="拖动调整对话框宽度"></div>
        <div class="agent-head">
          <span class="agent-title">叮咚鸡对话</span>
          <span class="agent-badge" id="agent-voice-badge">融合修订音色</span>
          <span class="agent-spacer"></span>
          <button class="agent-btn" id="agent-settings-btn">桌宠设置</button>
          <button class="agent-btn ghost" id="agent-close-btn">收起</button>
        </div>
        <div class="agent-tools">
          <button class="agent-btn" id="agent-new">＋ 新对话</button>
          <button class="agent-btn ghost" id="agent-copy">复制对话</button>
          <button class="agent-btn ghost" id="agent-export" title="导出本对话内容为 Markdown">导出本对话（md）</button>
          <span class="agent-spacer"></span>
          <label class="tool-switch" title="Qwen3.8 走 Responses 协议 web_search">
            <input type="checkbox" id="agent-search" /> 联网搜索
          </label>
          <button class="agent-btn ghost" id="agent-probe" title="检视当前 API 的多模态 / 朗读能力">模型检视</button>
        </div>
        <div class="agent-body">
          <div class="agent-side">
            <div class="side-title">对话主题</div>
            <div class="side-list" id="agent-side-list"></div>
            <div class="side-foot" id="agent-side-foot">关闭后重开默认新对话</div>
          </div>
          <div class="agent-main">
            <div class="agent-msgs" id="agent-msgs"></div>
            <form class="agent-input-row" id="agent-form">
              <input id="agent-input" type="text" autocomplete="off" placeholder="问叮咚鸡点什么…" />
              <button class="agent-btn primary" type="submit">发送</button>
            </form>
            <div class="agent-tip" id="agent-tip"></div>
          </div>
        </div>
      </div>
      <div class="agent-settings" id="agent-settings">
        <div class="cfg-head">
          <div>
            <h3>叮咚鸡桌宠设置</h3>
            <p class="sub">音效套系、AI 接口与语音朗读</p>
          </div>
          <button class="cfg-close" id="cfg-close" type="button" title="关闭设置" aria-label="关闭设置">×</button>
        </div>
        <label class="cfg-switch-row">
          <input type="checkbox" id="cfg-speak" />
          <span>是否语音朗读对话</span>
        </label>
        <label class="cfg-switch-row">
          <input type="checkbox" id="cfg-narrate" />
          <span>朗读时口述公式与列表</span>
        </label>
        <div class="cfg-hint" id="cfg-tts-hint">勾选后，回答会自动按定稿「融合修订版」音色参数朗读；相同文本走缓存，更快更省资源。</div>
        <div class="cfg-hint" id="cfg-narrate-hint">开启后，LaTeX 命令（如 \alpha）读作「左上右下斜杠alpha」、列表读作「第N项」，其余 Markdown 排版符号会被剥离，不影响屏幕上的文字显示。</div>
        <div class="cfg-row">
          <label>音效套系</label>
          <select id="cfg-pack">
            <option value="fused">融合修订版（定稿）</option>
            <option value="sharp_girl">魔性尖细女声</option>
            <option value="megaphone">原版大喇叭喊话</option>
            <option value="metal">金属质感</option>
          </select>
        </div>
        <div class="cfg-row">
          <label>音效音量</label>
          <input type="range" id="cfg-volume" min="0" max="1" step="0.05" />
        </div>
        <div class="cfg-row">
          <label>音效开关</label>
          <input type="checkbox" id="cfg-sfx" />
        </div>
        <hr class="cfg-divider" />
        <p class="cfg-section-title">AI 接口（OpenAI 兼容，仅存本机）</p>
        <div class="cfg-row">
          <label>Base URL</label>
          <input type="text" id="cfg-base" placeholder="https://api.hunyuan.cloud.tencent.com/v1" />
        </div>
        <div class="cfg-row">
          <label>API Key</label>
          <input type="password" id="cfg-key" placeholder="未配置时走本地玩梗回复" />
        </div>
        <div class="cfg-row">
          <label>模型名</label>
          <input type="text" id="cfg-model" placeholder="qwen3.8-max / hunyuan-turbo / deepseek-chat" />
        </div>
        <div class="cfg-actions">
          <button class="agent-btn ghost" id="cfg-test">试听音效</button>
          <button class="agent-btn ghost" id="cfg-probe">重新检视模型</button>
          <button class="agent-btn primary" id="cfg-save">保存设置</button>
        </div>
        <div class="cfg-status" id="cfg-status"></div>
      </div>
    `;
    document.body.appendChild(ui);
    return ui;
  }

  function tip(text) { $("#agent-tip").textContent = text || ""; }
  function status(text) { $("#cfg-status").textContent = text || ""; }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch { return false; }
    }
  }

  // LaTeX 渲染：普通文本走 createTextNode（浏览器自动转义，杜绝 XSS），
  // 公式段走 KaTeX；渲染失败或 KaTeX 未加载时原样回退显示源码，绝不丢内容。
  function renderLatexSegment(host, seg) {
    const K = window.katex;
    const fallback = () => {
      const code = document.createElement("code");
      code.className = "math-fallback";
      code.textContent = seg.raw || seg.value;
      host.appendChild(code);
    };
    if (!K || typeof K.renderToString !== "function" || !window.LaTeXSplit) { fallback(); return; }
    try {
      const html = K.renderToString(seg.value, {
        displayMode: !!seg.display,
        throwOnError: false,   // 非法公式降级为红色源码，不抛异常打断整条消息
        strict: false,
        trust: false,          // 禁止 \href \url \includegraphics 等外链与外部资源
        macros: {},
        output: "html",
      });
      const span = document.createElement("span");
      span.className = seg.display ? "math-block" : "math-inline";
      span.innerHTML = html;
      host.appendChild(span);
    } catch {
      fallback();
    }
  }

  function renderMsgContent(el, text) {
    const raw = String(text ?? "");
    const splitter = window.LaTeXSplit;
    // 快检：不含 $ 或 \ 的纯文本直接走原路径，零开销
    if (!splitter || typeof splitter.hasMathCandidate !== "function" || !splitter.hasMathCandidate(raw)) {
      el.textContent = raw;
      return;
    }
    let segs;
    try {
      segs = splitter.split(raw);
    } catch {
      el.textContent = raw;
      return;
    }
    if (!segs.length || segs.every((s) => s.type === "text")) {
      el.textContent = raw;
      return;
    }
    for (const s of segs) {
      if (s.type === "math") renderLatexSegment(el, s);
      else el.appendChild(document.createTextNode(s.value));
    }
  }

  function addMsg(text, cls, source) {
    const box = $("#agent-msgs");
    const wrap = document.createElement("div");
    wrap.className = "msg-wrap " + (cls === "user" ? "right" : "left");
    const el = document.createElement("div");
    el.className = "agent-msg " + cls;
    renderMsgContent(el, text);
    const btn = document.createElement("button");
    btn.className = "msg-copy";
    btn.type = "button";
    btn.title = "复制这条消息";
    btn.textContent = "复制";
    btn.addEventListener("click", () => {
      void copyText(text).then((ok) => tip(ok ? "已复制该条消息" : "复制失败"));
    });
    wrap.appendChild(el);
    wrap.appendChild(btn);
    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
    return wrap;
  }

  function clearMsgs() { $("#agent-msgs").innerHTML = ""; }

  function renderConvList() {
    const box = $("#agent-side-list");
    box.innerHTML = "";
    if (!convList.length) {
      box.innerHTML = `<div class="side-empty">还没有历史对话</div>`;
      return;
    }
    for (const c of convList) {
      const row = document.createElement("div");
      row.className = "side-item" + (c.id === currentId ? " active" : "");
      const label = document.createElement("span");
      label.className = "side-item-title";
      label.textContent = c.title || "新对话";
      label.title = c.title || "新对话";
      label.addEventListener("click", () => void loadConv(c.id));
      const meta = document.createElement("span");
      meta.className = "side-item-meta";
      meta.textContent = (c.count || 0) + " 条";
      const del = document.createElement("button");
      del.className = "side-item-del";
      del.type = "button";
      del.title = "删除该对话";
      del.textContent = "×";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        void api.agentConvDelete(c.id).then((list) => {
          convList = list;
          if (c.id === currentId) void startNewConv();
          else renderConvList();
        });
      });
      row.appendChild(label);
      row.appendChild(meta);
      row.appendChild(del);
      box.appendChild(row);
    }
  }

  async function refreshConvs() {
    try { convList = await api.agentConvList(); } catch { convList = []; }
    renderConvList();
  }

  async function startNewConv() {
    try {
      const c = await api.agentConvNew();
      currentId = c.id;
    } catch { currentId = "local-" + Date.now(); }
    messages = [];
    clearMsgs();
    addMsg("叮咚鸡～楼上的下来搞盒蒜啦！左侧可以点开历史对话，设置里能开语音朗读哦。", "bot");
    await refreshConvs();
  }

  async function loadConv(id) {
    try {
      const c = await api.agentConvGet(id);
      if (!c) return;
      currentId = id;
      messages = (c.messages || []).map((m) => ({ role: m.role === "user" ? "user" : "bot", text: m.text, source: m.source }));
      clearMsgs();
      for (const m of messages) addMsg(m.text, m.role, m.source);
      renderConvList();
      tip("已恢复对话：" + (c.title || "新对话"));
    } catch (e) { tip("恢复对话失败：" + (e?.message || e)); }
  }

  function syncSettingsUi() {
    $("#cfg-speak").checked = !!config.speakReply;
    $("#cfg-narrate").checked = config.narrateMarkup !== false;
    $("#cfg-pack").value = config.sfxPack || "fused";
    $("#cfg-volume").value = String(config.sfxVolume ?? 0.75);
    $("#cfg-sfx").checked = config.sfxEnabled !== false;
    $("#cfg-base").value = config.apiBaseUrl || "";
    $("#cfg-key").value = config.apiKey || "";
    $("#cfg-key").placeholder = config.hasApiKey ? "已保存（留空则不修改，输入新值覆盖）" : "未配置时走本地玩梗回复";
    $("#cfg-model").value = config.apiModel || "";
    $("#agent-search").checked = !!config.webSearch;
    updateBadge();
  }

  function updateBadge() {
    const pack = (config.packs && config.packs[config.sfxPack]) || "融合修订音色";
    const engine = modelInfo && modelInfo.ok
      ? (modelInfo.cloudTtsUsable ? "云端+音色迁移" : "本地音色·缓存")
      : "本地音色";
    $("#agent-voice-badge").textContent = `${pack} · ${engine}`;
  }

  async function saveConfig(patch, quiet) {
    try {
      config = await api.agentSetConfig(patch);
      syncSettingsUi();
      if (!quiet) status("已保存");
    } catch (e) {
      status("保存失败：" + (e?.message || e));
    }
  }

  async function speakAnswer(text) {
    if (!config.speakReply || speaking) return;
    speaking = true;
    const img = $(".pet-img");
    img?.classList.add("talking");
    tip(config.narrateMarkup === false
      ? "正在用叮咚鸡音色朗读…"
      : "正在朗读（公式与列表按口语念）…");
    try {
      const res = await api.agentTts(text, { narrate: config.narrateMarkup !== false });
      // 兼容旧返回：字符串 data URL；新返回：{url, converted, cached, spoken}
      const url = typeof res === "string" ? res : res?.url;
      if (!url) throw new Error("未生成音频");
      await new Promise((resolve, reject) => {
        const a = new Audio(url);
        a.volume = Math.max(0, Math.min(1, Number(config.sfxVolume ?? 0.75)));
        a.onended = resolve;
        a.onerror = () => reject(new Error("播放失败"));
        void a.play().catch(reject);
        setTimeout(resolve, 30000);
      });
      if (res?.converted) {
        tip("朗读完成（已把公式/列表转成口语，如 \\alpha 读作「左上右下斜杠alpha」）");
      } else {
        tip(res?.cached ? "朗读完成（缓存命中）" : "朗读完成");
      }
    } catch (e) {
      tip("朗读失败：" + (e?.message || e));
    } finally {
      speaking = false;
      img?.classList.remove("talking");
    }
  }

  async function sendMessage(text) {
    const msg = String(text || "").trim();
    if (!msg) return;
    if (!currentId) await startNewConv();
    addMsg(msg, "user");
    messages.push({ role: "user", text: msg });
    void api.agentConvAppend(currentId, { role: "user", text: msg });
    const pending = addMsg("叮咚鸡思考中…", "sys");
    tip(config.webSearch ? "正在联网搜索并作答…" : "");
    try {
      const history = messages.slice(-12).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
      const res = await api.agentChat(msg, { history, webSearch: !!config.webSearch });
      pending.remove();
      addMsg(res.text, "bot", res.source);
      messages.push({ role: "bot", text: res.text, source: res.source });
      convList = await api.agentConvAppend(currentId, { role: "assistant", text: res.text, source: res.source });
      renderConvList();
      if (config.speakReply) await speakAnswer(res.text);
    } catch (e) {
      pending.remove();
      addMsg("叮咚~ 出了点岔子：" + (e?.message || e), "bot");
    }
  }

  async function showProbe(force) {
    tip("正在检视 API 模型能力…");
    try {
      modelInfo = await api.agentModels(force);
      updateBadge();
      if (!modelInfo.ok) {
        const s = "检视失败：" + (modelInfo.reason || "未知原因");
        tip(s); status(s);
        return;
      }
      const s = `共 ${modelInfo.total} 个模型，语音/多模态相关 ${modelInfo.audioModels.length} 个；` +
        `音频直出 ${modelInfo.audioModality ? "支持" : "不支持"}、TTS 端点 ${modelInfo.ttsEndpoint ? "可用" : "不可用"}、联网搜索(Responses) ${modelInfo.responsesSearch ? "可用" : "不可用"}。`;
      tip(s + (modelInfo.note || ""));
      status(s + (modelInfo.note || ""));
      $("#cfg-tts-hint").textContent = `朗读引擎：${modelInfo.engine === "cloud+local-morph" ? "云端合成 + 本地音色迁移" : "本地定稿音色（结果缓存）"}。${modelInfo.note || ""}`;
      if (!modelInfo.responsesSearch) {
        $("#agent-search").disabled = true;
        $("#agent-search").title = "当前网关不支持 Responses 协议 web_search";
      } else {
        $("#agent-search").disabled = false;
      }
    } catch (e) {
      tip("检视失败：" + (e?.message || e));
    }
  }

  async function openChat(showSettings = false) {
    if (chatOpen) {
      if (showSettings) $("#agent-settings").classList.add("show");
      return;
    }
    chatOpen = true;
    $("#pet-root").classList.add("chat-open");
    $("#agent-ui").classList.add("show");
    // 卡片宽度由 CSS 左右锚定 + 主进程窗口宽共同决定（打开即自动取屏幕 90% 最大值），
    // 这里不需要再写死或清空 inline width。
    await api.agentOpenChat();
    // 关闭后重开默认展开新对话；若当前会话还没聊过则复用，避免堆积空会话
    if (currentId && messages.length === 0) await refreshConvs();
    else await startNewConv();
    if (!modelInfo) void showProbe(false);
    if (showSettings) $("#agent-settings").classList.add("show");
    setTimeout(() => $("#agent-input").focus(), 60);
  }

  async function closeChat() {
    $("#agent-settings").classList.remove("show");
    if (!chatOpen) return;
    chatOpen = false;
    $("#pet-root").classList.remove("chat-open");
    $("#agent-ui").classList.remove("show");
    await api.agentCloseChat();
  }

  function currentMarkdownText() {
    const lines = [`# ${(convList.find((c) => c.id === currentId) || {}).title || "叮咚鸡对话"}`, ""];
    for (const m of messages) lines.push(`## ${m.role === "user" ? "我" : "叮咚鸡"}`, "", m.text, "");
    return lines.join("\n");
  }

  async function init() {
    buildUi();
    try { config = await api.agentConfig(); } catch { /* 用默认配置 */ }
    syncSettingsUi();
    await refreshConvs();

    // 点击桌宠（与拖动、双击区分）→ 弹对话框
    let down = null;
    const img = $(".pet-img");
    img?.addEventListener("mousedown", (e) => {
      if (e.button === 0) down = { x: e.screenX, y: e.screenY };
    });
    window.addEventListener("mouseup", (e) => {
      if (!down) return;
      const dist = Math.hypot(e.screenX - down.x, e.screenY - down.y);
      down = null;
      if (dist < 6) {
        if (clickTimer) clearTimeout(clickTimer);
        clickTimer = setTimeout(() => {
          clickTimer = null;
          playSfx("dingdongji", 400);
          void openChat(false);
        }, 220);
      } else if (dist > 12) {
        playSfx("loushang", 1200);
      }
    });
    img?.addEventListener("mouseenter", () => playSfx("dingdong", 3000));
    img?.addEventListener("dblclick", () => {
      if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
      playSfx("dagoujiao", 600);
    });
    api.onNotice?.((items) => {
      if (items && items.length) playSfx("dingdongji", 4000);
    });
    api.onAgentOpen?.(() => void openChat(false));
    api.onAgentSettings?.(() => void openChat(true));

    // 对话框拖动把手：按住标题栏空白处拖动整个窗口。
    // 这里用「窗口起点 + 鼠标累计位移」直接换算窗口左上角屏幕坐标，
    // 刻意不走 bundle 里基于 offsetX 的宠物拖动公式 —— 对话态下图片在窗口内
    // 偏移 (612,352)，那条公式会让窗口瞬间跳变、把对话框甩出屏幕。
    // 采用增量累加而非绝对差值：窗口移动后若鼠标静止，OS 会对静止光标补发
    // mousemove，增量恒为 0 自动忽略，避免反馈回环把窗口带偏。
    const head = $(".agent-head");
    if (head) {
      let drag = null;
      head.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        // 标题栏内的按钮 / 开关不劫持，保持可点击
        if (e.target?.closest?.("button, label, input, select, textarea, a")) return;
        drag = {
          winX: window.screenX, winY: window.screenY,
          accX: 0, accY: 0,
          lastX: e.screenX, lastY: e.screenY,
        };
        head.classList.add("dragging");
        e.preventDefault();
      });
      window.addEventListener("mousemove", (e) => {
        if (!drag) return;
        // 兜底：光标移出窗口时 mouseup 收不到，拖动状态会卡住 → 鼠标移回来时
        // 窗口会跟着乱跳。buttons 为 0 说明已松开，就地结束拖动（不落盘，
        // 落盘交给 mouseup / blur）。
        if (e.buttons === 0) { drag = null; head.classList.remove("dragging"); return; }
        const dx = e.screenX - drag.lastX;
        const dy = e.screenY - drag.lastY;
        drag.lastX = e.screenX;
        drag.lastY = e.screenY;
        if (!dx && !dy) return;
        drag.accX += dx;
        drag.accY += dy;
        const availW = window.screen?.availWidth || window.innerWidth;
        const availH = window.screen?.availHeight || window.innerHeight;
        const w = window.outerWidth || window.innerWidth;
        // 边界保护：横向至少留 80px 可见，纵向至少留 40px，防止拖丢
        const nx = Math.max(80 - w, Math.min(drag.winX + drag.accX, availW - 80));
        const ny = Math.max(0, Math.min(drag.winY + drag.accY, availH - 40));
        api.dragMove(Math.round(nx), Math.round(ny));
      });
      window.addEventListener("mouseup", () => {
        if (!drag) return;
        const endX = Math.round(Math.max(80 - (window.outerWidth || 900), Math.min(drag.winX + drag.accX, (window.screen?.availWidth || 1152) - 80)));
        const endY = Math.round(Math.max(0, Math.min(drag.winY + drag.accY, (window.screen?.availHeight || 832) - 40)));
        drag = null;
        head.classList.remove("dragging");
        // 落点持久化：关闭对话框后桌宠回到这个位置（与 modalSize(false) 的取值一致）
        api.dragEnd(endX, endY);
      });
      // 切走应用（窗口失焦）时结束拖动，避免回来后窗口乱跳
      window.addEventListener("blur", () => {
        if (!drag) return;
        drag = null;
        head.classList.remove("dragging");
      });
    }

    // 对话框宽度调整：左缘把手（.agent-resize-handle，col-resize 光标）。
    // 物理约束：窗口右缘恒贴屏幕右下、宠物固定在右下角 → 卡片右缘位置在屏幕上锁死，
    // 变宽只能靠窗口左缘向左扩展。所以把手放左缘、且「向左拖 = 变宽」，方向与结果一致。
    // 宽度上限由主进程按屏幕工作区 90% clamp，渲染层不重复算。
    const handle = $("#agent-resize-handle");
    if (handle) {
      let rs = null;
      handle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        // 只记录「光标到窗口左缘的固定内缩距」= 把手内偏移 + 卡片左内边距 18px，
        // 宽度计算全部交给主进程：主进程知道窗口右缘（恒定）与光标屏幕 X，
        // 直接反算新左缘 → 新宽度。渲染层不读 window.innerWidth/screenX，
        // 避免窗口平移引起视口坐标系移动的反馈回环。
        const r = handle.getBoundingClientRect();
        const card = $(".agent-card");
        const cardLeft = card ? card.getBoundingClientRect().left : 18;
        rs = { grabInset: (e.clientX - r.left) + cardLeft };
        handle.classList.add("dragging");
        e.preventDefault();
      });
      window.addEventListener("mousemove", (e) => {
        if (!rs) return;
        // 兜底：光标移出窗口时 mouseup 收不到，拖动状态会卡住 → 鼠标移回来时
        // 对话框会跟着乱跳。mousemove 事件自带 buttons（当前按下的键），
        // 为 0 说明已松开，立即结束拖动。
        if (e.buttons === 0) { rs = null; handle.classList.remove("dragging"); return; }
        const sx = Number(e.screenX);
        if (!Number.isFinite(sx)) return;
        void api.agentResizeChat?.(sx, rs.grabInset);
      });
      window.addEventListener("mouseup", () => {
        if (!rs) return;
        rs = null;
        handle.classList.remove("dragging");
      });
      // 切走应用（窗口失焦）时同样结束拖动，避免回来后乱跳
      window.addEventListener("blur", () => {
        if (!rs) return;
        rs = null;
        handle.classList.remove("dragging");
      });
    }

    $("#agent-close-btn").addEventListener("click", () => void closeChat());
    $("#agent-new").addEventListener("click", () => void startNewConv());
    $("#agent-copy").addEventListener("click", () => {
      void copyText(currentMarkdownText()).then((ok) => tip(ok ? "已复制整个对话（Markdown 文本）" : "复制失败"));
    });
    $("#agent-export").addEventListener("click", () => {
      void api.agentExportMd(currentId).then((r) => {
        if (r?.ok) tip("已导出：" + r.path);
        else if (!r?.canceled) tip("导出失败：" + (r?.error || "未知原因"));
      });
    });
    $("#agent-search").addEventListener("change", (e) => {
      void saveConfig({ webSearch: e.target.checked }, true);
      tip(e.target.checked ? "已开启联网搜索（Responses web_search）" : "已关闭联网搜索");
    });
    $("#agent-probe").addEventListener("click", () => void showProbe(true));
    $("#agent-settings-btn").addEventListener("click", () => {
      syncSettingsUi();
      $("#agent-settings").classList.add("show");
    });
    $("#cfg-close").addEventListener("click", () => {
      $("#agent-settings").classList.remove("show");
      status("");
    });
    $("#cfg-save").addEventListener("click", () => {
      void saveConfig({
        apiBaseUrl: $("#cfg-base").value.trim(),
        apiKey: $("#cfg-key").value.trim(),
        apiModel: $("#cfg-model").value.trim(),
      });
    });
    $("#cfg-speak").addEventListener("change", (e) => {
      void saveConfig({ speakReply: e.target.checked });
    });
    $("#cfg-narrate").addEventListener("change", (e) => {
      void saveConfig({ narrateMarkup: e.target.checked }, true);
      tip(e.target.checked ? "已开启公式/列表口述朗读" : "已关闭口述，按原文朗读");
    });
    $("#cfg-pack").addEventListener("change", (e) => {
      void saveConfig({ sfxPack: e.target.value }, true);
      playSfx("dingdongji", 0);
    });
    $("#cfg-volume").addEventListener("input", (e) => {
      config.sfxVolume = Number(e.target.value);
    });
    $("#cfg-volume").addEventListener("change", (e) => {
      void saveConfig({ sfxVolume: Number(e.target.value) }, true);
    });
    $("#cfg-sfx").addEventListener("change", (e) => {
      void saveConfig({ sfxEnabled: e.target.checked }, true);
    });
    $("#cfg-test").addEventListener("click", () => {
      playSfx("dingdongji", 0);
      status("已播放当前套系的「叮咚鸡」音效");
    });
    $("#cfg-probe").addEventListener("click", () => void showProbe(true));
    $("#agent-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("#agent-input");
      const v = input.value.trim();
      if (!v) return;
      input.value = "";
      void sendMessage(v);
    });
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if ($("#agent-settings").classList.contains("show")) $("#agent-settings").classList.remove("show");
      else if (chatOpen) void closeChat();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => void init());
  } else {
    void init();
  }
})();
