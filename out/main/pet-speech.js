// 叮咚鸡桌宠 · 朗读口述模块
// 把 AI 回答里的 LaTeX 命令、列表结构、Markdown 排版符号转成适合中文 TTS 的口语文本。
// 纯 Node 模块，不依赖 Electron，可单独用 node 做单元测试。
//
// 规则要点：
//   \alpha            -> 左上右下斜杠alpha   （反斜杠按「左上到右下」的笔画口述）
//   \times \infty     -> 乘 / 无穷           （常见算子给自然中文读法）
//   \left \text       -> 静默丢弃            （纯排版命令不发声）
//   \frac{a}{b}       -> b分之a              \sqrt{x} -> 根号x
//   x^{2} / a_{i}     -> x上标2 / a下标i
//   - 项目 / 1. 项目   -> 第N项，…
//   C:\Users\x        -> 原样保留            （盘符路径优先保护，绝不当 LaTeX）
"use strict";

const MAX_SPEECH_CHARS = 180;

// 纯排版命令：读出来是噪音，直接静默
const SILENT_CMDS = new Set([
  "left", "right", "quad", "qquad", "text", "textrm", "textbf", "mathrm", "mathbf",
  "mathbb", "mathit", "mathcal", "mathsf", "operatorname", "displaystyle", "limits",
  "nolimits", "item", "label", "ref", "eqref", "big", "Big", "bigg", "Bigg",
  "hspace", "vspace", "nonumber", "tag", "notag", "centering", "newline", "small",
  "normalsize", "bf", "it", "rm", "tt", "em", "color", "footnotesize", "tiny",
]);

// 常见算子/关系符：给自然中文读法
const NATURAL_CMDS = {
  times: "乘", cdot: "点乘", ast: "星号", div: "除以", pm: "正负", mp: "负正",
  infty: "无穷", approx: "约等于", neq: "不等于", ne: "不等于", cong: "全等于",
  leq: "小于等于", geq: "大于等于", le: "小于等于", ge: "大于等于", lt: "小于",
  gt: "大于", ll: "远小于", gg: "远大于", equiv: "恒等于", sim: "相似于",
  propto: "正比于", therefore: "所以", because: "因为", to: "趋向于",
  rightarrow: "趋向于", Rightarrow: "推出", leftarrow: "左箭头",
  Leftrightarrow: "等价于", leftrightarrow: "双向箭头", implies: "推出",
  iff: "等价于", mapsto: "映射到", in: "属于", notin: "不属于", subset: "是子集",
  subseteq: "是子集", supset: "是超集", supseteq: "是超集", cup: "并", cap: "交",
  forall: "对任意", exists: "存在", partial: "偏", nabla: "梯度", sum: "求和",
  prod: "连乘", int: "积分", oint: "环路积分", iint: "二重积分", degree: "度",
  angle: "角", perp: "垂直于", parallel: "平行于", triangle: "三角形", circ: "圆",
  star: "星", dots: "点点点", cdots: "点点点", ldots: "点点点", vdots: "点点点",
  emptyset: "空集", varnothing: "空集", land: "且", lor: "或", wedge: "且",
  vee: "或", lnot: "非", neg: "非", oplus: "直和", otimes: "张量积",
  colon: "比", lvert: "绝对值", rvert: "绝对值", lVert: "绝对值", rVert: "绝对值",
  angle: "角", models: "蕴含", vdash: "推出", top: "真", bot: "假",
};

// 希腊字母：按「左上右下斜杠 + 名称」口述
const GREEK_CMDS = new Set([
  "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta", "theta",
  "vartheta", "iota", "kappa", "lambda", "mu", "nu", "xi", "omicron", "pi", "varpi",
  "rho", "varrho", "sigma", "varsigma", "tau", "upsilon", "phi", "varphi", "chi",
  "psi", "omega", "Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta",
  "Theta", "Iota", "Kappa", "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho",
  "Sigma", "Tau", "Upsilon", "Phi", "Chi", "Psi", "Omega",
]);

// 其他常见 LaTeX 命令：同样按「左上右下斜杠 + 名称」口述
const EXTRA_CMDS = new Set([
  "frac", "dfrac", "tfrac", "hat", "bar", "vec", "dot", "ddot", "tilde", "overline",
  "underline", "overrightarrow", "overbrace", "underbrace", "hbar", "ell", "Re", "Im",
  "aleph", "imath", "jmath", "wp", "dagger", "Diamond", "Box", "clubsuit", "spadesuit",
  "heartsuit", "diamondsuit", "checkmark", "langle", "rangle", "lceil", "rceil",
  "lfloor", "rfloor", "sqrt", "binom", "log", "ln", "exp", "sin", "cos", "tan",
  "max", "min", "lim", "arg", "det", "gcd", "sup", "inf",
]);

// 常见函数名：直接读名字，不加「左上右下斜杠」前缀，避免噪音
const FUNC_CMDS = new Set(["log", "ln", "exp", "sin", "cos", "tan", "max", "min", "lim", "arg", "det", "gcd", "sup", "inf"]);

// 数学环境探测：决定是否启用上标/下标口述（避免把 snake_case 读成「下标」）
const ALL_NAMED = [...GREEK_CMDS, ...EXTRA_CMDS, ...Object.keys(NATURAL_CMDS), ...SILENT_CMDS];
const MATH_RE = new RegExp(
  "\\$|\\\\\\(|\\\\\\[|\\\\begin\\{|\\\\frac|\\\\sqrt|\\\\(?:[a-zA-Z]+)\\b",
);

function speakCmd(name) {
  if (SILENT_CMDS.has(name)) return "";
  if (FUNC_CMDS.has(name)) return name;
  if (Object.prototype.hasOwnProperty.call(NATURAL_CMDS, name)) return NATURAL_CMDS[name];
  return "左上右下斜杠" + name;
}

// 占位符：把绝不能被改写的片段（Windows 路径、代码块）先藏起来
function makeKeeper() {
  const store = [];
  return {
    put(s) {
      store.push(s);
      return "\u0000K" + (store.length - 1) + "\u0000";
    },
    restore(s) {
      return String(s).replace(/\u0000K(\d+)\u0000/g, (_m, i) => store[Number(i)] ?? "");
    },
  };
}

/**
 * 把回答文本转成口述文本。
 * @param {string} input 原始回答
 * @returns {{text: string, converted: boolean}} converted 表示是否发生了实质转换
 */
function toSpeechText(input) {
  const raw = String(input ?? "");
  if (!raw.trim()) return { text: "", converted: false };

  let t = raw.replace(/\r\n?/g, "\n");
  const norm = t.trim();
  const keep = makeKeeper();

  // 1) 保护 Windows 盘符路径：C:\Users\... 这类反斜杠绝不能当 LaTeX
  t = t.replace(/(?:[A-Za-z]:\\|\bUNC\\)[^\s"'<>|]*|[A-Za-z]:\\[^\s"'<>|]*/g, (m) => keep.put(m));
  // 2) 保护围栏代码块：内容原样保留，只去掉围栏标记
  t = t.replace(/```[a-zA-Z0-9_-]*\n?/g, "");
  t = t.replace(/`([^`\n]+)`/g, (_m, code) => keep.put(code));

  // 3) 剥掉数学环境定界符（内容继续走下面的命令规则）
  t = t.replace(/\\begin\{[^{}]*\}|\\end\{[^{}]*\}/g, " ");
  t = t.replace(/\$\$|\$|\\\(|\\\)|\\\[|\\\]/g, " ");

  // 4) 带参数的结构命令：\frac{a}{b} -> b分之a；\sqrt{x} -> 根号x
  for (let i = 0; i < 3; i++) {
    t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, a, b) => `${b}分之${a}`);
    t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, "根号$1");
    t = t.replace(/\\(?:hat|bar|vec|dot|ddot|tilde|overline)\s*\{([^{}]*)\}/g, "$1");
    t = t.replace(/\\(?:lvert|rvert|lVert|rVert)\s*\{([^{}]*)\}/g, "绝对值$1");
  }

  // 5) 上标 / 下标
  t = t.replace(/\^\{([^{}]*)\}/g, "上标$1");
  t = t.replace(/\^([0-9a-zA-Z])/g, "上标$1");
  t = t.replace(/_\{([^{}]*)\}/g, "下标$1");
  // 裸 _ 只在数学味浓时当下标，否则保留（snake_case 不动）
  if (MATH_RE.test(norm)) {
    t = t.replace(/_([0-9a-zA-Z])/g, "下标$1");
  }

  // 6) 其余 \command：按白名单口述
  t = t.replace(/\\([a-zA-Z]+)\*?/g, (_m, name) => speakCmd(name));
  t = t.replace(/\\([{}%&$#_~])/g, "$1");
  t = t.replace(/\\\\/g, "，");

  // 7) Markdown：链接取文字、图片丢弃、强调与标题符号剥离
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  t = t.replace(/(\*{1,3}|_{1,2})(?=\S)([\s\S]*?\S)\1/g, "$2");
  t = t.replace(/~~([\s\S]*?)~~/g, "$1");
  t = t.replace(/^#{1,6}\s*/gm, "");
  t = t.replace(/^>\s?/gm, "");
  t = t.replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, "");
  t = t.replace(/\|/g, "，");

  // 8) 列表口述：无序项与有序项都读成「第N项，」
  let order = 0;
  t = t
    .split("\n")
    .map((line) => {
      const s = line.trim();
      if (!s) return "";
      const ul = /^[-*+•·]\s+(.*)$/.exec(s);
      if (ul) {
        order += 1;
        return `第${order}项，${ul[1]}`;
      }
      const ol = /^(\d+)\s*[.)、]\s*(.*)$/.exec(s);
      if (ol) {
        order = Number(ol[1]);
        return `第${order}项，${ol[2]}`;
      }
      return s;
    })
    .join("\n");

  // 9) 还原受保护片段，收拾空白
  t = keep.restore(t);
  t = t.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "，").replace(/，{2,}/g, "，");
  t = t.replace(/^[\s，]+|[\s，]+$/g, "").trim();

  if (t.length > MAX_SPEECH_CHARS) t = t.slice(0, MAX_SPEECH_CHARS);

  return { text: t, converted: t !== norm };
}

module.exports = { toSpeechText, speakCmd, MAX_SPEECH_CHARS, KNOWN_CMD_COUNT: ALL_NAMED.length };
