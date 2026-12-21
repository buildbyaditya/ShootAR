# QA Test Plan

## Route tests

Direct-load and refresh:
- /
- /play
- /arena/shooting
- /arena/battle-royale
- /arena/ar-camera
- /settings
- /create-room
- /join
- /room/:inviteToken
- /results
- /leaderboards

## Mobile tests

- iOS Safari
- Android Chrome
- supported Chromium WebXR browsers
- desktop fallback

## Camera tests

- grant
- deny
- unavailable
- busy
- insecure
- retry

## AR tests

- WebXR
- camera overlay
- tabletop
- calibration
- tracking loss/recovery

## Sensor tests

- gyro
- accelerometer
- permission denial
- unavailable
- touch fallback

## Controls

- fire
- reload
- switch
- joystick
- custom placement
- resize
- reset
- left-handed mode

## Multiplayer

- join
- leave
- reconnect
- two-player movement
- fire intent
- authoritative damage
- duplicate pickup prevention
- objective consistency
- deterministic map seed

## Performance

Measure:
- FPS
- frame time
- memory
- texture memory
- network bandwidth
- reconnect time
- initial load

## Exit criteria

No P0/P1 defects.
No infinite loading.
No route 404 after refresh.
No client-authority exploit for competitive state.
