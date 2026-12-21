# Wolves vs Eagles: Wildlands AR — Audio Source Ownership & Accessibility Notes

## 1. Original Ownership & License Attestation

Every audio asset in `assets/audio/masters/` (48 kHz, 24-bit WAV) and `apps/client/public/audio/web/` (48 kHz OGG/Opus) is **100% original and license-safe**, generated programmatically by [`tools/audio-gen/generate_audio.py`](../../tools/audio-gen/generate_audio.py):

- **Weapon SFX, Proximity Pulse, Healing/Shield, Loot, Checkpoints, UI, System Alerts, Ambient Safety Layer & Adaptive Music Loops**: Pure procedural digital signal processing (FM synthesis, harmonic additive envelopes, soft-clipped sport synth layers, deterministic seeded noise filtering). Zero third-party sample packs, zero copyrighted stems, zero realistic firearm or explosive recordings.
- **Announcer Voice Lines (`vo_announcer_*`)**: Prototype futuristic sports-announcer stems synthesized locally via macOS built-in speech synthesis (`Flo (English (US))`) mastered through a custom FFmpeg broadcast EQ/compression/arena-shimmer chain to 48 kHz 24-bit PCM WAV + Opus OGG. Zero third-party copyrighted VO recordings. Production studio voice talent can drop in 1-for-1 replacements using the exact same `audio-manifest.json` IDs.

## 2. Non-Negotiable Safety & Non-Military Compliance

- **No realistic firearm recordings, gunfire transients, explosions, sirens, vehicles, emergency alarms, gore, or injury screams.**
- **Outdoor situational awareness preserved**: High-pass filtering above 85–110 Hz keeps phone speakers clean, ambient safety layer sits at low volume and ducks/mutes automatically during calibration, low tracking confidence, boundary warnings, or Safety Pause.
- **Headphones never required**: Stereo assets downmix cleanly to mono (`audioMonoOutput`), and every critical cue emits a live subtitle caption and visual badge.
- **No unconsented microphone capture**: Optional Push-to-Talk voice chat defaults to `false` (`voiceChatPushToTalkEnabled: false`) and never accesses `navigator.mediaDevices.getUserMedia({ audio: true })` unless the player explicitly enables Push-to-Talk.
- **Neutral virtual-sport announcer phrasing**: Uses `"Opponent deactivated"`, `"Team elimination confirmed"`, and `"Assist confirmed"` instead of military/violent phrasing.
