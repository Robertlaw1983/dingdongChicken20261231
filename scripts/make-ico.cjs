// 将多个 PNG 打包为 Windows .ico（PNG-in-ICO 格式，Vista+ 支持）
// 用法: node make-ico.mjs out.ico in16.png in24.png ...
const fs = require("fs");
const [out, ...pngs] = process.argv.slice(2);
if (!out || !pngs.length) { console.error("usage: node make-ico.mjs out.ico a.png ..."); process.exit(1); }

const entries = pngs.map((p) => {
  const buf = fs.readFileSync(p);
  // PNG IHDR: 宽在偏移 16，高在 20（大端）
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== h) throw new Error(`${p} 不是正方形: ${w}x${h}`);
  if (![16, 24, 32, 48, 64, 128, 256].includes(w)) throw new Error(`${p} 尺寸 ${w} 不在 ICO 常用集`);
  return { size: w, buf };
});
entries.sort((a, b) => a.size - b.size);

const headerSize = 6;
const dirEntrySize = 16;
const dataOffset = headerSize + dirEntrySize * entries.length;
let cursor = dataOffset;

const head = Buffer.alloc(headerSize);
head.writeUInt16LE(0, 0);            // reserved
head.writeUInt16LE(1, 2);            // type = icon
head.writeUInt16LE(entries.length, 4);

const dir = Buffer.alloc(dirEntrySize * entries.length);
entries.forEach((e, i) => {
  const o = i * dirEntrySize;
  dir.writeUInt8(e.size >= 256 ? 0 : e.size, o);      // width  (0 = 256)
  dir.writeUInt8(e.size >= 256 ? 0 : e.size, o + 1);  // height (0 = 256)
  dir.writeUInt8(0, o + 2);        // color palette
  dir.writeUInt8(0, o + 3);        // reserved
  dir.writeUInt16LE(1, o + 4);     // color planes
  dir.writeUInt16LE(32, o + 6);    // bits per pixel
  dir.writeUInt32LE(e.buf.length, o + 8);   // image data size
  dir.writeUInt32LE(cursor, o + 12);        // offset
  cursor += e.buf.length;
});

fs.writeFileSync(out, Buffer.concat([head, dir, ...entries.map((e) => e.buf)]));
console.log(`ICO written: ${out} (${fs.statSync(out).size}B, ${entries.map((e) => e.size).join("/")}px)`);
