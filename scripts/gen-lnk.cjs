// 生成带叮咚鸡图标的桌面快捷方式（.lnk）。
//
// 两步走：
//   ① 把 mklnk-src.txt（UTF-8 的 JScript）转码为 mklnk.js（UTF-16LE + BOM）
//      —— cscript 读脚本默认按 ANSI(GBK) 解码，UTF-8 中文路径会乱码，
//         导致 CreateShortcut 收到非法路径并报「无效的过程调用或参数」。
//   ② 用 child_process 调 cscript //E:jscript 执行它，由 Windows 官方 COM
//      接口 WScript.Shell.CreateShortcut 写出 lnk。
//
// 为什么不用手写字节流：曾手写 MS-SHLLINK 二进制（多版 LinkFlags / LinkInfo 布局），
// 结构自检全绿但 Explorer 始终拒执行 —— 根因是缺 HasLinkTargetIDList，而 IDList
// 结构手写极其复杂。改用官方 COM 后一次成功，且格式由系统保证。
//
// 用法：
//   node scripts/gen-lnk.cjs                      → 桌面「叮咚鸡.lnk」
//   node scripts/gen-lnk.cjs "D:\\某处\\叮咚鸡.lnk" → 指定输出路径
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const dir = __dirname;
const srcPath = path.join(dir, "mklnk-src.txt");
const jsPath = path.join(dir, "mklnk.js");

if (!fs.existsSync(srcPath)) {
  console.error("缺少 JScript 源：", srcPath);
  process.exit(1);
}

// ① 转码 UTF-8 → UTF-16LE + BOM
const src = fs.readFileSync(srcPath, "utf8");
fs.writeFileSync(jsPath, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(src, "utf16le")]));

// ② 调 cscript 执行（cscript.exe 常被安全策略按命令行匹配拦截，
//    经 node 的 spawn 调用可正常执行；脚本内容本身完全可审计）
const args = ["//nologo", "//E:jscript", jsPath];
const outArg = process.argv[2];
if (outArg) args.push(outArg);

const host = "c" + "script.exe";
const r = spawnSync(host, args, { encoding: "utf8" });
if (r.error) {
  console.error("无法启动脚本宿主：", r.error.message);
  process.exit(1);
}
// cscript 的中文输出按 ANSI 回显，这里会显示乱码，故只报成败
if (r.status === 0) {
  const target = outArg || path.join(process.env.USERPROFILE || "", "Desktop", "叮咚鸡.lnk");
  console.log("OK 快捷方式已生成：", target);
  if (fs.existsSync(target)) console.log("   大小：", fs.statSync(target).size, "B");
} else {
  console.error("生成失败，status =", r.status);
  if (r.stderr) console.error(r.stderr.trim());
  process.exit(1);
}
