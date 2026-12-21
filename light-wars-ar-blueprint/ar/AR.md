# AR Runtime Specification

## Capability matrix

### WebXR AR
Preferred when:
- HTTPS
- browser supports immersive AR
- device supports it

### Camera overlay
Fallback for:
- browser without immersive WebXR

### Tabletop
Fallback when:
- camera denied
- camera unavailable
- device lacks compatible AR

## Camera

Only request after explicit user interaction.

Handle:
- denied
- unavailable
- insecure context
- busy
- unsupported

Stop all camera tracks on exit.

## Motion

Use:
- DeviceOrientationEvent
- DeviceMotionEvent

Request permissions where required.

Fallback to touch.

## Calibration

State machine:

`idle → requesting → scanning → stable → calibrated → tracking`

Failure:
`tracking → lost → paused → recalibrating`

## Origin

Store:
- origin transform
- scale
- heading
- calibration timestamp
- tracking confidence

Do not treat raw camera pixels as authoritative world state.

## Environment understanding

Allowed:
- floor/plane placement
- virtual boundaries
- anchors
- approximate surface placement where platform APIs provide it

Avoid:
- face recognition
- person identification
- uploading frames
- hidden surveillance

## Shared multiplayer calibration

Host establishes an arena origin when supported.
Other clients align using a shared marker/room calibration procedure.
Provide manual/tabletop fallback.
