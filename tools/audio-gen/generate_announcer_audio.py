#!/usr/bin/env python3
"""
Generates 13 studio-mastered, mobile-ready MP3 tactical announcer voice clips for ShootAR
using macOS `say` (Daniel) + ffmpeg broadcast EQ/compression/slapback mastering chain.
Zero third-party copyrighted audio recordings are used.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "apps" / "client" / "public" / "audio" / "announcer"
FFMPEG = os.environ.get("FFMPEG_BIN") or shutil.which("ffmpeg") or "ffmpeg"
SAY = shutil.which("say") or "/usr/bin/say"
VOICE = os.environ.get("ANNOUNCER_VOICE", "Daniel")

CLIPS: list[tuple[str, str, int]] = [
    ("eliminated", "Eliminated!", 172),
    ("first_blood", "First blood! Eliminated!", 176),
    ("headshot", "Headshot! Eliminated!", 178),
    ("headshot_prefix", "Headshot!", 182),
    ("double_kill", "Double kill!", 180),
    ("triple_kill", "Triple kill!", 180),
    ("quadra_kill", "Quadra kill! Unstoppable!", 184),
    ("master_on_fire", "Master on fire!", 182),
    ("monster_kill", "Monster kill!", 178),
    ("dominating", "Dominating! Rampage!", 182),
    ("mega_kill", "Mega kill! Unstoppable!", 184),
    ("legendary", "Legendary!", 175),
    ("godlike", "Godlike! Untouchable!", 172),
]

# Tactical arena FPS announcer mastering chain:
# - slight deepen for commanding weight (0.94x pitch + atempo compensation)
# - clean HPF + warm low-mid chest + crisp 3.2kHz clarity for outdoor phone speakers
# - punchy compressor + short metallic arena slapback + loudness normalize (-14 LUFS)
AF_CHAIN = (
    "aresample=48000,"
    "asetrate=48000*0.93,aresample=48000,atempo=1.06,"
    "highpass=f=90,"
    "equalizer=f=185:width_type=q:width=1.2:g=2.5,"
    "equalizer=f=3200:width_type=q:width=1.4:g=3.5,"
    "acompressor=threshold=-18dB:ratio=4:attack=6:release=90:makeup=3,"
    "aecho=0.8:0.55:48|96:0.18|0.09,"
    "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.25:stop_threshold=-48dB,"
    "loudnorm=I=-14:TP=-1.0:LRA=7"
)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        total_bytes = 0
        for name, text, rate in CLIPS:
            aiff = tmp_path / f"{name}.aiff"
            mp3 = OUT_DIR / f"{name}.mp3"
            subprocess.run([SAY, "-v", VOICE, "-r", str(rate), "-o", str(aiff), text], check=True)
            subprocess.run(
                [
                    FFMPEG,
                    "-y",
                    "-i",
                    str(aiff),
                    "-af",
                    AF_CHAIN,
                    "-codec:a",
                    "libmp3lame",
                    "-b:a",
                    "64k",
                    "-ar",
                    "44100",
                    "-ac",
                    "1",
                    str(mp3),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            sz = mp3.stat().st_size
            total_bytes += sz
            print(f"OK  {mp3.name:22s} ({sz // 1024:3d} KB)  \"{text}\"")
        print(f"Total announcer audio bundle: {total_bytes // 1024} KB ({len(CLIPS)} clips)")


if __name__ == "__main__":
    main()
