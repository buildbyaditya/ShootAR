#!/usr/bin/env python3
"""
Wolves vs Eagles: Wildlands AR — Original Procedural Sci-Fi Audio & Manifest Generator.

Produces:
  - 48 kHz, 24-bit signed PCM WAV masters -> assets/audio/masters/<category>/<id>.wav
  - Optimized OGG/Opus web-ready assets   -> apps/client/public/audio/web/<category>/<id>.ogg
  - Structured audio-manifest.json        -> apps/client/public/audio/audio-manifest.json
                                          -> assets/audio/audio-manifest.json

Ownership guarantee:
  All SFX, motifs, ambience, and adaptive music loops are 100% original procedural DSP
  synthesized from scratch in this script. Announcer prototype voice stems are generated
  locally via system TTS + custom broadcast DSP mastering with zero third-party samples.
"""

from __future__ import annotations

import concurrent.futures
import json
import math
import os
import random
import struct
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, List, Optional, Tuple

SR = 48000
ROOT = Path(__file__).resolve().parents[2]
MASTER_DIR = ROOT / "assets" / "audio" / "masters"
WEB_DIR = ROOT / "apps" / "client" / "public" / "audio" / "web"
PUBLIC_MANIFEST = ROOT / "apps" / "client" / "public" / "audio" / "audio-manifest.json"
ASSETS_MANIFEST = ROOT / "assets" / "audio" / "audio-manifest.json"

# ---------------------------------------------------------------------------
# Low-level DSP helpers (48 kHz floating point -> 24-bit PCM WAV)
# ---------------------------------------------------------------------------

def clamp(x: float, lo: float = -0.98, hi: float = 0.98) -> float:
    return lo if x < lo else (hi if x > hi else x)


def soft_clip(x: float, drive: float = 1.0) -> float:
    return math.tanh(x * drive)


def env_ad(t: float, attack: float, decay: float) -> float:
    if t < 0.0:
        return 0.0
    if t < attack and attack > 0:
        return t / attack
    return math.exp(-(t - attack) / max(decay, 1e-5))


def env_asr(t: float, dur: float, attack: float = 0.008, release: float = 0.04) -> float:
    if t < 0 or t > dur:
        return 0.0
    a = min(1.0, t / max(attack, 1e-5))
    r = min(1.0, (dur - t) / max(release, 1e-5))
    return a * r


def normalize_peak(samples: List[float], target_db: float = -2.0) -> List[float]:
    peak = max((abs(s) for s in samples), default=0.0)
    if peak < 1e-7:
        return samples
    target = 10.0 ** (target_db / 20.0)
    gain = target / peak
    return [clamp(s * gain) for s in samples]


def write_wav_24bit(path: Path, samples: List[float], channels: int = 1) -> None:
    """Write true 48 kHz 24-bit signed PCM WAV (RIFF/WAVE, pcm_s24le)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    n_frames = len(samples) // channels
    data_bytes = bytearray(n_frames * channels * 3)
    scale = 8388607.0
    idx = 0
    for s in samples:
        v = int(round(clamp(s, -0.9999, 0.9999) * scale))
        if v < 0:
            v += 1 << 24
        data_bytes[idx] = v & 0xFF
        data_bytes[idx + 1] = (v >> 8) & 0xFF
        data_bytes[idx + 2] = (v >> 16) & 0xFF
        idx += 3

    byte_rate = SR * channels * 3
    block_align = channels * 3
    subchunk2_size = len(data_bytes)
    chunk_size = 36 + subchunk2_size

    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        chunk_size,
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        channels,
        SR,
        byte_rate,
        block_align,
        24,  # 24-bit
        b"data",
        subchunk2_size,
    )
    with open(path, "wb") as f:
        f.write(header)
        f.write(data_bytes)


def encode_web_opus(wav_path: Path, ogg_path: Path, bitrate: str = "48k", channels: int = 1) -> None:
    ogg_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(wav_path),
        "-c:a",
        "libopus",
        "-b:a",
        bitrate,
        "-ac",
        str(channels),
        "-ar",
        "48000",
        "-vbr",
        "on",
        str(ogg_path),
    ]
    subprocess.run(cmd, check=True)


def render_synth(dur: float, fn: Callable[[float, int], float], target_db: float = -2.0) -> List[float]:
    n = max(1, int(dur * SR))
    out = [fn(i / SR, i) for i in range(n)]
    return normalize_peak(out, target_db)


def render_stereo(dur: float, fn: Callable[[float, int], Tuple[float, float]], target_db: float = -3.0) -> List[float]:
    n = max(1, int(dur * SR))
    out: List[float] = [0.0] * (n * 2)
    for i in range(n):
        l, r = fn(i / SR, i)
        out[i * 2] = l
        out[i * 2 + 1] = r
    return normalize_peak(out, target_db)


def mix_at(buf: List[float], clip: List[float], offset_sec: float, gain: float = 1.0) -> None:
    start = int(offset_sec * SR)
    for i, s in enumerate(clip):
        pos = start + i
        if 0 <= pos < len(buf):
            buf[pos] += s * gain


def tone_note(freq: float, dur: float, wave_type: str = "sine", decay: float = 0.14, attack: float = 0.006, harmonics: float = 0.25) -> List[float]:
    n = int(dur * SR)
    out = []
    for i in range(n):
        t = i / SR
        e = env_ad(t, attack, decay) * min(1.0, (dur - t) / 0.015 if dur - t < 0.015 else 1.0)
        ph = 2.0 * math.pi * freq * t
        if wave_type == "sine":
            s = math.sin(ph) + harmonics * math.sin(2.0 * ph) * math.exp(-t * 8.0)
        elif wave_type == "tri":
            s = (2.0 / math.pi) * math.asin(math.sin(ph)) + harmonics * math.sin(3.0 * ph) * 0.25
        elif wave_type == "glass":
            s = (
                math.sin(ph)
                + 0.45 * math.sin(2.0 * ph) * math.exp(-t * 6.0)
                + 0.28 * math.sin(3.01 * ph) * math.exp(-t * 10.0)
            )
        else:  # bright sport synth
            s = soft_clip(math.sin(ph) + 0.5 * math.sin(2.0 * ph) + 0.25 * math.sin(3.0 * ph), 1.3)
        out.append(s * e)
    return out


def chirp(f0: float, f1: float, dur: float, decay: float = 0.1, mod_hz: float = 0.0, mod_depth: float = 0.0, noise_amt: float = 0.0, seed: int = 1) -> List[float]:
    rng = random.Random(seed)
    n = int(dur * SR)
    out = []
    phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        u = min(1.0, t / max(dur, 1e-5))
        f = f0 * ((f1 / max(f0, 1.0)) ** (u ** 0.72))
        if mod_hz > 0:
            f += math.sin(2.0 * math.pi * mod_hz * t) * mod_depth
        phase += 2.0 * math.pi * max(f, 20.0) / SR
        e = env_ad(t, 0.003, decay) * min(1.0, (dur - t) / 0.012 if dur - t < 0.012 else 1.0)
        sig = math.sin(phase) + 0.3 * math.sin(2.0 * phase) * math.exp(-t * 18.0)
        if noise_amt > 0:
            raw_n = rng.uniform(-1.0, 1.0)
            lp = 0.65 * lp + 0.35 * raw_n
            sig += (raw_n - lp) * noise_amt * math.exp(-t * 24.0)
        out.append(soft_clip(sig, 1.15) * e)
    return out


def chord_sequence(notes: List[Tuple[float, float, float]], total_dur: float, wave_type: str = "glass", target_db: float = -2.5) -> List[float]:
    buf = [0.0] * int(total_dur * SR)
    for start, freq, dur in notes:
        clip = tone_note(freq, dur, wave_type=wave_type, decay=dur * 0.48)
        mix_at(buf, clip, start, 0.75)
    return normalize_peak(buf, target_db)


# ---------------------------------------------------------------------------
# Musical Motifs (Wolves = bold rising 5th ember; Eagles = soaring 4th cyan)
# ---------------------------------------------------------------------------

def motif_wolves(scale: float = 1.0) -> List[float]:
    # D4 -> A4 -> D5 warm energetic sport synth
    return chord_sequence(
        [
            (0.00, 293.66 * scale, 0.22),
            (0.11, 440.00 * scale, 0.26),
            (0.22, 587.33 * scale, 0.42),
            (0.22, 293.66 * scale, 0.42),
        ],
        0.72,
        wave_type="sport",
    )


def motif_eagles(scale: float = 1.0) -> List[float]:
    # G4 -> C5 -> G5 bright crystalline triad
    return chord_sequence(
        [
            (0.00, 392.00 * scale, 0.20),
            (0.09, 523.25 * scale, 0.26),
            (0.19, 783.99 * scale, 0.46),
            (0.19, 659.25 * scale, 0.42),
        ],
        0.72,
        wave_type="glass",
    )


# ---------------------------------------------------------------------------
# Weapon Families
# ---------------------------------------------------------------------------

def gen_pulsecarbine_fire(variant: int) -> List[float]:
    pitch_mul = [1.0, 1.045, 0.96, 1.022][variant - 1]
    body = chirp(165 * pitch_mul, 82 * pitch_mul, 0.16, decay=0.055, seed=10 + variant)
    pew = chirp(1680 * pitch_mul, 310 * pitch_mul, 0.18, decay=0.048, noise_amt=0.14, seed=20 + variant)
    buf = [0.0] * int(0.22 * SR)
    mix_at(buf, body, 0.0, 0.72)
    mix_at(buf, pew, 0.0, 0.85)
    return normalize_peak(buf, -1.8)


def gen_pulsecarbine_body_layer() -> List[float]:
    return normalize_peak(chirp(175, 78, 0.17, decay=0.06, seed=99), -3.0)


def gen_arcsmg_fire(variant: int) -> List[float]:
    pitch_mul = [1.0, 1.06, 0.94, 1.03][variant - 1]
    tick = chirp(2450 * pitch_mul, 760 * pitch_mul, 0.085, decay=0.025, mod_hz=115, mod_depth=180, noise_amt=0.22, seed=40 + variant)
    tail = chirp(620 * pitch_mul, 440 * pitch_mul, 0.11, decay=0.035, mod_hz=68, mod_depth=95, seed=50 + variant)
    buf = [0.0] * int(0.13 * SR)
    mix_at(buf, tick, 0.0, 0.9)
    mix_at(buf, tail, 0.015, 0.45)
    return normalize_peak(buf, -2.0)


def gen_arcsmg_sustained_layer() -> List[float]:
    dur = 0.60
    return render_synth(
        dur,
        lambda t, _: (
            0.45 * math.sin(2 * math.pi * (540 + 45 * math.sin(2 * math.pi * 12 * t)) * t)
            + 0.25 * math.sin(2 * math.pi * 1080 * t) * (0.6 + 0.4 * math.sin(2 * math.pi * 24 * t))
        ) * env_asr(t, dur, 0.03, 0.03),
        target_db=-5.0,
    )


def gen_rangerdmr_fire(variant: int) -> List[float]:
    pitch_mul = [1.0, 1.028, 0.975][variant - 1]
    crack = chirp(3400 * pitch_mul, 480 * pitch_mul, 0.22, decay=0.05, noise_amt=0.18, seed=70 + variant)
    shimmer = tone_note(1318.5 * pitch_mul, 0.46, wave_type="glass", decay=0.18, attack=0.004)
    low = chirp(210 * pitch_mul, 95 * pitch_mul, 0.22, decay=0.07, seed=80 + variant)
    buf = [0.0] * int(0.50 * SR)
    mix_at(buf, crack, 0.0, 0.9)
    mix_at(buf, low, 0.0, 0.6)
    mix_at(buf, shimmer, 0.012, 0.58)
    return normalize_peak(buf, -1.6)


def gen_scatterpulse_fire(variant: int) -> List[float]:
    pitch_mul = [1.0, 1.04, 0.96][variant - 1]
    buf = [0.0] * int(0.32 * SR)
    # Four staggered playful holographic micro-pulses
    freqs = [(1280, 320), (1540, 410), (980, 260), (1860, 520)]
    for idx, (f0, f1) in enumerate(freqs):
        c = chirp(f0 * pitch_mul, f1 * pitch_mul, 0.17, decay=0.055, noise_amt=0.1, seed=100 + variant * 10 + idx)
        mix_at(buf, c, idx * 0.011, 0.55)
    bloom = tone_note(220 * pitch_mul, 0.24, wave_type="sport", decay=0.08)
    mix_at(buf, bloom, 0.0, 0.55)
    return normalize_peak(buf, -1.8)


def gen_sidearm_fire(variant: int) -> List[float]:
    pitch_mul = [1.0, 1.05, 0.95][variant - 1]
    return normalize_peak(
        chirp(1480 * pitch_mul, 450 * pitch_mul, 0.11, decay=0.032, noise_amt=0.08, seed=140 + variant),
        -2.2,
    )


# ---------------------------------------------------------------------------
# Adaptive Music & Environmental Safety Ambience
# ---------------------------------------------------------------------------

def gen_ambient_safety_bed() -> List[float]:
    # Gentle, breathable open-air holographic pad (no masking of real-world speech/traffic)
    dur = 4.0
    return render_stereo(
        dur,
        lambda t, _: (
            (
                0.35 * math.sin(2 * math.pi * 220.0 * t)
                + 0.22 * math.sin(2 * math.pi * 329.63 * t + 0.4 * math.sin(2 * math.pi * 0.25 * t))
            ) * (0.75 + 0.25 * math.sin(2 * math.pi * 0.25 * t)),
            (
                0.35 * math.sin(2 * math.pi * 220.5 * t + 0.7)
                + 0.22 * math.sin(2 * math.pi * 440.0 * t)
            ) * (0.75 + 0.25 * math.cos(2 * math.pi * 0.25 * t)),
        ),
        target_db=-10.0,
    )


def gen_music_loop(mode: str) -> List[float]:
    # Seamless 4-bar / 2-bar rhythmic sport loops at 120 BPM (exact 4.0s = 8 beats)
    dur = 4.0
    if mode == "lobby":
        chords = [(261.63, 329.63, 392.00), (220.00, 293.66, 392.00)]
        def fn(t: float, _: int) -> Tuple[float, float]:
            ci = int(t / 2.0) % 2
            arp_idx = int(t / 0.25) % 3
            beat_phase = (t % 0.25) / 0.25
            arp_f = chords[ci][arp_idx] * 2.0
            pad = sum(math.sin(2 * math.pi * f * t) for f in chords[ci]) * 0.18
            arp = math.sin(2 * math.pi * arp_f * t) * math.exp(-beat_phase * 4.5) * 0.24
            return (pad + arp * 0.9, pad + arp * 1.1)
        return render_stereo(dur, fn, target_db=-6.0)

    if mode == "calibration":
        def fn(t: float, _: int) -> Tuple[float, float]:
            beat = t % 1.0
            ping = math.sin(2 * math.pi * 523.25 * t) * math.exp(-beat * 7.0) * 0.25
            bed = math.sin(2 * math.pi * 261.63 * t) * 0.14
            return (bed + ping, bed + ping * 0.9)
        return render_stereo(dur, fn, target_db=-8.0)

    if mode == "match_active":
        bass_notes = [146.83, 146.83, 174.61, 196.00, 146.83, 146.83, 220.00, 196.00]
        lead_notes = [587.33, 659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25]
        def fn(t: float, _: int) -> Tuple[float, float]:
            step = int(t / 0.5) % 8
            sub = (t % 0.5) / 0.5
            sixteenth = (t % 0.25) / 0.25
            kick_f = 130.0 * math.exp(-sub * 14.0) + 48.0
            kick = math.sin(2 * math.pi * kick_f * sub * 0.25) * math.exp(-sub * 9.0) * 0.45
            bass = soft_clip(math.sin(2 * math.pi * bass_notes[step] * t), 1.4) * math.exp(-sixteenth * 4.0) * 0.30
            lead = math.sin(2 * math.pi * lead_notes[step] * t) * math.exp(-sixteenth * 6.5) * 0.20
            return (kick + bass + lead * 1.1, kick + bass + lead * 0.85)
        return render_stereo(dur, fn, target_db=-4.5)

    if mode == "contested":
        def fn(t: float, _: int) -> Tuple[float, float]:
            pulse = (t % 0.25) / 0.25
            hi = math.sin(2 * math.pi * 880.0 * t) * math.exp(-pulse * 9.0) * 0.26
            mid = math.sin(2 * math.pi * 440.0 * t) * math.exp(-((t % 0.5) / 0.5) * 6.0) * 0.25
            return (hi + mid, hi * 0.8 + mid * 1.1)
        return render_stereo(dur, fn, target_db=-5.5)

    # overtime
    def fn(t: float, _: int) -> Tuple[float, float]:
        step = int(t / 0.25) % 4
        freqs = [587.33, 659.25, 880.00, 1046.50]
        p = (t % 0.25) / 0.25
        sig = math.sin(2 * math.pi * freqs[step] * t) * math.exp(-p * 6.0) * 0.34
        return (sig, sig * 0.95)
    return render_stereo(dur, fn, target_db=-5.0)


# ---------------------------------------------------------------------------
# Announcer Voice Generator (Local macOS TTS + Sci-Fi Broadcast DSP)
# ---------------------------------------------------------------------------

def render_announcer_line(text: str, master_wav: Path, web_ogg: Path) -> float:
    master_wav.parent.mkdir(parents=True, exist_ok=True)
    web_ogg.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        raw_aiff = Path(tmp) / "raw.aiff"
        voice_wav = Path(tmp) / "voice.wav"
        chime_wav = Path(tmp) / "chime.wav"

        # Subtle futuristic announcer pre-chime (60ms)
        chime_samples = chord_sequence([(0.0, 880.0, 0.07), (0.04, 1318.5, 0.11)], 0.16, wave_type="glass", target_db=-9.0)
        write_wav_24bit(chime_wav, chime_samples, channels=1)

        subprocess.run(
            ["say", "-v", "Flo (English (US))", "-r", "195", "-o", str(raw_aiff), text],
            check=True,
        )

        # Broadcast presence EQ + gentle arena shimmer + loudness normalization -> 48kHz 24-bit WAV
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(raw_aiff),
                "-af",
                "highpass=f=110,equalizer=f=2900:t=q:w=1.2:g=3.5,acompressor=threshold=-16dB:ratio=3:attack=5:release=60,aecho=0.8:0.7:16:0.15,loudnorm=I=-16:TP=-1.5:LRA=8",
                "-ar",
                "48000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s24le",
                str(voice_wav),
            ],
            check=True,
        )

        # Mix chime gently at start + voice
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(chime_wav),
                "-i",
                str(voice_wav),
                "-filter_complex",
                "[1:a]adelay=70|70[v];[0:a][v]amix=inputs=2:duration=longest:normalize=0",
                "-ar",
                "48000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s24le",
                str(master_wav),
            ],
            check=True,
        )

    encode_web_opus(master_wav, web_ogg, bitrate="40k", channels=1)
    # Measure exact duration from WAV header
    size = master_wav.stat().st_size - 44
    return round((size / (SR * 3)) * 1000.0)


# ---------------------------------------------------------------------------
# Asset Catalog Definition
# ---------------------------------------------------------------------------

@dataclass
class AssetDef:
    id: str
    event: str
    category: str
    bus: str
    priority: int  # 1 (highest: safety) .. 6 (lowest: music/ambience)
    volume: float
    loop: bool = False
    channels: int = 1
    bitrate: str = "48k"
    subtitle: Optional[str] = None
    layers: List[str] = field(default_factory=list)
    synth: Optional[Callable[[], List[float]]] = None
    voice_text: Optional[str] = None


def build_asset_catalog() -> List[AssetDef]:
    A: List[AssetDef] = []

    # ---- Pulse Carbine ----
    A.append(AssetDef("sfx_weapon_pulsecarbine_equip_01", "weapon.equip.pulse_carbine", "weapons", "weapon_sfx", 4, 0.72, synth=lambda: chord_sequence([(0.0, 340, 0.14), (0.07, 680, 0.18), (0.14, 1020, 0.14)], 0.30, "glass")))
    for v in range(1, 5):
        A.append(AssetDef(f"sfx_weapon_pulsecarbine_fire_0{v}", "weapon.fire", "weapons", "weapon_sfx", 4, 0.85, layers=["sfx_weapon_pulsecarbine_fire_body_layer_01"], synth=lambda v=v: gen_pulsecarbine_fire(v)))
    A.append(AssetDef("sfx_weapon_pulsecarbine_fire_body_layer_01", "weapon.fire.layer", "weapons", "weapon_sfx", 4, 0.65, synth=gen_pulsecarbine_body_layer))
    A.append(AssetDef("sfx_weapon_pulsecarbine_empty_01", "weapon.empty", "weapons", "weapon_sfx", 4, 0.72, subtitle="[Energy cell empty]", synth=lambda: chord_sequence([(0.0, 320, 0.06), (0.065, 220, 0.08)], 0.18, "tri")))
    A.append(AssetDef("sfx_weapon_pulsecarbine_reload_start_01", "weapon.reload_start", "weapons", "weapon_sfx", 4, 0.75, synth=lambda: normalize_peak(chirp(520, 820, 0.14, decay=0.06, noise_amt=0.06, seed=201), -3.0)))
    A.append(AssetDef("sfx_weapon_pulsecarbine_reload_eject_01", "weapon.reload_eject", "weapons", "weapon_sfx", 4, 0.75, synth=lambda: normalize_peak(chirp(920, 310, 0.16, decay=0.055, seed=202), -3.0)))
    A.append(AssetDef("sfx_weapon_pulsecarbine_reload_insert_01", "weapon.reload_insert", "weapons", "weapon_sfx", 4, 0.78, synth=lambda: chord_sequence([(0.0, 620, 0.06), (0.045, 980, 0.09)], 0.16, "sport")))
    A.append(AssetDef("sfx_weapon_pulsecarbine_reload_charge_01", "weapon.reload_charge", "weapons", "weapon_sfx", 4, 0.72, synth=lambda: normalize_peak(chirp(260, 1180, 0.58, decay=0.35, seed=203), -3.5)))
    A.append(AssetDef("sfx_weapon_pulsecarbine_reload_complete_01", "weapon.reload_complete", "weapons", "player_feedback", 2, 0.84, subtitle="[Pulse Carbine recharged]", synth=lambda: chord_sequence([(0.0, 784, 0.12), (0.08, 1174.66, 0.20)], 0.30, "glass")))
    A.append(AssetDef("sfx_weapon_pulsecarbine_swap_away_01", "weapon.swap", "weapons", "weapon_sfx", 4, 0.70, synth=lambda: normalize_peak(chirp(980, 290, 0.20, decay=0.08, seed=204), -3.5)))

    # ---- Arc SMG ----
    for v in range(1, 5):
        A.append(AssetDef(f"sfx_weapon_arcsmg_fire_0{v}", "weapon.fire.arc_smg", "weapons", "weapon_sfx", 4, 0.80, layers=["sfx_weapon_arcsmg_sustained_layer_01"], synth=lambda v=v: gen_arcsmg_fire(v)))
    A.append(AssetDef("sfx_weapon_arcsmg_sustained_layer_01", "weapon.fire.arc_smg.sustained", "weapons", "weapon_sfx", 4, 0.50, loop=True, synth=gen_arcsmg_sustained_layer))
    A.append(AssetDef("sfx_weapon_arcsmg_empty_01", "weapon.empty.arc_smg", "weapons", "weapon_sfx", 4, 0.70, synth=lambda: chord_sequence([(0.0, 440, 0.04), (0.045, 360, 0.04), (0.09, 240, 0.06)], 0.18, "tri")))
    A.append(AssetDef("sfx_weapon_arcsmg_reload_01", "weapon.reload.arc_smg", "weapons", "weapon_sfx", 4, 0.76, synth=lambda: normalize_peak(chirp(380, 1620, 0.45, decay=0.22, mod_hz=45, mod_depth=60, seed=210), -3.0)))
    A.append(AssetDef("sfx_weapon_arcsmg_reload_complete_01", "weapon.reload_complete.arc_smg", "weapons", "player_feedback", 2, 0.82, subtitle="[Arc SMG recharged]", synth=lambda: chord_sequence([(0.0, 987.77, 0.09), (0.065, 1318.51, 0.16)], 0.25, "glass")))
    A.append(AssetDef("sfx_weapon_arcsmg_cooldown_vent_01", "weapon.cooldown.arc_smg", "weapons", "weapon_sfx", 4, 0.62, synth=lambda: normalize_peak(chirp(1800, 700, 0.34, decay=0.14, noise_amt=0.45, seed=211), -4.5)))

    # ---- Ranger DMR ----
    A.append(AssetDef("sfx_weapon_rangerdmr_aim_ready_01", "weapon.aim_ready.ranger_dmr", "weapons", "weapon_sfx", 4, 0.55, synth=lambda: render_synth(0.28, lambda t, _: math.sin(2 * math.pi * (480 + 180 * t) * t) * env_asr(t, 0.28, 0.05, 0.08), -7.0)))
    for v in range(1, 4):
        A.append(AssetDef(f"sfx_weapon_rangerdmr_fire_0{v}", "weapon.fire.ranger_dmr", "weapons", "weapon_sfx", 4, 0.88, synth=lambda v=v: gen_rangerdmr_fire(v)))
    A.append(AssetDef("sfx_weapon_rangerdmr_hit_confirm_01", "weapon.hit_confirm.ranger_dmr", "weapons", "player_feedback", 2, 0.88, subtitle="[Target hit confirmed]", synth=lambda: chord_sequence([(0.0, 1760.0, 0.14), (0.02, 2637.0, 0.22)], 0.26, "glass")))
    A.append(AssetDef("sfx_weapon_rangerdmr_reload_01", "weapon.reload.ranger_dmr", "weapons", "weapon_sfx", 4, 0.78, synth=lambda: normalize_peak(chirp(240, 1320, 0.65, decay=0.35, seed=220), -3.0)))
    A.append(AssetDef("sfx_weapon_rangerdmr_reload_complete_01", "weapon.reload_complete.ranger_dmr", "weapons", "player_feedback", 2, 0.85, subtitle="[Ranger DMR locked]", synth=lambda: chord_sequence([(0.0, 1046.5, 0.12), (0.08, 1567.98, 0.24)], 0.34, "glass")))
    A.append(AssetDef("sfx_weapon_rangerdmr_miss_subtle_01", "weapon.miss.ranger_dmr", "weapons", "weapon_sfx", 5, 0.38, synth=lambda: normalize_peak(chirp(620, 420, 0.12, decay=0.04, seed=221), -8.0)))

    # ---- Scatter Pulse ----
    for v in range(1, 4):
        A.append(AssetDef(f"sfx_weapon_scatterpulse_fire_0{v}", "weapon.fire.scatter_pulse", "weapons", "weapon_sfx", 4, 0.86, synth=lambda v=v: gen_scatterpulse_fire(v)))
    A.append(AssetDef("sfx_weapon_scatterpulse_hit_01", "weapon.hit_confirm.scatter_pulse", "weapons", "player_feedback", 2, 0.84, subtitle="[Scatter pulse tag]", synth=lambda: chord_sequence([(0.0, 1174.66, 0.09), (0.03, 1567.98, 0.11), (0.06, 2093.0, 0.16)], 0.24, "glass")))
    A.append(AssetDef("sfx_weapon_scatterpulse_reload_01", "weapon.reload.scatter_pulse", "weapons", "weapon_sfx", 4, 0.80, synth=lambda: normalize_peak(chirp(190, 960, 0.68, decay=0.38, seed=230), -2.8)))
    A.append(AssetDef("sfx_weapon_scatterpulse_empty_01", "weapon.empty.scatter_pulse", "weapons", "weapon_sfx", 4, 0.72, synth=lambda: chord_sequence([(0.0, 260, 0.09), (0.07, 195, 0.11)], 0.22, "sine")))
    A.append(AssetDef("sfx_weapon_scatterpulse_reload_complete_01", "weapon.reload_complete.scatter_pulse", "weapons", "player_feedback", 2, 0.86, subtitle="[Scatter Pulse charged]", synth=lambda: chord_sequence([(0.0, 523.25, 0.18), (0.04, 783.99, 0.22), (0.08, 1046.5, 0.28)], 0.38, "sport")))

    # ---- Sidearm ----
    for v in range(1, 4):
        A.append(AssetDef(f"sfx_weapon_sidearm_fire_0{v}", "weapon.fire.sidearm", "weapons", "weapon_sfx", 4, 0.80, synth=lambda v=v: gen_sidearm_fire(v)))
    A.append(AssetDef("sfx_weapon_sidearm_empty_01", "weapon.empty.sidearm", "weapons", "weapon_sfx", 4, 0.68, synth=lambda: chord_sequence([(0.0, 520, 0.05), (0.055, 390, 0.06)], 0.14, "sine")))
    A.append(AssetDef("sfx_weapon_sidearm_reload_01", "weapon.reload.sidearm", "weapons", "weapon_sfx", 4, 0.74, synth=lambda: normalize_peak(chirp(460, 1120, 0.32, decay=0.14, seed=240), -3.2)))
    A.append(AssetDef("sfx_weapon_sidearm_reload_complete_01", "weapon.reload_complete.sidearm", "weapons", "player_feedback", 2, 0.80, subtitle="[Sidearm ready]", synth=lambda: chord_sequence([(0.0, 1046.5, 0.14)], 0.18, "glass")))
    A.append(AssetDef("sfx_weapon_sidearm_swap_01", "weapon.swap.sidearm", "weapons", "weapon_sfx", 4, 0.68, synth=lambda: normalize_peak(chirp(600, 1250, 0.15, decay=0.06, seed=241), -4.0)))

    # ---- Non-Contact Proximity Pulse ----
    A.append(AssetDef("sfx_ability_proximitypulse_charge_01", "ability.proximity_pulse", "abilities", "weapon_sfx", 4, 0.78, subtitle="[Proximity Pulse charged]", synth=lambda: normalize_peak(chirp(320, 980, 0.26, decay=0.14, seed=250), -3.0)))
    A.append(AssetDef("sfx_ability_proximitypulse_release_01", "ability.proximity_pulse.release", "abilities", "weapon_sfx", 4, 0.82, synth=lambda: normalize_peak(chirp(620, 190, 0.34, decay=0.16, mod_hz=18, mod_depth=35, seed=251), -2.5)))
    A.append(AssetDef("sfx_ability_proximitypulse_hit_01", "ability.proximity_pulse_hit", "abilities", "player_feedback", 2, 0.88, subtitle="[Proximity Pulse tag confirmed]", synth=lambda: chord_sequence([(0.0, 880, 0.10), (0.05, 1318.5, 0.16), (0.10, 1760, 0.20)], 0.32, "glass")))
    A.append(AssetDef("sfx_ability_proximitypulse_miss_01", "ability.proximity_pulse.miss", "abilities", "weapon_sfx", 5, 0.55, synth=lambda: normalize_peak(chirp(480, 220, 0.26, decay=0.10, seed=252), -6.5)))
    A.append(AssetDef("sfx_ability_proximitypulse_ready_01", "ability.proximity_pulse.ready", "abilities", "player_feedback", 4, 0.68, subtitle="[Proximity Pulse ready]", synth=lambda: chord_sequence([(0.0, 1174.66, 0.18)], 0.22, "glass")))
    A.append(AssetDef("sfx_ability_proximitypulse_blocked_01", "ability.proximity_pulse.blocked", "abilities", "ui_sfx", 5, 0.65, synth=lambda: chord_sequence([(0.0, 240, 0.08), (0.08, 200, 0.09)], 0.20, "sine")))

    # ---- Healing, Shield & Status ----
    A.append(AssetDef("sfx_heal_medkit_start_01", "heal.start", "status", "player_feedback", 3, 0.78, subtitle="[Holographic medkit active]", synth=lambda: chord_sequence([(0.0, 440, 0.16), (0.06, 554.37, 0.20), (0.12, 659.25, 0.24)], 0.38, "glass")))
    A.append(AssetDef("sfx_heal_medkit_loop_01", "heal.loop", "status", "player_feedback", 4, 0.55, loop=True, synth=lambda: render_synth(1.0, lambda t, _: (math.sin(2 * math.pi * 523.25 * t) * 0.6 + math.sin(2 * math.pi * 659.25 * t) * 0.4) * (0.35 + 0.65 * math.sin(math.pi * t) ** 2), -6.0)))
    A.append(AssetDef("sfx_heal_medkit_progress_25_01", "heal.progress_25", "status", "player_feedback", 4, 0.66, synth=lambda: chord_sequence([(0.0, 523.25, 0.16)], 0.20, "glass")))
    A.append(AssetDef("sfx_heal_medkit_progress_50_01", "heal.progress_50", "status", "player_feedback", 4, 0.70, synth=lambda: chord_sequence([(0.0, 659.25, 0.16)], 0.20, "glass")))
    A.append(AssetDef("sfx_heal_medkit_progress_75_01", "heal.progress_75", "status", "player_feedback", 4, 0.74, synth=lambda: chord_sequence([(0.0, 783.99, 0.18)], 0.22, "glass")))
    A.append(AssetDef("sfx_heal_medkit_complete_01", "heal.complete", "status", "player_feedback", 2, 0.85, subtitle="[Health restored]", synth=lambda: chord_sequence([(0.0, 523.25, 0.15), (0.09, 659.25, 0.17), (0.18, 1046.5, 0.30)], 0.50, "glass")))
    A.append(AssetDef("sfx_heal_medkit_interrupted_01", "heal.interrupted", "status", "player_feedback", 2, 0.80, subtitle="[Healing interrupted]", synth=lambda: chord_sequence([(0.0, 587.33, 0.10), (0.08, 415.30, 0.16)], 0.26, "tri")))
    A.append(AssetDef("sfx_heal_medkit_denied_01", "heal.denied", "status", "ui_sfx", 5, 0.62, synth=lambda: chord_sequence([(0.0, 260, 0.08), (0.07, 230, 0.08)], 0.18, "sine")))

    A.append(AssetDef("sfx_shield_cell_activate_01", "shield.activate", "status", "player_feedback", 3, 0.76, synth=lambda: normalize_peak(chirp(480, 1280, 0.24, decay=0.14, seed=260), -3.5)))
    A.append(AssetDef("sfx_shield_cell_restore_01", "shield.restore", "status", "player_feedback", 3, 0.78, subtitle="[Shield recharging]", synth=lambda: render_synth(0.55, lambda t, _: (math.sin(2 * math.pi * (660 + 240 * t) * t) + 0.4 * math.sin(2 * math.pi * 1320 * t)) * (0.65 + 0.35 * math.sin(2 * math.pi * 9 * t)) * env_asr(t, 0.55, 0.03, 0.12), -3.5)))
    A.append(AssetDef("sfx_shield_full_01", "shield.full", "status", "player_feedback", 2, 0.84, subtitle="[Shield full]", synth=lambda: chord_sequence([(0.0, 880, 0.14), (0.08, 1318.5, 0.26)], 0.36, "glass")))
    A.append(AssetDef("sfx_shield_hit_01", "shield.hit", "status", "player_feedback", 2, 0.84, subtitle="[Shield ripple]", synth=lambda: normalize_peak(chirp(1420, 620, 0.16, decay=0.06, mod_hz=55, mod_depth=85, seed=261), -2.5)))
    A.append(AssetDef("sfx_shield_hit_02", "shield.hit", "status", "player_feedback", 2, 0.84, subtitle="[Shield ripple]", synth=lambda: normalize_peak(chirp(1540, 680, 0.16, decay=0.06, mod_hz=62, mod_depth=90, seed=262), -2.5)))
    A.append(AssetDef("sfx_shield_break_01", "shield.break", "status", "player_feedback", 2, 0.88, subtitle="[Shield depleted]", synth=lambda: chord_sequence([(0.0, 960, 0.08), (0.03, 720, 0.11), (0.07, 460, 0.16), (0.12, 290, 0.24)], 0.38, "glass")))

    A.append(AssetDef("sfx_player_damage_01", "player.damage", "status", "player_feedback", 2, 0.86, subtitle="[Incoming pulse hit]", synth=lambda: normalize_peak(chirp(780, 260, 0.11, decay=0.038, seed=270), -2.0)))
    A.append(AssetDef("sfx_player_damage_02", "player.damage", "status", "player_feedback", 2, 0.86, subtitle="[Incoming pulse hit]", synth=lambda: normalize_peak(chirp(830, 290, 0.11, decay=0.038, seed=271), -2.0)))
    A.append(AssetDef("sfx_player_low_health_pulse_01", "player.low_health", "status", "player_feedback", 3, 0.52, loop=True, subtitle="[Low health — seek cover]", synth=lambda: chord_sequence([(0.0, 145, 0.14), (0.18, 128, 0.16)], 0.90, "sine", target_db=-5.0)))
    A.append(AssetDef("sfx_player_critical_health_01", "player.critical_health", "status", "player_feedback", 2, 0.72, subtitle="[Critical health — heal now]", synth=lambda: chord_sequence([(0.0, 520, 0.10), (0.14, 520, 0.10)], 0.34, "tri")))
    A.append(AssetDef("sfx_player_eliminated_01", "player.eliminated", "status", "player_feedback", 2, 0.86, subtitle="[Marker deactivated — respawning]", synth=lambda: normalize_peak(chirp(920, 180, 0.52, decay=0.26, seed=272), -2.5)))
    A.append(AssetDef("sfx_player_respawn_tick_01", "player.respawn_tick", "status", "player_feedback", 3, 0.65, synth=lambda: chord_sequence([(0.0, 660, 0.09)], 0.12, "glass")))
    A.append(AssetDef("sfx_player_respawn_01", "player.respawn", "status", "player_feedback", 2, 0.85, subtitle="[Respawned with shield protection]", synth=lambda: chord_sequence([(0.0, 440, 0.16), (0.08, 659.25, 0.20), (0.16, 880, 0.24), (0.24, 1318.5, 0.32)], 0.58, "glass")))

    # ---- Loot, Inventory & World ----
    A.append(AssetDef("sfx_loot_crate_appear_01", "loot.spawn", "world", "world_sfx", 5, 0.72, subtitle="[Holographic crate spawned]", synth=lambda: chord_sequence([(0.0, 392, 0.14), (0.09, 587.33, 0.20), (0.18, 783.99, 0.26)], 0.46, "glass")))
    A.append(AssetDef("sfx_loot_crate_hum_01", "loot.crate_hum", "world", "world_sfx", 6, 0.34, loop=True, synth=lambda: render_synth(1.2, lambda t, _: (math.sin(2 * math.pi * 330 * t) * 0.5 + math.sin(2 * math.pi * 495 * t) * 0.3) * (0.7 + 0.3 * math.sin(2 * math.pi * t / 1.2)), -8.0)))
    A.append(AssetDef("sfx_loot_crate_open_01", "loot.crate_open", "world", "world_sfx", 5, 0.76, synth=lambda: normalize_peak(chirp(360, 1180, 0.28, decay=0.14, seed=280), -3.0)))
    A.append(AssetDef("sfx_loot_pickup_ammo_01", "loot.pickup", "world", "world_sfx", 5, 0.76, subtitle="[Energy cells collected]", synth=lambda: chord_sequence([(0.0, 740, 0.08), (0.06, 1108.73, 0.14)], 0.22, "glass")))
    A.append(AssetDef("sfx_loot_pickup_weapon_01", "weapon.pickup", "world", "world_sfx", 5, 0.80, subtitle="[Pulse weapon equipped]", synth=lambda: chord_sequence([(0.0, 523.25, 0.10), (0.07, 783.99, 0.14), (0.14, 1046.5, 0.22)], 0.38, "sport")))
    A.append(AssetDef("sfx_loot_pickup_medkit_01", "loot.pickup.medkit", "world", "world_sfx", 5, 0.76, synth=lambda: chord_sequence([(0.0, 587.33, 0.10), (0.08, 880, 0.18)], 0.28, "glass")))
    A.append(AssetDef("sfx_loot_pickup_shield_01", "loot.pickup.shield", "world", "world_sfx", 5, 0.76, synth=lambda: chord_sequence([(0.0, 659.25, 0.10), (0.08, 987.77, 0.18)], 0.28, "glass")))
    A.append(AssetDef("sfx_loot_pickup_intelcore_01", "loot.pickup.intel_core", "world", "world_sfx", 3, 0.84, subtitle="[Intel Core acquired]", synth=lambda: chord_sequence([(0.0, 523.25, 0.12), (0.08, 783.99, 0.12), (0.16, 1046.5, 0.14), (0.24, 1567.98, 0.28)], 0.54, "glass")))
    A.append(AssetDef("sfx_loot_rarity_common_01", "loot.rarity.common", "world", "world_sfx", 5, 0.68, synth=lambda: chord_sequence([(0.0, 880, 0.14)], 0.18, "glass")))
    A.append(AssetDef("sfx_loot_rarity_uncommon_01", "loot.rarity.uncommon", "world", "world_sfx", 5, 0.74, synth=lambda: chord_sequence([(0.0, 783.99, 0.12), (0.08, 1174.66, 0.20)], 0.30, "glass")))
    A.append(AssetDef("sfx_loot_rarity_rare_01", "loot.rare_found", "world", "world_sfx", 4, 0.84, subtitle="[Rare holographic loot found]", synth=lambda: chord_sequence([(0.0, 659.25, 0.14), (0.07, 987.77, 0.16), (0.14, 1318.51, 0.20), (0.22, 1975.53, 0.32)], 0.56, "glass")))
    A.append(AssetDef("sfx_loot_rarity_objective_01", "loot.rarity.objective", "world", "player_feedback", 3, 0.85, subtitle="[Objective item detected]", synth=lambda: chord_sequence([(0.0, 587.33, 0.14), (0.09, 880.0, 0.16), (0.18, 1174.66, 0.26)], 0.46, "sport")))
    A.append(AssetDef("sfx_loot_inventory_full_01", "loot.inventory_full", "world", "ui_sfx", 5, 0.68, subtitle="[Inventory full]", synth=lambda: chord_sequence([(0.0, 310, 0.08), (0.09, 270, 0.10)], 0.22, "tri")))
    A.append(AssetDef("sfx_loot_distance_invalid_01", "loot.distance_invalid", "world", "ui_sfx", 5, 0.65, synth=lambda: chord_sequence([(0.0, 340, 0.07), (0.08, 280, 0.09)], 0.20, "sine")))
    A.append(AssetDef("sfx_loot_pickup_denied_01", "loot.denied", "world", "ui_sfx", 5, 0.74, subtitle="[Loot already claimed]", synth=lambda: chord_sequence([(0.0, 392, 0.08), (0.08, 293.66, 0.14)], 0.24, "tri")))
    A.append(AssetDef("sfx_loot_respawn_01", "loot.respawn", "world", "world_sfx", 5, 0.68, synth=lambda: chord_sequence([(0.0, 523.25, 0.12), (0.10, 783.99, 0.18)], 0.30, "glass")))
    A.append(AssetDef("sfx_weapon_drop_01", "weapon.drop", "world", "world_sfx", 5, 0.68, synth=lambda: normalize_peak(chirp(640, 260, 0.18, decay=0.08, seed=281), -4.0)))
    A.append(AssetDef("sfx_weapon_swap_generic_01", "weapon.swap.generic", "world", "weapon_sfx", 4, 0.70, synth=lambda: normalize_peak(chirp(480, 880, 0.16, decay=0.07, seed=282), -3.8)))
    A.append(AssetDef("sfx_objective_item_delivered_01", "objective.delivered", "objectives", "world_sfx", 3, 0.86, subtitle="[Objective item delivered]", synth=lambda: chord_sequence([(0.0, 523.25, 0.14), (0.09, 659.25, 0.16), (0.18, 783.99, 0.18), (0.27, 1046.5, 0.34)], 0.62, "glass")))

    # ---- Checkpoints, Objectives & Match Audio ----
    A.append(AssetDef("sfx_objective_checkpoint_discovered_01", "objective.discovered", "objectives", "world_sfx", 3, 0.80, subtitle="[Checkpoint discovered]", synth=lambda: chord_sequence([(0.0, 440, 0.14), (0.10, 659.25, 0.24)], 0.38, "glass")))
    A.append(AssetDef("sfx_objective_checkpoint_activated_01", "checkpoint.entered", "objectives", "world_sfx", 3, 0.82, subtitle="[Checkpoint activated]", synth=lambda: chord_sequence([(0.0, 523.25, 0.12), (0.09, 783.99, 0.20)], 0.32, "sport")))
    A.append(AssetDef("sfx_objective_checkpoint_contested_01", "objective.contested", "objectives", "world_sfx", 3, 0.84, subtitle="[Checkpoint contested]", synth=lambda: chord_sequence([(0.0, 466.16, 0.12), (0.13, 523.25, 0.12), (0.26, 466.16, 0.16)], 0.44, "sport")))
    A.append(AssetDef("sfx_objective_checkpoint_wolves_01", "checkpoint.captured.wolves", "objectives", "world_sfx", 3, 0.86, subtitle="[Checkpoint captured by Wolves]", synth=motif_wolves))
    A.append(AssetDef("sfx_objective_checkpoint_eagles_01", "checkpoint.captured.eagles", "objectives", "world_sfx", 3, 0.86, subtitle="[Checkpoint captured by Eagles]", synth=motif_eagles))
    A.append(AssetDef("sfx_objective_checkpoint_secured_01", "checkpoint.captured", "objectives", "world_sfx", 3, 0.86, subtitle="[Checkpoint secured]", synth=lambda: chord_sequence([(0.0, 523.25, 0.14), (0.09, 783.99, 0.16), (0.18, 1046.5, 0.32)], 0.54, "glass")))
    A.append(AssetDef("sfx_objective_uplink_start_01", "objective.uplink_start", "objectives", "world_sfx", 3, 0.78, synth=lambda: normalize_peak(chirp(320, 880, 0.32, decay=0.16, seed=290), -3.2)))
    A.append(AssetDef("sfx_objective_uplink_progress_01", "objective.uplink_progress", "objectives", "world_sfx", 4, 0.65, synth=lambda: chord_sequence([(0.0, 698.46, 0.12)], 0.16, "glass")))
    A.append(AssetDef("sfx_objective_uplink_nearly_01", "objective.uplink_nearly", "objectives", "world_sfx", 3, 0.80, subtitle="[Uplink nearly complete]", synth=lambda: chord_sequence([(0.0, 880, 0.10), (0.10, 1046.5, 0.14)], 0.28, "glass")))
    A.append(AssetDef("sfx_objective_uplink_secured_01", "objective.secured", "objectives", "world_sfx", 3, 0.88, subtitle="[Uplink secured]", synth=lambda: chord_sequence([(0.0, 587.33, 0.14), (0.09, 880.0, 0.16), (0.18, 1174.66, 0.34)], 0.56, "sport")))
    A.append(AssetDef("sfx_objective_intel_spawned_01", "objective.intel_spawned", "objectives", "world_sfx", 3, 0.80, subtitle="[Intel Core spawned]", synth=lambda: chord_sequence([(0.0, 659.25, 0.12), (0.10, 987.77, 0.22)], 0.36, "glass")))
    A.append(AssetDef("sfx_objective_intel_collected_01", "objective.intel_collected", "objectives", "world_sfx", 3, 0.84, subtitle="[Intel Core collected]", synth=lambda: chord_sequence([(0.0, 523.25, 0.10), (0.08, 783.99, 0.12), (0.16, 1318.5, 0.24)], 0.44, "glass")))
    A.append(AssetDef("sfx_objective_intel_dropped_01", "objective.intel_dropped", "objectives", "world_sfx", 3, 0.80, subtitle="[Intel Core dropped]", synth=lambda: chord_sequence([(0.0, 783.99, 0.10), (0.10, 493.88, 0.22)], 0.34, "tri")))
    A.append(AssetDef("sfx_objective_intel_returned_01", "objective.intel_returned", "objectives", "world_sfx", 3, 0.88, subtitle="[Intel Core returned]", synth=lambda: chord_sequence([(0.0, 587.33, 0.12), (0.09, 783.99, 0.14), (0.18, 1174.66, 0.30)], 0.52, "glass")))
    A.append(AssetDef("sfx_objective_completed_01", "objective.completed", "objectives", "world_sfx", 3, 0.88, subtitle="[Objective complete]", synth=lambda: chord_sequence([(0.0, 523.25, 0.14), (0.09, 659.25, 0.14), (0.18, 783.99, 0.16), (0.27, 1046.5, 0.38)], 0.68, "sport")))

    A.append(AssetDef("sfx_match_sudden_death_01", "match.sudden_death", "objectives", "world_sfx", 2, 0.88, subtitle="[Sudden death active]", synth=lambda: chord_sequence([(0.0, 392, 0.18), (0.16, 587.33, 0.18), (0.32, 783.99, 0.44)], 0.80, "sport")))
    A.append(AssetDef("sfx_match_overtime_01", "match.overtime", "objectives", "world_sfx", 2, 0.86, subtitle="[Overtime started]", synth=lambda: chord_sequence([(0.0, 440, 0.15), (0.14, 659.25, 0.15), (0.28, 880, 0.36)], 0.68, "sport")))
    A.append(AssetDef("sfx_match_point_01", "match.point", "objectives", "world_sfx", 2, 0.86, subtitle="[Match point]", synth=lambda: chord_sequence([(0.0, 587.33, 0.14), (0.12, 880.0, 0.34)], 0.50, "glass")))
    A.append(AssetDef("sfx_match_victory_01", "match.victory", "objectives", "music", 3, 0.90, subtitle="[Victory!]", synth=lambda: chord_sequence([(0.0, 523.25, 0.18), (0.12, 659.25, 0.18), (0.24, 783.99, 0.22), (0.36, 1046.5, 0.56), (0.36, 783.99, 0.56)], 1.0, "sport")))
    A.append(AssetDef("sfx_match_defeat_01", "match.defeat", "objectives", "music", 3, 0.80, subtitle="[Match finished]", synth=lambda: chord_sequence([(0.0, 523.25, 0.22), (0.18, 440.0, 0.26), (0.36, 392.0, 0.48)], 0.90, "glass")))
    A.append(AssetDef("sfx_match_draw_01", "match.draw", "objectives", "music", 3, 0.80, subtitle="[Match draw]", synth=lambda: chord_sequence([(0.0, 440, 0.20), (0.18, 523.25, 0.20), (0.36, 440, 0.40)], 0.82, "glass")))

    # ---- UI & System Sounds ----
    A.append(AssetDef("sfx_ui_app_startup_01", "ui.startup", "ui", "ui_sfx", 5, 0.72, synth=lambda: chord_sequence([(0.0, 392, 0.14), (0.09, 523.25, 0.18), (0.18, 783.99, 0.32)], 0.54, "glass")))
    A.append(AssetDef("sfx_ui_click_01", "ui.click", "ui", "ui_sfx", 5, 0.62, synth=lambda: chord_sequence([(0.0, 920, 0.045)], 0.06, "glass")))
    A.append(AssetDef("sfx_ui_click_02", "ui.click", "ui", "ui_sfx", 5, 0.62, synth=lambda: chord_sequence([(0.0, 980, 0.045)], 0.06, "glass")))
    A.append(AssetDef("sfx_ui_tab_change_01", "ui.tab_change", "ui", "ui_sfx", 5, 0.62, synth=lambda: chord_sequence([(0.0, 680, 0.05), (0.04, 880, 0.06)], 0.12, "glass")))
    A.append(AssetDef("sfx_ui_room_create_01", "ui.room_create", "ui", "ui_sfx", 5, 0.78, subtitle="[Private room created]", synth=lambda: chord_sequence([(0.0, 523.25, 0.10), (0.08, 783.99, 0.18)], 0.30, "glass")))
    A.append(AssetDef("sfx_ui_room_join_01", "ui.room_join", "ui", "ui_sfx", 5, 0.78, subtitle="[Joined private room]", synth=lambda: chord_sequence([(0.0, 587.33, 0.10), (0.08, 880.0, 0.18)], 0.30, "glass")))
    A.append(AssetDef("sfx_ui_invite_accepted_01", "ui.invite_accepted", "ui", "ui_sfx", 5, 0.76, synth=lambda: chord_sequence([(0.0, 659.25, 0.09), (0.07, 987.77, 0.16)], 0.26, "glass")))
    A.append(AssetDef("sfx_ui_invite_expired_01", "ui.invite_expired", "ui", "ui_sfx", 5, 0.74, subtitle="[Invite expired]", synth=lambda: chord_sequence([(0.0, 440, 0.10), (0.10, 329.63, 0.18)], 0.30, "tri")))
    A.append(AssetDef("sfx_ui_player_joined_01", "ui.player_joined", "ui", "ui_sfx", 5, 0.70, synth=lambda: chord_sequence([(0.0, 659.25, 0.08), (0.07, 783.99, 0.12)], 0.22, "glass")))
    A.append(AssetDef("sfx_ui_player_left_01", "ui.player_left", "ui", "ui_sfx", 5, 0.66, synth=lambda: chord_sequence([(0.0, 659.25, 0.08), (0.07, 493.88, 0.12)], 0.22, "sine")))
    A.append(AssetDef("sfx_ui_ready_01", "ui.ready", "ui", "ui_sfx", 5, 0.78, subtitle="[Player ready]", synth=lambda: chord_sequence([(0.0, 783.99, 0.09), (0.07, 1174.66, 0.16)], 0.26, "glass")))
    A.append(AssetDef("sfx_ui_team_assigned_01", "ui.team_assigned", "ui", "ui_sfx", 5, 0.78, synth=lambda: chord_sequence([(0.0, 523.25, 0.10), (0.08, 659.25, 0.12), (0.16, 1046.5, 0.18)], 0.36, "sport")))
    A.append(AssetDef("sfx_ui_match_countdown_01", "match.countdown", "ui", "player_feedback", 2, 0.84, subtitle="[Match countdown]", synth=lambda: chord_sequence([(0.0, 880, 0.11)], 0.16, "glass")))
    A.append(AssetDef("sfx_ui_camera_granted_01", "ui.camera_granted", "ui", "ui_sfx", 5, 0.74, synth=lambda: chord_sequence([(0.0, 659.25, 0.09), (0.07, 1046.5, 0.15)], 0.24, "glass")))
    A.append(AssetDef("sfx_ui_camera_denied_01", "ui.camera_denied", "ui", "ui_sfx", 5, 0.74, synth=lambda: chord_sequence([(0.0, 392, 0.10), (0.09, 293.66, 0.16)], 0.28, "tri")))
    A.append(AssetDef("sfx_system_calibration_success_01", "system.calibration_success", "system", "player_feedback", 2, 0.85, subtitle="[Arena calibration locked]", synth=lambda: chord_sequence([(0.0, 523.25, 0.10), (0.08, 783.99, 0.12), (0.16, 1318.5, 0.26)], 0.46, "glass")))
    A.append(AssetDef("sfx_system_calibration_failed_01", "system.calibration_failed", "system", "player_feedback", 2, 0.82, subtitle="[Calibration failed — rescan marker]", synth=lambda: chord_sequence([(0.0, 440, 0.10), (0.10, 349.23, 0.12), (0.20, 293.66, 0.18)], 0.42, "tri")))
    A.append(AssetDef("sfx_system_tracking_lost_01", "system.tracking_lost", "system", "player_feedback", 1, 0.86, subtitle="[Tracking signal lost]", synth=lambda: chord_sequence([(0.0, 587.33, 0.10), (0.12, 392.0, 0.16)], 0.30, "tri")))
    A.append(AssetDef("sfx_system_tracking_restored_01", "system.tracking_restored", "system", "player_feedback", 2, 0.82, subtitle="[Tracking signal restored]", synth=lambda: chord_sequence([(0.0, 523.25, 0.09), (0.09, 783.99, 0.18)], 0.30, "glass")))
    A.append(AssetDef("sfx_system_reconnecting_01", "system.reconnecting", "system", "player_feedback", 2, 0.78, subtitle="[Reconnecting to room...]", synth=lambda: chord_sequence([(0.0, 440, 0.09), (0.12, 440, 0.09)], 0.26, "sine")))
    A.append(AssetDef("sfx_system_connection_restored_01", "system.connection_restored", "system", "player_feedback", 2, 0.84, subtitle="[Connection restored]", synth=lambda: chord_sequence([(0.0, 587.33, 0.10), (0.09, 880.0, 0.20)], 0.32, "glass")))
    A.append(AssetDef("sfx_system_match_paused_01", "system.match_paused", "system", "player_feedback", 1, 0.88, subtitle="[Match paused]", synth=lambda: chord_sequence([(0.0, 659.25, 0.14), (0.12, 493.88, 0.22)], 0.38, "glass")))
    A.append(AssetDef("sfx_system_safety_warning_01", "system.safety_pause", "system", "player_feedback", 1, 0.94, subtitle="[SAFETY PAUSE — All blasters & objectives disabled]", synth=lambda: chord_sequence([(0.0, 783.99, 0.14), (0.14, 587.33, 0.14), (0.28, 783.99, 0.26)], 0.58, "glass")))
    A.append(AssetDef("sfx_system_boundary_warning_01", "system.boundary_warning", "system", "player_feedback", 1, 0.92, subtitle="[Return to safe arena boundary]", synth=lambda: chord_sequence([(0.0, 587.33, 0.16), (0.18, 493.88, 0.22)], 0.44, "sine")))
    A.append(AssetDef("sfx_ui_settings_adjust_01", "ui.settings_adjust", "ui", "ui_sfx", 5, 0.55, synth=lambda: chord_sequence([(0.0, 1046.5, 0.04)], 0.06, "sine")))
    A.append(AssetDef("sfx_ui_volume_preview_01", "ui.volume_preview", "ui", "ui_sfx", 5, 0.78, synth=lambda: chord_sequence([(0.0, 659.25, 0.09), (0.08, 987.77, 0.14)], 0.24, "glass")))
    A.append(AssetDef("sfx_ui_achievement_01", "ui.achievement", "ui", "ui_sfx", 5, 0.82, subtitle="[Achievement unlocked]", synth=lambda: chord_sequence([(0.0, 523.25, 0.12), (0.09, 659.25, 0.12), (0.18, 783.99, 0.14), (0.27, 1318.5, 0.30)], 0.60, "glass")))
    A.append(AssetDef("sfx_ui_rank_up_01", "ui.rank_up", "ui", "ui_sfx", 5, 0.82, subtitle="[Leaderboard rank gained]", synth=lambda: chord_sequence([(0.0, 587.33, 0.12), (0.09, 880.0, 0.14), (0.18, 1174.66, 0.26)], 0.48, "sport")))
    A.append(AssetDef("sfx_ui_error_01", "ui.error", "ui", "ui_sfx", 5, 0.74, subtitle="[Action unavailable]", synth=lambda: chord_sequence([(0.0, 330, 0.09), (0.09, 260, 0.14)], 0.25, "tri")))

    # ---- Environmental Safety Ambience & Adaptive Music Loops ----
    A.append(AssetDef("amb_safety_wildlands_bed_01", "ambient.match_bed", "ambient", "ambient_safety", 6, 0.24, loop=True, channels=2, bitrate="48k", synth=gen_ambient_safety_bed))
    A.append(AssetDef("mus_lobby_loop_01", "music.lobby", "music", "music", 6, 0.42, loop=True, channels=2, bitrate="64k", synth=lambda: gen_music_loop("lobby")))
    A.append(AssetDef("mus_calibration_loop_01", "music.calibration", "music", "music", 6, 0.30, loop=True, channels=2, bitrate="64k", synth=lambda: gen_music_loop("calibration")))
    A.append(AssetDef("mus_match_active_loop_01", "music.match_active", "music", "music", 6, 0.48, loop=True, channels=2, bitrate="64k", synth=lambda: gen_music_loop("match_active")))
    A.append(AssetDef("mus_objective_contested_layer_01", "music.contested_layer", "music", "music", 6, 0.38, loop=True, channels=2, bitrate="64k", synth=lambda: gen_music_loop("contested")))
    A.append(AssetDef("mus_overtime_layer_01", "music.overtime_layer", "music", "music", 6, 0.42, loop=True, channels=2, bitrate="64k", synth=lambda: gen_music_loop("overtime")))
    A.append(AssetDef("mus_victory_cue_01", "music.victory", "music", "music", 5, 0.78, loop=False, synth=lambda: chord_sequence([(0.0, 440, 0.18), (0.14, 554.37, 0.18), (0.28, 659.25, 0.22), (0.42, 880, 0.65), (0.42, 1108.73, 0.65)], 1.15, "sport")))
    A.append(AssetDef("mus_defeat_cue_01", "music.defeat", "music", "music", 5, 0.68, loop=False, synth=lambda: chord_sequence([(0.0, 440, 0.24), (0.22, 392, 0.26), (0.44, 329.63, 0.55)], 1.05, "glass")))

    # ---- Announcer Voice Lines (Neutral futuristic sports announcer) ----
    vo_lines = [
        ("vo_announcer_match_starting_01", "vo.match_starting", 2, "Match starting."),
        ("vo_announcer_wolves_lead_01", "vo.wolves_lead", 3, "Wolves take the lead."),
        ("vo_announcer_eagles_lead_01", "vo.eagles_lead", 3, "Eagles take the lead."),
        ("vo_announcer_teams_tied_01", "vo.teams_tied", 3, "Teams are tied."),
        ("vo_announcer_checkpoint_secured_01", "vo.checkpoint_secured", 3, "Checkpoint secured."),
        ("vo_announcer_checkpoint_contested_01", "vo.checkpoint_contested", 3, "Checkpoint contested."),
        ("vo_announcer_objective_complete_01", "vo.objective_complete", 3, "Objective complete."),
        ("vo_announcer_enemy_signal_lost_01", "vo.enemy_signal_lost", 3, "Enemy signal lost."),
        ("vo_announcer_teammate_support_01", "vo.teammate_support", 3, "Teammate needs support."),
        ("vo_announcer_respawn_available_01", "vo.respawn_available", 2, "Respawn available."),
        ("vo_announcer_thirty_seconds_01", "vo.thirty_seconds", 2, "Thirty seconds remaining."),
        ("vo_announcer_ten_seconds_01", "vo.ten_seconds", 2, "Ten seconds remaining."),
        ("vo_announcer_overtime_01", "vo.overtime", 2, "Overtime."),
        ("vo_announcer_sudden_death_01", "vo.sudden_death", 2, "Sudden death."),
        ("vo_announcer_match_point_01", "vo.match_point", 2, "Match point."),
        ("vo_announcer_wolves_win_01", "vo.wolves_win", 2, "Wolves win."),
        ("vo_announcer_eagles_win_01", "vo.eagles_win", 2, "Eagles win."),
        ("vo_announcer_match_complete_01", "vo.match_complete", 2, "Match complete."),
        ("vo_announcer_connection_restored_01", "vo.connection_restored", 2, "Connection restored."),
        ("vo_announcer_safety_pause_01", "vo.safety_pause", 1, "Safety pause activated."),
        ("vo_announcer_match_paused_01", "vo.match_paused", 1, "Match paused."),
        ("vo_announcer_return_boundary_01", "vo.return_boundary", 1, "Return to boundary."),
        ("vo_announcer_calibration_required_01", "vo.calibration_required", 2, "Calibration required."),
        ("vo_announcer_opponent_deactivated_01", "vo.opponent_deactivated", 2, "Opponent deactivated."),
        ("vo_announcer_team_elim_confirmed_01", "vo.team_elim_confirmed", 2, "Team elimination confirmed."),
        ("vo_announcer_assist_confirmed_01", "vo.assist_confirmed", 3, "Assist confirmed."),
    ]
    for vid, ev, prio, text in vo_lines:
        A.append(
            AssetDef(
                id=vid,
                event=ev,
                category="announcer",
                bus="announcer_voice",
                priority=prio,
                volume=0.92 if prio == 1 else 0.86,
                subtitle=text,
                voice_text=text,
                bitrate="40k",
            )
        )

    return A


def process_asset(asset: AssetDef) -> dict:
    master_wav = MASTER_DIR / asset.category / f"{asset.id}.wav"
    web_ogg = WEB_DIR / asset.category / f"{asset.id}.ogg"

    if asset.voice_text is not None:
        duration_ms = render_announcer_line(asset.voice_text, master_wav, web_ogg)
        ownership = "Original prototype announcer stem generated locally via system TTS + custom sci-fi broadcast DSP mastering; zero third-party copyrighted audio."
    else:
        assert asset.synth is not None
        samples = asset.synth()
        write_wav_24bit(master_wav, samples, channels=asset.channels)
        encode_web_opus(master_wav, web_ogg, bitrate=asset.bitrate, channels=asset.channels)
        frames = len(samples) // asset.channels
        duration_ms = round((frames / SR) * 1000.0)
        ownership = "100% original procedural DSP synthesis authored for Wolves vs Eagles: Wildlands AR (non-military, fictional sci-fi sport)."

    return {
        "id": asset.id,
        "event": asset.event,
        "fileName": f"{asset.id}.ogg",
        "masterFile": f"assets/audio/masters/{asset.category}/{asset.id}.wav",
        "webFile": f"/audio/web/{asset.category}/{asset.id}.ogg",
        "format": {
            "master": "WAV PCM 48kHz 24-bit",
            "web": f"OGG Opus 48kHz {asset.bitrate} {'stereo' if asset.channels == 2 else 'mono'}",
        },
        "durationMs": duration_ms,
        "loop": asset.loop,
        "bus": asset.bus,
        "priority": asset.priority,
        "volume": asset.volume,
        "subtitle": asset.subtitle,
        "layers": asset.layers,
        "sourceOwnership": ownership,
    }


def main() -> None:
    catalog = build_asset_catalog()
    print(f"Generating {len(catalog)} original sci-fi audio assets (48kHz/24-bit WAV + Opus OGG)...")

    entries: List[dict] = []
    # Run synth + ffmpeg conversions in parallel; macOS `say` works reliably with moderate concurrency
    synth_assets = [a for a in catalog if a.voice_text is None]
    vo_assets = [a for a in catalog if a.voice_text is not None]

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        entries.extend(pool.map(process_asset, synth_assets))

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        entries.extend(pool.map(process_asset, vo_assets))

    entries.sort(key=lambda e: (e["bus"], e["id"]))

    manifest = {
        "version": "1.0.0",
        "project": "Wolves vs Eagles: Wildlands AR",
        "sampleRateHz": SR,
        "masterBitDepth": 24,
        "buses": [
            {"id": "master", "label": "Master", "defaultVolume": 0.8},
            {"id": "music", "label": "Music", "defaultVolume": 0.45},
            {"id": "weapon_sfx", "label": "Weapon SFX", "defaultVolume": 0.85},
            {"id": "world_sfx", "label": "World SFX", "defaultVolume": 0.82},
            {"id": "ui_sfx", "label": "UI SFX", "defaultVolume": 0.7},
            {"id": "announcer_voice", "label": "Announcer Voice", "defaultVolume": 0.9},
            {"id": "player_feedback", "label": "Player Feedback", "defaultVolume": 0.9},
            {"id": "voice_chat", "label": "Optional Voice Chat (PTT)", "defaultVolume": 0.8},
            {"id": "ambient_safety", "label": "Ambient Safety Layer", "defaultVolume": 0.25},
        ],
        "priorityOrder": [
            "1: Safety pause and critical system alerts",
            "2: Player damage, reload complete, elimination confirmation",
            "3: Objective and checkpoint alerts",
            "4: Weapon sounds",
            "5: UI and loot",
            "6: Music and ambience",
        ],
        "ownershipPolicy": "All sound effects, team motifs, ambience, and adaptive music loops are 100% original procedural DSP creations. Announcer voice lines use local OS TTS + custom broadcast DSP mastering with zero copyrighted third-party recordings and no realistic firearm/emergency/gore audio.",
        "assetCount": len(entries),
        "assets": entries,
    }

    PUBLIC_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    ASSETS_MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(manifest, indent=2) + "\n"
    PUBLIC_MANIFEST.write_text(serialized, encoding="utf-8")
    ASSETS_MANIFEST.write_text(serialized, encoding="utf-8")

    web_total_kb = sum(p.stat().st_size for p in WEB_DIR.rglob("*.ogg")) / 1024.0
    master_total_mb = sum(p.stat().st_size for p in MASTER_DIR.rglob("*.wav")) / (1024.0 * 1024.0)
    print(f"Done! {len(entries)} assets generated.")
    print(f"  Masters (48kHz 24-bit WAV): {master_total_mb:.2f} MB in {MASTER_DIR}")
    print(f"  Web-ready (OGG Opus):       {web_total_kb:.1f} KB in {WEB_DIR}")


if __name__ == "__main__":
    main()
