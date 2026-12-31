// 用 Node spawn explorer.exe 打开 lnk（UTF-16 安全传参，绕开 Git Bash 的 ANSI 中文损坏）
// 用途：验证 gen-lnk.cjs 生成的快捷方式能否真的启动桌宠
const { spawn } = require("child_process");
const path = require("path");
const os = require("os");
// 默认目标 = 桌面「叮咚鸡.lnk」；也可用 argv[2] 指定任意 lnk
const LNK = process.argv[2] || path.join(os.homedir(), "Desktop", "叮咚鸡.lnk");
const p = spawn("explorer.exe", [LNK], { detached: true, stdio: "ignore" });
p.unref();
console.log("spawned explorer.exe to open:", LNK);
