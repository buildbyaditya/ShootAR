# Product Requirements Document — Light Wars AR

## 1. Product summary

Light Wars AR is a mobile web AR multiplayer game. Players open the game in a browser, calibrate a safe play area, place a virtual arena into their surroundings, and interact with fictional energy combat, objectives, checkpoints, drones, loot, and other authorized players.

## 2. Primary product principles

- Mobile-first.
- Touch-first.
- Camera is the primary visual layer.
- AR is additive, never a reason to ignore the real environment.
- Server authoritative for multiplayer state.
- No raw camera-frame upload.
- No face recognition or identity recognition.
- Virtual characters/entities represent game participants.
- Graceful fallback when WebXR or sensors are unavailable.
- No infinite loading states.

## 3. Core modes

### Solo Training
Immediate local play with virtual drones and objectives.

### Battle Royale
Solo or squad match with a server-controlled virtual arena, safe boundary, checkpoints, loot, objectives, and drones.

### Private Room
Invite-only realtime multiplayer using opaque server-generated invite tokens.

### AR Camera
A focused AR sandbox for calibration, arena placement, checkpoints, and interaction testing.

## 4. Required routes

`/`
`/play`
`/arena/shooting`
`/arena/battle-royale`
`/arena/ar-camera`
`/settings`
`/create-room`
`/join`
`/room/:inviteToken`
`/results`
`/leaderboards`

## 5. Primary user journey

Home → mode → permissions → calibration → arena load → spawn → HUD → play → results.

## 6. Core gameplay

Player:
- moves with a touch joystick
- aims using touch/device orientation
- fires fictional energy weapons
- reloads
- switches weapon
- interacts with virtual checkpoints/objectives
- collects server-authoritative loot
- fights virtual drones and authorized game avatars
- receives score and match feedback

## 7. Mobile HUD

Required:
- movement joystick
- FIRE
- RELOAD
- WEAPON
- HP
- shield
- objective/distance
- connection state
- calibration/tracking state
- safety pause

Controls must be repositionable and resizable.

## 8. Custom control hub

Player can configure:
- position
- size
- opacity
- scale
- left/right handedness
- optional control visibility

Version control settings storage and provide reset.

## 9. AR requirements

WebXR detection:
- `navigator.xr`
- `isSessionSupported("immersive-ar")`

Fallback:
1. immersive WebXR AR
2. camera overlay
3. tabletop/non-camera mode

Camera starts only after a user gesture.

## 10. Sensors

Use device orientation/motion where available. Provide explicit permission flows where required and a touch-only fallback.

## 11. Multiplayer

Server owns:
- room
- team
- match
- map seed
- map objects
- player health/shield
- ammo
- reload
- score
- eliminations/deactivations
- objective ownership
- loot ownership
- drone state

Client sends intents, not authoritative outcomes.

## 12. Safety

- approved play-area boundary
- safety pause
- tracking-loss pause
- warnings for leaving the boundary
- no real-person targeting
- no face recognition
- no raw camera uploads
- no game mechanic that requires players to enter dangerous real-world locations

## 13. Success metrics

- first playable session under 60 seconds on a returning user
- calibration completion rate
- camera startup success rate
- reconnect success
- control customization completion
- match completion rate
- crash/error rate
- mobile frame-rate stability

## 14. Non-goals

- realistic firearms
- realistic injury/gore
- real-person identification
- surveillance
- remote camera analysis
- requiring a native app
