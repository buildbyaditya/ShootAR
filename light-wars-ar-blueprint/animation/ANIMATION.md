# Animation System

## Character

State machine:

`idle`
`walk`
`run`
`strafe`
`turn`
`aim`
`fire`
`reload`
`switch`
`hit`
`deactivate`
`respawn`

## Weapon

Animation clips:
- equip
- idle
- fire
- recoil
- reload start
- eject
- insert
- charge
- reload complete
- switch out
- switch in

## Blending

Use cross-fades and animation layers where supported.

Networked animation should be state-driven, not frame-by-frame replicated.

## Mobile performance

Prefer:
- baked animation clips
- animation mixer pooling
- low bone counts
- LODs
- compressed GLB assets
