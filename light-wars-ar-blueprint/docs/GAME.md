# Game Design Document — Light Wars AR

## Match loop

1. Enter mode.
2. Load profile and rules.
3. Establish connection when online.
4. Start camera/tabletop.
5. Calibrate.
6. Spawn.
7. Acquire objective/loot.
8. Engage virtual entities.
9. Complete objective or score.
10. Match ends.
11. Results.

## Fictional weapon roster

### Pulse Carbine
Balanced energy weapon.

### Arc SMG
Fast energy pulses.

### Ranger DMR
Precision energy shots.

### Scatter Pulse
Short-range multi-pulse energy weapon.

### Sidearm
Compact energy backup.

Each weapon has:
- ammo capacity
- fire cadence
- reload duration
- energy effect
- recoil animation
- switch animation
- audio variation set

## Drones

AI entities:
- patrol
- investigate
- pursue
- retreat
- respawn
- award virtual score

Drones are virtual entities anchored to the calibrated arena.

## Checkpoints

Properties:
- id
- world position
- capture radius
- team ownership
- progress
- contest state
- activation state

## Objectives

Examples:
- checkpoint capture
- uplink
- intel delivery
- timed scan
- drone wave
- territory hold

## Damage model

Use game abstractions:
- shield
- health
- deactivation
- respawn

Do not use graphic injury or gore.

## Battle Royale

Systems:
- safe boundary
- shrinking virtual zone
- loot
- objectives
- drones
- player/squad state
- results

## Training

Training has:
- no external player dependency
- configurable drone difficulty
- weapon tutorial
- calibration tutorial
- movement tutorial

## Scoring

Score events:
- objective completion
- checkpoint capture
- drone deactivation
- assist
- team objective
- survival/time bonus where appropriate

All competitive score outcomes are server-authoritative online.
