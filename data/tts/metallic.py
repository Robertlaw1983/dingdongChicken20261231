"""给叮咚鸡音色叠加金属质感：非谐波泛音 + 高Q共振峰 + 短延迟金属腔。"""
import os, wave
import numpy as np
from scipy import signal

BASE = r"C:\Users\Administrator\WorkBuddy\2026-12-29-11-34-17\audio"
IN_DIR = os.path.join(BASE, "dingdongji_avg")
OUT_DIR = os.path.join(BASE, "dingdongji_metal")
SR = 44100
# 金属板/钟类非整数倍泛音比（人声谐波为 1,2,3,4...）
RATIOS = (2.76, 5.40, 8.93, 13.34)
WEIGHTS = (0.55, 0.35, 0.22, 0.12)
PEAKS = [(2400, 22), (3700, 26), (5900, 28), (8100, 24)]  # (Hz, Q)


def read_wav(p):
    with wave.open(p, "rb") as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float32) / 32768
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    if sr != SR:
        from math import gcd
        g = gcd(sr, SR)
        x = signal.resample_poly(x, SR // g, sr // g).astype(np.float32)
    return x


def write_wav(p, x):
    x = np.clip(x, -0.999, 0.999)
    with wave.open(p, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def f0_track(x, hop=512, win=2048):
    """逐帧自相关基频，线性插值到逐采样。"""
    ds = 4
    fs = SR / ds
    centers, f0s = [], []
    # 源基频已知在 380-600 Hz 区间，窄范围搜索避免八度误判
    lags = list(range(int(fs / 600), int(fs / 380)))
    for a in range(0, max(1, len(x) - win), hop):
        seg = x[a:a + win]
        if len(seg) < win // 2:
            break
        y = seg[::ds]
        y = y - y.mean()
        norm = []
        for l in lags:
            p, q = y[:len(y) - l], y[l:]
            norm.append(float(np.dot(p, q)) / (np.sqrt(np.dot(p, p) * np.dot(q, q)) + 1e-9))
        norm = np.array(norm)
        # 取余弦相似度最高的 lag
        idx = int(np.argmax(norm))
        best = lags[idx]
        centers.append(a + win / 2)
        f0s.append(fs / best)
    if not centers:
        return np.full(len(x), 400.0, dtype=np.float32)
    return np.interp(np.arange(len(x)), centers, f0s).astype(np.float32)


def metal_body(x, f0, mix=0.22, ring=0.35):
    t = np.arange(len(x), dtype=np.float64) / SR
    env = np.abs(signal.hilbert(x))
    env = signal.savgol_filter(env, 401, 2)
    env = np.clip(env / (np.max(env) + 1e-9), 0, 1)
    # 1) 非谐波泛音层：相位连续累积，避免咔哒声
    partials = np.zeros(len(x), dtype=np.float64)
    for r, w in zip(RATIOS, WEIGHTS):
        phase = 2 * np.pi * r * np.cumsum(f0.astype(np.float64)) / SR
        partials += w * np.sin(phase)
    partials *= env

    # 2) 高 Q 窄带金属共振
    for freq, q in PEAKS:
        b, a = signal.iirpeak(freq, q, fs=SR)
        partials = signal.lfilter(b, a, partials)

    # 3) 短延迟金属腔脉冲响应（非谐波抽头，模拟铁皮/铃腔反射）
    ir = np.zeros(int(0.35 * SR), dtype=np.float64)
    for d_ms, g in [(3.1, 1.0), (5.7, 0.7), (9.3, 0.5), (14.9, 0.35), (23.1, 0.22)]:
        idx = int(d_ms * 1e-3 * SR)
        if idx < len(ir):
            ir[idx] += g
    ir = ir * np.exp(-np.arange(len(ir)) / (0.09 * SR))
    body = signal.fftconvolve(partials, ir, mode="full")[:len(x)]
    body = body / (np.max(np.abs(body)) + 1e-9)

    # 4) 与原语音混合 + 轻微金属腔残响
    y = x * (1 - mix) + body * mix
    y = y + ring * signal.fftconvolve(y, ir / (np.sum(np.abs(ir)) + 1e-9), mode="full")[:len(x)]
    rms = np.sqrt(np.mean(y ** 2)) + 1e-9
    y = y / rms * 0.19
    peak = np.max(np.abs(y)) + 1e-9
    if peak > 0.92:
        y = y / peak * 0.92
    return y.astype(np.float32)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in ["叮咚鸡", "大狗叫", "楼上的下来搞盒蒜啦", "叮咚"]:
        src = os.path.join(IN_DIR, name + "_尖细升2半音.wav")
        x = read_wav(src)
        f0 = f0_track(x)
        y = metal_body(x, f0, mix=0.22, ring=0.35)
        out = os.path.join(OUT_DIR, name + "_金属质感.wav")
        write_wav(out, y)
        active = np.abs(x) > 0.01
        print(os.path.basename(out), "有声段f0中位=%.0fHz" % np.median(f0[active]),
              "dur=%.2fs" % (len(y) / SR))


if __name__ == "__main__":
    main()
