// 口述模块单测：node out/main/pet-speech.test.js
"use strict";
const { toSpeechText } = require("./pet-speech");

const cases = [
  ["基础希腊字母", "角度是 \\alpha 和 \\beta", "角度是 左上右下斜杠alpha 和 左上右下斜杠beta"],
  ["常见算子", "a \\times b \\approx c", "a 乘 b 约等于 c"],
  ["排版命令静默", "\\left( \\frac{1}{2} \\right)", "( 2分之1 )"],
  ["根号与分数", "\\sqrt{2} 等于 \\frac{22}{7}", "根号2 等于 7分之22"],
  ["上下标", "x^{2} + a_{i} = y^3", "x上标2 + a下标i = y上标3"],
  ["无序列表", "要点：\n- 第一项\n- 第二项", "要点：，第1项，第一项，第2项，第二项"],
  ["有序列表", "步骤\n1. 先做A\n2. 再做B", "步骤，第1项，先做A，第2项，再做B"],
  ["Windows 路径不误伤", "文件在 C:\\Users\\admin\\app.py", "文件在 C:\\Users\\admin\\app.py"],
  ["行内代码保留", "运行 `npm run dev` 即可", "运行 npm run dev 即可"],
  ["强调符号剥离", "**重点**和*次要*都要说", "重点和次要都要说"],
  ["链接只留文字", "看[文档](https://example.com)吧", "看文档吧"],
  ["标题符号剥离", "## 小标题\n正文", "小标题，正文"],
  ["函数名不加前缀", "\\log x 与 \\sin \\theta", "log x 与 sin 左上右下斜杠theta"],
  ["普通中文不受影响", "叮咚鸡在线，楼上的下来搞盒蒜", "叮咚鸡在线，楼上的下来搞盒蒜"],
  ["混合场景", "结论：\n1. 用 $\\alpha$ 系数\n2. 路径 C:\\data\\x.csv", "结论：，第1项，用 左上右下斜杠alpha 系数，第2项，路径 C:\\data\\x.csv"],
];

let pass = 0;
let fail = 0;
for (const [name, input, expect] of cases) {
  const got = toSpeechText(input).text;
  const ok = got === expect;
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}`);
  if (!ok) {
    console.log(`  输入: ${JSON.stringify(input)}`);
    console.log(`  期望: ${JSON.stringify(expect)}`);
    console.log(`  实际: ${JSON.stringify(got)}`);
  }
}
console.log(`\n合计 ${pass + fail} 例，通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
