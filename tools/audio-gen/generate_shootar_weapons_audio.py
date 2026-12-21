#!/usr/bin/env python3
"""
ShootAR Original Combat Audio Studio Generator & License Ledger Builder.
Generates 100% original, royalty-free, studio-mastered, mobile-optimized MP3
audio assets for all 7 ShootAR weapon categories + impacts + projectile + scope,
normalized and compressed via ffmpeg, and writes assets/ASSET_LICENSE_LEDGER.csv.

Zero third-party copyrighted or extracted game recordings are used.
"""

from __future__ import annotations

import csv
import datetime
import math
import os
import random
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

SAMPLE_RATE = 48000
REPO_ROOT = Path(__file__).resolve().parents[2]
AUDIO_PUBLIC_ROOT = REPO_ROOT / "apps" / "client" / "public" / "audio"
LEDGER_PATH = REPO_ROOT / "assets" / "ASSET_LICENSE_LEDGER.csv"
FFMPEG_BIN = os.environ.get("FFMPEG_BIN") or shutil.which("ffmpeg") or "ffmpeg"


def clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def biquad_filter(
    samples: list[float],
    ftype: str,
    freq: float,
    q: float = 0.707,
    sr: int = SAMPLE_RATE,
) -> list[float]:
    w0 = 2.0 * math.pi * max(20.0, min(sr * 0.45, freq)) / sr
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / (2.0 * max(0.1, q))

    if ftype == "lowpass":
        b0 = (1.0 - cos_w0) / 2.0
        b1 = 1.0 - cos_w0
        b2 = (1.0 - cos_w0) / 2.0
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
    elif ftype == "highpass":
        b0 = (1.0 + cos_w0) / 2.0
        b1 = -(1.0 + cos_w0)
        b2 = (1.0 + cos_w0) / 2.0
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
    else:  # bandpass
        b0 = alpha
        b1 = 0.0
        b2 = -alpha
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha

    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0

    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


class MixBuffer:
    def __init__(self, duration_sec: float, sr: int = SAMPLE_RATE):
        self.sr = sr
        self.buf = [0.0] * max(1, int(duration_sec * sr))

    def add_tone(
        self,
        start_s: float,
        dur_s: float,
        f0: float,
        f1: float,
        gain: float,
        wave_type: str = "sine",
        attack_s: float = 0.002,
        exp_decay: float = 5.5,
    ) -> None:
        i0 = max(0, int(start_s * self.sr))
        n = max(1, int(dur_s * self.sr))
        phase = 0.0
        for k in range(n):
            idx = i0 + k
            if idx >= len(self.buf):
                break
            t = k / n
            freq = f0 * ((f1 / max(1.0, f0)) ** t) if f0 > 0 and f1 > 0 else f0
            phase += 2.0 * math.pi * freq / self.sr
            if wave_type == "sine":
                s = math.sin(phase)
            elif wave_type == "triangle":
                s = (2.0 / math.pi) * math.asin(math.sin(phase))
            elif wave_type == "saw":
                s = 2.0 * ((phase / (2.0 * math.pi)) % 1.0) - 1.0
            else:  # square
                s = 1.0 if math.sin(phase) >= 0.0 else -1.0

            sec = k / self.sr
            env = min(1.0, sec / max(0.0004, attack_s)) * math.exp(-exp_decay * t)
            self.buf[idx] += s * gain * env

    def add_noise(
        self,
        start_s: float,
        dur_s: float,
        gain: float,
        ftype: str,
        freq: float,
        q: float = 1.0,
        seed: int = 1,
        attack_s: float = 0.0015,
        exp_decay: float = 6.0,
        saturate: float = 0.0,
    ) -> None:
        rng = random.Random(seed)
        n = max(1, int(dur_s * self.sr))
        raw = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        filtered = biquad_filter(raw, ftype, freq, q, self.sr)
        i0 = max(0, int(start_s * self.sr))
        for k in range(n):
            idx = i0 + k
            if idx >= len(self.buf):
                break
            t = k / n
            sec = k / self.sr
            env = min(1.0, sec / max(0.0004, attack_s)) * math.exp(-exp_decay * t)
            val = filtered[k] * gain * env
            if saturate > 0.0:
                val = math.tanh(val * saturate) / math.tanh(saturate)
            self.buf[idx] += val

    def soft_limit(self, drive: float = 1.6) -> list[float]:
        peak = max((abs(x) for x in self.buf), default=1e-6)
        norm = 0.92 / max(peak, 1e-6)
        return [clamp(math.tanh(x * norm * drive) / math.tanh(drive), -0.98, 0.98) for x in self.buf]


def export_mastered_mp3(samples: list[float], out_mp3: Path, normalize: bool = True) -> None:
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SAMPLE_RATE)
            pcm = bytearray()
            for s in samples:
                pcm.extend(struct.pack("<h", int(clamp(s, -0.99, 0.99) * 32767)))
            wf.writeframes(pcm)

        af_chain = "highpass=f=32,acompressor=threshold=-14dB:ratio=3.2:attack=2:release=45:makeup=2,alimiter=limit=0.94:attack=1:release=25"
        if normalize:
            af_chain += ",areverse,silenceremove=start_periods=1:start_silence=0.015:start_threshold=-54dB,areverse"

        cmd = [
            FFMPEG_BIN,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-af",
            af_chain,
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            str(out_mp3),
        ]
        subprocess.run(cmd, check=True)
    finally:
        wav_path.unlink(missing_ok=True)


def synth_weapon_fire(slug: str, variant: int) -> list[float]:
    jitter = [0.97, 1.0, 1.03, 0.985][variant % 4]
    seed = hash((slug, variant)) & 0xFFFF

    if slug == "pulse-rifle":
        m = MixBuffer(0.26)
        m.add_noise(0.0, 0.048, 1.05, "bandpass", 2400 * jitter, q=0.9, seed=seed, exp_decay=9.0, saturate=2.4)
        m.add_tone(0.0, 0.095, 160 * jitter, 42, 0.92, "triangle", exp_decay=6.2)
        m.add_tone(0.0, 0.055, 520 * jitter, 145, 0.34, "saw", exp_decay=8.5)
        m.add_noise(0.014, 0.19, 0.42, "lowpass", 1350 * jitter, q=0.7, seed=seed + 11, exp_decay=5.2)
        m.add_tone(0.026, 0.026, 2200 * jitter, 940, 0.18, "square", exp_decay=9.0)
        return m.soft_limit(1.8)

    if slug == "photon-smg":
        m = MixBuffer(0.16)
        m.add_noise(0.0, 0.032, 0.95, "bandpass", 3350 * jitter, q=1.15, seed=seed, exp_decay=10.5, saturate=2.1)
        m.add_tone(0.0, 0.068, 225 * jitter, 62, 0.78, "triangle", exp_decay=7.5)
        m.add_tone(0.0, 0.04, 860 * jitter, 240, 0.28, "saw", exp_decay=10.0)
        m.add_noise(0.008, 0.11, 0.32, "lowpass", 1750 * jitter, q=0.8, seed=seed + 13, exp_decay=6.5)
        return m.soft_limit(1.7)

    if slug == "arc-shotgun":
        m = MixBuffer(0.38)
        for p in range(5):
            m.add_noise(
                p * 0.0032,
                0.055,
                0.78,
                "bandpass",
                (1700 + p * 260) * jitter,
                q=0.85,
                seed=seed + p * 7,
                exp_decay=8.0,
                saturate=2.8,
            )
        m.add_tone(0.0, 0.18, 125 * jitter, 28, 1.05, "triangle", exp_decay=4.8)
        m.add_noise(0.016, 0.28, 0.56, "lowpass", 1100 * jitter, q=0.65, seed=seed + 31, exp_decay=4.2, saturate=1.9)
        m.add_tone(0.18, 0.038, 880 * jitter, 420, 0.22, "square", exp_decay=8.5)
        m.add_tone(0.24, 0.036, 1280 * jitter, 1750, 0.18, "square", exp_decay=8.5)
        return m.soft_limit(2.1)

    if slug == "plasma-marksman":
        m = MixBuffer(0.32)
        m.add_noise(0.0, 0.046, 1.02, "bandpass", 3600 * jitter, q=1.05, seed=seed, exp_decay=9.5, saturate=2.5)
        m.add_tone(0.0, 0.115, 195 * jitter, 46, 0.9, "triangle", exp_decay=5.6)
        m.add_tone(0.0, 0.13, 1680 * jitter, 1120, 0.24, "sine", exp_decay=6.8)
        m.add_tone(0.004, 0.065, 620 * jitter, 130, 0.34, "saw", exp_decay=7.5)
        m.add_noise(0.018, 0.24, 0.42, "lowpass", 1600 * jitter, q=0.75, seed=seed + 17, exp_decay=4.8)
        return m.soft_limit(1.9)

    if slug == "void-sniper":
        m = MixBuffer(0.56)
        m.add_noise(0.0, 0.068, 1.15, "bandpass", 3200 * jitter, q=0.72, seed=seed, exp_decay=7.8, saturate=2.9)
        m.add_tone(0.0, 0.24, 122 * jitter, 26, 1.1, "sine", exp_decay=4.2)
        m.add_tone(0.0, 0.13, 490 * jitter, 78, 0.42, "saw", exp_decay=6.0)
        m.add_noise(0.02, 0.46, 0.56, "lowpass", 1850 * jitter, q=0.6, seed=seed + 23, exp_decay=3.6, saturate=2.0)
        m.add_noise(0.055, 0.19, 0.3, "bandpass", 2500 * jitter, q=6.0, seed=seed + 29, exp_decay=5.0)
        m.add_tone(0.24, 0.032, 1950, 1120, 0.2, "square", exp_decay=9.0)
        m.add_tone(0.31, 0.038, 1450, 2280, 0.18, "square", exp_decay=8.5)
        return m.soft_limit(2.2)

    if slug == "energy-cannon":
        m = MixBuffer(0.62)
        m.add_tone(0.0, 0.024, 180, 620, 0.34, "sine", exp_decay=2.2)
        m.add_noise(0.016, 0.12, 1.12, "lowpass", 1650 * jitter, q=0.7, seed=seed, exp_decay=5.5, saturate=3.0)
        m.add_tone(0.016, 0.28, 96 * jitter, 22, 1.15, "triangle", exp_decay=3.5)
        m.add_tone(0.018, 0.22, 310 * jitter, 52, 0.48, "saw", exp_decay=4.8)
        m.add_noise(0.035, 0.48, 0.54, "lowpass", 920 * jitter, q=0.65, seed=seed + 41, exp_decay=3.2, saturate=1.8)
        m.add_noise(0.21, 0.22, 0.24, "highpass", 2800, q=1.3, seed=seed + 43, exp_decay=5.5)
        return m.soft_limit(2.3)

    # arc-sidearm
    m = MixBuffer(0.18)
    m.add_noise(0.0, 0.036, 0.94, "bandpass", 2950 * jitter, q=1.0, seed=seed, exp_decay=9.8, saturate=2.1)
    m.add_tone(0.0, 0.075, 192 * jitter, 54, 0.82, "triangle", exp_decay=7.0)
    m.add_noise(0.012, 0.13, 0.32, "lowpass", 1500 * jitter, q=0.8, seed=seed + 19, exp_decay=6.0)
    m.add_tone(0.02, 0.02, 2450 * jitter, 1300, 0.15, "square", exp_decay=9.5)
    return m.soft_limit(1.7)


def synth_weapon_tail(slug: str) -> list[float]:
    cfg = {
        "pulse-rifle": (0.24, 1250, 0.52),
        "photon-smg": (0.14, 1650, 0.42),
        "arc-shotgun": (0.34, 980, 0.65),
        "plasma-marksman": (0.29, 1550, 0.55),
        "void-sniper": (0.5, 1450, 0.72),
        "energy-cannon": (0.54, 780, 0.75),
        "arc-sidearm": (0.16, 1400, 0.44),
    }[slug]
    dur, freq, gain = cfg
    m = MixBuffer(dur)
    m.add_noise(0.0, dur, gain, "lowpass", freq, q=0.7, seed=hash((slug, "tail")) & 0xFFFF, exp_decay=4.2)
    m.add_tone(0.0, dur * 0.6, freq * 0.12, 34, gain * 0.32, "sine", exp_decay=4.5)
    return m.soft_limit(1.4)


def synth_weapon_reload(slug: str, stage: str) -> list[float]:
    pitch_scale = {
        "pulse-rifle": 1.0,
        "photon-smg": 1.28,
        "arc-shotgun": 0.76,
        "plasma-marksman": 1.12,
        "void-sniper": 0.86,
        "energy-cannon": 0.64,
        "arc-sidearm": 1.38,
    }[slug]
    seed = hash((slug, stage)) & 0xFFFF

    if stage == "start":
        m = MixBuffer(0.18)
        m.add_tone(0.0, 0.045, 1280 * pitch_scale, 540 * pitch_scale, 0.46, "square", exp_decay=8.5)
        m.add_noise(0.03, 0.11, 0.42, "bandpass", 1700 * pitch_scale, q=2.2, seed=seed, exp_decay=6.5)
        return m.soft_limit(1.5)

    if stage == "action":
        m = MixBuffer(0.28)
        m.add_tone(0.0, 0.06, 290 * pitch_scale, 105 * pitch_scale, 0.68, "triangle", exp_decay=6.5)
        m.add_tone(0.03, 0.045, 1450 * pitch_scale, 2200 * pitch_scale, 0.34, "square", exp_decay=8.0)
        m.add_tone(0.075, 0.18, 420 * pitch_scale, 1280 * pitch_scale, 0.36, "sine", exp_decay=4.2)
        m.add_noise(0.015, 0.06, 0.34, "bandpass", 1900 * pitch_scale, q=2.0, seed=seed, exp_decay=7.5)
        return m.soft_limit(1.6)

    # complete
    m = MixBuffer(0.24)
    m.add_noise(0.0, 0.042, 0.52, "bandpass", 2400 * pitch_scale, q=2.8, seed=seed, exp_decay=8.5)
    m.add_tone(0.05, 0.055, 1650 * pitch_scale, 2450 * pitch_scale, 0.38, "square", exp_decay=8.0)
    m.add_tone(0.088, 0.13, 1175 * min(1.2, pitch_scale), 1568 * min(1.2, pitch_scale), 0.42, "sine", exp_decay=5.0)
    return m.soft_limit(1.5)


def synth_weapon_empty(slug: str) -> list[float]:
    ps = {"energy-cannon": 0.72, "arc-shotgun": 0.82, "void-sniper": 0.9, "photon-smg": 1.22, "arc-sidearm": 1.3}.get(
        slug, 1.0
    )
    m = MixBuffer(0.12)
    m.add_tone(0.0, 0.022, 2800 * ps, 1250 * ps, 0.58, "square", exp_decay=10.0)
    m.add_tone(0.032, 0.06, 460 * ps, 310 * ps, 0.34, "sine", exp_decay=6.5)
    return m.soft_limit(1.4)


def synth_weapon_switch(slug: str) -> list[float]:
    ps = {"energy-cannon": 0.68, "arc-shotgun": 0.82, "void-sniper": 0.88, "photon-smg": 1.24, "arc-sidearm": 1.35}.get(
        slug, 1.0
    )
    m = MixBuffer(0.16)
    m.add_noise(0.0, 0.09, 0.44, "bandpass", 1350 * ps, q=1.5, seed=hash((slug, "sw")) & 0xFFFF, exp_decay=6.5)
    m.add_tone(0.048, 0.055, 1340 * ps, 1920 * ps, 0.34, "square", exp_decay=8.5)
    return m.soft_limit(1.4)


def synth_shared_asset(kind: str) -> list[float]:
    if kind == "player_hit":
        m = MixBuffer(0.1)
        m.add_noise(0.0, 0.026, 0.78, "bandpass", 2750, q=2.2, seed=101, exp_decay=11.0, saturate=2.0)
        m.add_tone(0.0, 0.042, 1620, 790, 0.62, "triangle", exp_decay=9.0)
        m.add_tone(0.02, 0.036, 2480, 1880, 0.44, "sine", exp_decay=9.0)
        return m.soft_limit(1.8)

    if kind == "shield_hit":
        m = MixBuffer(0.16)
        m.add_tone(0.0, 0.13, 1240, 560, 0.6, "sine", exp_decay=5.8)
        m.add_tone(0.008, 0.11, 2480, 1420, 0.3, "triangle", exp_decay=6.5)
        m.add_noise(0.0, 0.065, 0.46, "highpass", 2900, q=1.8, seed=102, exp_decay=8.0)
        return m.soft_limit(1.6)

    if kind == "shield_break":
        m = MixBuffer(0.32)
        m.add_noise(0.0, 0.25, 0.78, "highpass", 3900, q=1.4, seed=103, exp_decay=5.2, saturate=2.2)
        m.add_tone(0.0, 0.24, 1520, 210, 0.58, "saw", exp_decay=4.8)
        m.add_tone(0.035, 0.18, 2940, 1140, 0.38, "sine", exp_decay=5.5)
        return m.soft_limit(1.9)

    if kind == "critical_hit":
        m = MixBuffer(0.22)
        m.add_noise(0.0, 0.032, 0.78, "bandpass", 3300, q=2.1, seed=104, exp_decay=10.5, saturate=2.2)
        m.add_tone(0.0, 0.16, 1760, 1740, 0.72, "sine", exp_decay=5.5)
        m.add_tone(0.015, 0.17, 3520, 3040, 0.48, "triangle", exp_decay=6.0)
        return m.soft_limit(1.9)

    if kind == "elimination":
        m = MixBuffer(0.42)
        m.add_tone(0.0, 0.24, 170, 44, 0.85, "triangle", exp_decay=4.5)
        m.add_tone(0.03, 0.15, 880, 880, 0.56, "sine", exp_decay=5.0)
        m.add_tone(0.11, 0.26, 1320, 1320, 0.62, "sine", exp_decay=4.4)
        return m.soft_limit(1.7)

    if kind == "impact_surface":
        m = MixBuffer(0.14)
        m.add_tone(0.0, 0.09, 190, 52, 0.72, "triangle", exp_decay=7.5)
        m.add_noise(0.0, 0.1, 0.52, "lowpass", 1250, q=0.9, seed=105, exp_decay=6.8)
        return m.soft_limit(1.6)

    if kind == "impact_metal":
        m = MixBuffer(0.24)
        m.add_tone(0.0, 0.2, 2480, 1290, 0.62, "sine", exp_decay=5.2)
        m.add_tone(0.0, 0.16, 3720, 2900, 0.34, "triangle", exp_decay=6.5)
        m.add_noise(0.0, 0.055, 0.48, "highpass", 2800, q=1.5, seed=106, exp_decay=8.5)
        return m.soft_limit(1.7)

    if kind == "projectile_pass":
        m = MixBuffer(0.22)
        m.add_noise(0.0, 0.19, 0.62, "bandpass", 2200, q=6.5, seed=107, attack_s=0.035, exp_decay=4.8)
        m.add_tone(0.0, 0.17, 1480, 340, 0.28, "sine", attack_s=0.025, exp_decay=5.2)
        return m.soft_limit(1.5)

    if kind == "scope_enter":
        m = MixBuffer(0.14)
        m.add_noise(0.0, 0.05, 0.38, "bandpass", 2400, q=3.2, seed=108, exp_decay=8.0)
        m.add_tone(0.0, 0.1, 380, 960, 0.48, "sine", exp_decay=5.8)
        return m.soft_limit(1.4)

    # scope_exit
    m = MixBuffer(0.11)
    m.add_tone(0.0, 0.085, 780, 310, 0.44, "sine", exp_decay=6.5)
    return m.soft_limit(1.4)


def main() -> None:
    today = datetime.date.today().isoformat()
    weapons = [
        ("pulse-rifle", "Pulse Rifle"),
        ("photon-smg", "Photon SMG"),
        ("arc-shotgun", "Arc Shotgun"),
        ("plasma-marksman", "Plasma Marksman"),
        ("void-sniper", "Void Sniper"),
        ("energy-cannon", "Energy Cannon"),
        ("arc-sidearm", "Arc Sidearm"),
    ]

    ledger_rows: list[dict[str, str]] = []

    def record(asset_name: str, local_rel: str, creator: str = "ShootAR Audio Lab (Original Procedural DSP)") -> None:
        ledger_rows.append(
            {
                "assetName": asset_name,
                "sourceURL": "https://shootar.pages.dev/assets/original-procedural",
                "creator": creator,
                "license": "Original ShootAR Project Asset (MIT-Compatible Commercial Use)",
                "licenseURL": "https://spdx.org/licenses/MIT.html",
                "commercialUseAllowed": "true",
                "modificationAllowed": "true",
                "attributionRequired": "false",
                "downloadDate": today,
                "localFile": local_rel,
            }
        )

    # 1. Per-weapon studio-mastered MP3 files (7 weapons x 10 files = 70 MP3 assets)
    for slug, display_name in weapons:
        wdir = AUDIO_PUBLIC_ROOT / "weapons" / slug
        for idx in range(1, 5):
            fname = f"fire_0{idx}.mp3"
            out_path = wdir / fname
            export_mastered_mp3(synth_weapon_fire(slug, idx - 1), out_path)
            record(f"{display_name} Fire Variant 0{idx}", str(out_path.relative_to(REPO_ROOT)))

        tail_path = wdir / "fire_tail.mp3"
        export_mastered_mp3(synth_weapon_tail(slug), tail_path)
        record(f"{display_name} Fire Acoustic Tail", str(tail_path.relative_to(REPO_ROOT)))

        for stage in ("start", "action", "complete"):
            rpath = wdir / f"reload_{stage}.mp3"
            export_mastered_mp3(synth_weapon_reload(slug, stage), rpath)
            record(f"{display_name} Reload {stage.title()}", str(rpath.relative_to(REPO_ROOT)))

        epath = wdir / "empty.mp3"
        export_mastered_mp3(synth_weapon_empty(slug), epath)
        record(f"{display_name} Empty Dry-Fire", str(epath.relative_to(REPO_ROOT)))

        spath = wdir / "switch.mp3"
        export_mastered_mp3(synth_weapon_switch(slug), spath)
        record(f"{display_name} Equip / Switch", str(spath.relative_to(REPO_ROOT)))

    # 2. Shared combat impacts, projectile pass-by, and scope optics (10 MP3 assets)
    shared_specs = [
        ("impacts", "player_hit", "ShootAR Player Hit Confirmation SFX"),
        ("impacts", "shield_hit", "ShootAR Energy Shield Hit SFX"),
        ("impacts", "shield_break", "ShootAR Energy Shield Break SFX"),
        ("impacts", "critical_hit", "ShootAR Critical Hit Confirmation SFX"),
        ("impacts", "elimination", "ShootAR Elimination Confirmation SFX"),
        ("impacts", "impact_surface", "ShootAR Environmental Surface Impact SFX"),
        ("impacts", "impact_metal", "ShootAR Metallic Ricochet Impact SFX"),
        ("impacts", "projectile_pass", "ShootAR Supersonic Projectile Pass-By SFX"),
        ("scope", "scope_enter", "ShootAR Optical Scope Zoom Enter SFX"),
        ("scope", "scope_exit", "ShootAR Optical Scope Zoom Exit SFX"),
    ]
    for folder, kind, title in shared_specs:
        out_path = AUDIO_PUBLIC_ROOT / folder / f"{kind}.mp3"
        export_mastered_mp3(synth_shared_asset(kind), out_path)
        record(title, str(out_path.relative_to(REPO_ROOT)))

    # 3. Record Original ShootAR Procedural 3D Weapon Models & PBR Texture Generators
    record(
        "ShootAR 7-Weapon Sculpted 3D Models & Hands",
        "apps/client/src/engine/weaponModels.ts",
        creator="ShootAR 3D Engineering (Original Procedural Three.js Geometry)",
    )
    record(
        "ShootAR Procedural Carbon Fiber / Gunmetal / Polymer PBR Textures",
        "apps/client/src/engine/pbrTextures.ts",
        creator="ShootAR Art Pipeline (Original Procedural Canvas PBR Textures)",
    )
    record(
        "ShootAR Real-Time Web Audio Combat Synthesizer",
        "apps/client/src/audio/CombatSoundSynth.ts",
        creator="ShootAR Audio Lab (Original Web Audio API DSP)",
    )

    # Write assets/ASSET_LICENSE_LEDGER.csv with exact required schema
    LEDGER_PATH.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "assetName",
        "sourceURL",
        "creator",
        "license",
        "licenseURL",
        "commercialUseAllowed",
        "modificationAllowed",
        "attributionRequired",
        "downloadDate",
        "localFile",
    ]
    with LEDGER_PATH.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(ledger_rows)

    print(f"Generated {len(ledger_rows)} licensed ShootAR assets and wrote {LEDGER_PATH}")


if __name__ == "__main__":
    main()
