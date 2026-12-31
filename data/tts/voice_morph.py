"""叮咚鸡音色迁移：人声分离 -> 平均频谱/失真特征 -> 频谱包络匹配改造。"""
import os, wave, json
import numpy as np
from scipy import signal
from scipy.ndimage import median_filter, gaussian_filter1d

BASE = r"C:\Users\Administrator\WorkBuddy\2026-12-29-11-34-17\audio"
SRC_WAV = os.path.join(BASE, "bilibili_BV1YbCcBeEs8", "叮咚鸡_原音频.wav")
VOCAL_WAV = os.path.join(BASE, "bilibili_BV1YbCcBeEs8", "叮咚鸡_纯人声.wav")
CLEAN_DIR = os.path.join(BASE, "clean")
OUT_DIR = os.path.join(BASE, "dingdongji_avg")
SR = 44100
NFFT, HOP = 2048, 512


def read_wav(path):
    with wave.open(path, "rb") as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float32) / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch)
    return sr, x


def write_wav(path, x, sr=SR):
    x = np.clip(x, -0.999, 0.999)
    pcm = (x * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1 if pcm.ndim == 1 else pcm.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def stft_mag(x):
    f, t, Z = signal.stft(x, fs=SR, nperseg=NFFT, noverlap=NFFT - HOP, window="hann")
    return f, t, Z


def istft(Z):
    _, x = signal.istft(Z, fs=SR, nperseg=NFFT, noverlap=NFFT - HOP, window="hann")
    return x


def band_rms(mag, f, lo, hi):
    m = (f >= lo) & (f < hi)
    return np.sqrt(np.mean(mag[m] ** 2, axis=0)) if mag.ndim > 1 else np.sqrt(np.mean(mag[m] ** 2))


def f0_autocorr(seg, sr=SR):
    seg = seg - seg.mean()
    if len(seg) < sr // 5:
        return 0.0
    ds = 4
    y = seg[::ds]
    fs = sr / ds
    y = y[: int(0.35 * fs)]
    best, best_v = 0, -1e9
    for lag in range(int(fs / 600), int(fs / 180)):
        v = float(np.dot(y[: len(y) - lag], y[lag:]))
        if v > best_v:
            best_v, best = v, lag
    return fs / best if best else 0.0


# ---------- Stage 1: 去背景音，保留纯人声 ----------
def separate_vocal():
    sr, x = read_wav(SRC_WAV)
    L, R = x[:, 0], x[:, 1]
    M, S = (L + R) / 2.0, (L - R) / 2.0
    f, t, Z = stft_mag(M)
    mag = np.abs(Z)
    # HPSS: 沿时间中值 -> 谐波(人声/旋律)；沿频率中值 -> 打击(鼓点/BGM)
    H = median_filter(mag, size=(1, 31))
    P = median_filter(mag, size=(41, 1))
    harm_mask = (H / (H + P + 1e-8)) ** 1.5

    # 中置/侧边人声占比掩膜（人声居中，BGM 立体声展开）
    _, _, Zs = stft_mag(S)
    ms = np.abs(Zs)
    mid_band = (f >= 250) & (f <= 3500)
    mid_e = np.sqrt(np.mean(mag[mid_band] ** 2, axis=0))
    side_e = np.sqrt(np.mean(ms[mid_band] ** 2, axis=0))
    ratio = (mid_e + 1e-6) / (side_e + 1e-6)
    center_mask = np.clip((ratio - 0.7) / 2.0, 0.15, 1.0)
    center_mask = gaussian_filter1d(center_mask, 3)

    # 频带门限：人声主频带 130Hz-9kHz
    fmask = np.ones(len(f), dtype=np.float32)
    fmask[f < 130] = 0.0
    fmask[f > 9000] *= np.exp(-((f[f > 9000] - 9000) / 2500) ** 2)

    clean_Z = Z * harm_mask * center_mask[None, :] * fmask[:, None]
    vocal = istft(clean_Z)
    # 轻度去残余底噪：低能量帧压低
    env = np.abs(signal.hilbert(vocal))
    frame_env = np.sqrt(np.convolve(env ** 2, np.ones(2048) / 2048, mode="same"))
    gate = np.clip((frame_env - 0.006) / 0.02, 0.05, 1.0)
    vocal = vocal * gate
    peak = np.max(np.abs(vocal)) + 1e-9
    vocal = vocal / peak * 0.92
    write_wav(VOCAL_WAV, vocal)
    print(f"[Stage1] 纯人声已保存: {VOCAL_WAV}  dur={len(vocal)/SR:.2f}s "
          f"mid/side均值={np.mean(ratio):.2f} 谐波掩膜均值={np.mean(harm_mask):.2f}")
    return vocal


# ---------- Stage 2: 求平均频率与失真特征 ----------
def analyze_target(vocal):
    f, t, Z = stft_mag(vocal)
    mag = np.abs(Z)
    # 选人声最突出的 8 段 0.6s 片段（按 250-3500Hz 能量排序，间隔 >=1s）
    win = int(0.6 * SR / HOP)
    e = band_rms(mag, f, 250, 3500)
    cands = []
    for i in range(0, len(e) - win, win // 2):
        cands.append((float(np.mean(e[i:i + win])), i))
    cands.sort(reverse=True)
    picked = []
    for score, i in cands:
        t0 = t[i]
        if all(abs(t0 - p[0]) > 1.0 for p in picked):
            picked.append((t0, score))
        if len(picked) >= 8:
            break
    picked.sort()

    # 平均对数幅度谱（每帧按 250-3500Hz 总能量归一化后取几何平均）
    spec_list, f0s, crest, hr = [], [], [], []
    for t0, _ in picked:
        a, b = int(t0 * SR), int((t0 + 0.6) * SR)
        seg = vocal[a:b]
        if len(seg) < NFFT:
            continue
        f0s.append(f0_autocorr(seg))
        crest.append(np.max(np.abs(seg)) / (np.sqrt(np.mean(seg ** 2)) + 1e-9))
        _, _, Zs = stft_mag(seg)
        ms = np.abs(Zs)
        norm = np.sqrt(np.mean(ms[(f >= 250) & (f <= 3500)] ** 2)) + 1e-8
        ms = ms / norm
        # 对时间轴取 RMS，得到 1D 频率包络，便于与任意长度信号匹配
        spec_1d = np.sqrt(np.mean(ms ** 2, axis=1))
        spec_list.append(spec_1d)
        e_hi = np.mean(spec_1d[(f >= 3000) & (f <= 9000)] ** 2)
        e_lo = np.mean(spec_1d[(f >= 250) & (f <= 3000)] ** 2)
        hr.append(10 * np.log10((e_hi + 1e-12) / (e_lo + 1e-12)))

    avg_spec = np.mean(spec_list, axis=0)
    avg_spec = gaussian_filter1d(avg_spec, 6)
    stats = {
        "segments": [[round(p[0], 2), round(p[1], 3)] for p in picked],
        "f0_mean_hz": round(float(np.mean(f0s)), 1),
        "f0_median_hz": round(float(np.median(f0s)), 1),
        "crest_mean": round(float(np.mean(crest)), 2),
        "hi_lo_db": round(float(np.mean(hr)), 1),
    }
    print("[Stage2] 平均特征:", json.dumps(stats, ensure_ascii=False))
    return f, avg_spec, stats


# ---------- Stage 3: 按平均模板改造 ----------
def morph(clean_path, out_path, f_tpl, tpl, f0_target, pitch_extra=1.0, drive=1.0, bright_db=0.0):
    sr, x = read_wav(clean_path)
    if x.ndim > 1:
        x = x.mean(axis=1)
    if sr != SR:
        from math import gcd
        g = gcd(sr, SR)
        x = signal.resample_poly(x, SR // g, sr // g).astype(np.float32)
    # 基频对齐 + 可选「更尖」额外升调（rubberband 由外部调用；这里只做频谱包络与失真匹配）
    f, t, Z = stft_mag(x)
    mag = np.abs(Z)
    norm = np.sqrt(np.mean(mag[(f >= 250) & (f <= 3500)] ** 2)) + 1e-8
    src = gaussian_filter1d(np.sqrt(np.mean((mag / norm) ** 2, axis=1)), 6)
    # 目标与源的逐频段增益差，限制范围并平滑，避免激进振铃
    delta_db = 20 * np.log10((tpl + 1e-8) / (src + 1e-8))
    delta_db = np.clip(delta_db, -14.0, 18.0)
    delta_db += bright_db * np.clip((f - 1500) / 6000, 0, 1)
    delta_db = gaussian_filter1d(delta_db, 10)
    gain = 10 ** (delta_db / 20)
    Z2 = Z * gain[:, None]
    y = istft(Z2)
    if len(y) > len(x):
        y = y[:len(x)]
    elif len(y) < len(x):
        y = np.pad(y, (0, len(x) - len(y)))
    # 失真特征匹配：驱动软削波产生目标谐波亮度
    pk = np.max(np.abs(y)) + 1e-9
    y = y / pk * (0.9 * drive)
    y = np.tanh(y * 1.6) / np.tanh(1.6)
    # 响度归一
    rms = np.sqrt(np.mean(y ** 2)) + 1e-9
    y = y / rms * 0.16
    y = np.tanh(y * 1.15) / np.tanh(1.15) * 0.90
    write_wav(out_path, y)
    return delta_db


def main():
    import subprocess, tempfile
    vocal = separate_vocal()
    f_tpl, tpl, stats = analyze_target(vocal)
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in ["叮咚鸡", "大狗叫", "楼上的下来搞盒蒜啦", "叮咚"]:
        src = os.path.join(CLEAN_DIR, name + ".wav")
        if not os.path.exists(src):
            continue
        out = os.path.join(OUT_DIR, name + "_平均特征.wav")
        morph(src, out, f_tpl, tpl, stats["f0_median_hz"])
        print("[Stage3]", os.path.basename(out))
        # 尖细增强版：在平均频谱模板上整体升调 +3 半音并补足高频亮度
        tmp = os.path.join(tempfile.gettempdir(), "ddj_sharp_src.wav")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                        "-af", "rubberband=pitch=1.19:tempo=1.08:formant=shifted",
                        "-ar", str(SR), "-ac", "1", tmp], check=True)
        out2 = os.path.join(OUT_DIR, name + "_尖细增强.wav")
        morph(tmp, out2, f_tpl, tpl, stats["f0_median_hz"] * 1.19,
              drive=1.2, bright_db=11.0)
        print("[Stage3]", os.path.basename(out2))
        # 再升 2 半音（1.19 * 2^(2/12) = 1.3357），并将目标共振峰包络频率轴上移 8%
        pitch3 = 1.19 * 2 ** (2 / 12)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                        "-af", f"rubberband=pitch={pitch3:.5f}:tempo=1.08:formant=shifted",
                        "-ar", str(SR), "-ac", "1", tmp], check=True)
        tpl_shift = np.interp(f_tpl / 1.08, f_tpl, tpl, left=tpl[0], right=0.0)
        out3 = os.path.join(OUT_DIR, name + "_尖细升2半音.wav")
        morph(tmp, out3, f_tpl, tpl_shift, stats["f0_median_hz"] * pitch3,
              drive=1.25, bright_db=9.0)
        print("[Stage3]", os.path.basename(out3))
    # 保存目标平均频谱曲线，便于核查
    np.savez(os.path.join(OUT_DIR, "target_profile.npz"), f=f_tpl, spec=tpl,
             f0=stats["f0_median_hz"], hi_lo_db=stats["hi_lo_db"])


if __name__ == "__main__":
    main()
