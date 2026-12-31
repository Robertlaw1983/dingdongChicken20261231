// LaTeX 切分模块单测：node out/renderer/assets/latex-split.test.js
"use strict";
const { split, hasMathCandidate } = require("./latex-split");

function summary(src) {
  return split(src)
    .map((s) => (s.type === "math" ? `[M${s.display ? "b" : "i"}:${s.value}]` : `[T:${s.value}]`))
    .join("");
}

const cases = [
  {
    name: "行内 $ 公式",
    input: "能量公式 $E = mc^2$ 很有名",
    expect: "[T:能量公式 ][Mi:E = mc^2][T: 很有名]",
  },
  {
    name: "块级 $$ 公式",
    input: "推导如下：\n$$\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$\n完毕",
    expect: "[T:推导如下：\n][Mb:\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}][T:\n完毕]",
  },
  {
    name: "括号定界符",
    input: "设 \\(x=1\\) 且 \\[y=2\\]",
    expect: "[T:设 ][Mi:x=1][T: 且 ][Mb:y=2]",
  },
  {
    name: "裸希腊字母",
    input: "系数 \\alpha 与 \\beta 的比值",
    expect: "[T:系数 ][Mi:\\alpha][T: 与 ][Mi:\\beta][T: 的比值]",
  },
  {
    name: "裸命令带上下标",
    input: "序列 \\lambda_i 收敛到 \\infty",
    expect: "[T:序列 ][Mi:\\lambda_i][T: 收敛到 ][Mi:\\infty]",
  },
  {
    name: "latex 围栏代码块",
    input: "公式：\n```latex\nx = \\frac{1}{2}\n```\n结束",
    expect: "[T:公式：\n][Mb:x = \\frac{1}{2}][T:\n结束]",
  },
  {
    name: "非 latex 代码块保留原文",
    input: "```js\nconst a = 1;\n```",
    expect: "[T:```js\nconst a = 1;\n```]",
  },
  {
    name: "Windows 路径不误伤",
    input: "文件在 C:\\Users\\admin\\app.py",
    expect: "[T:文件在 C:\\Users\\admin\\app.py]",
  },
  {
    name: "UNC 与正斜杠路径不误伤",
    input: "共享路径 \\\\server\\share 和 /usr/local/bin",
    expect: "[T:共享路径 \\\\server\\share 和 /usr/local/bin]",
  },
  {
    name: "美元金额不误判（后跟数字）",
    input: "花了 $5 又花了 $10",
    expect: "[T:花了 $5 又花了 $10]",
  },
  {
    name: "转义美元符",
    input: "价格是 \\$99 元",
    expect: "[T:价格是 $99 元]",
  },
  {
    name: "未知命令保留原文",
    input: "用 \\foobar 和 \\unknowncmd 测试",
    expect: "[T:用 \\foobar 和 \\unknowncmd 测试]",
  },
  {
    name: "纯中文完全不受影响",
    input: "叮咚鸡在线，楼上的下来搞盒蒜",
    expect: "[T:叮咚鸡在线，楼上的下来搞盒蒜]",
  },
  {
    name: "列表与公式混排",
    input: "要点：\n1. 用 $\\alpha$ 系数\n2. 路径 C:\\data\\x.csv",
    expect: "[T:要点：\n1. 用 ][Mi:\\alpha][T: 系数\n2. 路径 C:\\data\\x.csv]",
  },
  {
    name: "XSS 载荷落在文本片段",
    input: '<img src=x onerror="alert(1)"> 与 $x$',
    expect: '[T:<img src=x onerror="alert(1)"> 与 ][Mi:x]',
  },
  {
    name: "未闭合 $ 不吞内容",
    input: "只有一个 $ 符号在这里",
    expect: "[T:只有一个 $ 符号在这里]",
  },
  {
    name: "未闭合围栏不吞内容",
    input: "开头 ```latex 没有闭合",
    expect: "[T:开头 ```latex 没有闭合]",
  },
  {
    name: "多个块级公式",
    input: "$$a$$ 中间 $$b$$",
    expect: "[Mb:a][T: 中间 ][Mb:b]",
  },
  {
    name: "矩阵环境",
    input: "$$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$$",
    expect: "[Mb:\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}]",
  },
];

let pass = 0;
let fail = 0;
for (const c of cases) {
  const got = summary(c.input);
  const ok = got === c.expect;
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"} | ${c.name}`);
  if (!ok) {
    console.log(`  输入: ${JSON.stringify(c.input)}`);
    console.log(`  期望: ${c.expect}`);
    console.log(`  实际: ${got}`);
  }
}

// hasMathCandidate 快检
const hc = [
  ["普通中文", "叮咚鸡在线", false],
  ["含美元", "价格 $5", true],
  ["含反斜杠", "路径 \\alpha", true],
];
for (const [n, s, want] of hc) {
  const got = hasMathCandidate(s);
  const ok = got === want;
  if (ok) pass += 1; else fail += 1;
  console.log(`${ok ? "PASS" : "FAIL"} | hasMathCandidate ${n} -> ${got}`);
}

console.log(`\n合计 ${pass + fail} 例，通过 ${pass}，失败 ${fail}`);
process.exit(fail ? 1 : 0);
