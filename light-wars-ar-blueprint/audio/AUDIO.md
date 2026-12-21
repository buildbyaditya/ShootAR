# Audio Design

Use original fictional game audio.

## Buses

- Master
- Music
- Weapon SFX
- World SFX
- UI SFX
- Announcer
- Player Feedback
- Voice Chat
- Safety

## Events

`weapon.fire`
`weapon.empty`
`weapon.reload_start`
`weapon.reload_complete`
`weapon.swap`
`loot.pickup`
`loot.denied`
`objective.contested`
`objective.secured`
`match.countdown`
`match.victory`
`match.defeat`
`system.calibration_success`
`system.calibration_failed`
`system.tracking_lost`
`system.tracking_restored`
`system.reconnecting`
`system.connection_restored`
`system.safety_pause`

## Runtime

Use a browser-safe audio manager with:
- user-gesture initialization
- caching
- variation pools
- concurrency limits
- volume buses
- captions
- reduced stimulation

Use fictional energy sounds rather than realistic firearm recordings.
