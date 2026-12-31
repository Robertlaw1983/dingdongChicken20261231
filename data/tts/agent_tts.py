"""把任意回答文本用桌宠定稿的「叮咚鸡融合修订版」音色朗读出来。

用法： python agent_tts.py "<文本>" "<输出wav路径>" ["<缓存目录>"]
链路： edge-tts 合成 -> rubberband 升约5半音 -> 70/30 融合频谱包络匹配
       -> tanh 失真匹配 -> 轻金属腔体（与 audio/pet_sfx_final/ 参数完全一致）

缓存策略（A 方案空间治理）：
  缓存目录由调用方通过第 3 个参数传入，与 Electron 主进程共用同一个
  userData/tts_cache，不再在项目内 data/tts/cache 另存一份。
  淘汰由主进程按 20 文件 / 20MB 的 LRU 统一负责，本脚本只负责写入。
"""
import asyncio
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile

import edge_tts
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import voice_morph as vm  # noqa: E402
import metallic as mt  # noqa: E402

SR = 44100
PITCH3 = 1.19 * 2 ** (2 / 12)   # 1.3357，与定稿一致
# 语速：基线 1.08；2026-12-31 应用户要求在基线上再加快 10%（1.08*1.10=1.188）。
# 提速只走本地 rubberband tempo —— edge-tts 的 rate 参数是缺陷触发器，保持 +0%。
TEMPO = 1.188
VOICE = "zh-CN-XiaoyiNeural"    # 与已生成的 4 句桌宠语音同源

_PROFILE = None


def profile():
    global _PROFILE
    if _PROFILE is None:
        fused = np.load(os.path.join(HERE, "fused_profile.npz"))
        old = np.load(os.path.join(HERE, "target_profile.npz"))
        _PROFILE = (fused["f"], fused["spec"], float(old["f0"]) * PITCH3)
    return _PROFILE


async def synth(text: str, mp3_path: str):
    # rate 必须保持 +0%：edge-tts 服务端对 rate="+10%" 与特定文本的组合会
    # 确定性返回全频带网格噪块（2026-12-31 实测复现，+0%/+20% 均干净）。
    # 语速提升改由本地 rubberband 的 tempo 承担，见 generate() 内 TEMPO。
    await edge_tts.Communicate(text, VOICE, rate="+0%", pitch="+0Hz").save(mp3_path)


def generate(text: str, out_path: str, cache_dir: str | None = None) -> str:
    text = (text or "").strip()
    if not text:
        raise ValueError("空文本")
    if len(text) > 180:
        text = text[:180]

    key = hashlib.sha1(text.encode("utf-8")).hexdigest()
    cached = os.path.join(cache_dir, key + ".wav") if cache_dir else None
    if cached and os.path.exists(cached) and os.path.getsize(cached) > 1000:
        shutil.copy2(cached, out_path)
        return out_path

    tmp = tempfile.mkdtemp(prefix="ddj_tts_")
    try:
        mp3 = os.path.join(tmp, "src.mp3")
        raw = os.path.join(tmp, "src.wav")
        morphed = os.path.join(tmp, "morph.wav")
        asyncio.run(synth(text, mp3))
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", mp3,
             "-af", "highpass=f=80,lowpass=f=12000", "-ar", str(SR), "-ac", "1", raw],
            check=True,
        )
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", raw,
             "-af", f"rubberband=pitch={PITCH3:.5f}:tempo={TEMPO:.4f}:formant=shifted",
             "-ar", str(SR), "-ac", "1", morphed],
            check=True,
        )
        f_tpl, tpl, f0_target = profile()
        vm.morph(morphed, os.path.join(tmp, "matched.wav"), f_tpl, tpl, f0_target,
                 drive=1.25, bright_db=2.0)
        x = mt.read_wav(os.path.join(tmp, "matched.wav"))
        f0 = mt.f0_track(x)
        y = mt.metal_body(x, f0, mix=0.18, ring=0.28)
        mt.write_wav(out_path, y)
        if cached:
            try:
                os.makedirs(cache_dir, exist_ok=True)
                shutil.copy2(out_path, cached)
            except OSError:
                pass  # 缓存写入失败不影响本次输出
        return out_path
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("usage: agent_tts.py <text> <out.wav> [cache_dir]", file=sys.stderr)
        sys.exit(2)
    cdir = sys.argv[3] if len(sys.argv) > 3 else None
    out = generate(sys.argv[1], sys.argv[2], cdir)
    print("OK", out, os.path.getsize(out))
