# Game Design Document (GDD) — Light Wars WebAR

**Version:** 1.0  
**Date:** December 20, 2026  
**Genre:** Augmented Reality First-Person Laser-Tag Shooter (PvE Wave Survival + PvP Arena)

---

## 1. Core Gameplay Loop

1. **Prep & Loadout:** Pick a Primary + Secondary weapon from the 23-gun Armory, customize attachments across 9 Gunsmith slots, equip throwables (Frag, Flashbang, Smoke), or test any gun in **"Try in AR"** mode.
2. **Enter Arena:** Confirm the 18+ private-space safety check, scan the room (WebXR hit-test/plane or gyro calibration), and enter Solo or a 4-letter Room Code match.
3. **Engage & Move:** Physically turn, strafe, and duck behind real-world cover to recharge your **Visor Shield**. Manage per-weapon recoil, ADS optics, and auto-refilling magazines.
4. **Collect & Adapt:** In Solo, collect dropped **L-Bucks**, **health kits**, and **salvage**, and choose a **Boss-Core Perk** after defeating each boss. In PvP, eliminate opponents to win FFA or 3v3 rounds.
5. **Progress:** Spend L-Bucks on new weapons/attachments, advance the 50-tier **Shaka Pass**, and open **Supply Drops** (with transparent odds and a 60-drop pity guarantee).

---

## 2. Season 1 Weapon Roster (23 Weapons)

*Baseline Player HP = `500`. No distance-dropoff stat. Source: Light Wars AR Season 1 (Dec 2026).*

| Class | Weapon | Rarity | DMG / Hit | Fire Rate | Mag | Unlock |
| :--- | :--- | :--- | ---: | :--- | ---: | :--- |
| Pistol | **Viper** (Starter) | Uncommon | 25 | 306 rpm | 17 | Free |
| Pistol | **Onyx** | Common | 43 | 170 rpm | 8 | Free |
| Pistol | **Piranha** | Uncommon | 9 | 870 rpm (auto) | 30 | 200 L-Bucks |
| Pistol | **Volt** | Epic | 58 | 144 rpm | 6 | 1,190 L-Bucks |
| Pistol | **Condor** | Legendary | 57 | 131 rpm | 7 | 1,250 L-Bucks |
| SMG | **Hornet** | Uncommon | 11 | 698 rpm | 30 | 168 L-Bucks |
| SMG | **Mongoose** | Rare | 12 | 625 rpm | 30 | 400 L-Bucks |
| SMG | **Locust** | Rare | 10 | 750 rpm | 40 | 600 L-Bucks |
| SMG | **Mantis** | Epic | 9 | 896 rpm | 32 | 900 L-Bucks |
| Rifle | **Gepard** | Uncommon | 13 | 588 rpm | 30 | 84 L-Bucks |
| Rifle | **Rattler** | Rare | 19 (×3 burst) | 3-rd burst | 21 | 100 L-Bucks |
| Rifle | **Kodiak** | Rare | 17 | 451 rpm | 24 | 550 L-Bucks |
| Rifle | **Stingray** (ex-ARX Mk2) | Rare / Leg.* | 14 | 545 rpm | 30 | 1,680 L-Bucks |
| Rifle | **Osprey** | Epic | 15 | 522 rpm | 27 | 650 L-Bucks |
| Rifle | **Bison** | Epic | 21 | 368 rpm | 20 | 670 L-Bucks |
| Rifle | **Caracal** | Classified | 18 | 448 rpm | 23 | Shaka Pass ELITE T50 |
| DMR | **Longbow** | Epic | 52 | 150 rpm | 8 | 1,400 L-Bucks |
| Sniper | **Kestrel** | Legendary | 93 | 80 rpm | 4 | 3,360 L-Bucks |
| Shotgun | **Squall** | Rare | 56 | 143 rpm | 5 | 250 L-Bucks |
| Shotgun | **Warthog** | Epic | 95 | 168 rpm | 2 | 800 L-Bucks |
| Shotgun | **Breaker** | Epic | 77 | 98 rpm | 4 | 1,050 L-Bucks |
| LMG | **Mammoth** | Legendary | 9 | 896 rpm | 46 | 1,610 L-Bucks |
| Launcher | **Havoc** | Legendary | 188 | 1 / reload | 1 | 1,890 L-Bucks |

*\*Note: v7.0.6 patch notes described Stingray as Legendary with 3X/4X scopes, while Dec 2026 Season 1 tables classify it as Rare.*

---

## 3. Gunsmith (9 Attachment Slots) & Combat Mechanics

- **Slots:** `optic`, `muzzle`, `barrel`, `handguard`, `underbarrel grip`, `tactical`, `magazine`, `stock/grip`, `action`.
- **Unlock Economy:** Attachments cost **15–120 L-Bucks**, unlock once across compatible guns, start at Factory baseline, and provide **purely positive upgrades** (no negative stat trade-offs).
- **Visual Upgrades:** Every unlocked part swaps visibly onto the first-person 3D weapon model (3X/4X scopes, Datascope, slim laser sight, compact pistol light, suppressor, custom tracer colors, and finishes).
- **Recoil & Optics Physics:**
  - Each shot applies vertical pitch climb (`recoilPitch`), horizontal yaw jitter (`recoilYaw`), and Z-axis viewmodel kickback (`kickZ`), smoothly damped via critically damped spring recovery.
  - Engaging ADS narrows FOV (`70° → 35°` for 3X, `25°` for 4X) and stabilizes reticle sway while rendering a crisp glass reticle overlay.
- **Auto-Refill Magazines:** When ammo hits `0`, reload triggers automatically after a weapon-specific refill duration (can also be triggered manually).
- **Tactical Throwables:**
  - **Frag Grenade:** Parabolic arc (`Rapier` rigid body), `2.2s` fuse, radial blast damage + `three.quarks` shrapnel burst.
  - **Flashbang:** Stuns nearby Solo drones for `3.0s`; applies blinded overlay in PvP (respects `hideBrightFlashes` safety toggle).
  - **Smoke Grenade:** Volumetric billowed particle cloud that breaks drone line-of-sight and masks player silhouettes.

---

## 4. Solo Mode: 100 Waves, 5 Drone Archetypes & 11 Bosses

### 4.1 Wave Pacing
- **Wave 1:** Single Scout drone tutorial wave.
- **Waves 2–100:** Escalating pairs and mixed squads; every kill drops **L-Bucks** up to Wave 100.
- **Waves 5–50 (Boss Gauntlet):** All **11 bosses** appear once each in randomized order every run.
- **Wave 51+ / Overcharge:** Multi-drone aggressive formations and Overcharge scaling for leaderboard runs.

### 4.2 Drone Archetypes (Driven by `Mugen87/yuka` Steering AI)
1. **Scout:** High-speed flanker, low HP, rapid strafing arcs around player.
2. **Assault:** Balanced mid-range rifle drone, bursts fire between lateral repositions.
3. **Striker:** Aggressive rusher that closes distance quickly to pressure cover.
4. **Bulwark:** Armored heavy drone with frontal energy shield (`holographic-material` shader); rewards flanking or `PIERCE` core.
5. **Hunter:** High-accuracy sniper drone with laser sight telegraph before firing.

### 4.3 The 11 Randomized Bosses
`Warden`, `Barrage`, `Hydra`, `Twins`, `Shade`, `Hoarder`, `Vulture`, `Camper`, `Cutlass`, `Boomer`, and `Grenadier` *(also referenced as `Halo` in community wiki guides)*. Each boss exposes an **Eye Weak-Point** (`three-mesh-bvh` sub-mesh hitbox) and spawns a Boss-Core selector upon defeat.

### 4.4 The 7 Boss-Core Perks
| Core | Effect | Scaling Tiers |
| :--- | :--- | :--- |
| **PATCH** | Restores and expands max player health | Tier I–III |
| **SHOCK** | Periodic shots stun drones | Every 6th hit (I) → 4th (II) → 3rd (III) |
| **EYE** | Multiplies critical damage to drone/boss eyes | `3×` (I) → `4×` (II) → `5×` (III) |
| **HELPER** | Spawns an autonomous ally drone fighting beside you | Scales fire rate / durability |
| **PIERCE** | Laser beams pass through enemies to hit targets behind | +1 / +2 / +3 targets |
| **SHRAPNEL** | Eliminations trigger AoE blast damage | Scales blast radius & damage |
| **SUPPLY DROP** | Grants an external Supply Drop reward instead of a combat perk | Immediate inventory grant |

---

## 5. Multiplayer Rules (FFA & Teams)

- **Free-for-All (FFA):** 2–4 players, last player standing wins (or first to target eliminations in respawn variant).
- **Teams (3v3):** Up to 6 players split into Cyan vs. Crimson squads.
- **Even Footing Mode:** Optional room flag that strips Gunsmith stat bonuses and sets all players to Factory weapon specs for fair party competition.
