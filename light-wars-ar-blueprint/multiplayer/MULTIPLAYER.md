# Multiplayer Specification

## Authority

Server authority is mandatory for competitive outcomes.

## Client intents

- readyUp
- startCamera
- calibrationComplete
- moveIntent
- aimIntent
- fireIntent
- reloadIntent
- weaponSwitchIntent
- pickupIntent
- objectiveInteractIntent
- safetyPause
- leaveMatch

## Server state

```ts
RoomState
MatchState
PlayerState
TeamState
MapState
LootState
ObjectiveState
DroneState
```

## Player state

```ts
id
team
position
rotation
velocity
health
shield
weapon
ammo
reloadState
score
status
lastAck
```

## Networking

Use:
- sequence numbers
- timestamps
- server ticks
- snapshots
- interpolation
- reconciliation
- heartbeat
- reconnect token

## Disconnect

While disconnected:
- disable competitive firing/pickups if authoritative state cannot be maintained
- preserve room membership where policy permits
- restore latest authoritative state after reconnect

## Anti-cheat basics

Server validates:
- movement bounds
- fire rate
- reload timing
- ammo
- pickup distance
- objective radius
- damage
- score
