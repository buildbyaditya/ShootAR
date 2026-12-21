# Technical Architecture

## Frontend

React + TypeScript + Vite.

Rendering:
- Three.js
- React Three Fiber
- Drei

Physics:
- React Three Rapier

State:
- Zustand for client/UI state
- server snapshot store for authoritative state

## Runtime layers

`AppShell`
→ `Router`
→ `GameSession`
→ `ArenaLoader`
→ `ARRuntime`
→ `WorldRenderer`
→ `PlayerController`
→ `GameHUD`

Separate:
- rendering
- simulation
- input
- network
- audio
- AR
- UI

## ArenaLoader order

1. player profile
2. room/training state
3. game rules
4. arena config
5. loadout
6. map objects
7. realtime connection
8. camera/tabletop
9. calibration
10. match start

Every stage:
- timeout
- retry
- fallback
- error reporting

## Client/server boundary

Client:
- renders
- predicts presentation
- sends intents

Server:
- validates
- simulates authoritative competitive state
- broadcasts snapshots/events

## Suggested frontend folders

`src/app`
`src/routes`
`src/game`
`src/game/weapons`
`src/game/drones`
`src/game/objectives`
`src/game/map`
`src/ar`
`src/input`
`src/network`
`src/audio`
`src/ui`
`src/state`
`src/lib`

## Suggested backend folders

`functions/api`
`server/rooms`
`server/match`
`server/map`
`server/auth`
`server/rate-limit`
