# API / Realtime Contract

## HTTP

`POST /api/rooms`
Create private room.

`POST /api/rooms/:id/join`
Validate invite and join.

`POST /api/rooms/:id/revoke`
Revoke invite.

`POST /api/rooms/:id/regenerate`
Generate replacement invite.

## Realtime events

Client → server:
- `readyUp`
- `moveIntent`
- `aimIntent`
- `fireIntent`
- `reloadIntent`
- `weaponSwitchIntent`
- `pickupIntent`
- `objectiveInteractIntent`
- `calibrationComplete`
- `leaveMatch`

Server → client:
- `snapshot`
- `playerJoined`
- `playerLeft`
- `weaponState`
- `damage`
- `deactivation`
- `objectiveUpdate`
- `checkpointUpdate`
- `lootUpdate`
- `droneUpdate`
- `matchState`
- `serverTime`
- `reconnectState`

## Validation

Every intent is:
- authenticated
- schema validated
- rate limited where applicable
- checked against authoritative state
