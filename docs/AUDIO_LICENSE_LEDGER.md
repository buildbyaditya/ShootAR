# ShootAR Audio Asset & License Ledger

All combat, weapon, reload, impact, scope, UI, and feedback audio in **ShootAR** is 100% original and copyright-safe. Zero proprietary recordings from Free Fire or any third-party game are used or redistributed.

| Category | Implementation / Source | License / Ownership |
| --- | --- | --- |
| Pulse Rifle (`weapon_fire`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR (MIT / Project Owned) |
| Photon SMG (`energy_fire`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Rail Lance Sniper (`sniper_fire`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Energy Cannon (`charged_fire`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Arc Sidearm (`weapon_fire_suppressed`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Reload Stages (`reload_start`, `reload_insert`, `reload_complete`, `reload_cancel`, `empty_weapon`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Scope & Switch (`scope_enter`, `scope_ready`, `scope_exit`, `weapon_switch`, `weapon_equip`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| Hits, Projectile Pass & Impacts (`projectile_pass`, `hit_player`, `hit_shield`, `shield_break`, `critical_hit`, `elimination`, `metal_hit`, `wall_hit`, `ground_hit`, `incoming_damage`, `heal_complete`) | Original procedural Web Audio DSP (`CombatSoundSynth.ts`) | 100% Original ShootAR |
| UI, Ambience & Announcer Stems (`public/audio/audio-manifest.json`) | Original procedural Python/DSP synthesis + local TTS stems | 100% Original ShootAR |
| Studio Elimination & Streak Announcer Clips (`public/audio/announcer/*.mp3`, 13 files) | Generated locally via `tools/audio-gen/generate_announcer_audio.py` (macOS `say -v Daniel` + `ffmpeg` EQ/compressor/slapback/`loudnorm -14 LUFS`) | 100% Original ShootAR (zero third-party recordings) |
