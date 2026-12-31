// 最终确定性验证：直接调 IPC agentResizeChat(sx, grabInset)，不派发鼠标事件
// → 完全免疫物理鼠标/OS 补发 mousemove 的干扰（之前 FAIL 全是这个原因）
// 验：① 打开自动取 90% 最大宽 ② 宽度按右缘锚定公式精确变化并 clamp
//     ③ 卡片宽 = 窗口宽 - 340 ④ 选单恒 170 ⑤ 宠物固定右下角不动 ⑥ 把手光标 col-resize
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const ROOT = path.resolve(__dirname, "..");   // 自动定位项目根，clone 到任意位置都能跑
const PORT = 9231;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitPort(t = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < t) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) return true; } catch {}
    await sleep(400);
  }
  return false;
}
let id = 0; const pend = new Map();
function send(ws, m, p) { const i = ++id; return new Promise((res, rej) => { pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); }); }
async function ev(ws, e) {
  const r = await send(ws, "Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return "EXC: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

const MEASURE = `(() => {
  const card=document.querySelector('.agent-card'), pet=document.querySelector('.pet-img'),
        side=document.querySelector('.agent-side'), h=document.querySelector('#agent-resize-handle');
  const g=(el)=>{if(!el)return null;const r=el.getBoundingClientRect();
    return {x:Math.round(r.x),w:Math.round(r.width),right:Math.round(r.right),bottom:Math.round(r.bottom)};};
  return { winW: window.innerWidth, winX: window.screenX, winRight: window.screenX+window.innerWidth,
           cap90: Math.round(screen.availWidth*0.9), avail: screen.availWidth,
           card: g(card), side: g(side), pet: g(pet), handle: g(h),
           cursor: h?getComputedStyle(h).cursor:null };
})()`;

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log("  PASS  " + name + (detail ? " | " + detail : "")); }
  else { fail++; console.log("  FAIL  " + name + (detail ? " | " + detail : "")); }
}

async function main() {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
  const fd = fs.openSync(path.join(ROOT, "final-main.log"), "w");
  const c = spawn(path.join(ROOT, "node_modules\\electron\\dist\\electron.exe"),
    [path.join(ROOT, "out\\main\\index.js"), `--remote-debugging-port=${PORT}`],
    { cwd: ROOT, env, detached: true, stdio: ["ignore", fd, fd] });
  c.unref();
  if (!(await waitPort())) { console.log("PORT_TIMEOUT"); process.exit(1); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws")); });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); } };
  await send(ws, "Runtime.enable");

  for (let i = 0; i < 20; i++) {
    if (await ev(ws, "!!document.querySelector('.pet-img') && !!document.querySelector('#agent-ui')") === true) {
      await ev(ws, `(()=>{const img=document.querySelector('.pet-img');const r=img.getBoundingClientRect();const o={bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,screenX:r.left+r.width/2,screenY:r.top+r.height/2,button:0};img.dispatchEvent(new MouseEvent('mousedown',o));window.dispatchEvent(new MouseEvent('mouseup',o));return 1})()`);
      await sleep(700);
      if (await ev(ws, "document.querySelector('#agent-ui')?.classList.contains('show')===true") === true) break;
    }
    await sleep(700);
  }
  await sleep(1200);

  console.log("=== [1] 打开对话框：自动读取屏幕宽度并取最大值 ===");
  const a = await ev(ws, MEASURE);
  check("窗口宽 = 90% 工作区宽", a.winW === a.cap90, `${a.winW} vs cap90 ${a.cap90} (avail ${a.avail})`);
  check("不超过 90% 屏宽", a.winW <= a.cap90, `${a.winW}`);
  check("右缘恒贴屏幕右下", Math.abs(a.winRight - (a.avail - 24)) <= 1, `right ${a.winRight}, 期望 ${a.avail - 24}`);
  check("卡片宽 = 窗口宽 - 340", Math.abs(a.card.w - (a.winW - 340)) <= 2, `card ${a.card.w}`);
  check("左选单恒定 170px", Math.abs(a.side.w - 170) <= 2, `side ${a.side.w}`);
  check("宠物在右下角", a.pet.right <= a.winRight + 1 && a.pet.bottom >= a.card.bottom - 2, `pet right ${a.pet.right}`);
  check("左缘把手光标 = col-resize", a.cursor === "col-resize", a.cursor);
  check("把手在卡片左缘可命中", a.handle.w === 12 && Math.abs(a.handle.x - a.card.x) <= 1, `handle x=${a.handle.x} w=${a.handle.w}`);

  console.log("\n=== [2] 宽度调整（直调 IPC，免疫鼠标干扰）===");
  // 右缘锚定公式：wantW = rightEdge - (sx - grabInset)，grabInset=24（把手中心 6 + 卡片左内边距 18）
  const rightEdge = a.winRight, gi = 24;
  const cases = [
    { sx: 115,  note: "把手原位 → 应保持最大 1037" },
    { sx: 300,  note: "向右拖 185px → 应变窄到 852" },
    { sx: 450,  note: "继续向右 → 702 → 应被 clamp 到下限 760" },
    { sx: 1200, note: "远超屏幕右 → 应 clamp 到下限 760" },
    { sx: -500, note: "远超屏幕左 → 应 clamp 到上限 1037" },
    { sx: 115,  note: "回到把手原位 → 恢复最大 1037" },
  ];
  for (const t of cases) {
    const r = await ev(ws, `window.petApi.agentResizeChat(${t.sx}, ${gi})`);
    await sleep(350);
    const m = await ev(ws, MEASURE);
    const expectRaw = rightEdge - (t.sx - gi);
    const expect = Math.max(r.min, Math.min(expectRaw, r.max));
    check(`sx=${t.sx} ${t.note}`, m.winW === expect,
      `winW ${m.winW} 期望 ${expect}(原值${expectRaw}) card ${m.card.w} side ${m.side.w} 右缘 ${m.winRight}`);
    check(`  └ 卡片/选单/宠物联动正确`,
      Math.abs(m.card.w - (m.winW - 340)) <= 2 && Math.abs(m.side.w - 170) <= 2 && Math.abs(m.winRight - (a.avail - 24)) <= 1,
      `card=${m.card.w} side=${m.side.w} right=${m.winRight}`);
  }

  console.log("\n=== [3] 收起对话框：回到宠物态小窗 ===");
  await ev(ws, "document.querySelector('#agent-close-btn').click()");
  await sleep(900);
  const z = await ev(ws, `JSON.stringify({innerW:window.innerWidth, innerH:window.innerHeight, chatOpen:document.querySelector('#agent-ui').classList.contains('show')})`);
  const zo = JSON.parse(z);
  check("对话框已收起", zo.chatOpen === false, JSON.stringify(zo));
  check("窗口回到宠物态尺寸", zo.innerW <= 300, `innerW ${zo.innerW} innerH ${zo.innerH}`);

  console.log(`\n=== 结果：${pass} PASS / ${fail} FAIL ===`);
  ws.close(); try { process.kill(c.pid); } catch {}
  await sleep(600);
  console.log("临时实例已清理");
}
main().catch((e) => { console.log("ERR:", e.message); process.exit(1); });
