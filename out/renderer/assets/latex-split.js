// 叮咚鸡桌宠 · LaTeX 切分模块（渲染层）
// 把 AI 回答切成「普通文本」与「数学公式」两类片段，交给渲染层分别处理：
//   普通文本 -> createTextNode（浏览器自动转义，无 XSS 风险）
//   公式片段 -> katex.renderToString（渲染失败则降级回原文，绝不丢内容）
//
// UMD 风格：浏览器挂 window.LaTeXSplit，Node 里可 require 做单元测试。
//
// 支持的公式来源：
//   ```latex / ```tex ...```   围栏代码块，整体作块级公式
//   $$...$$  \[...\]           块级
//   $...$    \(...\)           行内（遵循 KaTeX 官方 auto-render 的空格与数字规则）
//   \alpha 这类裸命令           仅当命令在白名单内才识别，故 C:\Users\admin 不会被误伤
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LaTeXSplit = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // 裸命令白名单：只有这些命令开头的反斜杠片段才按公式处理。
  // 刻意不含 \begin/\end/\item 等环境命令——桌宠气泡不需要，且能进一步降低误判。
  const KNOWN_CMDS = new Set([
    // 希腊字母（小写）
    "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta", "theta",
    "vartheta", "iota", "kappa", "lambda", "mu", "nu", "xi", "omicron", "pi", "varpi",
    "rho", "varrho", "sigma", "varsigma", "tau", "upsilon", "phi", "varphi", "chi", "psi",
    "omega",
    // 希腊字母（大写）
    "Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota", "Kappa",
    "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho", "Sigma", "Tau", "Upsilon", "Phi",
    "Chi", "Psi", "Omega",
    // 运算与关系
    "times", "cdot", "div", "pm", "mp", "ast", "star", "circ", "bullet",
    "leq", "geq", "le", "ge", "neq", "ne", "equiv", "approx", "sim", "simeq", "cong",
    "propto", "ll", "gg", "prec", "succ", "subset", "subseteq", "supset", "supseteq",
    "in", "notin", "ni", "cup", "cap", "setminus", "emptyset", "varnothing",
    "forall", "exists", "nexists", "neg", "lnot", "land", "wedge", "lor", "vee",
    "implies", "iff", "to", "rightarrow", "Rightarrow", "leftarrow", "Leftarrow",
    "leftrightarrow", "Leftrightarrow", "mapsto", "longrightarrow",
    "therefore", "because", "perp", "parallel", "mid", "nmid",
    // 结构与装饰
    "frac", "dfrac", "tfrac", "cfrac", "binom", "sqrt", "sum", "prod", "int", "iint",
    "iiint", "oint", "lim", "limsup", "liminf", "infty", "partial", "nabla",
    "hat", "bar", "vec", "dot", "ddot", "tilde", "widehat", "widetilde", "overline",
    "underline", "overbrace", "underbrace", "overrightarrow",
    "left", "right", "big", "Big", "bigg", "Bigg", "bigl", "bigr",
    "langle", "rangle", "lfloor", "rfloor", "lceil", "rceil", "lvert", "rvert",
    "lVert", "rVert", "vert", "Vert",
    "quad", "qquad", "space", "hspace", "vspace", "!", ",", ";", ":",
    // 函数与算子
    "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh",
    "cosh", "tanh", "log", "ln", "lg", "exp", "max", "min", "sup", "inf", "det", "dim",
    "gcd", "arg", "deg", "ker",
    // 常用符号
    "hbar", "ell", "Re", "Im", "aleph", "wp", "dagger", "ddagger", "angle", "triangle",
    "square", "Box", "Diamond", "checkmark", "top", "bot", "models", "vdash", "dashv",
    "degree", "celsius", "dots", "ldots", "cdots", "vdots", "ddots",
    "oplus", "ominus", "otimes", "oslash", "odot",
    "text", "textrm", "textbf", "mathrm", "mathbf", "mathbb", "mathcal", "mathit",
    "mathsf", "operatorname", "displaystyle", "textstyle", "color", "boxed",
    "begin", "end",
  ]);

  // 裸命令向后吞并时允许的「数学安全字符」：不含换行，避免跨行吞掉整段中文
  const MATH_CH = /[A-Za-z0-9^_{}\\+\-*/=<>()\[\].,;:!? \t]/;
  const BARE_MAX_LEN = 300;
  const LATEX_LANGS = ["latex", "tex", "math", "katex"];
  const FENCE_LANG_RE = /^```([a-zA-Z0-9_-]*)\n?/;

  function isPathContext(src, i) {
    // 紧邻在盘符（C:）或反斜杠/斜杠之后的反斜杠视为路径分隔符，绝不当 LaTeX
    const before = src.slice(Math.max(0, i - 2), i);
    return /[A-Za-z]:$/.test(before) || before.endsWith("\\") || before.endsWith("/");
  }

  /**
   * 从裸反斜杠命令处向后扩展出一个数学片段（不回溯，避免吃掉已入缓冲的字符）。
   * @returns {{value: string, consumed: number} | null} consumed 为从 i 起应跳过的字符数
   */
  function extractBareMath(src, i) {
    const cmd = /^\\([a-zA-Z]+)\*?/.exec(src.slice(i, i + 64));
    if (!cmd) return null;
    const name = cmd[1];
    if (!KNOWN_CMDS.has(name)) return null;

    let end = i + cmd[0].length;
    while (end < src.length && end - i < BARE_MAX_LEN && MATH_CH.test(src[end])) end += 1;
    // 尾部空白还给正文，避免公式与后文粘连时吃掉分隔空格
    let stop = end;
    while (stop > i + cmd[0].length && /[ \t]/.test(src[stop - 1])) stop -= 1;
    const value = src.slice(i, stop).trim();
    if (!value) return null;
    return { value, consumed: stop - i };
  }

  /**
   * 把文本切分为片段数组。
   * @param {string} src
   * @returns {Array<{type: "text"|"math", value: string, display: boolean, raw: string}>}
   */
  function split(src) {
    const text = String(src ?? "");
    const out = [];
    let buf = "";
    let i = 0;
    const flush = () => {
      if (buf) { out.push({ type: "text", value: buf, display: false, raw: buf }); buf = ""; }
    };
    const pushMath = (value, display, raw) => {
      flush();
      out.push({ type: "math", value, display, raw });
    };

    while (i < text.length) {
      // 围栏代码块：```latex 整体作块级公式，其余语言保留原文
      if (text.startsWith("```", i)) {
        const end = text.indexOf("```", i + 3);
        if (end !== -1) {
          const block = text.slice(i, end + 3);
          const m = FENCE_LANG_RE.exec(block);
          const lang = (m?.[1] || "").toLowerCase();
          const inner = block.slice(m ? m[0].length : 3, block.length - 3).replace(/\s+$/, "");
          if (LATEX_LANGS.includes(lang) && inner.trim()) pushMath(inner.trim(), true, block);
          else buf += block;
          i = end + 3;
          continue;
        }
      }
      // 转义的 \$ 直接当普通文本
      if (text[i] === "\\" && text[i + 1] === "$") { buf += "$"; i += 2; continue; }
      // 块级 $$...$$
      if (text.startsWith("$$", i)) {
        const end = text.indexOf("$$", i + 2);
        if (end !== -1 && text.slice(i + 2, end).trim()) {
          pushMath(text.slice(i + 2, end), true, text.slice(i, end + 2));
          i = end + 2;
          continue;
        }
      }
      // 块级 \[...\]
      if (text.startsWith("\\[", i)) {
        const end = text.indexOf("\\]", i + 2);
        if (end !== -1 && text.slice(i + 2, end).trim()) {
          pushMath(text.slice(i + 2, end), true, text.slice(i, end + 2));
          i = end + 2;
          continue;
        }
      }
      // 行内 \(...\)
      if (text.startsWith("\\(", i)) {
        const end = text.indexOf("\\)", i + 2);
        if (end !== -1 && text.slice(i + 2, end).trim()) {
          pushMath(text.slice(i + 2, end), false, text.slice(i, end + 2));
          i = end + 2;
          continue;
        }
      }
      // 行内 $...$：首尾不能是空格，结束 $ 后不能紧跟数字（避免 "$5 和 $10" 被误判）
      if (text[i] === "$") {
        const m = /^\$([^$\n]+?)\$(?!\d)/.exec(text.slice(i));
        if (m && !/^\s|\s$/.test(m[1])) {
          pushMath(m[1], false, m[0]);
          i += m[0].length;
          continue;
        }
      }
      // 裸 LaTeX 命令：仅白名单命令才识别
      if (text[i] === "\\" && /[a-zA-Z]/.test(text[i + 1] || "") && !isPathContext(text, i)) {
        const ext = extractBareMath(text, i);
        if (ext) {
          pushMath(ext.value, false, ext.value);
          i += ext.consumed;
          continue;
        }
      }
      buf += text[i];
      i += 1;
    }
    flush();
    return out;
  }

  /** 是否含任何可渲染的公式候选（用于快速跳过纯中文消息） */
  function hasMathCandidate(src) {
    const t = String(src ?? "");
    return /[$\\]/.test(t) || /```(?:latex|tex|math|katex)/i.test(t);
  }

  return { split, hasMathCandidate, extractBareMath, KNOWN_CMDS, BARE_MAX_LEN };
});
